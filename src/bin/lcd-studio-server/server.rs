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
use serde_json::Value;
use std::{
    convert::Infallible,
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    io,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::watch;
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
    /// (content type, bytes) of the current cover
    pub art: Mutex<(String, Vec<u8>)>,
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
        .route("/api/state", put(save_state))
        .route("/api/monitoring", post(relay_monitoring))
        .route("/api/media", post(upload).layer(DefaultBodyLimit::max(300 << 20)))
        .route("/album-art", get(album_art))
        .nest_service("/media", media)
        .layer(middleware::from_fn(guard))
        .with_state(hub)
}

const CSP: &str = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; \
    font-src https://fonts.gstatic.com; img-src * data: blob:; media-src *; \
    connect-src 'self' data: https://api.open-meteo.com https://geocoding-api.open-meteo.com; \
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

async fn save_state(State(hub): State<Arc<Hub>>, body: String) -> Result<StatusCode, (StatusCode, String)> {
    if !valid_state(body.as_bytes()) {
        return Err((StatusCode::BAD_REQUEST, "not a state document".into()));
    }
    let _one_at_a_time = hub.save.lock().await;
    let write = async {
        let tmp = hub.dir.join("state.json.tmp");
        tokio::fs::write(&tmp, &body).await?;
        tokio::fs::rename(&tmp, hub.dir.join("state.json")).await
    };
    write.await.map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    hub.state.send_replace(body);
    Ok(StatusCode::NO_CONTENT)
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
    let (kind, bytes) = hub.art.lock().unwrap().clone();
    // The type comes from whichever app is playing; anything but an image would run on our origin.
    if !matches!(kind.as_str(), "image/png" | "image/jpeg" | "image/jpg" | "image/webp" | "image/gif" | "image/bmp") {
        return StatusCode::NOT_FOUND.into_response();
    }
    ([(header::CONTENT_TYPE, kind)], bytes).into_response()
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
