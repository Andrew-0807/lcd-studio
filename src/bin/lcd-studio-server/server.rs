use axum::{
    Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path as UrlPath, Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response, Sse, sse::{Event, KeepAlive}},
    routing::{get, post, put},
};
use lcd_studio::PORT;
use serde_json::{Value, json};
use std::{
    convert::Infallible,
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    io,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, sync::watch};
use tokio_stream::{Stream, StreamExt, wrappers::WatchStream};
use tower_http::services::ServeDir;

pub struct Hub {
    dir: PathBuf,
    /// Latest JSON of each channel; "null" until there is something to say.
    pub monitoring: watch::Sender<String>,
    pub now_playing: watch::Sender<String>,
    pub audio: watch::Sender<String>,
    state: watch::Sender<String>,
    save: tokio::sync::Mutex<()>,
    relayed: Mutex<Option<Instant>>,
    /// The current cover, an image file
    pub art: Mutex<Vec<u8>>,
}

impl Hub {
    pub fn load(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(dir.join("media"))?;
        let file = dir.join("state.json");
        let state = match fs::read_to_string(&file) {
            Ok(s) if valid_state(s.as_bytes()) => s,
            Ok(_) => {
                fs::rename(&file, dir.join("state.corrupt.json"))?;
                "null".into()
            }
            Err(e) if e.kind() == io::ErrorKind::NotFound => "null".into(),
            Err(e) => return Err(e),
        };
        let channel = |s: &str| watch::channel(s.to_owned()).0;
        Ok(Self {
            dir,
            monitoring: channel("null"),
            now_playing: channel("null"),
            audio: channel("null"),
            state: channel(&state),
            save: Default::default(),
            relayed: Default::default(),
            art: Default::default(),
        })
    }

    pub fn watched(&self) -> bool {
        self.monitoring.receiver_count() > 0
    }

    /// The sound source picked in the editor: "auto", "output", "input" or a device id.
    #[cfg_attr(not(windows), allow(dead_code))]
    pub fn audio_source(&self) -> String {
        let state: Value = serde_json::from_str(&self.state.borrow()).unwrap_or_default();
        state["audio"].as_str().unwrap_or("auto").to_owned()
    }

    /// CAM's own readings (they include the coolant) beat ours while they keep coming.
    pub fn cam_is_feeding(&self) -> bool {
        self.relayed.lock().unwrap().is_some_and(|t| t.elapsed() < Duration::from_secs(3))
    }
}

fn valid_state(body: &[u8]) -> bool {
    serde_json::from_slice::<Value>(body).is_ok_and(|v| v["presets"].is_array())
}

pub fn router(hub: Arc<Hub>) -> Router {
    let media = ServeDir::new(hub.dir.join("media"));
    Router::new()
        .route("/", get(|| asset(UrlPath("index.html".into()))))
        .route("/{file}", get(asset))
        .route("/api/events", get(events))
        .route("/api/audio", get(audio))
        .route("/api/state", put(save_state).get(read_state))
        .route("/api/face", post(push_face))
        .route("/api/monitoring", post(relay_monitoring))
        .route("/api/media", post(upload).layer(DefaultBodyLimit::max(300 << 20)))
        .route("/album-art", get(album_art))
        .route("/app-cover", get(app_cover))
        .route("/api/audio-devices", get(audio_devices))
        .nest_service("/media", media)
        .layer(middleware::from_fn(guard))
        .with_state(hub)
}

const CSP: &str = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; \
    font-src https://fonts.gstatic.com; img-src * data: blob:; media-src *; \
    connect-src 'self' data: ws://localhost:27871 https://api.open-meteo.com https://geocoding-api.open-meteo.com; \
    frame-src https://www.youtube-nocookie.com";

/// Other websites can reach 127.0.0.1 too: refuse rebound host names and cross-site writes.
fn allowed(method: &Method, headers: &HeaderMap) -> bool {
    let ours = |h: &str| h == format!("127.0.0.1:{PORT}") || h == format!("localhost:{PORT}");
    let same_site = headers.get(header::ORIGIN).is_none_or(|o| o.to_str().is_ok_and(|o| o.strip_prefix("http://").is_some_and(ours)));
    headers.get(header::HOST).is_some_and(|h| h.to_str().is_ok_and(ours)) && (method == Method::GET || same_site)
}

async fn guard(req: Request, next: Next) -> Response {
    if !allowed(req.method(), req.headers()) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static(CSP));
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.entry(header::CACHE_CONTROL).or_insert(HeaderValue::from_static("no-cache"));
    res
}

async fn asset(UrlPath(file): UrlPath<String>) -> Response {
    macro_rules! files {
        ($($name:literal $kind:literal),* $(,)?) => {
            match file.as_str() {
                $($name => ([(header::CONTENT_TYPE, $kind)], include_bytes!(concat!("../../../ui/", $name)).as_slice()).into_response(),)*
                _ => StatusCode::NOT_FOUND.into_response(),
            }
        };
    }
    files! {
        "index.html" "text/html; charset=utf-8",
        "app.css" "text/css",
        "main.js" "text/javascript",
        "editor.js" "text/javascript",
        "stage.js" "text/javascript",
        "elements.js" "text/javascript",
        "nzxt.js" "text/javascript",
        "nowplaying.js" "text/javascript",
        "lucide.svg" "image/svg+xml",
    }
}

type Events = Sse<axum::response::sse::KeepAliveStream<std::pin::Pin<Box<dyn Stream<Item = Result<Event, Infallible>> + Send>>>>;

fn channel(name: &'static str, tx: &watch::Sender<String>) -> impl Stream<Item = Result<Event, Infallible>> + Send + use<> {
    WatchStream::new(tx.subscribe()).map(move |s| Ok(Event::default().event(name).data(s)))
}

async fn events(State(hub): State<Arc<Hub>>) -> Events {
    let all = channel("state", &hub.state).merge(channel("monitoring", &hub.monitoring)).merge(channel("nowPlaying", &hub.now_playing));
    Sse::new(Box::pin(all) as _).keep_alive(KeepAlive::default())
}

async fn audio(State(hub): State<Arc<Hub>>) -> Events {
    Sse::new(Box::pin(channel("audioVisualizer", &hub.audio)) as _).keep_alive(KeepAlive::default())
}

type Failure = (StatusCode, String);

async fn read_state(State(hub): State<Arc<Hub>>) -> Response {
    ([(header::CONTENT_TYPE, "application/json")], hub.state.borrow().clone()).into_response()
}

async fn save_state(State(hub): State<Arc<Hub>>, body: String) -> Result<StatusCode, Failure> {
    if !valid_state(body.as_bytes()) {
        return Err((StatusCode::BAD_REQUEST, "not a state document".into()));
    }
    let _one_at_a_time = hub.save.lock().await;
    store(&hub, body).await
}

/// Call with `hub.save` locked.
async fn store(hub: &Hub, body: String) -> Result<StatusCode, Failure> {
    let write = async {
        let tmp = hub.dir.join("state.json.tmp");
        tokio::fs::write(&tmp, &body).await?;
        tokio::fs::rename(&tmp, hub.dir.join("state.json")).await
    };
    write.await.map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    hub.state.send_replace(body);
    Ok(StatusCode::NO_CONTENT)
}

/// An agent adds or updates a face of its own and shows it. Answers {"cssBlocked": bool}.
async fn push_face(State(hub): State<Arc<Hub>>, body: String) -> Result<String, Failure> {
    let face = serde_json::from_str(&body).map_err(|e| (StatusCode::BAD_REQUEST, e.to_string()))?;
    let _one_at_a_time = hub.save.lock().await;
    let mut state: Value = serde_json::from_str(&hub.state.borrow()).unwrap_or_default();
    let blocked = merge_face(&mut state, face).map_err(|(code, why)| (code, why.to_owned()))?;
    store(&hub, state.to_string()).await?;
    Ok(json!({ "cssBlocked": blocked }).to_string())
}

fn merge_face(state: &mut Value, mut face: Value) -> Result<bool, (StatusCode, &'static str)> {
    let id = face["id"].as_str().unwrap_or_default().to_owned();
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) || !face["elements"].is_array() {
        return Err((StatusCode::BAD_REQUEST, "A face needs an \"elements\" list and an \"id\" of letters and digits."));
    }
    let Some(presets) = state["presets"].as_array_mut() else {
        return Err((StatusCode::CONFLICT, "Open the LCD Studio editor once first."));
    };
    let old = presets.iter().position(|p| p["id"] == id.as_str());
    if old.is_some_and(|i| presets[i]["agent"] != true) {
        return Err((StatusCode::CONFLICT, "That id belongs to a face the user made. Use another id."));
    }
    // CSS can load outside content: it stays off until the user allows this face's CSS in the editor.
    let allowed = old.is_some_and(|i| presets[i]["agentCss"] == true);
    let css = |v: &Value| v["css"].as_str().is_some_and(|c| !c.trim().is_empty());
    let blocked = !allowed && (css(&face) || face["elements"].as_array().is_some_and(|e| e.iter().any(css)));
    face["agent"] = true.into();
    face["agentCss"] = allowed.into();
    face["cssBlocked"] = blocked.into();
    match old {
        Some(i) => presets[i] = face,
        None => presets.push(face),
    }
    state["active"] = id.into();
    state["from"] = "agent".into();
    Ok(blocked)
}

/// The LCD page inside CAM passes on the MonitoringData CAM gives it, so the editor sees real values.
async fn relay_monitoring(State(hub): State<Arc<Hub>>, body: String) -> StatusCode {
    if !serde_json::from_str::<Value>(&body).is_ok_and(|v| v.is_object()) {
        return StatusCode::BAD_REQUEST;
    }
    *hub.relayed.lock().unwrap() = Some(Instant::now());
    hub.monitoring.send_replace(body);
    StatusCode::NO_CONTENT
}

// shortcut: uploads are never deleted, add a sweep of unreferenced files if the folder grows large.
async fn upload(State(hub): State<Arc<Hub>>, headers: HeaderMap, body: Bytes) -> Result<String, (StatusCode, String)> {
    let ext = match headers.get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()) {
        Some("image/png") => "png",
        Some("image/jpeg") => "jpg",
        Some("image/gif") => "gif",
        Some("image/webp") => "webp",
        Some("video/mp4") => "mp4",
        Some("video/webm") => "webm",
        _ => return Err((StatusCode::UNSUPPORTED_MEDIA_TYPE, "Use PNG, JPG, GIF, WebP, MP4 or WebM.".into())),
    };
    let mut hash = DefaultHasher::new();
    body.hash(&mut hash);
    let name = format!("{:016x}.{ext}", hash.finish());
    tokio::fs::write(hub.dir.join("media").join(&name), body).await.map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    Ok(format!("/media/{name}"))
}

async fn album_art(State(hub): State<Arc<Hub>>) -> Response {
    let bytes = hub.art.lock().unwrap().clone();
    match image_type(&bytes) {
        Some(kind) => ([(header::CONTENT_TYPE, kind)], bytes).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

/// The cover NowPlaying.WebSocket serves, from our own origin so that the pages may read its colors.
async fn app_cover() -> Response {
    let fetched = tokio::time::timeout(Duration::from_secs(3), fetch_app_cover()).await;
    match fetched.ok().and_then(Result::ok).and_then(|reply| image_type(body_of(&reply)?).map(|kind| (kind, body_of(&reply).unwrap_or_default().to_vec()))) {
        Some((kind, bytes)) => ([(header::CONTENT_TYPE, kind)], bytes).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

// shortcut: HTTP/1.0 without chunked replies, use an HTTP client if the app ever sends those.
async fn fetch_app_cover() -> io::Result<Vec<u8>> {
    let mut socket = tokio::net::TcpStream::connect("localhost:27871").await?;
    socket.write_all(b"GET /album-art HTTP/1.0\r\nHost: localhost:27871\r\nConnection: close\r\n\r\n").await?;
    let mut reply = Vec::new();
    socket.take(20 << 20).read_to_end(&mut reply).await?;
    Ok(reply)
}

fn body_of(reply: &[u8]) -> Option<&[u8]> {
    reply.windows(4).position(|w| w == b"\r\n\r\n").map(|at| &reply[at + 4..])
}

/// [{id, name, input}], empty where sound cannot be captured.
async fn audio_devices() -> Response {
    #[cfg(windows)]
    let list = tokio::task::spawn_blocking(crate::media::devices).await.unwrap_or_default();
    #[cfg(not(windows))]
    let list = Vec::<Value>::new();
    axum::Json(list).into_response()
}

/// Read from the bytes: players often name no type or a wrong one, and anything but an image would run on our origin.
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        [b'B', b'M', ..] => Some("image/bmp"),
        _ => None,
    }
}

#[test]
fn covers_are_recognised_by_their_bytes() {
    assert_eq!(image_type(b"\x89PNG\r\n"), Some("image/png"));
    assert_eq!(image_type(b"\xff\xd8\xff\xe0"), Some("image/jpeg"));
    assert_eq!(image_type(b"RIFF1234WEBPVP8 "), Some("image/webp"));
    assert_eq!(image_type(b"<html><script>"), None);
    assert_eq!(image_type(b""), None);
}

#[test]
fn only_our_own_pages_may_write() {
    let check = |method: Method, host: &str, origin: Option<&str>| {
        let mut h = HeaderMap::new();
        h.insert(header::HOST, host.parse().unwrap());
        if let Some(o) = origin {
            h.insert(header::ORIGIN, o.parse().unwrap());
        }
        allowed(&method, &h)
    };
    let us = format!("127.0.0.1:{PORT}");
    assert!(check(Method::GET, &us, None));
    assert!(check(Method::PUT, &us, Some(&format!("http://{us}"))));
    assert!(!check(Method::PUT, &us, Some("https://evil.example")));
    assert!(!check(Method::POST, &us, Some("null")));
    assert!(!check(Method::GET, "evil.example:27880", None)); // DNS rebinding
}

#[test]
fn agents_only_touch_their_own_faces_and_css_waits_for_the_user() {
    let mut state = json!({ "active": "mine", "presets": [{ "id": "mine", "elements": [] }] });
    let face = |id: &str, css: &str| json!({ "id": id, "agent": false, "agentCss": true, "cssBlocked": false, "elements": [{ "type": "text", "css": css }] });
    assert_eq!(merge_face(&mut state, face("mine", "")).unwrap_err().0, StatusCode::CONFLICT);
    assert_eq!(merge_face(&mut state, face("a b", "")).unwrap_err().0, StatusCode::BAD_REQUEST);
    assert_eq!(merge_face(&mut Value::Null, face("a", "")).unwrap_err().0, StatusCode::CONFLICT);
    assert_eq!(merge_face(&mut state, face("a", "")), Ok(false));
    assert_eq!(merge_face(&mut state, face("a", "color: red")), Ok(true)); // whatever the file claims
    assert_eq!((state["presets"].as_array().unwrap().len(), &state["active"]), (2, &json!("a")));
    state["presets"][1]["agentCss"] = true.into(); // the user clicks Allow
    assert_eq!(merge_face(&mut state, face("a", "color: blue")), Ok(false));
    assert_eq!(merge_face(&mut state, face("b", "color: blue")), Ok(true)); // only for that face
}
