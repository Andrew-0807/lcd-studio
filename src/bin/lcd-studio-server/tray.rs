use lcd_studio::PORT;
use std::{process::Command, sync::Arc, thread::sleep, time::Duration};
use tray_icon::{
    Icon, MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent,
    menu::{Menu, MenuEvent, MenuItem},
};
use windows::Win32::UI::WindowsAndMessaging::{DispatchMessageW, GetMessageW, MSG, TranslateMessage};

fn open_editor() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = Command::new(exe.with_file_name("lcd-studio.exe")).spawn();
    }
}

pub fn run() {
    let item = |id: &str, text: &str| MenuItem::with_id(id, text, true, None);
    let menu = Menu::with_items(&[&item("open", "Open editor"), &item("cam", "Add to NZXT CAM"), &item("quit", "Quit")]).expect("tray menu");
    let icon = Icon::from_resource(32512, None).expect("app icon"); // the id tauri-build gives the icon
    // At sign-in the taskbar may not be ready yet; the LCD page must keep running until it is.
    let _tray = loop {
        let tray = TrayIconBuilder::new()
            .with_tooltip("LCD Studio")
            .with_icon(icon.clone())
            .with_menu(Box::new(menu.clone()))
            .with_menu_on_left_click(false)
            .build();
        match tray {
            Ok(tray) => break tray,
            Err(e) => eprintln!("tray icon: {e}"),
        }
        sleep(Duration::from_secs(2));
    };

    MenuEvent::set_event_handler(Some(Arc::new(|e: MenuEvent| match e.id.as_ref() {
        "open" => open_editor(),
        "cam" => {
            let link = format!("nzxt-cam://action/load-web-integration?url=http://127.0.0.1:{PORT}/");
            let _ = Command::new("rundll32").args(["url.dll,FileProtocolHandler", &link]).spawn();
        }
        _ => std::process::exit(0),
    })));
    TrayIconEvent::set_event_handler(Some(|e| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
            open_editor();
        }
    }));

    let mut msg = MSG::default();
    // SAFETY: a plain Win32 message loop on the thread that owns the tray window.
    unsafe {
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}
