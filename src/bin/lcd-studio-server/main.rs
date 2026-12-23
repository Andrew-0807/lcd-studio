#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Always-running tray process: serves the editor and the LCD page to NZXT CAM on 127.0.0.1.
//! It samples nothing while no page is connected.

#[cfg(windows)]
mod media;
mod sensors;
mod server;
#[cfg_attr(not(windows), allow(dead_code))]
mod spectrum;
#[cfg(windows)]
mod tray;

use lcd_studio::PORT;
use std::{path::PathBuf, sync::Arc, thread};

fn data_dir() -> PathBuf {
    let var = if cfg!(windows) { "APPDATA" } else { "HOME" };
    let base = PathBuf::from(std::env::var_os(var).expect("no home directory"));
    base.join(if cfg!(windows) { "LCD Studio" } else { ".local/share/lcd-studio" })
}

fn main() -> std::io::Result<()> {
    // The port doubles as the single-instance lock.
    let Ok(listener) = std::net::TcpListener::bind(("127.0.0.1", PORT)) else {
        eprintln!("Port {PORT} is taken; LCD Studio is probably already running.");
        return Ok(());
    };
    listener.set_nonblocking(true)?;
    let hub = Arc::new(server::Hub::load(data_dir())?);

    let h = hub.clone();
    thread::spawn(move || sensors::run(&h));
    #[cfg(windows)]
    {
        let h = hub.clone();
        thread::spawn(move || media::now_playing(&h));
        let h = hub.clone();
        thread::spawn(move || media::audio(&h));
        thread::spawn(move || serve(listener, hub));
        tray::run();
        Ok(())
    }
    #[cfg(not(windows))]
    serve(listener, hub)
}

fn serve(listener: std::net::TcpListener, hub: Arc<server::Hub>) -> std::io::Result<()> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?
        .block_on(async { axum::serve(tokio::net::TcpListener::from_std(listener)?, server::router(hub)).await })
}
