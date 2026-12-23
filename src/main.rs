#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! The editor window. Everything it shows comes from lcd-studio-server.

use lcd_studio::PORT;
use std::{net::TcpStream, process::Command, thread::sleep, time::Duration};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

fn server_up() -> bool {
    TcpStream::connect_timeout(&([127, 0, 0, 1], PORT).into(), Duration::from_millis(300)).is_ok()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("editor") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .setup(|app| {
            if !server_up() {
                let exe = std::env::current_exe()?.with_file_name(format!("lcd-studio-server{}", std::env::consts::EXE_SUFFIX));
                Command::new(exe).spawn()?;
                for _ in 0..50 {
                    if server_up() {
                        break;
                    }
                    sleep(Duration::from_millis(100));
                }
            }
            let url = format!("http://127.0.0.1:{PORT}/").parse()?;
            WebviewWindowBuilder::new(app, "editor", WebviewUrl::External(url))
                .title("LCD Studio")
                .inner_size(1320.0, 860.0)
                .min_inner_size(900.0, 600.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not start the LCD Studio window");
}
