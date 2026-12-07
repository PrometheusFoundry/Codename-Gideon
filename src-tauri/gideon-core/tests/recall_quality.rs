//! The recall quality gate (was tests/recall.test.ts "fixture queries: hit@5 >= 8 of 10"): over the 41-note fixture vault, at least 8 of 10 queries
//! must find an expected note in the top 5. The parity tests only prove Rust equals the old TS output; this one proves retrieval is any good.
use gideon_core::memory::{Memory, parse};
use gideon_core::recall::{RecallQuery, recall};
use serde_json::Value;
use std::path::Path;

fn walk(d: &Path, out: &mut Vec<Memory>) {
    for e in std::fs::read_dir(d).unwrap().flatten() {
        let p = e.path();
        if p.is_dir() { walk(&p, out); } else if p.extension().is_some_and(|x| x == "md") { out.extend(parse(&std::fs::read_to_string(&p).unwrap())); }
    }
}

#[test]
fn fixture_queries_hit_at_5_is_at_least_8_of_10() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/recall-vault");
    let mut notes = vec![];
    walk(&root, &mut notes);
    assert!(notes.len() >= 40, "{} notes", notes.len());
    let queries: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(root.join("queries.json")).unwrap()).unwrap();
    assert_eq!(queries.len(), 10);
    let mut hits = 0;
    for q in &queries {
        let r = recall(&notes, &RecallQuery { task: q["task"].as_str().unwrap().into(), project: q["project"].as_str().unwrap().into(), now: "2026-11-22T00:00:00.000Z".into() }, &Default::default());
        let top: Vec<&str> = r.items.iter().take(5).map(|i| i.m.id.as_str()).collect();
        if q["expect"].as_array().unwrap().iter().any(|e| top.contains(&e.as_str().unwrap())) { hits += 1; } else { println!("MISS {} expected {} got {top:?}", q["task"], q["expect"]); }
    }
    println!("hit@5 = {hits}/10");
    assert!(hits >= 8, "hit@5 {hits}/10");
}
