use gideon_core::jsutil::date_parse;
use gideon_core::memory::Memory;
use gideon_core::recall::*;
use serde_json::Value;

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/recall/recall.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("frozen fixture missing: restore tests/fixtures/parity from git (its generator was removed with the TS)")).unwrap()
}
fn mems(v: &Value) -> Vec<Memory> { serde_json::from_value(v.clone()).unwrap() }
fn s(v: &Value) -> &str { v.as_str().unwrap() }

#[test]
fn recall_matches_ts() {
    let f = fixture();
    let mut n = 0;
    for g in f["groups"].as_array().unwrap() {
        let notes = mems(&g["notes"]);
        for c in g["cases"].as_array().unwrap() {
            let q = RecallQuery { task: s(&c["q"]["task"]).into(), project: s(&c["q"]["project"]).into(), now: s(&c["q"]["now"]).into() };
            let o = Opts { max_items: c["opts"]["maxItems"].as_i64(), max_tokens: c["opts"]["maxTokens"].as_i64() };
            let r = recall(&notes, &q, &o);
            let rules: Vec<&str> = r.rules.iter().map(|m| m.id.as_str()).collect();
            let want_rules: Vec<&str> = c["out"]["rules"].as_array().unwrap().iter().map(s).collect();
            assert_eq!(rules, want_rules, "rules for {}", c["q"]);
            let items: Vec<(String, f64)> = r.items.iter().map(|i| (i.m.id.clone(), i.score)).collect();
            let want: Vec<(String, f64)> = c["out"]["items"].as_array().unwrap().iter().map(|i| (s(&i["id"]).into(), i["score"].as_f64().unwrap())).collect();
            assert_eq!(items, want, "items for {} {}", c["q"], c["opts"]);
            assert_eq!(pack_text(&r), s(&c["out"]["pack"]), "pack for {}", c["q"]);
            n += 1;
        }
    }
    assert!(n > 60);
}
#[test]
fn pack_text_matches_ts() {
    for c in fixture()["pack"].as_array().unwrap() {
        let r = Recalled {
            rules: mems(&c["in"]["rules"]),
            items: c["in"]["items"].as_array().unwrap().iter().map(|i| Item { m: serde_json::from_value(i["m"].clone()).unwrap(), score: i["score"].as_f64().unwrap() }).collect(),
        };
        assert_eq!(pack_text(&r), s(&c["out"]));
    }
}
#[test]
fn estimate_tokens_and_date_parse_match_ts() {
    let f = fixture();
    for c in f["tokens"].as_array().unwrap() { assert_eq!(estimate_tokens(s(&c["in"])), c["out"].as_i64().unwrap(), "{}", c["in"]); }
    for c in f["dates"].as_array().unwrap() {
        let got = date_parse(s(&c["in"]));
        match c["out"].as_f64() { Some(w) => assert_eq!(got, w, "{}", c["in"]), None => assert!(got.is_nan(), "{} gave {got}", c["in"]) }
    }
}
