use gideon_core::memory::*;
use gideon_core::outcomes::redact;
use serde_json::{Value, json, to_value};

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/memory/core.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("frozen fixture missing: restore tests/fixtures/parity from git (its generator was removed with the TS)")).unwrap()
}
fn cases(f: &Value, k: &str) -> Vec<Value> {
    let a = f[k].as_array().unwrap().clone();
    assert!(!a.is_empty(), "{k} has no cases");
    a
}
fn mem(v: &Value) -> Memory { serde_json::from_value(v.clone()).unwrap() }
fn mems(v: &Value) -> Vec<Memory> { v.as_array().unwrap().iter().map(mem).collect() }
fn s(v: &Value) -> &str { v.as_str().unwrap() }
fn strs(v: &Value) -> Vec<String> { v.as_array().unwrap().iter().map(|x| s(x).to_string()).collect() }
fn short(x: &str) -> String { x.chars().take(80).collect() }

#[test]
fn redact_matches_ts() {
    for c in cases(&fixture(), "redact") { assert_eq!(redact(s(&c["in"])), s(&c["out"]), "redact {}", short(s(&c["in"]))); }
}
#[test]
fn redact_more_matches_ts() {
    for c in cases(&fixture(), "redactMore") { assert_eq!(redact_more(s(&c["in"])), s(&c["out"]), "redactMore {}", short(s(&c["in"]))); }
}
#[test]
fn has_secret_matches_ts() {
    for c in cases(&fixture(), "hasSecret") { assert_eq!(has_secret(s(&c["in"])), c["out"].as_bool().unwrap(), "hasSecret {}", short(s(&c["in"]))); }
}
#[test]
fn md_safe_matches_ts() {
    for c in cases(&fixture(), "mdSafe") { assert_eq!(md_safe(s(&c["in"])), s(&c["out"]), "mdSafe {}", c["in"]); }
}
#[test]
fn validate_matches_ts() {
    for c in cases(&fixture(), "validate") {
        let input = if c["in"] == json!("__undefined__") { Value::Null } else { c["in"].clone() };
        match validate_proposal(&input) {
            Ok(p) => { assert_eq!(c["ok"], json!(true), "accepted {input}"); assert_eq!(to_value(&p).unwrap(), c["value"], "validate {input}"); }
            Err(e) => { assert_eq!(c["ok"], json!(false), "rejected {input}: {e}"); assert_eq!(e, s(&c["error"]), "error for {input}"); }
        }
    }
}
#[test]
fn initial_status_and_strength_match_ts() {
    let f = fixture();
    for c in cases(&f, "initialStatus") {
        let p: Proposal = serde_json::from_value(c["p"].clone()).unwrap();
        assert_eq!(initial_status(&p), s(&c["out"]), "{}", c["p"]);
    }
    for c in cases(&f, "strength") { assert_eq!(strength(s(&c["kind"]), c["approved"].as_bool().unwrap()) as u64, c["out"].as_u64().unwrap()); }
    for c in cases(&f, "normalize") { assert_eq!(normalize_claim(s(&c["in"])), s(&c["out"]), "normalize {}", c["in"]); }
}
#[test]
fn new_id_matches_ts() {
    for c in cases(&fixture(), "newId") {
        let r: Vec<f64> = c["rand"].as_array().unwrap().iter().map(|x| x.as_f64().unwrap()).collect();
        assert_eq!(new_memory_id(s(&c["iso"]), &r.try_into().unwrap()), s(&c["out"]), "{c}");
    }
}
#[test]
fn event_line_matches_ts() {
    for c in cases(&fixture(), "eventLine") {
        let e: MemEvent = serde_json::from_value(c["in"].clone()).unwrap();
        assert_eq!(to_value(event_line(e)).unwrap(), c["out"], "{}", c["in"]);
    }
}
#[test]
fn decide_matches_ts() {
    for c in cases(&fixture(), "decide") {
        let p: Proposal = serde_json::from_value(c["p"].clone()).unwrap();
        let id = s(&c["id"]).to_string();
        let got = decide(&p, &mems(&c["existing"]), s(&c["now"]), || id, s(&c["prev"]), s(&c["by"]));
        assert_eq!(to_value(&got).unwrap(), c["out"], "decide {}", c["p"]);
    }
}
#[test]
fn retract_resolve_approve_match_ts() {
    let f = fixture();
    for c in cases(&f, "retract") {
        let got = retract(&mem(&c["m"]), s(&c["by"]), s(&c["now"]), s(&c["prev"]), c["note"].as_str());
        assert_eq!(to_value(&got).unwrap(), c["out"], "retract {}", c["note"]);
    }
    for c in cases(&f, "resolve") {
        let got = resolve_conflict(&mem(&c["winner"]), &mems(&c["losers"]), s(&c["by"]), s(&c["now"]), s(&c["prev"]));
        assert_eq!(to_value(&got).unwrap(), c["out"], "resolve {}", c["winner"]["id"]);
    }
    for c in cases(&f, "approve") {
        let got = approve(&mem(&c["m"]), s(&c["by"]), s(&c["now"]), s(&c["prev"]));
        assert_eq!(to_value(&got).unwrap(), c["out"], "approve {}", c["m"]["id"]);
    }
}
#[test]
fn keep_both_and_undo_match_ts() {
    let f = fixture();
    for c in cases(&f, "keepBoth") {
        let dead = strs(&c["dead"]);
        let got = keep_both(&mems(&c["group"]), s(&c["by"]), s(&c["now"]), s(&c["prev"]), |id| !dead.iter().any(|d| d == id));
        assert_eq!(to_value(&got).unwrap(), c["out"], "keepBoth {}", c["group"]);
    }
    for c in cases(&f, "undo") {
        let dead = strs(&c["dead"]);
        let got = undo_supersede(&mem(&c["newer"]), &mems(&c["olds"]), s(&c["by"]), s(&c["now"]), s(&c["prev"]), |id| !dead.iter().any(|d| d == id));
        assert_eq!(to_value(&got).unwrap(), c["out"], "undo {}", c["olds"]);
    }
}
#[test]
fn serialize_parse_note_path_match_ts() {
    let f = fixture();
    for c in cases(&f, "serialize") { assert_eq!(serialize(&mem(&c["m"])), s(&c["out"]), "serialize {}", c["m"]["id"]); }
    for c in cases(&f, "parse") {
        let got = parse(s(&c["in"]));
        assert_eq!(got.as_ref().map_or(Value::Null, |m| to_value(m).unwrap()), c["out"], "parse {}", short(s(&c["in"])));
        if let Some(m) = got { assert_eq!(serialize(&m), s(&c["reser"]), "reserialize {}", short(s(&c["in"]))); }
    }
    for c in cases(&f, "notePath") { assert_eq!(note_path(&mem(&c["m"])), s(&c["out"]), "notePath {}", c["m"]); }
}
