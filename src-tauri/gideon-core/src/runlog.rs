//! Run log (T3 Code plan, unit T1): an append-only, SHA-256 hash-chained record of a task run's commands, events and effects.
//! A command row records intent. An event row records an accepted state change. An effect_start / effect_done pair brackets one outside action.
//! Retries are idempotent: a command or effect id that is already in the log returns Duplicate and writes nothing.
//! After a crash, `interrupted` lists effects that started and never finished. A destructive one is never retried by itself.
//! ponytail: one file, no rotation (a full log refuses the append); the caller serialises appends. Rotation like outcomes.rs if volume ever needs it.
use crate::outcomes::{line_hash, os_error_2, redact, FileIo, MAX_LOG_BYTES};
use serde_json::{Map, Value};
use std::collections::BTreeMap;

const KINDS: [&str; 4] = ["command", "event", "effect_start", "effect_done"];
const MAX_PAYLOAD: usize = 4096;
/// Event rows (mission notes) stop at three quarters of the file, so they can never crowd out the commands and effect rows PHOENIX depends on.
const EVENT_LIMIT: usize = MAX_LOG_BYTES / 4 * 3;

#[derive(Debug)]
pub enum Appended { Written { seq: u64 }, Duplicate { seq: u64, done: bool } }
pub struct NewRow<'a> { pub kind: &'a str, pub task: &'a str, pub id: &'a str, pub typ: &'a str, pub payload: Value, pub destructive: bool }
#[derive(Debug, PartialEq)]
pub struct Interrupted { pub task: String, pub id: String, pub typ: String, pub destructive: bool, pub action: &'static str }
#[derive(Debug, Default, PartialEq)]
pub struct TaskView { pub commands: u64, pub events: u64, pub last_event: Option<String>, pub open_effects: Vec<String> }

/// Printable ASCII only, secrets redacted, cut to `max` characters.
fn clean(s: &str, max: usize) -> String { redact(&s.chars().filter(|c| (' '..='~').contains(c)).collect::<String>()).chars().take(max).collect() }
fn redact_value(v: &Value) -> Value {
    match v {
        Value::String(s) => Value::String(redact(s)),
        Value::Array(a) => Value::Array(a.iter().map(redact_value).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, v)| (redact(k), redact_value(v))).collect()),
        o => o.clone(),
    }
}
/// JSON with object keys sorted at every level, so the same row always hashes the same.
fn canon(v: &Value) -> String {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            format!("{{{}}}", keys.iter().map(|k| format!("{}:{}", Value::String((*k).clone()), canon(&o[*k]))).collect::<Vec<_>>().join(","))
        }
        Value::Array(a) => format!("[{}]", a.iter().map(canon).collect::<Vec<_>>().join(",")),
        o => o.to_string(),
    }
}
fn s<'a>(r: &'a Value, k: &str) -> &'a str { r.get(k).and_then(Value::as_str).unwrap_or("") }

fn build(n: &NewRow, seq: u64, ts: &str, prev: &str) -> Result<String, String> {
    if !KINDS.contains(&n.kind) { return Err(format!("bad kind: {}", n.kind)); }
    let (task, typ, id) = (clean(n.task, 120), clean(n.typ, 120), clean(n.id, 120));
    if task.is_empty() || typ.is_empty() { return Err("task and type required".into()); }
    if n.kind != "event" && id.is_empty() { return Err("id required".into()); }
    if n.destructive && n.kind != "effect_start" { return Err("destructive only on effect_start".into()); }
    let payload = redact_value(&n.payload);
    if canon(&payload).len() > MAX_PAYLOAD { return Err("payload too large".into()); }
    let mut row = Map::new();
    for (k, v) in [("v", Value::from(1)), ("seq", seq.into()), ("ts", ts.into()), ("kind", n.kind.into()), ("task", task.into()), ("id", id.into()), ("type", typ.into()), ("payload", payload), ("destructive", n.destructive.into()), ("prev", prev.into())] { row.insert(k.into(), v); }
    let hash = line_hash(&canon(&Value::Object(row.clone())));
    row.insert("hash".into(), hash.into());
    Ok(canon(&Value::Object(row)))
}

pub fn parse(text: &str) -> Result<Vec<Value>, String> {
    text.split('\n').enumerate().filter(|(_, l)| !l.trim().is_empty())
        .map(|(i, l)| serde_json::from_str::<Value>(l).ok().filter(Value::is_object).ok_or_else(|| format!("line {} is not a JSON object", i + 1))).collect()
}

/// Checks sequence numbers, links, hashes and kinds. The chain has no secret: it detects accidental damage and naive edits, not a forger who recomputes every hash.
pub fn verify(rows: &[Value]) -> Result<(), String> {
    let mut prev = String::new();
    for (i, r) in rows.iter().enumerate() {
        if r.get("seq").and_then(Value::as_u64) != Some(i as u64) { return Err(format!("row {i}: seq out of order")); }
        if !KINDS.contains(&s(r, "kind")) { return Err(format!("row {i}: bad kind")); }
        if s(r, "prev") != prev { return Err(format!("row {i}: prev does not match the row before")); }
        let mut body = r.as_object().cloned().unwrap_or_default();
        let hash = body.remove("hash");
        if hash.as_ref().and_then(Value::as_str) != Some(&line_hash(&canon(&Value::Object(body)))) { return Err(format!("row {i}: hash mismatch (row was edited)")); }
        prev = s(r, "hash").to_string();
    }
    Ok(())
}

fn find<'a>(rows: &'a [Value], kind: &str, task: &str, id: &str) -> Option<&'a Value> { rows.iter().find(|r| s(r, "kind") == kind && s(r, "task") == task && s(r, "id") == id) }

/// A last line with no newline is either a torn write (dropped) or a complete row missing its newline (kept and terminated).
fn repair_tail(text: &str) -> String {
    if text.is_empty() || text.ends_with('\n') { return text.to_string(); }
    let (head, tail) = text.rsplit_once('\n').map_or(("", text), |(h, t)| (h, t));
    let whole = serde_json::from_str::<Value>(tail).ok().filter(Value::is_object).is_some();
    if whole { format!("{text}\n") } else if head.is_empty() { String::new() } else { format!("{head}\n") }
}

/// One append to the log at `path`. `Err` means nothing was written. The caller runs one append at a time.
pub fn append(io: &mut dyn FileIo, path: &str, n: &NewRow, now: &dyn Fn() -> String) -> Result<Appended, String> {
    let text = match io.read(path) { Ok(t) => t, Err(e) if os_error_2(&e) => String::new(), Err(e) => return Err(format!("could not read the run log: {e}")) };
    let text = repair_tail(&text);
    let rows = parse(&text)?;
    verify(&rows).map_err(|e| format!("run log chain broken: {e}"))?;
    let (task, id) = (clean(n.task, 120), clean(n.id, 120));
    if task != n.task || id != n.id { return Err("task and id must be plain printable text, at most 120 characters, with no secrets".into()); }
    if let Some(r) = (n.kind != "event").then(|| find(&rows, n.kind, &task, &id)).flatten() {
        let done = n.kind == "effect_start" && find(&rows, "effect_done", &task, &id).is_some();
        return Ok(Appended::Duplicate { seq: r["seq"].as_u64().unwrap_or(0), done });
    }
    if n.kind == "effect_done" && find(&rows, "effect_start", &task, &id).is_none() { return Err("effect_done without effect_start".into()); }
    let seq = rows.len() as u64;
    let line = build(n, seq, &now(), rows.last().map_or("", |r| s(r, "hash")))?;
    if text.len() + line.len() + 1 > MAX_LOG_BYTES { return Err("run log is full".into()); }
    if n.kind == "event" && text.len() + line.len() + 1 > EVENT_LIMIT { return Err("run log is nearly full: only commands and effects are added now".into()); }
    io.write(path, &format!("{text}{line}\n"))?; // the FileIo must write atomically (temp file and rename)
    Ok(Appended::Written { seq })
}

/// Effects that started and never finished. Destructive ones need a person; others may be tried again. Nothing here runs anything.
pub fn interrupted(rows: &[Value]) -> Vec<Interrupted> {
    rows.iter().filter(|r| s(r, "kind") == "effect_start" && find(rows, "effect_done", s(r, "task"), s(r, "id")).is_none()).map(|r| {
        let destructive = r["destructive"].as_bool().unwrap_or(true);
        Interrupted { task: s(r, "task").into(), id: s(r, "id").into(), typ: s(r, "type").into(), destructive, action: if destructive { "needs-review" } else { "may-retry" } }
    }).collect()
}

/// Rebuilds the state of every task from the rows alone.
pub fn replay(rows: &[Value]) -> BTreeMap<String, TaskView> {
    let mut out: BTreeMap<String, TaskView> = BTreeMap::new();
    for r in rows {
        let v = out.entry(s(r, "task").into()).or_default();
        match s(r, "kind") {
            "command" => v.commands += 1,
            "event" => { v.events += 1; v.last_event = Some(s(r, "type").into()); }
            "effect_start" => v.open_effects.push(s(r, "id").into()),
            "effect_done" => v.open_effects.retain(|e| e != s(r, "id")),
            _ => {}
        }
    }
    out
}

/// Read-only check at app start (PHOENIX): is the chain intact, and which effects never finished? A missing file is an empty log.
/// A broken chain still lists the effects it can read, but appends (so closing an effect) are refused until a person looks at the file.
pub fn scan(io: &mut dyn FileIo, repo: &str) -> Result<Value, String> {
    let path = format!("{repo}/.paddock/gideon-runlog.jsonl");
    let text = match io.read(&path) { Ok(t) => t, Err(e) if os_error_2(&e) => String::new(), Err(e) => return Err(format!("could not read the run log: {e}")) };
    let text = repair_tail(&text);
    let (rows, error) = match parse(&text) { Ok(r) => { let e = verify(&r).err(); (r, e) } Err(e) => (vec![], Some(e)) };
    let open: Vec<Value> = interrupted(&rows).into_iter().map(|i| {
        let start = find(&rows, "effect_start", &i.task, &i.id);
        serde_json::json!({ "task": i.task, "id": i.id, "type": i.typ, "destructive": i.destructive, "action": i.action,
            "ts": start.map_or("", |r| s(r, "ts")), "payload": start.map_or(Value::Null, |r| r["payload"].clone()) })
    }).collect();
    Ok(serde_json::json!({ "rows": rows.len(), "chainOk": error.is_none(), "error": error, "interrupted": open }))
}

/// Read-only view for the app (T5 feed): the last `limit` rows (at most 500) and the chain status. A missing file is an empty log; a damaged one
/// reports why and returns no rows, so the feed never shows lines it cannot vouch for. Writes nothing.
pub fn read_tail(io: &mut dyn FileIo, repo: &str, limit: usize) -> Result<Value, String> {
    let path = format!("{repo}/.paddock/gideon-runlog.jsonl");
    let text = match io.read(&path) { Ok(t) => t, Err(e) if os_error_2(&e) => String::new(), Err(e) => return Err(format!("could not read the run log: {e}")) };
    let (rows, error) = match parse(&repair_tail(&text)) { Ok(r) => { let e = verify(&r).err(); (r, e) } Err(e) => (vec![], Some(e)) };
    let shown: Vec<Value> = if error.is_some() { vec![] } else { rows[rows.len().saturating_sub(limit.clamp(1, 500))..].iter().map(|r| {
        serde_json::json!({ "seq": r["seq"], "ts": s(r, "ts"), "kind": s(r, "kind"), "task": s(r, "task"), "id": s(r, "id"), "type": s(r, "type"), "payload": r["payload"], "destructive": r["destructive"] })
    }).collect() };
    Ok(serde_json::json!({ "total": rows.len(), "chainOk": error.is_none(), "error": error, "rows": shown }))
}

/// Appends a row given as JSON ({kind, task, id, type, payload, destructive}) to <repo>/.paddock/gideon-runlog.jsonl. Used by the app's `runlog_append` command.
/// A missing field is an error, never a default; the caller runs one append at a time.
pub fn append_value(io: &mut dyn FileIo, repo: &str, row: &Value, now: &dyn Fn() -> String) -> Result<Appended, String> {
    let get = |k: &str| row.get(k).and_then(Value::as_str).ok_or_else(|| format!("run log row needs a text field \"{k}\""));
    let (kind, task, typ) = (get("kind")?, get("task")?, get("type")?);
    let id = match row.get("id") { None | Some(Value::Null) => "", Some(Value::String(s)) => s.as_str(), _ => return Err("run log row field \"id\" must be text".into()) };
    let destructive = match row.get("destructive") { None | Some(Value::Null) => false, Some(Value::Bool(b)) => *b, _ => return Err("run log row field \"destructive\" must be true or false".into()) };
    let n = NewRow { kind, task, id, typ, payload: row.get("payload").cloned().unwrap_or(Value::Null), destructive };
    let dir = format!("{repo}/.paddock");
    let ignore = format!("{dir}/.gitignore");
    if io.read(&ignore).is_err() { let _ = io.write(&ignore, "*\n"); } // first row only; a failed write leaves a loose file, never a lost row
    append(io, &format!("{dir}/gideon-runlog.jsonl"), &n, now)

}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[derive(Default)] struct Mem(BTreeMap<String, String>);
    impl FileIo for Mem {
        fn read(&mut self, p: &str) -> Result<String, String> { self.0.get(p).cloned().ok_or_else(|| "os error 2".into()) }
        fn write(&mut self, p: &str, t: &str) -> Result<(), String> { self.0.insert(p.into(), t.into()); Ok(()) }
    }
    const P: &str = "run.jsonl";
    fn now() -> String { "2026-12-24T00:00:00.000Z".into() }
    fn row<'a>(kind: &'a str, id: &'a str, typ: &'a str) -> NewRow<'a> { NewRow { kind, task: "t1", id, typ, payload: json!({}), destructive: false } }
    fn put(m: &mut Mem, n: &NewRow) -> Result<Appended, String> { append(m, P, n, &now) }
    fn rows(m: &Mem) -> Vec<Value> { parse(&m.0[P]).unwrap() }

    #[test]
    fn a_missing_final_newline_or_torn_last_line_does_not_break_appends() {
        let mut m = Mem::default();
        put(&mut m, &row("command", "c1", "start")).unwrap();
        let t = m.0[P].trim_end().to_string();
        m.0.insert(P.into(), t.clone());
        assert!(matches!(put(&mut m, &row("command", "c2", "go")), Ok(Appended::Written { seq: 1 })));
        let torn = format!("{}{{\"v\":1,\"se", m.0[P]);
        m.0.insert(P.into(), torn);
        assert!(matches!(put(&mut m, &row("command", "c3", "go")), Ok(Appended::Written { seq: 2 })));
        verify(&rows(&m)).unwrap();
    }

    #[test]
    fn duplicate_effect_start_says_whether_it_finished_and_ids_that_change_are_refused() {
        let mut m = Mem::default();
        put(&mut m, &row("effect_start", "e1", "x")).unwrap();
        assert!(matches!(put(&mut m, &row("effect_start", "e1", "x")), Ok(Appended::Duplicate { done: false, .. })));
        put(&mut m, &row("effect_done", "e1", "x")).unwrap();
        assert!(matches!(put(&mut m, &row("effect_start", "e1", "x")), Ok(Appended::Duplicate { done: true, .. })));
        assert!(put(&mut m, &row("command", "id\u{e9}", "x")).is_err());
        assert!(put(&mut m, &row("command", &"a".repeat(121), "x")).is_err());
    }

    #[test]
    fn a_retried_command_returns_the_first_result_and_writes_nothing() {
        let mut m = Mem::default();
        assert!(matches!(put(&mut m, &row("command", "c1", "start")), Ok(Appended::Written { seq: 0 })));
        let before = m.0[P].clone();
        assert!(matches!(put(&mut m, &row("command", "c1", "start")), Ok(Appended::Duplicate { seq: 0, .. })));
        assert_eq!(m.0[P], before);
        // the same id on another task is a different command
        assert!(matches!(append(&mut m, P, &NewRow { task: "t2", ..row("command", "c1", "start") }, &now), Ok(Appended::Written { seq: 1 })));
    }

    #[test]
    fn the_chain_detects_an_edited_removed_or_reordered_row() {
        let mut m = Mem::default();
        for (i, k) in ["command", "event", "event"].iter().enumerate() { put(&mut m, &row(k, &format!("c{i}"), "x")).unwrap(); }
        assert!(verify(&rows(&m)).is_ok());
        let edited = m.0[P].replacen("\"x\"", "\"y\"", 1);
        assert!(verify(&parse(&edited).unwrap()).unwrap_err().contains("hash mismatch"));
        let mut lines: Vec<&str> = m.0[P].lines().collect();
        let removed = { let mut l = lines.clone(); l.remove(1); l.join("\n") };
        assert!(verify(&parse(&removed).unwrap()).is_err());
        lines.swap(1, 2);
        assert!(verify(&parse(&lines.join("\n")).unwrap()).is_err());
        // Known limit: cutting rows off the end leaves a valid shorter chain. Keeping the last hash elsewhere would catch it.
        let original: Vec<&str> = m.0[P].lines().collect();
        assert!(verify(&parse(&original[..2].join("\n")).unwrap()).is_ok());
    }

    #[test]
    fn an_append_to_a_broken_chain_is_refused() {
        let mut m = Mem::default();
        put(&mut m, &row("command", "c1", "a")).unwrap();
        m.0.insert(P.into(), m.0[P].replacen("\"a\"", "\"b\"", 1));
        let before = m.0[P].clone();
        assert!(put(&mut m, &row("event", "", "e")).unwrap_err().contains("chain broken"));
        assert_eq!(m.0[P], before);
    }

    #[test]
    fn replay_rebuilds_state_from_rows_alone() {
        let mut m = Mem::default();
        put(&mut m, &row("command", "c1", "start")).unwrap();
        put(&mut m, &row("event", "", "started")).unwrap();
        put(&mut m, &row("effect_start", "e1", "run-agent")).unwrap();
        put(&mut m, &row("effect_done", "e1", "run-agent")).unwrap();
        put(&mut m, &row("effect_start", "e2", "write")).unwrap();
        put(&mut m, &row("event", "", "verified")).unwrap();
        let v = &replay(&rows(&m))["t1"];
        assert_eq!((v.commands, v.events, v.last_event.as_deref(), v.open_effects.clone()), (1, 2, Some("verified"), vec!["e2".to_string()]));
    }

    #[test]
    fn an_interrupted_destructive_effect_goes_to_a_person_and_nothing_retries_it() {
        let mut m = Mem::default();
        put(&mut m, &NewRow { destructive: true, ..row("effect_start", "e1", "delete-branch") }).unwrap();
        put(&mut m, &row("effect_start", "e2", "lint")).unwrap();
        put(&mut m, &row("effect_start", "e3", "lint")).unwrap();
        put(&mut m, &row("effect_done", "e3", "lint")).unwrap();
        let i = interrupted(&rows(&m));
        assert_eq!(i.iter().map(|x| (x.id.as_str(), x.action)).collect::<Vec<_>>(), vec![("e1", "needs-review"), ("e2", "may-retry")]);
        // a start that is repeated after a restart does not add a second row
        assert!(matches!(put(&mut m, &row("effect_start", "e1", "delete-branch")), Ok(Appended::Duplicate { .. })));
    }

    #[test]
    fn scan_lists_open_effects_reports_a_broken_chain_and_treats_a_missing_file_as_empty() {
        let mut m = Mem::default();
        let empty = scan(&mut m, "R").unwrap();
        assert_eq!((empty["rows"].clone(), empty["chainOk"].clone(), empty["interrupted"].as_array().unwrap().len()), (json!(0), json!(true), 0));
        let p = "R/.paddock/gideon-runlog.jsonl";
        let put_r = |m: &mut Mem, n: &NewRow| append(m, p, n, &now).unwrap();
        put_r(&mut m, &NewRow { destructive: true, payload: json!({"branch": "floor/x"}), ..row("effect_start", "land-1", "floor.land") });
        put_r(&mut m, &row("effect_start", "ok-1", "lint"));
        put_r(&mut m, &row("effect_done", "ok-1", "lint"));
        let r = scan(&mut m, "R").unwrap();
        assert_eq!(r["chainOk"], json!(true));
        assert_eq!(r["interrupted"], json!([{ "task": "t1", "id": "land-1", "type": "floor.land", "destructive": true, "action": "needs-review", "ts": "2026-12-24T00:00:00.000Z", "payload": {"branch": "floor/x"} }]));
        // closing it (the review step) removes it from the next scan
        put_r(&mut m, &row("effect_done", "land-1", "floor.land"));
        assert_eq!(scan(&mut m, "R").unwrap()["interrupted"], json!([]));
        // an edited row is reported, not hidden, and the scan changes nothing
        let broken = m.0[p].replacen("floor.land", "floor.xxxx", 1);
        m.0.insert(p.into(), broken.clone());
        let b = scan(&mut m, "R").unwrap();
        assert_eq!(b["chainOk"], json!(false));
        assert!(b["error"].as_str().unwrap().contains("hash mismatch"));
        assert_eq!(m.0[p], broken);
        // an unreadable file is an error, not an empty log
        struct Bad; impl FileIo for Bad { fn read(&mut self, _: &str) -> Result<String, String> { Err("access denied".into()) } fn write(&mut self, _: &str, _: &str) -> Result<(), String> { panic!("must not write") } }
        assert!(scan(&mut Bad, "R").is_err());
    }

    #[test]
    fn bad_input_is_refused_and_secrets_are_redacted() {
        let mut m = Mem::default();
        assert!(put(&mut m, &row("bogus", "c", "t")).is_err());
        assert!(put(&mut m, &row("command", "", "t")).is_err());
        assert!(put(&mut m, &row("effect_done", "nope", "t")).is_err());
        assert!(put(&mut m, &NewRow { destructive: true, ..row("event", "", "t") }).is_err());
        assert!(put(&mut m, &NewRow { payload: json!({"x": "a".repeat(5000)}), ..row("event", "", "t") }).is_err());
        assert!(m.0.is_empty());
        put(&mut m, &NewRow { payload: json!({"note": "key nvapi-ABCDEFGHIJKL1234"}), ..row("event", "", "t") }).unwrap();
        assert!(!m.0[P].contains("ABCDEFGHIJKL") && m.0[P].contains("[redacted]"));
    }

    #[test]
    fn a_read_error_other_than_missing_file_writes_nothing() {
        struct Bad; impl FileIo for Bad { fn read(&mut self, _: &str) -> Result<String, String> { Err("access denied".into()) } fn write(&mut self, _: &str, _: &str) -> Result<(), String> { panic!("must not write") } }
        assert!(append(&mut Bad, P, &row("event", "", "t"), &now).is_err());
    }
    #[test]
    fn append_value_writes_under_the_repo_and_needs_its_fields() {
        let mut m = Mem::default();
        let r = json!({ "kind": "event", "task": "floor-x", "type": "floor.created", "payload": { "branch": "floor/x" } });
        assert!(matches!(append_value(&mut m, "R", &r, &now), Ok(Appended::Written { seq: 0 })));
        let rows = parse(&m.0["R/.paddock/gideon-runlog.jsonl"]).unwrap();
        verify(&rows).unwrap();
        assert_eq!(rows[0]["type"], "floor.created");
        assert!(m.0.contains_key("R/.paddock/.gitignore"));
        assert!(append_value(&mut m, "R", &json!({ "kind": "event", "task": "t" }), &now).is_err());
        assert!(append_value(&mut m, "R", &json!({ "kind": "bogus", "task": "t", "type": "x" }), &now).is_err());
        assert!(append_value(&mut m, "R", &json!({ "kind": "effect_start", "task": "t", "type": "x", "id": "e", "destructive": "true" }), &now).is_err());
        assert!(append_value(&mut m, "R", &json!({ "kind": "effect_start", "task": "t", "type": "x", "id": 5 }), &now).is_err());
    }

    #[test]
    fn read_tail_returns_the_last_rows_and_nothing_from_a_damaged_or_missing_log() {
        let mut m = Mem::default();
        assert_eq!(read_tail(&mut m, "r", 10).unwrap()["total"], 0);
        let path = "r/.paddock/gideon-runlog.jsonl";
        for i in 0..5 { append(&mut m, path, &row("command", &format!("c{i}"), "go"), &now).unwrap(); }
        let v = read_tail(&mut m, "r", 2).unwrap();
        assert_eq!((v["total"].as_u64(), v["chainOk"].as_bool(), v["rows"].as_array().unwrap().len()), (Some(5), Some(true), 2));
        assert_eq!(v["rows"][1]["id"], "c4");
        let bad = m.0[path].replacen("\"go\"", "\"xx\"", 1);
        m.0.insert(path.into(), bad);
        let v = read_tail(&mut m, "r", 10).unwrap();
        assert_eq!((v["chainOk"].as_bool(), v["rows"].as_array().unwrap().len()), (Some(false), 0));
    }

    #[test]
    fn events_stop_before_the_file_is_full_but_commands_and_effects_still_fit() {
        let mut m = Mem::default();
        let big = json!({ "t": "y".repeat(3000) });
        let mut n = NewRow { kind: "event", task: "t1", id: "", typ: "note", payload: big, destructive: false };
        let mut last = Ok(Appended::Written { seq: 0 });
        for _ in 0..400 { last = put(&mut m, &n); if last.is_err() { break; } }
        assert!(last.unwrap_err().contains("nearly full"));
        n.kind = "effect_start"; n.id = "e1";
        assert!(put(&mut m, &n).is_ok());
    }
}
