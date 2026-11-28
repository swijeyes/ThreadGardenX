//! ThreadGardenX desktop shell.
#![forbid(unsafe_code)]

pub mod commands;
pub mod error;
pub mod files;
pub mod imagecheck;
pub mod media;
pub mod menu;
pub mod model;
pub mod package;
pub mod state;
pub mod timeutil;
pub mod urlcheck;
pub mod window_state;

use std::path::PathBuf;

use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

use state::{lock, AppState};

/// Only the app's own origin may ever be loaded in the web view.
pub fn is_app_url(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => {
            url.host_str() == Some("tauri.localhost")
                || (cfg!(debug_assertions)
                    && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
                    && url.port() == Some(1420))
        }
        _ => false,
    }
}

/// Remember a file the OS asked us to open and tell the UI to fetch it.
fn queue_open(app: &AppHandle, path: PathBuf) {
    *lock(&app.state::<AppState>().pending_open) = Some(path);
    let _ = app.emit_to("main", "open-pending", ());
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Save the main window's size/position (best effort).
fn persist_window(app: &AppHandle) {
    if let (Some(w), Ok(dir)) = (app.get_webview_window("main"), app.path().app_data_dir()) {
        window_state::persist(&w, &dir);
    }
}

/// Leaving without unsaved work: nothing needs recovering, so drop the
/// recovery copy and this session's media files.
fn end_session(app: &AppHandle) {
    if let Ok(dir) = app.path().app_data_dir() {
        files::clear_recovery(&dir);
    }
    lock(&app.state::<AppState>().media).wipe();
}

/// Serve `tgxmedia://localhost/<id>` (Windows: `http://tgxmedia.localhost/<id>`).
fn media_protocol(
    app: &AppHandle,
    request: tauri::http::Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    let entry = media::lookup(&lock(&app.state::<AppState>().media), request.uri().path());
    let range = request
        .headers()
        .get("range")
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let path = request.uri().path().to_string();
    std::thread::spawn(move || {
        let r = media::serve_entry(entry.as_ref(), range.as_deref());
        // Diagnostics for testing only: off unless TGX_MEDIA_LOG is set.
        if std::env::var_os("TGX_MEDIA_LOG").is_some() {
            eprintln!(
                "tgxmedia {path} range={} -> {} {} bytes",
                range.as_deref().unwrap_or("-"),
                r.status,
                r.body.len()
            );
        }
        let mut b = tauri::http::Response::builder()
            .status(r.status)
            .header("Content-Type", r.mime)
            .header("Accept-Ranges", "bytes")
            .header("Cache-Control", "no-store")
            .header("X-Content-Type-Options", "nosniff");
        if let Some(cr) = r.content_range {
            b = b.header("Content-Range", cr);
        }
        let resp = b
            .body(r.body)
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()));
        responder.respond(resp);
    });
}

fn request_quit(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        if commands::confirm_discard(&app) {
            lock(&app.state::<AppState>().doc).dirty = false;
            persist_window(&app);
            end_session(&app);
            app.exit(0);
        }
    });
}

pub fn run() {
    let app = tauri::Builder::default()
        // Must be registered first so a second launch forwards its arguments.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            if let Some(p) = files::stack_path_from_args(argv, Some(std::path::Path::new(&cwd))) {
                queue_open(app, p);
            } else if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .register_asynchronous_uri_scheme_protocol("tgxmedia", |ctx, request, responder| {
            media_protocol(ctx.app_handle(), request, responder)
        })
        .setup(|app| {
            let handle = app.handle().clone();
            // Media session folder: keep it only if there is unsaved work to
            // recover (its media are re-checked when recovered).
            if let Ok((session, _)) = commands::media_dirs(&handle) {
                let recovering = app
                    .path()
                    .app_data_dir()
                    .ok()
                    .and_then(|d| files::load_recovery(&d))
                    .is_some_and(|(s, _)| !s.media.is_empty());
                let st = app.state::<AppState>();
                let mut store = lock(&st.media);
                if recovering {
                    let _ = std::fs::create_dir_all(&session);
                    store.use_dir(&session);
                } else {
                    let _ = store.reset(&session);
                }
            }
            let menu = menu::build(&handle)?;
            app.set_menu(menu)?;

            if let Some(p) = files::stack_path_from_args(
                std::env::args(),
                std::env::current_dir().ok().as_deref(),
            ) {
                *lock(&app.state::<AppState>().pending_open) = Some(p);
            }

            // Restore the previous window geometry, validated against the
            // displays that are connected now.
            let saved = app
                .path()
                .app_data_dir()
                .ok()
                .and_then(|d| window_state::load(&d))
                .map(|s| window_state::sanitize(s, &window_state::displays(app.handle())))
                .unwrap_or_default();
            let mut builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("ThreadGardenX")
                    .inner_size(saved.width, saved.height)
                    .min_inner_size(window_state::MIN_W, window_state::MIN_H)
                    .maximized(saved.maximized);
            builder = match (saved.x, saved.y) {
                (Some(x), Some(y)) => builder.position(x, y),
                _ => builder.center(),
            };
            let window = builder
                .devtools(cfg!(debug_assertions))
                // File drops never reach the web view as paths; the UI uses
                // HTML5 drag-and-drop (File objects, no paths) for images.
                .disable_drag_drop_handler()
                .on_navigation(is_app_url)
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .build()?;

            let h = handle.clone();
            window.on_window_event(move |e| {
                if let WindowEvent::CloseRequested { api, .. } = e {
                    if lock(&h.state::<AppState>().doc).dirty {
                        api.prevent_close();
                        request_quit(&h);
                    } else {
                        persist_window(&h);
                        end_session(&h);
                    }
                }
            });
            commands::update_title(&handle);
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "app.quit" {
                request_quit(app);
                return;
            }
            if let Some(layout) = commands::layout_from_menu_id(id) {
                menu::set_layout_checks(app, layout);
            }
            if menu::FORWARDED.contains(&id) {
                let _ = app.emit_to("main", "menu", id.to_string());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::stack_new,
            commands::stack_open,
            commands::stack_open_recent,
            commands::stack_open_pending,
            commands::stack_save,
            commands::stack_save_as,
            commands::recent_list,
            commands::recovery_check,
            commands::recovery_save,
            commands::recovery_clear,
            commands::settings_get,
            commands::settings_set,
            commands::url_open,
            commands::doc_set_state,
            commands::media_import,
            commands::media_import_bytes,
        ])
        .build(tauri::generate_context!());

    let app = match app {
        Ok(a) => a,
        Err(e) => {
            eprintln!("ThreadGardenX failed to start: {e}");
            std::process::exit(1);
        }
    };

    app.run(|app, event| {
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let RunEvent::Opened { urls } = &event {
            if let Some(p) = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .find(|p| files::has_stack_extension(p))
            {
                queue_open(app, p);
            }
        }
        if let RunEvent::ExitRequested { api, code, .. } = &event {
            // Programmatic exits (`app.exit`) carry a code; only intercept
            // exits caused by the last window closing while dirty.
            if code.is_none() && lock(&app.state::<AppState>().doc).dirty {
                api.prevent_exit();
                request_quit(app);
            }
        }
        let _ = (app, &event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn navigation_guard() {
        let ok = ["tauri://localhost/index.html", "http://tauri.localhost/x"];
        let bad = [
            "https://example.com",
            "file:///etc/passwd",
            "http://tauri.localhost.evil.com/",
            "javascript:alert(1)",
            "data:text/html,hi",
            "tauri://evil",
        ];
        for u in ok {
            assert!(is_app_url(&Url::parse(u).unwrap()), "{u}");
        }
        for u in bad {
            assert!(!is_app_url(&Url::parse(u).unwrap()), "{u}");
        }
    }
}
