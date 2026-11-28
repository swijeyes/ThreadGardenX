//! Shared fixture suite: every file in fixtures/valid must parse and
//! round-trip losslessly; every file in fixtures/invalid must be rejected
//! with a safe message. The TS suite (src/shared/fixtures.test.ts) checks the
//! same files.

use std::fs;
use std::path::PathBuf;

use threadgardenx_lib::model::{parse_stack, Stack};

fn dir(kind: &str) -> PathBuf {
    if kind == "samples" {
        return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../samples");
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../fixtures")
        .join(kind)
}

fn files(kind: &str) -> Vec<PathBuf> {
    let mut v: Vec<_> = fs::read_dir(dir(kind))
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "threadgardenx"))
        .collect();
    v.sort();
    assert!(!v.is_empty());
    v
}

#[test]
fn valid_fixtures_parse_and_round_trip() {
    for p in files("valid") {
        let bytes = fs::read(&p).unwrap();
        let stack = parse_stack(&bytes).unwrap_or_else(|e| panic!("{}: {e}", p.display()));
        let out = serde_json::to_vec(&stack).unwrap();
        let again: Stack = parse_stack(&out).unwrap();
        assert_eq!(stack, again, "{}", p.display());
        // Lossless against the original JSON (as values).
        let orig: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        let back: serde_json::Value = serde_json::from_slice(&out).unwrap();
        assert_eq!(normalize(to_v2(orig)), normalize(back), "{}", p.display());
    }
}

/// Version-1 keys as version 2 writes them (`cards` -> `pages`, `goToCard` -> `goToPage`).
/// The schemaVersion is left alone: serde round-trips it as read.
fn to_v2(v: serde_json::Value) -> serde_json::Value {
    use serde_json::Value as J;
    match v {
        J::Array(a) => J::Array(a.into_iter().map(to_v2).collect()),
        J::Object(o) => J::Object(
            o.into_iter()
                .map(|(k, v)| {
                    let k = if k == "cards" { "pages".to_string() } else { k };
                    let v = if v.as_str() == Some("goToCard") {
                        J::from("goToPage")
                    } else {
                        to_v2(v)
                    };
                    (k, v)
                })
                .collect(),
        ),
        x => x,
    }
}

/// Integers and floats compare equal (1 vs 1.0).
fn normalize(v: serde_json::Value) -> serde_json::Value {
    use serde_json::Value as J;
    match v {
        J::Number(n) => J::from(n.as_f64().unwrap()),
        J::Array(a) => J::Array(a.into_iter().map(normalize).collect()),
        J::Object(o) => J::Object(o.into_iter().map(|(k, v)| (k, normalize(v))).collect()),
        x => x,
    }
}

#[test]
fn invalid_fixtures_are_rejected_safely() {
    for p in files("invalid") {
        let bytes = fs::read(&p).unwrap();
        match parse_stack(&bytes) {
            Ok(_) => panic!("{} was accepted", p.display()),
            Err(e) => {
                let msg = e.to_string();
                assert!(msg.len() < 300, "{}: message too long", p.display());
                assert!(
                    !msg.contains('/') || !msg.contains("Users"),
                    "{}: leaks path",
                    p.display()
                );
            }
        }
    }
}

#[test]
fn oversized_input_rejected_before_parsing() {
    let big = vec![b' '; (50 * 1024 * 1024) + 1];
    assert!(parse_stack(&big).unwrap_err().to_string().contains("50 MB"));
}

#[test]
fn samples_are_valid() {
    let files = files("samples");
    assert_eq!(files.len(), 3);
    for p in files {
        parse_stack(&fs::read(&p).unwrap()).unwrap_or_else(|e| panic!("{}: {e}", p.display()));
    }
}

#[test]
fn version_1_files_are_written_as_version_2() {
    let v1 = fs::read(dir("valid").join("full.threadgardenx")).unwrap();
    let stack = parse_stack(&v1).unwrap();
    let out = threadgardenx_lib::files::serialize_stack(&stack).unwrap();
    let json: serde_json::Value = serde_json::from_slice(&out).unwrap();
    assert_eq!(json["schemaVersion"], 2);
    assert!(json.get("pages").is_some() && json.get("cards").is_none());
    let text = String::from_utf8(out).unwrap();
    assert!(text.contains("\"goToPage\"") && !text.contains("goToCard"));
    assert_eq!(parse_stack(text.as_bytes()).unwrap().cards, stack.cards);
}
