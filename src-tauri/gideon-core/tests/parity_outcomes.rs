//! Parity of the outcomes appender with the frozen TS output (tests/fixtures/parity/outcomes/append.json, made by tests/parity/gen-outcomes-append.ts).
use gideon_core::outcomes::{FileIo, append_row, build_row, line_hash};
use serde_json::Value;
use std::cell::Cell;
use std::collections::BTreeSet;

fn fixture() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/outcomes/append.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("run `npm run parity:gen:task` first")).unwrap()
}
fn s(v: &Value) -> &str { v.as_str().unwrap() }

#[test]
fn build_row_matches_ts() {
    let f = fixture();
    let (now, mut ok, mut err) = (s(&f["now"]), 0, 0);
    for c in f["rows"].as_array().unwrap() {
        let got = build_row(&c["input"], now, c["prev"].as_str());
        let want = &c["out"];
        match (&got, want["ok"].as_bool().unwrap()) {
            (Ok(line), true) => { assert_eq!(line, s(&want["line"]), "{} prev {}", c["name"], c["prev"]); ok += 1; }
            (Err(e), false) => { assert_eq!(e, s(&want["error"]), "{}", c["name"]); err += 1; }
            _ => panic!("{}: got {got:?}, TS gave {want}", c["name"]),
        }
    }
    assert!(ok > 60 && err > 60, "{ok} ok, {err} errors");
}

#[test]
fn line_hash_matches_ts() {
    for c in fixture()["hashes"].as_array().unwrap() { assert_eq!(line_hash(s(&c["in"])), s(&c["out"]), "{}", c["in"]); }
}

struct Fake<'a> { files: Vec<(String, String)>, writes: Vec<String>, read_err: Option<String>, fail: Vec<String>, _p: std::marker::PhantomData<&'a ()> }
impl FileIo for Fake<'_> {
    fn read(&mut self, path: &str) -> Result<String, String> {
        if let Some(e) = &self.read_err { return Err(e.clone()); }
        self.files.iter().find(|(k, _)| k == path).map(|x| x.1.clone()).ok_or_else(|| "No such file or directory (os error 2)".into())
    }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> {
        if self.fail.iter().any(|f| path.ends_with(f.as_str())) { return Err("disk full".into()); }
        self.writes.push(path.into());
        match self.files.iter_mut().find(|(k, _)| k == path) { Some(e) => e.1 = text.into(), None => self.files.push((path.into(), text.into())) }
        Ok(())
    }
}

#[test]
fn append_matches_ts() {
    let f = fixture();
    let (now0, clock) = (s(&f["now"]).to_string(), f["clock"].as_array().unwrap());
    for c in f["appends"].as_array().unwrap() {
        let name = s(&c["name"]);
        let mut io = Fake {
            files: c["files"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), s(v).to_string())).collect(), writes: vec![],
            read_err: c["readErr"].as_str().map(String::from), fail: c["failWrite"].as_array().unwrap().iter().map(|x| s(x).to_string()).collect(), _p: Default::default(),
        };
        let (calls, fixed) = (Cell::new(0usize), c["fixedClock"].as_bool().unwrap());
        let now = || { calls.set(calls.get() + 1); if fixed { now0.clone() } else { s(&clock[(calls.get() - 1) % clock.len()]).to_string() } };
        let (mut used, mut warns) = (BTreeSet::new(), vec![]);
        for row in c["rows"].as_array().unwrap() {
            if let Err(e) = append_row(&mut io, &mut used, "R", row, &now, c["maxBytes"].as_u64().unwrap() as usize) {
                warns.push(if e.starts_with("outcome row rejected") { "rejected" } else { "failed" });
            }
        }
        assert_eq!(warns, c["warns"].as_array().unwrap().iter().map(|x| s(x)).collect::<Vec<_>>(), "warnings: {name}");
        assert_eq!(calls.get() as u64, c["clockCalls"].as_u64().unwrap(), "clock reads: {name}");
        assert_eq!(io.writes, c["writes"].as_array().unwrap().iter().map(|x| s(x).to_string()).collect::<Vec<_>>(), "write order: {name}");
        let want = c["out"].as_object().unwrap();
        assert_eq!(io.files.len(), want.len(), "files: {name}: {:?}", io.files.iter().map(|x| &x.0).collect::<Vec<_>>());
        for (k, v) in want { assert_eq!(io.files.iter().find(|(p, _)| p == k).map(|x| x.1.as_str()), Some(s(v)), "{name}: {k}"); }
    }
}
