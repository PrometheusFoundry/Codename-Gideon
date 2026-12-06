use gideon_core::memory::{hash_of, js_stringify, verify_chain};
use serde_json::Value;

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/memory/chain.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("run `npm run parity:gen` first")).unwrap()
}

#[test]
fn hash_matches_ts() {
    let f = fixture();
    let cases = f["hash"].as_array().unwrap();
    assert!(!cases.is_empty());
    for c in cases {
        assert_eq!(hash_of(c["in"].as_str().unwrap()), c["out"].as_str().unwrap(), "hash of {}", c["in"]);
    }
}

#[test]
fn stringify_matches_ts() {
    let f = fixture();
    let cases = f["stringify"].as_array().unwrap();
    assert!(!cases.is_empty());
    for c in cases {
        let parsed = serde_json::from_str::<Value>(c["in"].as_str().unwrap());
        if c["rustFails"].as_bool() == Some(true) {
            assert!(parsed.is_err(), "known divergence must fail closed: {}", c["in"]);
            continue;
        }
        let v = parsed.unwrap();
        assert_eq!(js_stringify(&v), c["out"].as_str().unwrap(), "stringify of {}", c["in"]);
    }
}

#[test]
fn verify_matches_ts() {
    let f = fixture();
    let cases = f["verify"].as_array().unwrap();
    assert!(!cases.is_empty());
    for c in cases {
        let lines: Vec<&str> = c["lines"].as_array().unwrap().iter().map(|l| l.as_str().unwrap()).collect();
        let want = (c["ok"].as_bool().unwrap(), c["badAt"].as_u64().map(|n| n as usize));
        assert_eq!(verify_chain(&lines), want, "verify {lines:?}");
    }
}
