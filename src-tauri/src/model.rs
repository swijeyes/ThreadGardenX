//! Stack file data model (serde). Mirrors `src/shared/schema.ts`.
//!
//! Everything here treats its input as untrusted: unknown fields are rejected,
//! every string, collection and number is bounded, and `validate_stack`
//! performs the structural checks serde alone cannot express.

use std::collections::BTreeMap;

use base64::Engine;
use serde::{Deserialize, Serialize};

use crate::imagecheck;
use crate::media::{self, MediaInfo};

/// Version written by this app. Version 1 (keys `cards` / `goToCard`) is still
/// read and is upgraded to version 2 (`pages` / `goToPage`) when saved.
pub const SCHEMA_VERSION: u32 = 2;
pub const OLDEST_SCHEMA_VERSION: u32 = 1;
pub const MAX_CARDS: usize = 500;
pub const MAX_ELEMENTS_PER_CARD: usize = 200;
pub const MAX_ASSET_BYTES: usize = 5 * 1024 * 1024;
pub const MAX_STACK_FILE_BYTES: u64 = 50 * 1024 * 1024;
pub const MAX_ASSETS: usize = 500;
pub const MAX_VARIABLES: usize = 200;
pub const MAX_ACTIONS_PER_LIST: usize = 50;
pub const MAX_ACTION_DEPTH: usize = 8;
pub const MAX_EXPR_LEN: usize = 500;
pub const MAX_URL_LEN: usize = 2048;
pub const MAX_NAME_LEN: usize = 200;
pub const MAX_TEXT_LEN: usize = 20_000;
pub const MAX_VALUE_STRING_LEN: usize = 10_000;
pub const MAX_LIST_ITEMS: usize = 200;
pub const MAX_LIST_ITEM_LEN: usize = 500;
pub const MAX_ALT_LEN: usize = 500;
pub const MAX_ID_LEN: usize = 64;
pub const MAX_TIMESTAMP_LEN: usize = 40;
pub const COORD_MIN: f64 = -2000.0;
pub const COORD_MAX: f64 = 4000.0;
pub const SIZE_MIN: f64 = 1.0;
pub const SIZE_MAX: f64 = 4000.0;
pub const Z_MAX: i64 = 100_000;
pub const MAP_COORD_ABS_MAX: f64 = 100_000.0;
pub const FONT_MIN: u32 = 8;
pub const FONT_MAX: u32 = 96;

/// Keys that must never appear as map keys (prototype pollution in the web view).
const FORBIDDEN_KEYS: [&str; 3] = ["__proto__", "constructor", "prototype"];

pub const IMAGE_MIMES: [&str; 4] = ["image/png", "image/jpeg", "image/webp", "image/gif"];
pub const THEME_TOKENS: [&str; 8] = [
    "bg", "panel", "surface", "border", "text", "muted", "accent", "select",
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Stack {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(rename = "pages", alias = "cards")]
    pub cards: Vec<Card>,
    pub variables: BTreeMap<String, Value>,
    pub assets: BTreeMap<String, Asset>,
    /// Audio/video metadata. The bytes live in the packaged garden (zip) or
    /// the session media store, never in this JSON.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub media: BTreeMap<String, MediaInfo>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Bool(bool),
    Number(f64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Asset {
    pub mime: String,
    pub bytes_base64: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Card {
    pub id: String,
    pub name: String,
    pub background: Background,
    pub elements: Vec<Element>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_open: Option<Vec<Action>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub map_pos: Option<Point>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Background {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asset_id: Option<String>,
}

/// Serialized as `{ id, type, x, y, w, h, z, visible, props, events }` via
/// `RawElement` (manual impls below) so unknown fields are rejected both at
/// the element level and inside `props`.
#[derive(Debug, Clone, PartialEq)]
pub struct Element {
    pub id: String,
    pub kind: ElementKind,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub z: i64,
    pub visible: bool,
    pub events: Events,
}

/// Element type and its type-specific props.
#[derive(Debug, Clone, PartialEq)]
pub enum ElementKind {
    Text(TextProps),
    Button(ButtonProps),
    Image(ImageProps),
    Field(FieldProps),
    List(ListProps),
    Hotspot(HotspotProps),
    Video(MediaProps),
    Audio(MediaProps),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct MediaProps {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media_id: Option<String>,
    /// Show the player's own play/pause/seek controls.
    pub controls: bool,
    #[serde(rename = "loop")]
    pub looping: bool,
    /// Start playing when the page opens (in Play mode).
    pub autoplay: bool,
    pub muted: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TextStyle {
    pub font_size: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text_color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TextProps {
    pub text: String,
    pub align: Align,
    pub bold: bool,
    pub style: TextStyle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Align {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ButtonProps {
    pub label: String,
    pub variant: ButtonVariant,
    pub style: TextStyle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ButtonVariant {
    Primary,
    Secondary,
    Plain,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ImageProps {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asset_id: Option<String>,
    pub alt: String,
    pub fit: ImageFit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ImageFit {
    Contain,
    Cover,
    Fill,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct FieldProps {
    pub placeholder: String,
    pub value: String,
    pub multiline: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variable: Option<String>,
    pub style: TextStyle,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ListProps {
    pub items: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variable: Option<String>,
    pub style: TextStyle,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct HotspotProps {
    pub label: String,
    pub show_outline: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Events {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_click: Option<Vec<Action>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on_change: Option<Vec<Action>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum Action {
    #[serde(rename = "goToPage", alias = "goToCard", rename_all = "camelCase")]
    GoToCard {
        target: String,
        transition: Transition,
    },
    #[serde(rename_all = "camelCase")]
    ShowHide { element_id: String, mode: ShowMode },
    #[serde(rename_all = "camelCase")]
    SetValue {
        target_kind: TargetKind,
        target: String,
        expr: String,
    },
    #[serde(rename_all = "camelCase")]
    OpenUrl { url: String },
    #[serde(rename_all = "camelCase")]
    Media { element_id: String, mode: MediaMode },
    #[serde(rename_all = "camelCase")]
    RunIf {
        expr: String,
        then: Vec<Action>,
        #[serde(default, rename = "else", skip_serializing_if = "Option::is_none")]
        otherwise: Option<Vec<Action>>,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Transition {
    None,
    Fade,
    SlideLeft,
    SlideRight,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShowMode {
    Show,
    Hide,
    Toggle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaMode {
    Play,
    Pause,
    Toggle,
    Stop,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TargetKind {
    Variable,
    Element,
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/// A validation failure. The message is safe to show to users: it never
/// contains file paths or internal details, only a short description and
/// (where useful) a location inside the stack such as `cards[3].elements[2]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationError(pub String);

impl std::fmt::Display for ValidationError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

fn err<T>(at: &str, what: &str) -> Result<T, ValidationError> {
    Err(ValidationError(format!(
        "{}: {what}",
        humanize_location(at)
    )))
}

/// Present internal locations (`stack.cards[2].elements[0]`) in the user's
/// vocabulary (`pages[2].elements[0]`). The file's JSON keys are unchanged.
pub fn humanize_location(at: &str) -> String {
    let s = at
        .replace("stack.cards", "pages")
        .replace("stack.variables", "variables")
        .replace("stack.assets", "images")
        .replace("stack.media", "media")
        .replace("stack.name", "garden name")
        .replace("stack.id", "garden id")
        .replace("cards[", "pages[");
    if s == "stack" {
        "garden".into()
    } else {
        s
    }
}

pub fn is_valid_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= MAX_ID_LEN
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

pub fn is_valid_var_name(s: &str) -> bool {
    let mut bytes = s.bytes();
    match bytes.next() {
        Some(b) if b.is_ascii_alphabetic() || b == b'_' => {}
        _ => return false,
    }
    s.len() <= MAX_ID_LEN
        && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_')
        && !FORBIDDEN_KEYS.contains(&s)
        && !RESERVED_WORDS.contains(&s)
}

/// Words reserved by the expression language; not usable as variable names.
pub const RESERVED_WORDS: [&str; 6] = ["true", "false", "and", "or", "not", "null"];

/// Colors are either a theme token name or `#RRGGBB`. Nothing else ever
/// reaches CSS, so style props cannot inject CSS.
pub fn is_valid_color(s: &str) -> bool {
    if THEME_TOKENS.contains(&s) {
        return true;
    }
    let b = s.as_bytes();
    b.len() == 7 && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

fn check_len(at: &str, s: &str, max: usize) -> Result<(), ValidationError> {
    if s.chars().count() > max {
        return err(at, "text is too long");
    }
    Ok(())
}

fn check_name(at: &str, s: &str) -> Result<(), ValidationError> {
    if s.trim().is_empty() {
        return err(at, "name must not be empty");
    }
    check_len(at, s, MAX_NAME_LEN)
}

fn check_id(at: &str, s: &str) -> Result<(), ValidationError> {
    if !is_valid_id(s) || FORBIDDEN_KEYS.contains(&s) {
        return err(at, "invalid id");
    }
    Ok(())
}

fn check_range(at: &str, v: f64, min: f64, max: f64) -> Result<(), ValidationError> {
    if !v.is_finite() || v < min || v > max {
        return err(at, "number out of range");
    }
    Ok(())
}

fn check_color(at: &str, c: &Option<String>) -> Result<(), ValidationError> {
    match c {
        Some(c) if !is_valid_color(c) => err(at, "invalid color"),
        _ => Ok(()),
    }
}

fn check_style(at: &str, s: &TextStyle) -> Result<(), ValidationError> {
    if s.font_size < FONT_MIN || s.font_size > FONT_MAX {
        return err(at, "font size out of range");
    }
    check_color(at, &s.text_color)?;
    check_color(at, &s.fill)
}

fn check_opt_var(at: &str, v: &Option<String>) -> Result<(), ValidationError> {
    match v {
        Some(v) if !is_valid_var_name(v) => err(at, "invalid variable name"),
        _ => Ok(()),
    }
}

fn check_value(at: &str, v: &Value) -> Result<(), ValidationError> {
    match v {
        Value::Number(n) if !n.is_finite() => err(at, "number must be finite"),
        Value::Text(s) => check_len(at, s, MAX_VALUE_STRING_LEN),
        _ => Ok(()),
    }
}

/// Validates only the URL's shape for storage. Opening re-validates (see `urlcheck`).
fn check_url(at: &str, u: &str) -> Result<(), ValidationError> {
    if u.len() > MAX_URL_LEN {
        return err(at, "URL is too long");
    }
    if u.is_empty() {
        return Ok(()); // unset; opening an empty URL is a runtime no-op
    }
    if crate::urlcheck::parse_web_url(u).is_none() {
        return err(at, "only http and https links are allowed");
    }
    Ok(())
}

fn check_actions(at: &str, actions: &[Action], depth: usize) -> Result<(), ValidationError> {
    if depth > MAX_ACTION_DEPTH {
        return err(at, "actions are nested too deeply");
    }
    if actions.len() > MAX_ACTIONS_PER_LIST {
        return err(at, "too many actions");
    }
    for (i, a) in actions.iter().enumerate() {
        let at = format!("{at}[{i}]");
        match a {
            Action::GoToCard { target, .. } => {
                if !matches!(target.as_str(), "next" | "prev" | "back") {
                    check_id(&at, target)?;
                }
            }
            Action::ShowHide { element_id, .. } => check_id(&at, element_id)?,
            Action::SetValue {
                target_kind,
                target,
                expr,
            } => {
                match target_kind {
                    TargetKind::Variable => {
                        if !is_valid_var_name(target) {
                            return err(&at, "invalid variable name");
                        }
                    }
                    TargetKind::Element => check_id(&at, target)?,
                }
                check_expr(&at, expr)?;
            }
            Action::OpenUrl { url } => check_url(&at, url)?,
            Action::Media { element_id, .. } => check_id(&at, element_id)?,
            Action::RunIf {
                expr,
                then,
                otherwise,
            } => {
                check_expr(&at, expr)?;
                check_actions(&format!("{at}.then"), then, depth + 1)?;
                if let Some(o) = otherwise {
                    check_actions(&format!("{at}.else"), o, depth + 1)?;
                }
            }
        }
    }
    Ok(())
}

fn check_expr(at: &str, e: &str) -> Result<(), ValidationError> {
    if e.chars().count() > MAX_EXPR_LEN {
        return err(at, "expression is too long");
    }
    Ok(())
}

fn check_element(at: &str, el: &Element) -> Result<(), ValidationError> {
    check_id(at, &el.id)?;
    check_range(at, el.x, COORD_MIN, COORD_MAX)?;
    check_range(at, el.y, COORD_MIN, COORD_MAX)?;
    check_range(at, el.w, SIZE_MIN, SIZE_MAX)?;
    check_range(at, el.h, SIZE_MIN, SIZE_MAX)?;
    if el.z < 0 || el.z > Z_MAX {
        return err(at, "z-order out of range");
    }
    match &el.kind {
        ElementKind::Text(p) => {
            check_len(at, &p.text, MAX_TEXT_LEN)?;
            check_style(at, &p.style)?;
        }
        ElementKind::Button(p) => {
            check_len(at, &p.label, MAX_NAME_LEN)?;
            check_style(at, &p.style)?;
        }
        ElementKind::Image(p) => {
            if let Some(a) = &p.asset_id {
                check_id(at, a)?;
            }
            check_len(at, &p.alt, MAX_ALT_LEN)?;
        }
        ElementKind::Field(p) => {
            check_len(at, &p.placeholder, MAX_NAME_LEN)?;
            check_len(at, &p.value, MAX_TEXT_LEN)?;
            check_opt_var(at, &p.variable)?;
            check_style(at, &p.style)?;
        }
        ElementKind::List(p) => {
            if p.items.len() > MAX_LIST_ITEMS {
                return err(at, "too many list items");
            }
            for item in &p.items {
                check_len(at, item, MAX_LIST_ITEM_LEN)?;
            }
            check_opt_var(at, &p.variable)?;
            check_style(at, &p.style)?;
        }
        ElementKind::Hotspot(p) => check_len(at, &p.label, MAX_NAME_LEN)?,
        ElementKind::Video(p) | ElementKind::Audio(p) => {
            if let Some(m) = &p.media_id {
                check_id(at, m)?;
            }
        }
    }
    if let Some(a) = &el.events.on_click {
        check_actions(&format!("{at}.onClick"), a, 1)?;
    }
    if let Some(a) = &el.events.on_change {
        check_actions(&format!("{at}.onChange"), a, 1)?;
    }
    Ok(())
}

pub fn validate_asset(at: &str, a: &Asset) -> Result<(), ValidationError> {
    if !IMAGE_MIMES.contains(&a.mime.as_str()) {
        return err(at, "unsupported image type");
    }
    // Reject before decoding if the encoded form is already too large.
    if a.bytes_base64.len() > MAX_ASSET_BYTES.div_ceil(3) * 4 + 4 {
        return err(at, "image is larger than 5 MB");
    }
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(a.bytes_base64.as_bytes())
        .or_else(|_| err(at, "image data is corrupt"))?;
    if bytes.len() > MAX_ASSET_BYTES {
        return err(at, "image is larger than 5 MB");
    }
    match imagecheck::sniff(&bytes) {
        Some(info) if info.mime == a.mime => {
            if info.width == 0
                || info.height == 0
                || info.width > imagecheck::MAX_DIMENSION
                || info.height > imagecheck::MAX_DIMENSION
                || u64::from(info.width) * u64::from(info.height) > imagecheck::MAX_PIXELS
            {
                return err(at, "image dimensions are too large");
            }
            Ok(())
        }
        Some(_) => err(at, "image type does not match its contents"),
        None => err(at, "image data is not a supported image"),
    }
}

/// Full structural validation of an untrusted stack.
pub fn validate_stack(s: &Stack) -> Result<(), ValidationError> {
    if !(OLDEST_SCHEMA_VERSION..=SCHEMA_VERSION).contains(&s.schema_version) {
        return err("stack", "unsupported file version");
    }
    check_id("stack.id", &s.id)?;
    check_name("stack.name", &s.name)?;
    if s.created_at.len() > MAX_TIMESTAMP_LEN || s.updated_at.len() > MAX_TIMESTAMP_LEN {
        return err("stack", "invalid timestamp");
    }
    if s.cards.is_empty() {
        return err("stack.cards", "a garden needs at least one page");
    }
    if s.cards.len() > MAX_CARDS {
        return err("stack.cards", "too many pages (max 500)");
    }
    if s.variables.len() > MAX_VARIABLES {
        return err("stack.variables", "too many variables");
    }
    for (k, v) in &s.variables {
        if !is_valid_var_name(k) {
            return err("stack.variables", "invalid variable name");
        }
        check_value("stack.variables", v)?;
    }
    if s.assets.len() > MAX_ASSETS {
        return err("stack.assets", "too many images");
    }
    for (k, a) in &s.assets {
        check_id("stack.assets", k)?;
        validate_asset("stack.assets", a)?;
    }
    if s.media.len() > media::MAX_MEDIA_FILES {
        return err("stack.media", "too many media files (max 64)");
    }
    let mut media_total: u64 = 0;
    for (k, m) in &s.media {
        check_id("stack.media", k)?;
        if media::kind_of_mime(&m.mime) != Some(m.kind) {
            return err("stack.media", "unsupported media type");
        }
        if m.size > media::MAX_MEDIA_BYTES {
            return err("stack.media", "media file is larger than 512 MB");
        }
        media_total = media_total.saturating_add(m.size);
        check_name("stack.media", &m.name)?;
        check_len("stack.media", &m.name, media::MAX_MEDIA_NAME)?;
    }
    if media_total > media::MAX_PACKAGE_BYTES {
        return err("stack.media", "media add up to more than 2 GB");
    }
    let mut card_ids = std::collections::BTreeSet::new();
    for (ci, card) in s.cards.iter().enumerate() {
        let at = format!("cards[{ci}]");
        check_id(&at, &card.id)?;
        if !card_ids.insert(card.id.as_str()) {
            return err(&at, "duplicate page id");
        }
        check_name(&at, &card.name)?;
        check_color(&at, &card.background.color)?;
        if let Some(a) = &card.background.asset_id {
            check_id(&at, a)?;
        }
        if let Some(p) = &card.map_pos {
            check_range(&at, p.x, -MAP_COORD_ABS_MAX, MAP_COORD_ABS_MAX)?;
            check_range(&at, p.y, -MAP_COORD_ABS_MAX, MAP_COORD_ABS_MAX)?;
        }
        if card.elements.len() > MAX_ELEMENTS_PER_CARD {
            return err(&at, "too many elements on page (max 200)");
        }
        let mut el_ids = std::collections::BTreeSet::new();
        for (ei, el) in card.elements.iter().enumerate() {
            let at = format!("{at}.elements[{ei}]");
            check_element(&at, el)?;
            if !el_ids.insert(el.id.as_str()) {
                return err(&at, "duplicate element id");
            }
        }
        if let Some(a) = &card.on_open {
            check_actions(&format!("{at}.onOpen"), a, 1)?;
        }
    }
    Ok(())
}

/// Parse and validate untrusted stack JSON.
pub fn parse_stack(bytes: &[u8]) -> Result<Stack, ValidationError> {
    if bytes.len() as u64 > MAX_STACK_FILE_BYTES {
        return Err(ValidationError("file is larger than 50 MB".into()));
    }
    let stack: Stack = serde_json::from_slice(bytes).map_err(|e| {
        // serde_json messages describe the JSON problem (never paths); keep them
        // short and strip anything that is not plain printable ASCII.
        let msg: String = e
            .to_string()
            .chars()
            .filter(|c| c.is_ascii_graphic() || *c == ' ')
            .take(160)
            .collect();
        ValidationError(format!("not a valid ThreadGardenX file ({msg})"))
    })?;
    validate_stack(&stack)?;
    Ok(stack)
}

// ---------------------------------------------------------------------------
// Element (de)serialization with strict field checking.
// ---------------------------------------------------------------------------

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct RawElement {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    z: i64,
    visible: bool,
    props: serde_json::Value,
    events: Events,
}

impl<'de> Deserialize<'de> for Element {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        use serde::de::Error;
        let raw = RawElement::deserialize(d)?;
        let props = raw.props;
        let kind = match raw.kind.as_str() {
            "text" => ElementKind::Text(serde_json::from_value(props).map_err(D::Error::custom)?),
            "button" => {
                ElementKind::Button(serde_json::from_value(props).map_err(D::Error::custom)?)
            }
            "image" => ElementKind::Image(serde_json::from_value(props).map_err(D::Error::custom)?),
            "field" => ElementKind::Field(serde_json::from_value(props).map_err(D::Error::custom)?),
            "list" => ElementKind::List(serde_json::from_value(props).map_err(D::Error::custom)?),
            "hotspot" => {
                ElementKind::Hotspot(serde_json::from_value(props).map_err(D::Error::custom)?)
            }
            "video" => ElementKind::Video(serde_json::from_value(props).map_err(D::Error::custom)?),
            "audio" => ElementKind::Audio(serde_json::from_value(props).map_err(D::Error::custom)?),
            _ => return Err(D::Error::custom("unknown element type")),
        };
        Ok(Element {
            id: raw.id,
            kind,
            x: raw.x,
            y: raw.y,
            w: raw.w,
            h: raw.h,
            z: raw.z,
            visible: raw.visible,
            events: raw.events,
        })
    }
}

impl Serialize for Element {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        use serde::ser::Error;
        let (kind, props) = match &self.kind {
            ElementKind::Text(p) => ("text", serde_json::to_value(p)),
            ElementKind::Button(p) => ("button", serde_json::to_value(p)),
            ElementKind::Image(p) => ("image", serde_json::to_value(p)),
            ElementKind::Field(p) => ("field", serde_json::to_value(p)),
            ElementKind::List(p) => ("list", serde_json::to_value(p)),
            ElementKind::Hotspot(p) => ("hotspot", serde_json::to_value(p)),
            ElementKind::Video(p) => ("video", serde_json::to_value(p)),
            ElementKind::Audio(p) => ("audio", serde_json::to_value(p)),
        };
        RawElement {
            id: self.id.clone(),
            kind: kind.to_string(),
            x: self.x,
            y: self.y,
            w: self.w,
            h: self.h,
            z: self.z,
            visible: self.visible,
            props: props.map_err(S::Error::custom)?,
            events: self.events.clone(),
        }
        .serialize(s)
    }
}

/// A fresh one-card stack.
pub fn new_stack(id: String, now: String) -> Stack {
    Stack {
        schema_version: SCHEMA_VERSION,
        id,
        name: "Untitled Garden".into(),
        created_at: now.clone(),
        updated_at: now,
        cards: vec![Card {
            id: "card-1".into(),
            name: "Page 1".into(),
            background: Background::default(),
            elements: vec![],
            on_open: None,
            map_pos: None,
        }],
        variables: BTreeMap::new(),
        assets: BTreeMap::new(),
        media: BTreeMap::new(),
    }
}
