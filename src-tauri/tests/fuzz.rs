//! Property-based fuzzing of the untrusted stack parser: it must never panic,
//! must reject garbage, and must stay fast on adversarial input.

use proptest::prelude::*;
use threadgardenx_lib::model::parse_stack;
use threadgardenx_lib::{imagecheck, urlcheck};

const FULL: &str = include_str!("../../fixtures/valid/full.threadgardenx");

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2000))]

    #[test]
    fn random_bytes_never_panic(bytes in proptest::collection::vec(any::<u8>(), 0..4096)) {
        let _ = parse_stack(&bytes);
        let _ = imagecheck::sniff(&bytes);
    }

    #[test]
    fn mutated_valid_file_never_panics(pos in 0usize..FULL.len(), len in 0usize..64, ins in "\\PC{0,32}") {
        let mut s = FULL.to_string();
        let start = (0..=pos).rev().find(|i| s.is_char_boundary(*i)).unwrap_or(0);
        let end = (start + len..=s.len()).find(|i| s.is_char_boundary(*i)).unwrap_or(s.len());
        s.replace_range(start..end, &ins);
        if let Ok(stack) = parse_stack(s.as_bytes()) {
            // Anything accepted must re-serialize and re-validate.
            let out = serde_json::to_vec(&stack).unwrap();
            prop_assert!(parse_stack(&out).is_ok());
        }
    }

    #[test]
    fn urls_never_panic(u in "\\PC{0,200}") {
        if let Some(url) = urlcheck::parse_web_url(&u) {
            prop_assert!(matches!(url.scheme(), "http" | "https"));
        }
    }

    #[test]
    fn hostile_keys_rejected(key in prop_oneof!["__proto__", "constructor", "prototype"]) {
        let s = FULL.replacen("\"count\": 0", &format!("\"{key}\": 0"), 1);
        prop_assert!(parse_stack(s.as_bytes()).is_err());
    }
}

#[test]
fn deep_nesting_is_rejected_quickly() {
    for depth in [100, 1_000, 100_000] {
        let s = format!("{{\"cards\":{}{}}}", "[".repeat(depth), "]".repeat(depth));
        let t = std::time::Instant::now();
        assert!(parse_stack(s.as_bytes()).is_err());
        assert!(t.elapsed().as_secs() < 2);
    }
}

#[test]
fn huge_strings_are_rejected() {
    let s = FULL.replacen(
        "\"Every Feature\"",
        &format!("\"{}\"", "x".repeat(1_000_000)),
        1,
    );
    assert!(parse_stack(s.as_bytes()).is_err());
}
