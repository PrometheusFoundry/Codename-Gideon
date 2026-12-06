mod common;
use common::*;
use gideon_core::memory::Memory;
use gideon_core::memorycli::*;
use gideon_core::patterns::*;
use gideon_core::jsutil::locale_compare;
use serde_json::{Value, json};

fn mems(v: &Value) -> Vec<Memory> { serde_json::from_value(v.clone()).unwrap() }
fn strs(v: &Value) -> Vec<String> { v.as_array().unwrap().iter().map(|x| s(x).to_string()).collect() }

#[test]
fn memorycli_scenarios_match_ts() { assert!(run_scenarios("memorycli/scenarios.json") > 150); }

#[test]
fn index_and_yaml_match_ts() {
    let f = fixture("memorycli/pure.json");
    assert_eq!(MEMORY_HELP, s(&f["help"]));
    assert_eq!(MEMORY_README, s(&f["readme"]));
    for c in f["index"].as_array().unwrap() { assert_eq!(memory_index(&mems(&c["notes"])), s(&c["out"])); }
    for c in f["yaml"].as_array().unwrap() { assert_eq!(memory_yaml(&mems(&c["notes"]), &strs(&c["scopes"]), s(&c["now"])), s(&c["out"]), "yaml {} {}", c["scopes"], c["now"]); }
}
#[test]
fn ste_advice_matches_ts() {
    for c in fixture("memorycli/pure.json")["ste"].as_array().unwrap() { assert_eq!(json!(ste_advice(s(&c["in"]))), c["out"], "ste {}", c["in"]); }
}
#[test]
fn patterns_match_ts() {
    let f = fixture("memorycli/pure.json");
    for c in f["patterns"].as_array().unwrap() {
        let r = clean_patterns(s(&c["in"]));
        assert_eq!(json!({ "text": r.text, "kept": r.kept, "cleaned": r.cleaned, "dropped": r.dropped }), c["clean"], "clean {}", c["in"]);
        for (k, project) in [("proposals", "paddock"), ("other", "bad/name")] {
            let got: Vec<Value> = pattern_proposals(s(&c["in"]), project).into_iter().map(|(subject, claim, title)| json!({ "subject": subject, "claim": claim, "title": title })).collect();
            assert_eq!(Value::Array(got), c[k], "proposals {k} {}", c["in"]);
        }
    }
    for c in f["folders"].as_array().unwrap() {
        assert_eq!(gideon_core::memory::project_folder(s(&c["in"])), s(&c["folder"]), "folder {}", c["in"]);
        assert_eq!(vault_project_dir(s(&c["in"])), s(&c["dir"]));
    }
}
#[test]
fn locale_compare_matches_ts_for_ascii() {
    for c in fixture("memorycli/pure.json")["collate"].as_array().unwrap() {
        assert_eq!(locale_compare(s(&c["a"]), s(&c["b"])) as i64, c["out"].as_i64().unwrap(), "{:?} vs {:?}", c["a"], c["b"]);
    }
}
