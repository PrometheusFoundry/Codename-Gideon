//! Port of SECRETS (src/outcomes.ts:28) and the redaction loop. Only this part of outcomes.ts is ported.
//!
//! Regex decisions: JS `\s` is Unicode whitespace (WS below), JS `\S` is its complement, and `/i` folds ASCII only
//! (the JS rule: a non-ASCII char never matches an ASCII one), so case-insensitive words use `(?i-u:..)`. No lookaround is needed here.
use regex::Regex;
use std::sync::LazyLock;

/// Body of a character class holding JS `\s`: [\t\n\v\f\r space, U+00A0, U+1680, U+2000-200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF].
pub const WS: &str = r"\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}";
/// Index of the Bearer pattern in `secret_patterns()` (memory.rs handles it separately).
pub const BEARER_AT: usize = 5;

pub fn secret_patterns() -> Vec<String> {
    vec![
        r"nvapi-[A-Za-z0-9_-]{8,}".into(),
        r"sk-ant-[A-Za-z0-9_-]{8,}".into(),
        r"gh[pousr]_[A-Za-z0-9]{20,}".into(),
        r"github_pat_[A-Za-z0-9_]{20,}".into(),
        r"sk-[A-Za-z0-9_-]{16,}".into(),
        format!(r"(?i-u:Bearer)[{WS}]+[A-Za-z0-9._~+/=-]{{12,}}"),
        r"AKIA[0-9A-Z]{16}".into(),
        format!(r"NVIDIA_API_KEY[{WS}]*[=:][{WS}]*[^{WS}]*"),
    ]
}

pub static SECRETS: LazyLock<Vec<Regex>> = LazyLock::new(|| secret_patterns().iter().map(|p| Regex::new(p).unwrap()).collect());

/// Replace every SECRETS match with "[redacted]", in order, like `for (const re of SECRETS) s = s.replace(re, "[redacted]")`.
pub fn redact(s: &str) -> String {
    SECRETS.iter().fold(s.to_string(), |t, re| re.replace_all(&t, regex::NoExpand("[redacted]")).into_owned())
}

// ---------------------------------------------------------------------------------------------------------------------
// The outcomes appender (buildRow, lineHash and makeAppender of src/outcomes.ts). The TS module stays for the sync parts
// (checkDispatch, verifyChain, needsRotate); only the append moved, so the file work is scope-checked in Rust.
// Known gaps: a key whose value is `undefined` in JS is rejected as an unknown key there, but cannot reach Rust (JSON drops it).
use crate::jsutil::{js_trim, u16len};
use crate::memory::js_stringify;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

/// Below read_text's 2 MB limit, so the log can always be read back before an append.
pub const MAX_LOG_BYTES: usize = 1536 * 1024;

/// The two file operations the appenders need. Errors are the OS message text, like the invoke rejections in TS.
pub trait FileIo {
    fn read(&mut self, path: &str) -> Result<String, String>;
    fn write(&mut self, path: &str, text: &str) -> Result<(), String>;
}

const KINDS: [&str; 7] = ["dispatch", "mission", "review", "approver", "approval", "run", "routing"];
const APPROVAL_VERDICTS: [&str; 4] = ["approve", "human", "merged", "discarded"];
const KEYS: [&str; 22] = ["kind", "mission", "persona", "role", "model", "verdict", "findings", "review_rounds", "gate_exit", "who", "reasons", "tokens", "warnings", "note", "task", "gea", "escalation", "secs", "cost", "score", "initial", "retries"];

/// Printable ASCII only, secrets redacted, cut to `max` characters.
fn clean(s: &str, max: usize) -> String {
    redact(&s.chars().filter(|c| (' '..='~').contains(c)).collect::<String>()).chars().take(max).collect()
}
fn nat(v: &Value) -> bool { v.as_f64().is_some_and(|f| f.fract() == 0.0 && f >= 0.0) }

/// SHA-256 hex of one log line (without its newline).
pub fn line_hash(line: &str) -> String { Sha256::digest(line.as_bytes()).iter().map(|b| format!("{b:02x}")).collect() }

/// One validated log line, keys sorted (all keys are ASCII, so byte order is the JS order).
pub fn build_row(partial: &Value, now: &str, prev: Option<&str>) -> Result<String, String> {
    let Value::Object(p) = partial else { return Err("row must be an object".into()) };
    if let Some(k) = p.keys().find(|k| !KEYS.contains(&k.as_str())) { return Err(format!("unknown key: {k}")); }
    let kind = p.get("kind").and_then(Value::as_str).filter(|k| KINDS.contains(k)).ok_or("bad kind")?;
    let role = p.get("role").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or("role required")?;
    let model = p.get("model").and_then(Value::as_str).filter(|s| !s.is_empty()).ok_or("model required")?;
    let mut row: BTreeMap<&str, Value> = BTreeMap::from([("v", Value::from(1)), ("ts", now.into()), ("kind", kind.into()), ("role", clean(role, 120).into()), ("model", clean(model, 120).into())]);
    for k in ["mission", "persona", "verdict", "note", "task", "gea", "escalation", "initial"] {
        let Some(v) = p.get(k) else { continue };
        let s = v.as_str().ok_or_else(|| format!("{k} must be a string"))?;
        row.insert(k, clean(s, if k == "note" { 500 } else { 120 }).into());
    }
    if let Some(f) = p.get("findings") {
        let ok = f.is_object() && ["blocking", "important", "minor"].iter().all(|k| nat(&f[*k]));
        if !ok { return Err("bad findings".into()); }
        row.insert("findings", Value::Object(["blocking", "important", "minor"].iter().map(|k| (k.to_string(), f[*k].clone())).collect()));
    }
    if let Some(v) = p.get("review_rounds") { if !nat(v) { return Err("bad review_rounds".into()); } row.insert("review_rounds", v.clone()); }
    if let Some(v) = p.get("gate_exit") {
        if !(v.is_null() || v.as_f64().is_some_and(|f| f.fract() == 0.0)) { return Err("bad gate_exit".into()); }
        row.insert("gate_exit", v.clone());
    }
    if let Some(v) = p.get("tokens") { if !v.as_f64().is_some_and(|f| f >= 0.0) { return Err("bad tokens".into()); } row.insert("tokens", v.clone()); }
    for k in ["secs", "score", "retries"] { if let Some(v) = p.get(k) { if !nat(v) { return Err(format!("bad {k}")); } row.insert(k, v.clone()); } }
    if let Some(v) = p.get("cost") { if !v.as_f64().is_some_and(|f| f >= 0.0) { return Err("bad cost".into()); } row.insert("cost", v.clone()); }
    if kind == "approval" && !p.get("verdict").and_then(Value::as_str).is_some_and(|v| APPROVAL_VERDICTS.contains(&v)) { return Err("bad approval verdict".into()); }
    if let Some(v) = p.get("who") { if !matches!(v.as_str(), Some("gideon" | "user")) { return Err("bad who".into()); } row.insert("who", v.clone()); }
    for k in ["warnings", "reasons"] {
        let Some(v) = p.get(k) else { continue };
        let items: Option<Vec<&str>> = v.as_array().and_then(|a| a.iter().map(Value::as_str).collect());
        let items = items.ok_or_else(|| format!("bad {k}"))?;
        row.insert(k, Value::Array(items.iter().map(|w| clean(w, if k == "reasons" { 200 } else { 120 }).into()).collect()));
    }
    if let Some(pv) = prev.filter(|p| !p.is_empty()) { row.insert("prev", pv.into()); }
    Ok(js_stringify(&Value::Object(row.into_iter().map(|(k, v)| (k.to_string(), v)).collect::<Map<_, _>>())))
}

/// One append to `<repo>/.paddock/gideon-outcomes.jsonl`; the caller serialises calls and owns `used` (archive names handed out so far).
/// `Err` is a warning to log (the TS `console.warn`); nothing is ever thrown at the caller. `now` gives the ISO time, read once for the row
/// and once more for an archive name, like the TS clock. Rotation archives to a unique file and the hash chain continues in the new log.
pub fn append_row(io: &mut dyn FileIo, used: &mut BTreeSet<String>, repo: &str, partial: &Value, now: &dyn Fn() -> String, max_bytes: usize) -> Result<(), String> {
    let when = now();
    let r0 = build_row(partial, &when, None).map_err(|e| format!("outcome row rejected: {e}"))?;
    let (dir, add) = (format!("{repo}/.paddock"), u16len(&r0) + 80); // 80 = `"prev":"<64 hex>",`
    let path = format!("{dir}/gideon-outcomes.jsonl");
    let _ = io.write(&format!("{dir}/.gitignore"), "*\n");
    // Only a missing file starts a new log; any other read error skips the row rather than overwrite the log.
    let mut text = match io.read(&path) {
        Ok(t) => t,
        Err(e) if os_error_2(&e) => String::new(),
        Err(_) => return Err("outcome log failed: could not read the outcomes log; row skipped".into()),
    };
    let last = text.split('\n').filter(|l| !js_trim(l).is_empty()).last(); // taken before rotation so the chain continues in the new file
    let Ok(line) = build_row(partial, &when, last.map(line_hash).as_deref()) else { return Ok(()) };
    if u16len(&text) + add > max_bytes {
        let stamp = now().replace([':', '.'], "-");
        let mut name = format!("{dir}/gideon-outcomes-{stamp}.jsonl");
        let mut n = 2;
        while used.contains(&name) { name = format!("{dir}/gideon-outcomes-{stamp}-{n}.jsonl"); n += 1; }
        used.insert(name.clone());
        io.write(&name, &text).map_err(|e| format!("outcome log failed: {e}"))?;
        text.clear();
    }
    io.write(&path, &format!("{text}{line}\n")).map_err(|e| format!("outcome log failed: {e}"))
}

/// JS `/os error 2\b/`.
pub(crate) fn os_error_2(e: &str) -> bool {
    e.match_indices("os error 2").any(|(i, m)| !e[i + m.len()..].starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_'))
}
