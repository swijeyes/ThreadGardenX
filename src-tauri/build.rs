fn main() {
    // Every app command must be individually allowed by a capability file.
    // Listing them here makes tauri-build generate `allow-<command>` permissions
    // and denies any command that is not granted.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "stack_new",
            "stack_open",
            "stack_open_recent",
            "stack_open_pending",
            "stack_save",
            "stack_save_as",
            "recent_list",
            "recovery_check",
            "recovery_save",
            "recovery_clear",
            "settings_get",
            "settings_set",
            "url_open",
            "doc_set_state",
            "media_import",
            "media_import_bytes",
        ]),
    ))
    .expect("failed to run tauri-build");
}
