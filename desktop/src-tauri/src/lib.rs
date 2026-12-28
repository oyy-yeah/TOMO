use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;

const DEFAULT_SERVER: &str = "http://115.29.166.209/tomo/";
const INJECT_JS: &str = include_str!("inject.js");

/// 注入脚本 + 本机壳版本号（更新提示用，与 app-version.properties 对齐，
/// Cargo.toml version 是打包时写入的同一版本）
fn inject_script() -> String {
    format!(
        "window.__TOMO_DESKTOP_VERSION__ = {:?};\n{}",
        env!("CARGO_PKG_VERSION"),
        INJECT_JS
    )
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn toggle_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false) {
            let _ = window.hide();
        } else {
            show_main(app);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 全局快捷键 Ctrl+Shift+T：显示/隐藏主窗口
    let toggle_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyT);

    tauri::Builder::default()
        // 单实例：重复启动只唤起已有窗口（须最先注册）
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &toggle_shortcut && event.state() == ShortcutState::Pressed {
                        toggle_main(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            // 注册全局快捷键；被占用时不崩溃，托盘仍可唤起
            if let Err(e) = app.global_shortcut().register(toggle_shortcut) {
                eprintln!("global shortcut register failed: {e}");
            }

            let server = std::env::var("TOMO_SERVER_URL")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| DEFAULT_SERVER.to_string());
            let url: tauri::Url = server.parse().expect("TOMO_SERVER_URL 不是合法 URL");
            let allowed_host = url.host_str().map(|h| h.to_string());

            let handle = app.handle().clone();
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("TOMO")
                .inner_size(1280.0, 820.0)
                .min_inner_size(900.0, 600.0)
                .center()
                // 无系统标题栏：顶栏（拖拽区+最小化/最大化/关闭）由网页在
                // Tauri 环境下自绘，走 window.__TAURI__ 窗口 API
                .decorations(false)
                .shadow(true)
                .resizable(true)
                .theme(Some(tauri::Theme::Dark))
                // 与网页深色底一致，加载时不闪白条
                .background_color(tauri::window::Color(11, 12, 14, 255))
                .initialization_script(&inject_script())
                .on_navigation(move |nav_url| {
                    let scheme = nav_url.scheme();
                    if matches!(scheme, "about" | "data" | "blob") {
                        return true;
                    }
                    // 安装包下载（更新提示的「立即更新」等）交系统浏览器，
                    // 不在壳里导航走
                    let path = nav_url.path().to_ascii_lowercase();
                    if matches!(scheme, "http" | "https")
                        && (path.ends_with(".exe")
                            || path.ends_with(".msi")
                            || path.ends_with(".apk"))
                    {
                        let _ = handle
                            .opener()
                            .open_url(nav_url.to_string(), None::<&str>);
                        return false;
                    }
                    let host = nav_url.host_str().unwrap_or("");
                    let internal = matches!(scheme, "http" | "https")
                        && (Some(host) == allowed_host.as_deref()
                            || matches!(host, "localhost" | "127.0.0.1"));
                    if internal {
                        return true;
                    }
                    // 外链交系统浏览器，不在壳里跳走
                    let _ = handle
                        .opener()
                        .open_url(nav_url.to_string(), None::<&str>);
                    false
                })
                .build()?;

            // 关窗 = 最小化到托盘；托盘菜单「退出」才是真退出
            let win = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = win.hide();
                }
            });

            // 系统托盘
            let show_item = MenuItem::with_id(app, "show", "显示 TOMO", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
            let mut tray = TrayIconBuilder::with_id("main-tray")
                .tooltip("TOMO（Ctrl+Shift+T 显示/隐藏）")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running TOMO desktop");
}
