mod common;
use common::*;
use gideon_core::learning::*;
use gideon_core::learningio::{guard_path, sanitize_state};
use gideon_core::memory::Memory;
use serde_json::{Value, json};

fn de<T: serde::de::DeserializeOwned>(v: &Value) -> T { serde_json::from_value(v.clone()).unwrap() }
fn arr(v: &Value) -> &Vec<Value> { v.as_array().unwrap() }
fn pure() -> Value { fixture("learning/pure.json") }
fn tv<T: serde::Serialize>(v: T) -> Value { norm(&serde_json::to_value(v).unwrap()) }
fn res(r: Result<impl serde::Serialize, String>) -> Value { match r { Ok(v) => json!({ "ok": true, "value": tv(v) }), Err(e) => json!({ "ok": false, "error": e }) } }

#[test]
fn learning_scenarios_match_ts() { assert!(run_scenarios("learning/scenarios.json") > 150); }

#[test]
fn detect_and_clean_match_ts() {
    let f = pure();
    for c in arr(&f["detect"]) {
        let got = detect_correction(s(&c["in"])).map_or(Value::Null, |r| json!({ "rule": r.rule, "confidence": r.confidence }));
        assert_eq!(got, c["out"], "detect {}", c["in"]);
    }
    for c in arr(&f["cleaned"]) { assert_eq!(clean(s(&c["in"])), s(&c["out"]), "clean {}", c["in"]); }
}

#[test]
fn failure_signals_match_ts() {
    let f = pure();
    for c in arr(&f["failCases"]) {
        let mut next = counter("sig-f");
        let got = failure_signals(arr(&c["rows"]), &mut next);
        assert_eq!(tv(got), norm(&c["out"]), "failure {}", c["rows"]);
    }
    for c in arr(&f["failDefault"]) {
        let mut next = counter("sig-f");
        assert_eq!(tv(failure_signals(arr(&c["rows"]), &mut next)), norm(&c["out"]));
    }
}

#[test]
fn polarity_and_conflicts_match_ts() {
    let f = pure();
    for c in arr(&f["polCases"]) { let (sign, subject) = polarity(s(&c["in"])); assert_eq!(json!({ "sign": sign, "subject": subject }), c["out"], "polarity {}", c["in"]); }
    for c in arr(&f["conflictCases"]) {
        let approved: Vec<Memory> = de(&c["approved"]);
        let got = conflicts_with(s(&c["rule"]), &approved).map_or(Value::Null, |m| json!(m.id));
        assert_eq!(got, c["out"], "conflicts {} {}", c["rule"], c["approved"]);
    }
}

#[test]
fn learning_pass_matches_ts() {
    for (i, c) in arr(&pure()["passCases"]).iter().enumerate() {
        let state: LearningState = de(&c["state"]);
        let sigs: Vec<Signal> = de(&c["signals"]);
        let approved: Vec<Memory> = de(&c["approved"]);
        let r = if c["customIds"].as_bool().unwrap() {
            let mut k = 0;
            let mut next = move || { k += 1; format!("id-{k}") };
            learning_pass(&state, &sigs, &approved, s(&c["now"]), Some(&mut next))
        } else { learning_pass(&state, &sigs, &approved, s(&c["now"]), None) };
        assert_eq!(tv(r), norm(&c["out"]), "pass {i}");
    }
}

#[test]
fn ops_and_qualifies_match_ts() {
    let f = pure();
    for c in arr(&f["ops"]) {
        let st: LearningState = de(&c["state"]);
        let a: Vec<&str> = arr(&c["args"]).iter().map(s).collect();
        let got = match s(&c["op"]) {
            "recordApplied" => record_applied(&st, a[0]),
            "recordViolation" => record_violation(&st, a[0], a[1], a[2], a[3]),
            "setStatus" => set_status(&st, a[0], a[1]),
            o => panic!("op {o}"),
        };
        assert_eq!(tv(got), norm(&c["out"]), "op {} {}", c["op"], c["args"]);
    }
    for c in arr(&f["qual"]) { let ev: Vec<Evidence> = de(&c["ev"]); assert_eq!(json!(qualifies(&ev)), c["out"]); }
}

#[test]
fn render_and_to_memory_match_ts() {
    let f = pure();
    for c in arr(&f["renderCases"]) { let p: LProposal = de(&c["p"]); assert_eq!(res(render_proposal(&p)), c["out"], "render {}", c["p"]); }
    for c in arr(&f["ptmCases"]) { let p: LProposal = de(&c["p"]); assert_eq!(res(proposal_to_memory(&p, s(&c["by"]))), norm(&c["out"]), "toMemory {} {}", c["p"], c["by"]); }
}

#[test]
fn sanitize_and_guard_match_ts() {
    let f = pure();
    for c in arr(&f["sanitizeCases"]) { assert_eq!(tv(sanitize_state(&c["raw"])), norm(&c["out"]), "sanitize {}", c["raw"]); }
    for c in arr(&f["guardCases"]) {
        let got = match guard_path(s(&c["vault"]), s(&c["path"])) { Ok(p) => json!({ "ok": p }), Err(e) => json!({ "error": e }) };
        assert_eq!(got, c["out"], "guard {} {}", c["vault"], c["path"]);
    }
}
