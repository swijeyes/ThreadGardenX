//! Native application menu. Clicks are forwarded to the UI as a `menu`
//! event carrying a fixed command id (see `MenuCommand` in src/shared/ipc.ts).

use tauri::menu::{
    AboutMetadata, CheckMenuItemBuilder, Menu, MenuItemBuilder, PredefinedMenuItem, Submenu,
    SubmenuBuilder,
};
use tauri::{AppHandle, Manager, Wry};

use crate::files::Layout;
use crate::state::{lock, AppState};

/// Ids forwarded to the UI. Anything not in this list is never emitted.
pub const FORWARDED: [&str; 22] = [
    "stack.addMedia",
    "stack.addClipart",
    "file.new",
    "file.open",
    "file.save",
    "file.saveAs",
    "edit.undo",
    "edit.redo",
    "edit.duplicate",
    "edit.delete",
    "view.layout.classic",
    "view.layout.cardMap",
    "view.run",
    "view.settings",
    "stack.newCard",
    "stack.duplicateCard",
    "stack.deleteCard",
    "stack.nextCard",
    "stack.prevCard",
    "stack.firstCard",
    "stack.lastCard",
    "file.openRecent",
];

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, text: &str, accel: Option<&str>| {
        let b = MenuItemBuilder::with_id(id, text);
        match accel {
            Some(a) => b.accelerator(a).build(app),
            None => b.build(app),
        }
    };

    let settings_item = item("view.settings", "Settings…", Some("CmdOrCtrl+,"))?;
    let quit_item = item("app.quit", "Quit ThreadGardenX", Some("CmdOrCtrl+Q"))?;

    let file = SubmenuBuilder::new(app, "File")
        .item(&item("file.new", "New Garden", Some("CmdOrCtrl+N"))?)
        .item(&item("file.open", "Open…", Some("CmdOrCtrl+O"))?)
        .item(&item(
            "file.openRecent",
            "Open Recent…",
            Some("Shift+CmdOrCtrl+O"),
        )?)
        .separator()
        .item(&item("file.save", "Save", Some("CmdOrCtrl+S"))?)
        .item(&item("file.saveAs", "Save As…", Some("Shift+CmdOrCtrl+S"))?)
        .separator()
        .item(&PredefinedMenuItem::close_window(
            app,
            Some("Close Window"),
        )?);
    #[cfg(not(target_os = "macos"))]
    let file = file.separator().item(&quit_item);
    let file = file.build()?;

    let edit = SubmenuBuilder::new(app, "Edit")
        .item(&item("edit.undo", "Undo", Some("CmdOrCtrl+Z"))?)
        .item(&item("edit.redo", "Redo", Some("Shift+CmdOrCtrl+Z"))?)
        .separator()
        // Predefined items dispatch to the focused web view, which raises
        // DOM cut/copy/paste events; the UI uses them for text and elements.
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .separator()
        .item(&item("edit.duplicate", "Duplicate", Some("CmdOrCtrl+D"))?)
        .item(&item("edit.delete", "Delete Element", None)?)
        .build()?;

    let classic = CheckMenuItemBuilder::with_id("view.layout.classic", "Classic")
        .accelerator("CmdOrCtrl+1")
        .checked(true)
        .build(app)?;
    let card_map = CheckMenuItemBuilder::with_id("view.layout.cardMap", "Garden Map")
        .accelerator("CmdOrCtrl+2")
        .checked(false)
        .build(app)?;
    let layout: Submenu<Wry> = SubmenuBuilder::new(app, "Layout")
        .item(&classic)
        .item(&card_map)
        .build()?;

    let view = SubmenuBuilder::new(app, "View")
        .item(&layout)
        .separator()
        .item(&item("view.run", "Play Garden", Some("CmdOrCtrl+R"))?);
    #[cfg(not(target_os = "macos"))]
    let view = view.separator().item(&settings_item);
    let view = view.build()?;

    let stack = SubmenuBuilder::new(app, "Garden")
        .item(&item(
            "stack.newCard",
            "New Page",
            Some("Shift+CmdOrCtrl+N"),
        )?)
        .item(&item(
            "stack.duplicateCard",
            "Duplicate Page",
            Some("Shift+CmdOrCtrl+D"),
        )?)
        .item(&item("stack.deleteCard", "Delete Page", None)?)
        .separator()
        .item(&item(
            "stack.addMedia",
            "Add Video or Audio…",
            Some("Shift+CmdOrCtrl+M"),
        )?)
        .item(&item(
            "stack.addClipart",
            "Add Clipart…",
            Some("Shift+CmdOrCtrl+K"),
        )?)
        .separator()
        .item(&item(
            "stack.firstCard",
            "First Page",
            Some("CmdOrCtrl+Home"),
        )?)
        .item(&item(
            "stack.prevCard",
            "Previous Page",
            Some("CmdOrCtrl+Left"),
        )?)
        .item(&item(
            "stack.nextCard",
            "Next Page",
            Some("CmdOrCtrl+Right"),
        )?)
        .item(&item("stack.lastCard", "Last Page", Some("CmdOrCtrl+End"))?)
        .build()?;

    let menu = Menu::new(app)?;
    #[cfg(target_os = "macos")]
    {
        let app_menu = SubmenuBuilder::new(app, "ThreadGardenX")
            .item(&PredefinedMenuItem::about(
                app,
                Some("About ThreadGardenX"),
                Some(AboutMetadata {
                    name: Some("ThreadGardenX".into()),
                    version: Some(env!("CARGO_PKG_VERSION").into()),
                    copyright: Some("© 2026 swijeyes and the ThreadGardenX contributors".into()),
                    license: Some("GNU AGPL v3 (AGPL-3.0-only)".into()),
                    website: Some(env!("CARGO_PKG_REPOSITORY").into()),
                    website_label: Some("Source code on GitHub".into()),
                    comments: Some("A visual, no-code tool for interactive documents. Free software: you may redistribute and modify it under the GNU Affero General Public License v3.".into()),
                    ..Default::default()
                }),
            )?)
            .separator()
            .item(&settings_item)
            .separator()
            .item(&PredefinedMenuItem::services(app, None)?)
            .separator()
            .item(&PredefinedMenuItem::hide(app, None)?)
            .item(&PredefinedMenuItem::hide_others(app, None)?)
            .item(&PredefinedMenuItem::show_all(app, None)?)
            .separator()
            .item(&quit_item)
            .build()?;
        menu.append(&app_menu)?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = AboutMetadata::default();

    menu.append(&file)?;
    menu.append(&edit)?;
    menu.append(&view)?;
    menu.append(&stack)?;
    #[cfg(target_os = "macos")]
    {
        let window = SubmenuBuilder::new(app, "Window")
            .item(&PredefinedMenuItem::minimize(app, None)?)
            .item(&PredefinedMenuItem::maximize(app, None)?)
            .build()?;
        menu.append(&window)?;
    }

    *lock(&app.state::<AppState>().layout_items) = Some((classic, card_map));
    Ok(menu)
}

/// Update the View > Layout checkmarks.
pub fn set_layout_checks(app: &AppHandle, layout: Layout) {
    let state = app.state::<AppState>();
    let items = lock(&state.layout_items);
    if let Some((classic, card_map)) = items.as_ref() {
        let _ = classic.set_checked(layout == Layout::Classic);
        let _ = card_map.set_checked(layout == Layout::CardMap);
    }
}
