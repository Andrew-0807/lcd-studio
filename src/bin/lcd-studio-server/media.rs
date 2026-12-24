//! Windows media session (now playing) and loopback audio capture.
//! Messages carry the same fields as NowPlaying.WebSocket.

use crate::{server::Hub, spectrum::{WINDOW, analyse}};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde_json::{Value, json};
use std::{
    hash::{DefaultHasher, Hash, Hasher},
    sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}},
    thread::sleep,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as Properties, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Storage::Streams::DataReader,
    core::Result,
};

/// The cover being served; `id` is 0 while the track has none.
struct Cover {
    track: u64,
    since: Instant,
    id: u64,
}

fn hash(value: impl Hash) -> u64 {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    hasher.finish()
}

pub fn now_playing(hub: &Hub) {
    let mut manager = None;
    let mut art = Cover { track: 0, since: Instant::now(), id: 0 };
    loop {
        sleep(Duration::from_secs(1));
        if !hub.watched() {
            continue;
        }
        if manager.is_none() {
            manager = Manager::RequestAsync().and_then(|m| m.join()).ok();
        }
        let message = manager
            .as_ref()
            .and_then(|m| m.GetCurrentSession().ok())
            .and_then(|s| read(hub, &s, &mut art).ok())
            .unwrap_or_else(|| "null".into());
        hub.now_playing.send_if_modified(|old| *old != message && { *old = message; true });
    }
}

fn read(hub: &Hub, session: &Session, art: &mut Cover) -> Result<String> {
    let p = session.TryGetMediaPropertiesAsync()?.join()?;
    let (title, artist, album) = (p.Title()?.to_string(), p.Artist()?.to_string(), p.AlbumTitle()?.to_string());
    let track = hash((&title, &artist, &album));
    if art.track != track {
        *art = Cover { track, since: Instant::now(), id: 0 };
    }
    // Players often publish the cover a moment after the title, and show the last song's until then.
    if (art.id == 0 || art.since.elapsed() < Duration::from_secs(10)) && let Ok(bytes) = cover(&p) && !bytes.is_empty() {
        art.id = hash(&bytes);
        *hub.art.lock().unwrap() = bytes;
    }
    let status = session.GetPlaybackInfo()?.PlaybackStatus()?;
    let playing = status == Status::Playing;
    let line = session.GetTimelineProperties()?;
    let seconds = |ticks: i64| ticks as f64 / 1e7;
    let duration = seconds(line.EndTime()?.Duration);
    let mut position = seconds(line.Position()?.Duration);
    if playing {
        // The position is only valid at LastUpdatedTime, counted from 1601.
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64() + 11_644_473_600.0;
        position += (now - seconds(line.LastUpdatedTime()?.UniversalTime)).clamp(0.0, (duration - position).max(0.0));
    }
    Ok(json!({
        "type": "nowPlaying", "title": title, "artist": artist, "album": album,
        "playback": if playing { "Playing" } else { "Paused" }, "isPlaying": playing,
        "positionSec": position, "durationSec": duration,
        "albumArtUrl": (art.id != 0).then(|| format!("/album-art?{:x}", art.id)),
    })
    .to_string())
}

fn cover(p: &Properties) -> Result<Vec<u8>> {
    let stream = p.Thumbnail()?.OpenReadAsync()?.join()?;
    let size = stream.Size()? as u32;
    let reader = DataReader::CreateDataReader(&stream)?;
    reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0; size as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

/// Every device sound can be read from, for the editor's list.
pub fn devices() -> Vec<Value> {
    let Ok(all) = cpal::default_host().devices() else { return Vec::new() };
    all.filter_map(|d| Some(json!({ "id": d.id().ok()?.to_string(), "name": d.description().ok()?.name(), "input": d.supports_input() }))).collect()
}

/// The device for the picked source. A picked one that is unplugged is replaced by the default output until it is back.
fn device_for(source: &str) -> Option<cpal::Device> {
    let host = cpal::default_host();
    match source {
        "auto" | "output" => None,
        "input" => host.default_input_device(),
        id => id.parse().ok().and_then(|id| host.device_by_id(&id)),
    }
    .or_else(|| host.default_output_device())
}

/// Captures the picked source, or what the default output plays, only while a page with audio elements is connected.
pub fn audio(hub: &Hub) {
    loop {
        sleep(Duration::from_millis(500));
        if hub.audio.receiver_count() > 0 && let Err(e) = capture(hub) {
            eprintln!("audio capture: {e}");
            sleep(Duration::from_secs(2));
        }
    }
}

fn capture(hub: &Hub) -> std::result::Result<(), Box<dyn std::error::Error>> {
    let device = device_for(&hub.audio_source()).ok_or("no sound device")?;
    let config = if device.supports_input() { device.default_input_config() } else { device.default_output_config() }?.config();
    let (rate, channels) = (config.sample_rate as f32, config.channels as usize);
    let pending = Arc::new(Mutex::new(Vec::<f32>::new()));
    let failed = Arc::new(AtomicBool::new(false));
    let (sink, broken) = (pending.clone(), failed.clone());
    // An input stream on an output device is WASAPI loopback.
    let stream = device.build_input_stream(
        config,
        move |data: &[f32], _: &_| sink.lock().unwrap().extend(data.chunks_exact(channels).map(|f| f.iter().sum::<f32>() / channels as f32)),
        move |_| broken.store(true, Ordering::Relaxed),
        None,
    )?;
    stream.play()?;
    let mut window = [0f32; WINDOW];
    let mut checked = Instant::now();
    while hub.audio.receiver_count() > 0 && !failed.load(Ordering::Relaxed) {
        sleep(Duration::from_millis(33));
        let mut new = std::mem::take(&mut *pending.lock().unwrap());
        if new.is_empty() {
            new = vec![0.0; (rate / 30.0) as usize]; // loopback goes quiet instead of sending silence
        }
        let new = &new[new.len().saturating_sub(WINDOW)..];
        window.rotate_left(new.len());
        window[WINDOW - new.len()..].copy_from_slice(new);
        let message = analyse(&window, rate).to_string();
        hub.audio.send_if_modified(|old| *old != message && { *old = message; true });
        if checked.elapsed() > Duration::from_secs(1) {
            checked = Instant::now();
            if device_for(&hub.audio_source()).and_then(|d| d.id().ok()) != device.id().ok() {
                break; // another source was picked, or the default device changed
            }
        }
    }
    Ok(())
}
