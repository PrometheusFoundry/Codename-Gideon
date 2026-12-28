//! Port of src/learningio.ts: where learning state, intake and proposals live in the vault, and the user's Approve / Edit / Reject.
//! Synchronous over `MemoryIo`; the caller holds one lock around every call (the TS `serial()`), supplies `now` as an ISO string
//! and the random draws (the TS used `Math.random`). Every write stays under <vault>/Gideon/.
use crate::jsutil::*;
use crate::learning::*;
use crate::memory::*;
use crate::memorycli::*;
use regex::Regex;
use serde_json::Value;
use std::sync::LazyLock;

pub const STATE_FILE: &str = "Gideon/Memory/Inbox/learning-state.json";
pub fn proposal_path(id: &str) -> String { format!("Gideon/Proposals/{id}.md") }
pub fn inbox_path(date: &str) -> String { format!("Gideon/Memory/Inbox/{date}.md") }
pub const MAX_SIGNALS: usize = 500;
pub const MAX_PROPOSALS: usize = 200;
pub const MAX_SUPPRESSED: usize = 500;
pub const MAX_EVIDENCE: usize = 200;

/// Every write goes through this: the path must be inside <vault>/Gideon/ with no way out.
pub fn guard_path(vault: &str, path: &str) -> Result<String, String> {
    static UP: LazyLock<Regex> = LazyLock::new(|| re(r"(^|[\\/])\.\.([\\/]|$)"));
    let root = format!("{}/Gideon/", vault.trim_end_matches(['\\', '/']));
    if vault.is_empty() || !path.starts_with(&root) || UP.is_match(&path[root.len()..]) || path.chars().any(|c| c <= '\u{1f}') {
        return Err(format!("Refused: {path} is outside the vault's Gideon folder."));
    }
    Ok(path.into())
}
struct Guarded<'a> { io: &'a mut dyn MemoryIo, vault: &'a str }
impl MemoryIo for Guarded<'_> {
    fn list(&mut self, root: &str) -> Result<Vec<String>, String> { self.io.list(root) }
    fn read(&mut self, path: &str) -> Result<String, String> { self.io.read(path) }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> { let p = guard_path(self.vault, path)?; self.io.write(&p, text) }
}

fn id_ok(s: &str) -> bool { static R: LazyLock<Regex> = LazyLock::new(|| re(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,100}$")); R.is_match(s) }
fn str_max<'a>(v: Option<&'a Value>, max: usize) -> Option<&'a str> { v.and_then(Value::as_str).filter(|s| u16len(s) <= max) }
fn is_int_ge0(v: &Value) -> Option<f64> { v.as_f64().filter(|f| f.is_finite() && f.fract() == 0.0 && *f >= 0.0) }
fn good_evidence(v: &Value) -> Option<Evidence> {
    let o = v.as_object()?;
    Some(Evidence { task: str_max(o.get("task"), 600)?.into(), session: str_max(o.get("session"), 600)?.into(), r#ref: str_max(o.get("ref"), 600)?.into() })
}
fn good_signal(v: &Value) -> Option<Signal> {
    let o = v.as_object()?;
    let id = o.get("id")?.as_str().filter(|s| id_ok(s))?;
    let kind = o.get("kind")?.as_str().filter(|k| ["correction", "failure", "self-assessment"].contains(k))?;
    let s = |k: &str| str_max(o.get(k), 600).map(String::from);
    Some(Signal { id: id.into(), kind: kind.into(), key: s("key")?, text: s("text")?, task: s("task")?, session: s("session")?, at: s("at")?, r#ref: s("ref")? })
}
fn good_proposal(v: &Value) -> Option<LProposal> {
    let o = v.as_object()?;
    let id = o.get("id")?.as_str().filter(|s| id_ok(s))?;
    let kind = o.get("kind")?.as_str().filter(|k| ["raise", "retire"].contains(k))?;
    let status = o.get("status")?.as_str().filter(|k| ["open", "approved", "rejected"].contains(k))?;
    let s = |k: &str| str_max(o.get(k), 2000).map(String::from);
    let target = match o.get("target") { None => None, Some(Value::String(t)) if id_ok(t) => Some(t.clone()), Some(_) => return None };
    let ev = o.get("evidence")?.as_array().filter(|a| a.len() <= MAX_EVIDENCE)?;
    Some(LProposal { id: id.into(), kind: kind.into(), status: status.into(), created: s("created")?, key: s("key")?, rule: s("rule")?, evidence: ev.iter().map(good_evidence).collect::<Option<Vec<_>>>()?, target })
}
fn last_n<T>(mut v: Vec<T>, n: usize) -> Vec<T> { let k = v.len().saturating_sub(n); v.drain(..k); v }
fn entries_of(o: &serde_json::Map<String, Value>) -> Vec<(String, &Value)> { let all: Vec<(String, &Value)> = o.iter().map(|(k, v)| (k.clone(), v)).collect(); js_key_order(&all).into_iter().cloned().collect() }

/// Reads the state object. Malformed entries are dropped, not fatal.
pub fn sanitize_state(raw: &Value) -> LearningState {
    let empty = serde_json::Map::new();
    let r = raw.as_object().unwrap_or(&empty);
    let mut st = empty_state();
    st.signals = last_n(r.get("signals").and_then(Value::as_array).map_or(vec![], |a| a.iter().filter_map(good_signal).collect()), MAX_SIGNALS);
    st.proposals = last_n(r.get("proposals").and_then(Value::as_array).map_or(vec![], |a| a.iter().filter_map(good_proposal).collect()), MAX_PROPOSALS);
    if let Some(o) = r.get("suppressed").and_then(Value::as_object) {
        for (k, v) in entries_of(o).into_iter().take(MAX_SUPPRESSED) {
            if u16len(&k) <= 600 && k != "__proto__" { if let Some(n) = is_int_ge0(v).filter(|_| v.is_number()) { st.suppressed.insert(k, n); } }
        }
    }
    if let Some(o) = r.get("applied").and_then(Value::as_object) {
        for (k, v) in entries_of(o).into_iter().take(MAX_SUPPRESSED) {
            let Some(vo) = v.as_object().filter(|_| id_ok(&k)) else { continue };
            let violated: Vec<Violation> = vo.get("violated").and_then(Value::as_array).map_or(vec![], |a| a.iter().filter_map(|x| {
                let o = x.as_object()?;
                Some(Violation { task: str_max(o.get("task"), 600)?.into(), session: str_max(o.get("session"), 600)?.into(), at: str_max(o.get("at"), 600)?.into() })
            }).collect());
            st.applied.insert(k, Applied { applied: vo.get("applied").and_then(is_int_ge0).unwrap_or(0.0), violated: last_n(violated, 50) });
        }
    }
    st.missions = r.get("missions").and_then(is_int_ge0);
    st
}
/// Reads the state file; only unparseable JSON is an error (so a bad file is never overwritten silently).
pub fn load_state(io: &mut dyn MemoryIo, vault: &str) -> Result<LearningState, String> {
    let text = io.read(&format!("{vault}/{STATE_FILE}"))?;
    if js_trim(&text).is_empty() { return Ok(empty_state()); }
    serde_json::from_str::<Value>(&text).map(|v| sanitize_state(&v)).map_err(|_| "learning-state.json is damaged; fix or remove it.".to_string())
}
fn save_state(io: &mut dyn MemoryIo, vault: &str, s: &LearningState) -> Result<(), String> {
    io.write(&format!("{vault}/{STATE_FILE}"), &(js_pretty(&serde_json::to_value(s).unwrap(), 0) + "\n"))
}
fn write_notes(io: &mut dyn MemoryIo, vault: &str, ps: &[&LProposal]) -> Result<(), String> {
    for p in ps { if let Ok(v) = render_proposal(p) { io.write(&format!("{vault}/{}", proposal_path(&p.id)), &v)?; } }
    Ok(())
}

/// Intake note, one line per signal: redacted and Markdown-safe.
pub fn append_intake(io: &mut dyn MemoryIo, vault: &str, sigs: &[Signal], date: &str) -> Result<(), String> {
    let path = format!("{vault}/{}", inbox_path(date));
    let old = io.read(&path)?;
    let rows: Vec<String> = sigs.iter().map(|s| format!("- {} {} task={} session={}: {}", s.at, s.kind,
        take_u16(&md_safe(&redact_more(&s.task)), 80), take_u16(&md_safe(&redact_more(&s.session)), 80), take_u16(&ws_runs_to_space(&md_safe(&redact_more(&s.text))), 300))).collect();
    let head = if old.is_empty() { format!("# Learning signals {date}\n\n") } else { old };
    io.write(&path, &(head + &rows.join("\n") + "\n"))
}

fn base36(mut n: u64) -> String {
    if n == 0 { return "0".into(); }
    let mut d = vec![];
    while n > 0 { d.push(char::from_digit((n % 36) as u32, 36).unwrap()); n /= 36; }
    d.iter().rev().collect()
}
/// A user chat message to GIDEON: a high-confidence correction becomes a signal (ambiguous ones wait for a light-model check, not run here).
pub fn correction_signal(text: &str, task: &str, session: &str, at: &str, rand: &mut dyn FnMut() -> f64) -> Option<Signal> {
    let c = detect_correction(text).filter(|c| c.confidence == "high")?;
    let h = hash_of(&format!("{at}|{task}|{}", c.rule));
    Some(Signal { id: format!("sig-{}-{}", &h[..8], base36((rand() * 1e6).floor() as u64)), kind: "correction".into(), key: c.rule.clone(), text: c.rule, task: task.into(), session: session.into(), at: at.into(), r#ref: format!("chat:{session}:{task}") })
}
fn approved_rules(notes: &[Memory], now: &str) -> Vec<Memory> { notes.iter().filter(|m| !crate::memory::expired(m, now) && m.r#type == "instruction" && m.status == "verified" && m.approved_by.as_deref().is_some_and(|a| !a.is_empty())).cloned().collect() }

pub fn record_correction(io: &mut dyn MemoryIo, vault: &str, text: &str, task: &str, session: &str, now: &str, rand: &mut dyn FnMut() -> f64) -> Result<(), String> {
    let sig = correction_signal(text, task, session, now, rand);
    let Some(sig) = sig.filter(|_| !vault.is_empty()) else { return Ok(()) };
    let mut g = Guarded { io, vault };
    let mut st = load_state(&mut g, vault)?;
    // A correction that contradicts an approved rule means that rule was violated in this task.
    let rules = approved_rules(&memory_all(&mut g, vault)?.0, now);
    if let Some(clash) = conflicts_with(&sig.key, &rules) { st = record_violation(&st, &clash.id, task, session, &sig.at); }
    let mut signals = st.signals.clone();
    signals.push(sig.clone());
    save_state(&mut g, vault, &LearningState { signals: last_n(signals, MAX_SIGNALS), ..st })?;
    append_intake(&mut g, vault, std::slice::from_ref(&sig), &take_u16(&sig.at, 10))
}

/// Run the pass now: state in, state out, proposal notes written. Returns what was raised.
pub fn run_pass(io: &mut dyn MemoryIo, vault: &str, outcomes: &[Value], now: &str) -> Result<PassResult, String> {
    let mut g = Guarded { io, vault };
    let st = load_state(&mut g, vault)?;
    let fails: Vec<Signal> = failure_signals(outcomes, &mut String::new).into_iter().map(|s| Signal { id: format!("fail-{}", hash_of(&format!("{}{}", s.r#ref, s.key))), ..s }).collect();
    let rules = approved_rules(&memory_all(&mut g, vault)?.0, now);
    let r = learning_pass(&st, &fails, &rules, now, None);
    save_state(&mut g, vault, &r.state)?;
    write_notes(&mut g, vault, &r.raise.iter().chain(&r.retire).collect::<Vec<_>>())?;
    Ok(r)
}
/// A mission finished: count it, and every LEARN_EVERY-th one run the pass (drafts only, never approves). Never fails.
pub fn mission_finished(io: &mut dyn MemoryIo, vault: &str, read_outcomes: &mut dyn FnMut() -> Result<String, String>, now: &str) {
    if vault.is_empty() { return; }
    let _ = (|| -> Result<(), String> {
        let n = {
            let mut g = Guarded { io: &mut *io, vault };
            let st = load_state(&mut g, vault)?;
            let n = st.missions.unwrap_or(0.0) + 1.0;
            save_state(&mut g, vault, &LearningState { missions: Some(n), ..st })?;
            n
        };
        if n % LEARN_EVERY != 0.0 { return Ok(()); }
        let text = read_outcomes().unwrap_or_default();
        let rows: Vec<Value> = text.split('\n').filter_map(|l| serde_json::from_str::<Value>(l.strip_suffix('\r').unwrap_or(l)).ok()).filter(|r| r.is_object() || r.is_array()).collect();
        run_pass(io, vault, &rows, now).map(|_| ())
    })();
}
pub fn open_proposals(io: &mut dyn MemoryIo, vault: &str) -> Result<Vec<LProposal>, String> {
    Ok(load_state(io, vault)?.proposals.into_iter().filter(|p| p.status == "open").collect())
}

/// USER ACTION ONLY (Knowledge page). Approve an open proposal; `edited` replaces the claim first, and is checked like any memory claim.
pub fn user_approve_proposal(io: &mut dyn MemoryIo, vault: &str, id: &str, edited: Option<&str>, now: &str, rand: &mut dyn FnMut() -> f64) -> Result<String, String> {
    let mut g = Guarded { io, vault };
    let g: &mut dyn MemoryIo = &mut g;
    let st = load_state(g, vault)?;
    let Some(p) = st.proposals.iter().find(|x| x.id == id).filter(|p| p.status == "open") else { return Err(format!("Proposal {id} is not open any more. Refresh the Memory tab.")) };
    let mut q = p.clone();
    let rules = approved_rules(&memory_all(g, vault)?.0, now);
    if p.kind == "retire" {
        if edited.is_some() { return Err("Refused: a retire proposal has no text to edit.".into()); }
        if !rules.iter().any(|m| Some(&m.id) == p.target.as_ref()) { return Err(format!("Refused: {} is not a verified, approved instruction memory (it may be retracted already). Reject this proposal.", p.target.as_deref().unwrap_or("undefined"))); }
    }
    if let Some(e) = edited {
        let claim = one_line(e);
        if claim.is_empty() || has_secret(&claim) { return Err("Refused: the edited rule is empty or looks like it holds a secret.".into()); }
        q.rule = take_u16(&clean(&claim), 2000);
        if let Some(c) = conflicts_with(&q.rule, &rules) { return Err(format!("Refused: the edited rule contradicts the approved rule {}: \"{}\". Retire that rule first.", c.id, take_u16(&c.claim, 120))); }
    }
    let msg = if q.kind == "retire" {
        memory_user_action(g, vault, "retract", q.target.as_deref().unwrap_or(""), "user", now)?
    } else {
        let m = proposal_to_memory(&q, "user").map_err(|e| format!("Refused: {e}"))?;
        let v = validate_proposal(&serde_json::to_value(&m).unwrap()).map_err(|e| format!("Refused: {e}"))?;
        memory_approved_write(g, vault, &v, now, rand)?
    };
    let mut next = set_status(&LearningState { proposals: st.proposals.iter().map(|x| if x.id == id { q.clone() } else { x.clone() }).collect(), ..st.clone() }, id, "approved");
    if q.kind == "raise" { // start applied/violated tracking for the new rule
        let want = clean(&q.rule);
        let mem = memory_all(g, vault)?.0.into_iter().find(|x| x.r#type == "instruction" && x.status == "verified" && x.approved_by.as_deref().is_some_and(|a| !a.is_empty()) && x.claim == want);
        if let Some(mem) = mem { if next.applied.get(&mem.id).is_none() { next = record_applied(&next, &mem.id); } }
    }
    save_state(g, vault, &next)?;
    let done = next.proposals.iter().find(|x| x.id == id).unwrap().clone();
    write_notes(g, vault, &[&done])?;
    Ok(format!("approved {id}: {msg}"))
}

/// USER ACTION ONLY. Reject: the proposal stays suppressed until its evidence doubles.
pub fn user_reject_proposal(io: &mut dyn MemoryIo, vault: &str, id: &str) -> Result<String, String> {
    let mut g = Guarded { io, vault };
    let g: &mut dyn MemoryIo = &mut g;
    let st = load_state(g, vault)?;
    if !st.proposals.iter().find(|x| x.id == id).is_some_and(|x| x.status == "open") { return Err(format!("Proposal {id} is not open any more. Refresh the Memory tab.")); }
    let next = set_status(&st, id, "rejected");
    save_state(g, vault, &next)?;
    let done = next.proposals.iter().find(|x| x.id == id).unwrap().clone();
    write_notes(g, vault, &[&done])?;
    Ok(format!("rejected {id}"))
}
