//! Port of the event chain in src/memory.ts (hashOf, JSON.stringify, verifyChain).
//!
//! Known gap: serde_json cannot parse a lone surrogate escape (`"\ud800"`), while JS JSON.parse can.
//! `verify_chain` therefore reports such a line as bad (it counts as a parse failure); the parity
//! fixtures record it as an explicit `rustFails` case. Same for `1e400`: JS parses it to Infinity (stringifies as `null`),
//! serde_json rejects it as out of range, so Rust fails closed. Upgrade path: pre-rewrite lone `\uD800-\uDFFF` escapes before parsing.
use serde_json::{Map, Value};

/// FNV-1a 32-bit over UTF-16 code units (JS charCodeAt), lowercase hex padded to 8.
pub fn hash_of(s: &str) -> String {
    let mut h: u32 = 0x811c9dc5;
    for u in s.encode_utf16() {
        h ^= u as u32;
        h = h.wrapping_mul(0x01000193);
    }
    format!("{h:08x}")
}

/// JS Number::toString for a finite f64 (NaN/Infinity cannot occur in parsed JSON).
fn js_number(x: f64) -> String {
    if x == 0.0 {
        return "0".into();
    }
    let sign = if x < 0.0 { "-" } else { "" };
    // `{:e}` gives the shortest round-trip digits as "d.ddde<exp>".
    let e = format!("{:e}", x.abs());
    let (mant, exp) = e.split_once('e').unwrap();
    let digits: String = mant.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i32;
    let n = exp.parse::<i32>().unwrap() + 1;
    let body = if k <= n && n <= 21 {
        format!("{digits}{}", "0".repeat((n - k) as usize))
    } else if 0 < n && n <= 21 {
        format!("{}.{}", &digits[..n as usize], &digits[n as usize..])
    } else if -6 < n && n <= 0 {
        format!("0.{}{digits}", "0".repeat((-n) as usize))
    } else {
        let m = if k == 1 { digits } else { format!("{}.{}", &digits[..1], &digits[1..]) };
        let ex = n - 1;
        format!("{m}e{}{}", if ex < 0 { "-" } else { "+" }, ex.abs())
    };
    format!("{sign}{body}")
}

fn js_string(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

/// JS own-property order: canonical array-index keys ascending, then the rest in insertion order.
fn js_keys(m: &Map<String, Value>) -> Vec<&String> {
    let idx = |k: &str| k.parse::<u32>().ok().filter(|n| *n != u32::MAX && n.to_string() == k);
    let mut ints: Vec<(u32, &String)> = m.keys().filter_map(|k| idx(k).map(|n| (n, k))).collect();
    ints.sort();
    ints.into_iter().map(|(_, k)| k).chain(m.keys().filter(|k| idx(k).is_none())).collect()
}

fn write(v: &Value, out: &mut String) {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&js_number(n.as_f64().unwrap())),
        Value::String(s) => js_string(s, out),
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 { out.push(','); }
                write(x, out);
            }
            out.push(']');
        }
        Value::Object(m) => {
            out.push('{');
            for (i, k) in js_keys(m).into_iter().enumerate() {
                if i > 0 { out.push(','); }
                js_string(k, out);
                out.push(':');
                write(&m[k], out);
            }
            out.push('}');
        }
    }
}

/// JavaScript `JSON.stringify(v)` for a value produced by `JSON.parse`.
pub fn js_stringify(v: &Value) -> String {
    let mut s = String::new();
    write(v, &mut s);
    s
}

/// Mirrors verifyChain: (ok, badAt).
pub fn verify_chain(lines: &[&str]) -> (bool, Option<usize>) {
    let mut prev: Option<String> = None;
    for (i, line) in lines.iter().enumerate() {
        let bad = (false, Some(i));
        let Ok(Value::Object(mut o)) = serde_json::from_str::<Value>(line) else { return bad };
        let (Some(Value::String(hash)), Some(Value::String(p))) = (o.get("hash").cloned(), o.get("prev").cloned()) else { return bad };
        o.shift_remove("hash");
        if hash_of(&js_stringify(&Value::Object(o))) != hash { return bad; }
        if prev.as_ref().is_some_and(|pv| *pv != p) { return bad; }
        prev = Some(hash);
    }
    (true, None)
}

// ---------------------------------------------------------------------------------------------------------------------
// The rest of src/memory.ts. Regex notes: JS `\s`/`\S` = Unicode whitespace (outcomes::WS), `\b`/`\w`/`\d` = ASCII
// (`(?-u:\b)`), `/i` = ASCII-only folding (`(?i-u:..)`), lookbehind `(?<![A-Za-z0-9_])` = `(?:^|[^A-Za-z0-9_])` (equal
// for an is-match test), lookahead `(?=\S*\d)\S{4,}` = a run check in code (`scan`) because `{4,}` counts UTF-16 units.
// Known gaps: Rust strings cannot hold lone surrogates, so JS-only inputs with them are out of scope (fixtures cannot hold them either);
// `parse` fails closed on JSON that serde_json rejects (`1e400`, depth > 128) where JS would read it.
use crate::outcomes::{BEARER_AT, WS, redact, secret_patterns};
use regex::Regex;
use serde::ser::SerializeMap;
use serde::{Deserialize, Serialize, Serializer};
use crate::jsutil::{is_js_space, js_trim, one_line, re, u16len, ws_runs_to_space};
use std::sync::LazyLock;

const TYPES: [&str; 6] = ["fact", "decision", "preference", "instruction", "lesson", "pattern"];
const STATUSES: [&str; 6] = ["proposed", "verified", "inferred", "conflicted", "superseded", "retracted"];
const KINDS: [&str; 6] = ["user", "test", "code", "doc", "web", "agent"];
const CONFS: [&str; 3] = ["high", "medium", "low"];

/// JS object key order decides the bytes of a note, so `at_first` records whether `at` came before the optional keys
/// (parseSource order: kind, ref, at, ...) or after them (decide order: kind, ref, ..., at). Deserialize reads it from the JSON key order.
#[derive(Clone, Debug, PartialEq)]
pub struct Source {
    pub kind: String,
    pub r#ref: String,
    pub agent: Option<String>,
    pub model: Option<String>,
    pub task: Option<String>,
    pub session: Option<String>,
    pub at: String,
    pub at_first: bool,
}

impl<'de> Deserialize<'de> for Source {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        use serde::de::Error;
        let m = Map::<String, Value>::deserialize(d)?;
        let get = |k: &str| m.get(k).and_then(Value::as_str).map(String::from);
        let need = |k: &str| get(k).ok_or_else(|| D::Error::custom(format!("source.{k} must be a string")));
        let pos = |k: &str| m.keys().position(|x| x == k);
        let first_opt = ["agent", "model", "task", "session"].iter().filter_map(|k| pos(k)).min();
        Ok(Source { kind: need("kind")?, r#ref: need("ref")?, agent: get("agent"), model: get("model"), task: get("task"), session: get("session"), at: need("at")?, at_first: first_opt.is_some_and(|f| pos("at").is_some_and(|a| a < f)) })
    }
}

impl Serialize for Source {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut m = s.serialize_map(None)?;
        m.serialize_entry("kind", &self.kind)?;
        m.serialize_entry("ref", &self.r#ref)?;
        if self.at_first { m.serialize_entry("at", &self.at)?; }
        for (k, v) in [("agent", &self.agent), ("model", &self.model), ("task", &self.task), ("session", &self.session)] {
            if let Some(v) = v { m.serialize_entry(k, v)?; }
        }
        if !self.at_first { m.serialize_entry("at", &self.at)?; }
        m.end()
    }
}

/// Fields are in the FIELDS order of memory.ts, so `to_value` gives the frontmatter order.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Memory {
    pub id: String,
    pub r#type: String,
    pub scope: String,
    pub subject: String,
    pub claim: String,
    pub status: String,
    pub confidence: String,
    pub sources: Vec<Source>,
    pub created: String,
    pub updated: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_verified: Option<String>,
    pub supersedes: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub superseded_by: Option<String>,
    pub conflicts_with: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approved_by: Option<String>,
    /// When the fact was true (YYYY-MM-DD, both optional). Written only when set, so older notes stay byte-identical.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub valid_from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub valid_to: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ProposalSource {
    pub kind: String,
    pub r#ref: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Proposal {
    pub r#type: String,
    pub scope: String,
    pub subject: String,
    pub claim: String,
    pub source: ProposalSource,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub confidence: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approved_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub valid_from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub valid_to: Option<String>,
}

/// Field order is the construction order of mkEvent (this is what gets hashed).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MemEvent {
    pub at: String,
    pub op: String,
    pub id: String,
    pub subject: String,
    pub by: String,
    pub prev: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default)]
    pub hash: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Decision {
    pub action: String,
    pub writes: Vec<Memory>,
    pub event: MemEvent,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Change {
    pub writes: Vec<Memory>,
    pub event: MemEvent,
}

// --- small JS helpers ------------------------------------------------------------------------------------------------
fn has(o: &Option<String>) -> bool { o.as_deref().is_some_and(|s| !s.is_empty()) } // JS truthiness of an optional string
fn uniq(a: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for x in a { if !out.contains(&x) { out.push(x); } }
    out
}

// --- patterns --------------------------------------------------------------------------------------------------------
fn scope_ok(s: &str) -> bool {
    s == "global" || s.strip_prefix("project:").is_some_and(|r| (1..=60).contains(&u16len(r)) && !r.chars().any(|c| "/\\:*?\"<>|".contains(c)))
}
static SUBJECT_RE: LazyLock<Regex> = LazyLock::new(|| re(r"^[a-z0-9][a-z0-9._-]{1,79}$"));
pub static ID_RE: LazyLock<Regex> = LazyLock::new(|| re(r"^mem-[a-z0-9-]{1,40}$"));

/// Markdown that Obsidian would act on is shown as text.
pub fn md_safe(s: &str) -> String {
    s.chars().fold(String::new(), |mut o, c| { if "\\[]<>`!$".contains(c) { o.push('\\'); } o.push(c); o })
}

static PASSWORD: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"(?-u:\b)(?i-u:password|passwd|pwd)[{WS}]*[=:][{WS}]*[^{WS}]+")));
static SECRET_PREFIX: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"(?-u:\b)(?i-u:secret|token|api[_-]?key)[{WS}]*[=:][{WS}]*")));
static JWT: LazyLock<Regex> = LazyLock::new(|| re(r"(?-u:\b)eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"));
static SLACK: LazyLock<Regex> = LazyLock::new(|| re(r"(?-u:\b)xox[abposr]-[A-Za-z0-9-]{10,}"));
static PEM: LazyLock<Regex> = LazyLock::new(|| re(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"));
static BEARER_PREFIX: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"(?-u:\b)(?i-u:Bearer)[{WS}]+")));
/// SECRETS minus Bearer, each shape only at a word edge.
static EDGE: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    secret_patterns().iter().enumerate().filter(|(i, _)| *i != BEARER_AT).map(|(_, p)| re(&format!("(?:^|[^A-Za-z0-9_])(?:{p})"))).collect()
});

/// Find "prefix, then a run of run-chars" matches the way a JS regex with a lookahead on the run would: a prefix whose run
/// fails `ok` does not match, and the search goes on one char later. Returns non-overlapping (start, end) byte ranges.
fn scan(prefix: &Regex, text: &str, in_run: impl Fn(char) -> bool, ok: impl Fn(&str) -> bool) -> Vec<(usize, usize)> {
    // `failed` = (start, end) of the last run that did not pass. A prefix ending inside it has a run that is a suffix of it, and `ok` cannot pass
    // on a suffix of a failing run (shorter, and no digit appears), so it is skipped: linear time on inputs like "token=" repeated.
    let (mut out, mut pos, mut failed) = (vec![], 0, (usize::MAX, 0));
    while pos <= text.len() {
        let Some(m) = prefix.find_at(text, pos) else { break };
        let next = m.start() + text[m.start()..].chars().next().map_or(1, |c| c.len_utf8());
        if (failed.0..=failed.1).contains(&m.end()) { pos = next; continue; }
        let rest = &text[m.end()..];
        let end = m.end() + rest.char_indices().find(|(_, c)| !in_run(*c)).map_or(rest.len(), |(i, _)| i);
        if ok(&text[m.end()..end]) { out.push((m.start(), end)); pos = end; } else { failed = (m.end(), end); pos = next; }
    }
    out
}
fn token_run(r: &str) -> bool { u16len(r) >= 4 && r.bytes().any(|b| b.is_ascii_digit()) } // (?=\S*\d)\S{4,}
fn bearer_run(r: &str) -> bool { r.len() >= 12 && r.bytes().any(|b| b.is_ascii_digit()) } // (?=[class]*\d)[class]{12,}
fn bearer_char(c: char) -> bool { c.is_ascii_alphanumeric() || "._~+/=-".contains(c) }
fn token_ranges(t: &str) -> Vec<(usize, usize)> { scan(&SECRET_PREFIX, t, |c| !is_js_space(c), token_run) }

/// Redacts the MORE_SECRETS shapes (SECRETS are redacted by the caller).
pub fn redact_more(s: &str) -> String {
    let rep = |t: String, re: &Regex| re.replace_all(&t, regex::NoExpand("[redacted]")).into_owned();
    let t = rep(s.to_string(), &PASSWORD);
    let mut out = String::new();
    let mut last = 0;
    for (a, b) in token_ranges(&t) { out.push_str(&t[last..a]); out.push_str("[redacted]"); last = b; }
    out.push_str(&t[last..]);
    [&*JWT, &*SLACK, &*PEM].into_iter().fold(out, rep)
}

/// True when the text looks like it holds a secret (control characters are stripped first).
pub fn has_secret(s: &str) -> bool {
    let t: String = s.chars().filter(|c| !matches!(c, '\0'..='\u{1f}' | '\u{7f}')).collect();
    EDGE.iter().any(|r| r.is_match(&t))
        || !scan(&BEARER_PREFIX, &t, bearer_char, bearer_run).is_empty()
        || PASSWORD.is_match(&t) || !token_ranges(&t).is_empty() || JWT.is_match(&t) || SLACK.is_match(&t) || PEM.is_match(&t)
}

/// Strip control characters except \n, then redact secrets line by line (never across lines).
fn sanitize(s: &str) -> String {
    let t: String = s.chars().filter(|c| !matches!(c, '\0'..='\u{9}' | '\u{b}'..='\u{1f}' | '\u{7f}')).collect();
    t.split('\n').map(redact).collect::<Vec<_>>().join("\n")
}

// --- proposals -------------------------------------------------------------------------------------------------------
fn one_of(list: &[&str], v: Option<&Value>) -> Option<String> { v.and_then(Value::as_str).filter(|s| list.contains(s)).map(String::from) }

fn is_day(d: &str) -> bool {
    let b = d.as_bytes();
    b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
        && d[8..].parse().is_ok_and(|day: u32| (1..=days_in(d[..4].parse().unwrap_or(0), d[5..7].parse().unwrap_or(0))).contains(&day))
}

fn days_in(y: u32, m: u32) -> u32 {
    match m { 1 | 3 | 5 | 7 | 8 | 10 | 12 => 31, 4 | 6 | 9 | 11 => 30, 2 if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) => 29, 2 => 28, _ => 0 }
}

/// The day before a date that passed `is_day`.
fn prev_day(d: &str) -> String {
    let n = |r: std::ops::Range<usize>| d[r].parse::<u32>().unwrap_or(1);
    let (mut y, mut m, mut day) = (n(0..4), n(5..7), n(8..10));
    if day > 1 { day -= 1; } else { if m > 1 { m -= 1; } else { m = 12; y = y.saturating_sub(1); } day = days_in(y, m); }
    format!("{y:04}-{m:02}-{day:02}")
}

/// Valid time against the UTC day of `now`; both ends are inclusive.
pub fn expired(m: &Memory, now: &str) -> bool { m.valid_to.as_deref().is_some_and(|d| d < now.get(..10).unwrap_or("")) }
pub fn in_dates(m: &Memory, now: &str) -> bool { !expired(m, now) && !m.valid_from.as_deref().is_some_and(|d| d > now.get(..10).unwrap_or("")) }

pub fn validate_proposal(input: &Value) -> Result<Proposal, String> {
    let bad = |e: &str| Err::<Proposal, String>(e.to_string());
    let Value::Object(o) = input else { return bad("proposal must be an object") };
    let Some(ty) = one_of(&TYPES, o.get("type")) else { return bad(&format!("type must be one of {}", TYPES.join("|"))) };
    let Some(scope) = o.get("scope").and_then(Value::as_str) else { return bad("scope must be a string") };
    let scope = sanitize(scope);
    if !scope_ok(&scope) { return bad("scope must be \"global\" or \"project:<name>\""); }
    let Some(subject) = o.get("subject").and_then(Value::as_str) else { return bad("subject must be a string") };
    let subject = sanitize(subject);
    if !SUBJECT_RE.is_match(&subject) { return bad("subject must be a lowercase stable key (a-z 0-9 . _ -, 2..80 chars)"); }
    let Some(claim) = o.get("claim").and_then(Value::as_str) else { return bad("claim must be a string") };
    if has_secret(claim) { return bad("claim looks like it holds a secret; never store credentials in memory"); }
    let claim = one_line(&sanitize(claim)); // one line: a claim cannot fake headings, sources or frontmatter
    if !(1..=2000).contains(&u16len(&claim)) { return bad("claim must be 1..2000 characters"); }
    let Some(Value::Object(src)) = o.get("source") else { return bad("source must be an object") };
    let Some(kind) = one_of(&KINDS, src.get("kind")) else { return bad(&format!("source.kind must be one of {}", KINDS.join("|"))) };
    let ref_raw = match src.get("ref") { None | Some(Value::Null) if kind == "agent" => Some(""), Some(Value::String(s)) => Some(s.as_str()), _ => None };
    let Some(ref_raw) = ref_raw else { return bad("source.ref must be a string") };
    if has_secret(ref_raw) { return bad("source.ref looks like it holds a secret; never store credentials in memory"); }
    let r#ref = one_line(&sanitize(ref_raw));
    if u16len(&r#ref) > 500 { return bad("source.ref must be at most 500 characters"); }
    if kind != "agent" && r#ref.is_empty() { return bad("source.ref is required unless kind is agent"); }
    let mut source = ProposalSource { kind, r#ref, agent: None, model: None, task: None, session: None };
    for k in ["agent", "model", "task", "session"] {
        let v = match src.get(k) { None => continue, Some(Value::String(s)) => s, Some(_) => return bad(&format!("source.{k} must be a string")) };
        if has_secret(v) { return bad(&format!("source.{k} looks like it holds a secret")); }
        let c = one_line(&sanitize(v));
        if u16len(&c) > 100 { return bad(&format!("source.{k} must be at most 100 characters")); }
        if c.is_empty() { continue; }
        match k { "agent" => source.agent = Some(c), "model" => source.model = Some(c), "task" => source.task = Some(c), _ => source.session = Some(c) }
    }
    let mut p = Proposal { r#type: ty, scope, subject, claim, source, confidence: None, approved_by: None, valid_from: None, valid_to: None };
    if let Some(c) = o.get("confidence") {
        let Some(c) = one_of(&CONFS, Some(c)) else { return bad("confidence must be high|medium|low") };
        p.confidence = Some(c);
    }
    if let Some(a) = o.get("approved_by") {
        let Value::String(a) = a else { return bad("approved_by must be a string") };
        let a = js_trim(&sanitize(a)).to_string();
        if a.is_empty() || u16len(&a) > 100 { return bad("approved_by must be 1..100 characters"); }
        p.approved_by = Some(a);
    }
    for (k, slot) in [("valid_from", &mut p.valid_from), ("valid_to", &mut p.valid_to)] {
        let Some(v) = o.get(k) else { continue };
        let Some(d) = v.as_str().filter(|d| is_day(d)) else { return bad(&format!("{k} must be a date like 2026-03-01")) };
        *slot = Some(d.to_string());
    }
    if matches!((&p.valid_from, &p.valid_to), (Some(a), Some(b)) if a > b) { return bad("valid_to must not be before valid_from"); }
    Ok(p)
}

fn status_for(ty: &str, approved: bool, kind: &str, r#ref: &str, global: bool) -> &'static str {
    if (ty == "instruction" || ty == "preference") && !approved { "proposed" } // never served as a rule
    else if global && !approved { "proposed" } // every project reads global memory, so the user approves it first
    else if approved { "verified" }
    else if kind == "web" || kind == "agent" { "inferred" }
    else if !js_trim(r#ref).is_empty() { "verified" } else { "inferred" }
}

pub fn initial_status(p: &Proposal) -> &'static str {
    status_for(&p.r#type, has(&p.approved_by), &p.source.kind, &p.source.r#ref, p.scope == "global")
}

/// Unknown kinds give 0 (JS gives NaN); unreachable for validated input.
pub fn strength(kind: &str, approved: bool) -> u32 {
    match kind { "user" => if approved { 6 } else { 5 }, "test" | "code" => 4, "doc" => 3, "web" => 2, "agent" => 1, _ => 0 }
}

pub fn normalize_claim(s: &str) -> String {
    let t = js_trim(&ws_runs_to_space(&s.to_lowercase())).to_string();
    t.trim_end_matches(|c: char| is_js_space(c) || ".!?,;:".contains(c)).to_string()
}

/// `now_iso` is `date.toISOString()`; `rand` are the six `rand()` draws.
pub fn new_memory_id(now_iso: &str, rand: &[f64; 6]) -> String {
    let d: String = now_iso.chars().take(10).filter(|c| *c != '-').collect();
    let r: String = rand.iter().map(|x| {
        let v = (x * 36.0).floor();
        if v.is_nan() { return "NaN".to_string(); }
        char::from_digit(v.clamp(0.0, 35.0) as u32, 36).unwrap().to_string()
    }).collect();
    format!("mem-{d}-{r}")
}

// --- event chain -----------------------------------------------------------------------------------------------------
/// Add the hash: FNV-1a over the JSON of the event without `hash`.
pub fn event_line(mut e: MemEvent) -> MemEvent {
    let mut v = serde_json::to_value(&e).unwrap();
    v.as_object_mut().unwrap().shift_remove("hash");
    e.hash = hash_of(&js_stringify(&v));
    e
}

fn mk_event(op: &str, m: &Memory, by: &str, now: &str, prev: &str, task: Option<&str>, note: Option<&str>) -> MemEvent {
    let keep = |x: Option<&str>| x.filter(|s| !s.is_empty()).map(String::from);
    event_line(MemEvent { at: now.into(), op: op.into(), id: m.id.clone(), subject: m.subject.clone(), by: by.into(), prev: prev.into(), task: keep(task), note: keep(note), hash: String::new() })
}

// --- the gate --------------------------------------------------------------------------------------------------------
fn best(m: &Memory) -> u32 { m.sources.iter().map(|s| strength(&s.kind, s.kind == "user" && has(&m.approved_by))).fold(0, u32::max) }
fn conf_for(s: &str) -> &'static str { match s { "verified" => "high", "inferred" => "medium", _ => "low" } }
fn top_source(m: &Memory) -> Option<&Source> {
    m.sources.iter().fold(None, |b: Option<&Source>, s| if b.is_none_or(|b| strength(&s.kind, false) > strength(&b.kind, false)) { Some(s) } else { b })
}

pub fn decide(p: &Proposal, existing: &[Memory], now: &str, new_id: impl FnOnce() -> String, prev_hash: &str, by: &str) -> Decision {
    let active: Vec<&Memory> = existing.iter().filter(|m| m.subject == p.subject && m.scope == p.scope && m.status != "superseded" && m.status != "retracted").collect();
    let source = Source { kind: p.source.kind.clone(), r#ref: p.source.r#ref.clone(), agent: p.source.agent.clone(), model: p.source.model.clone(), task: p.source.task.clone(), session: p.source.session.clone(), at: now.into(), at_first: false };
    let task = p.source.task.as_deref();
    let fresh = |id: String, status: &str, confidence: Option<String>, supersedes: Vec<String>, conflicts_with: Vec<String>| {
        let mut m = Memory {
            id, r#type: p.r#type.clone(), scope: p.scope.clone(), subject: p.subject.clone(), claim: p.claim.clone(), status: status.into(),
            confidence: confidence.or(p.confidence.clone()).unwrap_or_else(|| conf_for(status).into()),
            sources: vec![source.clone()], created: now.into(), updated: now.into(), last_verified: None, supersedes, superseded_by: None, conflicts_with, approved_by: None, valid_from: p.valid_from.clone(), valid_to: p.valid_to.clone(),
        };
        if status == "verified" { m.last_verified = Some(now.into()); }
        if has(&p.approved_by) { m.approved_by = p.approved_by.clone(); }
        m
    };
    let status = initial_status(p);

    // A note that is over no longer disagrees with anything; proposing the same claim again still finds it.
    let current: Vec<&Memory> = active.iter().copied().filter(|m| !expired(m, now)).collect();
    let norm = normalize_claim(&p.claim);
    let same = current.iter().chain(&active).find(|m| normalize_claim(&m.claim) == norm);

    if same.is_none() && current.is_empty() {
        let m = fresh(new_id(), status, None, vec![], vec![]);
        return Decision { action: "create".into(), event: mk_event("create", &m, by, now, prev_hash, task, None), message: format!("Created {} ({}).", m.id, m.status), writes: vec![m] };
    }

    if let Some(same) = same {
        let dup = same.sources.iter().any(|s| (s.kind == source.kind && s.r#ref == source.r#ref) || (has(&source.session) && s.session == source.session));
        let upgrade = (same.status == "inferred" && status == "verified") || (same.status == "proposed" && !has(&same.approved_by) && has(&p.approved_by));
        // Dates narrow when a note is served: on an approved note only the user changes them, elsewhere only an equal or stronger source.
        let (from, to) = (p.valid_from.as_ref().or(same.valid_from.as_ref()), p.valid_to.as_ref().or(same.valid_to.as_ref()));
        let asked = (from, to) != (same.valid_from.as_ref(), same.valid_to.as_ref());
        let redate = asked && !matches!((from, to), (Some(a), Some(b)) if a > b)
            && (has(&p.approved_by) || (!has(&same.approved_by) && strength(&p.source.kind, false) >= best(same)));
        let said = |m: &Memory| {
            let ignored = if asked && !redate { " Dates ignored: they need your approval, or would end before they start." } else { "" };
            let hidden = if in_dates(m, now) { "" } else { " It is outside its valid dates, so it is not served; retract it to propose it again." };
            format!("{ignored}{hidden}")
        };
        if dup && !upgrade && !redate {
            return Decision { action: "merge".into(), writes: vec![], event: mk_event("merge", same, by, now, prev_hash, task, Some("already known")), message: format!("Already known as {}; nothing added.{}", same.id, said(same)) };
        }
        let mut next = (*same).clone();
        if !dup { next.sources.push(source.clone()); }
        next.updated = now.into();
        if redate {
            next.valid_from = from.cloned();
            next.valid_to = to.cloned();
        }
        if upgrade {
            next.status = "verified".into();
            next.last_verified = Some(now.into());
            if has(&p.approved_by) && !has(&same.approved_by) { next.approved_by = p.approved_by.clone(); }
        }
        let dates = redate.then(|| format!("valid {} to {}", next.valid_from.as_deref().unwrap_or("any"), next.valid_to.as_deref().unwrap_or("any")));
        return Decision { action: "merge".into(), event: mk_event("merge", &next, by, now, prev_hash, task, dates.as_deref()), message: format!("Merged into {} ({}).{}", next.id, next.status, said(&next)), writes: vec![next] };
    }

    let top = current.iter().map(|m| best(m)).max().unwrap();
    // Only the user's approval replaces something the user approved, and an unapproved rule never pushes another memory aside.
    let rule_unapproved = (p.r#type == "instruction" || p.r#type == "preference" || p.scope == "global") && !has(&p.approved_by);
    let guarded = current.iter().any(|o| has(&o.approved_by));
    let ids: Vec<String> = current.iter().map(|o| o.id.clone()).collect();
    if has(&p.approved_by) || (!rule_unapproved && !guarded && strength(&p.source.kind, false) > top) {
        // A replacement that starts later leaves the old fact served until the day before.
        let last = p.valid_from.as_deref().filter(|f| *f > now.get(..10).unwrap_or("")).map(prev_day);
        let stays = |o: &Memory| last.as_ref().is_some_and(|d| ["verified", "inferred"].contains(&o.status.as_str()) && o.valid_from.as_ref().is_none_or(|f| f <= d));
        let m = fresh(new_id(), status, None, current.iter().filter(|o| !stays(o)).map(|o| o.id.clone()).collect(), vec![]);
        let olds = current.iter().map(|o| if stays(o) {
            Memory { valid_to: o.valid_to.iter().chain(&last).min().cloned(), updated: now.into(), ..(*o).clone() }
        } else {
            Memory { status: "superseded".into(), superseded_by: Some(m.id.clone()), updated: now.into(), ..(*o).clone() }
        });
        let joined = ids.join(", ");
        let event = mk_event("supersede", &m, by, now, prev_hash, task, Some(&format!("supersedes {joined}")));
        let message = format!("Created {}, which supersedes {joined}.", m.id);
        return Decision { action: "supersede".into(), writes: std::iter::once(m.clone()).chain(olds).collect(), event, message };
    }

    let m = fresh(new_id(), "conflicted", Some(p.confidence.clone().unwrap_or("low".into())), vec![], ids);
    // A user-approved note is never rewritten by an agent's proposal: the new note carries the conflict on its own.
    let olds = current.iter().filter(|o| !has(&o.approved_by)).map(|o| Memory {
        status: "conflicted".into(), conflicts_with: uniq(o.conflicts_with.iter().cloned().chain([m.id.clone()])), updated: now.into(), ..(*o).clone()
    });
    let joined = m.conflicts_with.join(", ");
    let event = mk_event("conflict", &m, by, now, prev_hash, task, Some(&format!("conflicts with {joined}")));
    let message = format!("Conflict: {} disagrees with {joined}; both kept for review.", m.id);
    Decision { action: "conflict".into(), writes: std::iter::once(m.clone()).chain(olds).collect(), event, message }
}

pub fn retract(m: &Memory, by: &str, now: &str, prev_hash: &str, note: Option<&str>) -> Change {
    Change { writes: vec![Memory { status: "retracted".into(), updated: now.into(), ..m.clone() }], event: mk_event("retract", m, by, now, prev_hash, None, note) }
}

pub fn resolve_conflict(winner: &Memory, losers: &[Memory], by: &str, now: &str, prev_hash: &str) -> Change {
    let top = top_source(winner);
    let status = if has(&winner.approved_by) { "verified" } else { status_for(&winner.r#type, false, top.map_or("agent", |s| &s.kind), top.map_or("", |s| &s.r#ref), false) };
    let mut w = Memory { status: status.into(), conflicts_with: vec![], supersedes: uniq(winner.supersedes.iter().cloned().chain(losers.iter().map(|l| l.id.clone()))), updated: now.into(), ..winner.clone() };
    if status == "verified" { w.last_verified = Some(now.into()); }
    let ls = losers.iter().map(|l| Memory { status: "superseded".into(), superseded_by: Some(winner.id.clone()), updated: now.into(), ..l.clone() });
    let note = format!("kept over {}", losers.iter().map(|l| l.id.as_str()).collect::<Vec<_>>().join(", "));
    Change { writes: std::iter::once(w).chain(ls).collect(), event: mk_event("resolve", winner, by, now, prev_hash, None, Some(&note)) }
}

// --- user-only actions -----------------------------------------------------------------------------------------------
/// Status a note earns from its own best source when nothing is pending on it.
fn earned(m: &Memory) -> &'static str {
    if has(&m.approved_by) { return "verified"; }
    let top = top_source(m);
    status_for(&m.r#type, false, top.map_or("agent", |s| &s.kind), top.map_or("", |s| &s.r#ref), m.scope == "global")
}

pub fn approve(m: &Memory, by: &str, now: &str, prev_hash: &str) -> Change {
    let status = if m.status == "conflicted" { "conflicted" } else { "verified" };
    let next = Memory { approved_by: Some(by.into()), status: status.into(), last_verified: Some(now.into()), updated: now.into(), ..m.clone() };
    Change { writes: vec![next], event: mk_event("approve", m, by, now, prev_hash, None, None) }
}

/// `alive(id)` says whether a partner note is still active. `group` must not be empty (JS would throw).
pub fn keep_both(group: &[Memory], by: &str, now: &str, prev_hash: &str, alive: impl Fn(&str) -> bool) -> Change {
    let ids = uniq(group.iter().map(|g| g.id.clone()));
    let writes = group.iter().map(|g| {
        let rest: Vec<String> = g.conflicts_with.iter().filter(|x| !ids.contains(x) && alive(x)).cloned().collect();
        let status = if rest.is_empty() { earned(g) } else { "conflicted" };
        Memory { conflicts_with: rest, status: status.into(), updated: now.into(), ..g.clone() }
    }).collect();
    Change { writes, event: mk_event("keep-both", &group[0], by, now, prev_hash, None, Some(&format!("kept {}", ids.join(", ")))) }
}

pub fn undo_supersede(newer: &Memory, olds: &[Memory], by: &str, now: &str, prev_hash: &str, alive: impl Fn(&str) -> bool) -> Change {
    let n = Memory { status: "retracted".into(), updated: now.into(), ..newer.clone() };
    let back: Vec<Memory> = olds.iter().filter(|o| o.superseded_by.as_deref() == Some(newer.id.as_str()) && o.status == "superseded").map(|o| {
        let conflicts_with: Vec<String> = o.conflicts_with.iter().filter(|x| **x != newer.id && alive(x)).cloned().collect();
        let status = if conflicts_with.is_empty() { earned(o) } else { "conflicted" };
        Memory { superseded_by: None, conflicts_with, status: status.into(), updated: now.into(), ..o.clone() }
    }).collect();
    let note = format!("restored {}", back.iter().map(|b| b.id.as_str()).collect::<Vec<_>>().join(", "));
    Change { event: mk_event("undo", newer, by, now, prev_hash, None, Some(&note)), writes: std::iter::once(n).chain(back).collect() }
}

// --- notes -----------------------------------------------------------------------------------------------------------
const FIELDS: [&str; 17] = ["id", "type", "scope", "subject", "claim", "status", "confidence", "sources", "created", "updated", "last_verified", "supersedes", "superseded_by", "conflicts_with", "approved_by", "valid_from", "valid_to"];
fn link(id: &String) -> String { format!("[[{id}]]") }
fn links(ids: &[String]) -> String { ids.iter().map(link).collect::<Vec<_>>().join(", ") }

pub fn serialize(m: &Memory) -> String {
    let mut out = vec!["---".to_string()];
    let Value::Object(o) = serde_json::to_value(m).unwrap() else { unreachable!() };
    for (k, v) in &o { out.push(format!("{k}: {}", js_stringify(v))); }
    out.extend(["---".into(), String::new(), format!("# {}", m.subject), String::new()]);
    if m.status == "conflicted" {
        let with = if m.conflicts_with.is_empty() { "another note".to_string() } else { links(&m.conflicts_with) };
        out.extend(["> [!WARNING] Conflict".into(), format!("> Disagrees with {with}."), String::new()]);
    }
    out.extend([md_safe(&m.claim), String::new(), "## Sources".into()]);
    for s in &m.sources {
        let meta = [s.agent.as_deref(), s.model.as_deref(), s.task.as_deref(), Some(s.at.as_str())].into_iter().flatten().filter(|x| !x.is_empty()).collect::<Vec<_>>().join(", ");
        out.push(format!("- {}: {} ({})", s.kind, md_safe(&ws_runs_to_space(&s.r#ref)), md_safe(&meta)));
    }
    let mut ls: Vec<String> = vec![];
    if !m.supersedes.is_empty() { ls.push(format!("- Supersedes: {}", links(&m.supersedes))); }
    if let Some(b) = &m.superseded_by { ls.push(format!("- Superseded by: {}", link(b))); }
    if !m.conflicts_with.is_empty() { ls.push(format!("- Conflicts with: {}", links(&m.conflicts_with))); }
    if !ls.is_empty() { out.push(String::new()); out.push("## Links".into()); out.extend(ls); }
    out.join("\n") + "\n"
}

fn strs(v: Option<&Value>) -> Option<Vec<String>> {
    v?.as_array()?.iter().map(|x| x.as_str().map(String::from)).collect()
}

fn parse_source(v: &Value) -> Option<Source> {
    let o = v.as_object()?;
    let mut s = Source { kind: one_of(&KINDS, o.get("kind"))?, r#ref: o.get("ref")?.as_str()?.into(), agent: None, model: None, task: None, session: None, at: o.get("at")?.as_str()?.into(), at_first: true };
    for (k, slot) in [("agent", &mut s.agent), ("model", &mut s.model), ("task", &mut s.task), ("session", &mut s.session)] {
        if let Some(x) = o.get(k) { *slot = Some(x.as_str()?.into()); }
    }
    Some(s)
}

/// Strict: reads only the `key: JSON` frontmatter lines `serialize` writes. Anything else returns None.
pub fn parse(text: &str) -> Option<Memory> {
    let text = text.replace("\r\n", "\n");
    let lines: Vec<&str> = text.split('\n').collect();
    if lines[0] != "---" { return None; }
    let end = 1 + lines[1..].iter().position(|l| *l == "---")?;
    let mut raw = Map::new();
    for line in &lines[1..end] {
        let i = line.find(": ").filter(|i| *i >= 1)?;
        let key = &line[..i];
        if !FIELDS.contains(&key) || raw.contains_key(key) { return None; }
        raw.insert(key.into(), serde_json::from_str(&line[i + 2..]).ok()?);
    }
    // Every string in a note is one line, and every id has the shape Gideon writes: a planted file cannot forge text in a prompt.
    static BAD: LazyLock<Regex> = LazyLock::new(|| re(r"(?i-u:\\[nr]|\\u00[01][0-9a-f])"));
    if BAD.is_match(&js_stringify(&Value::Object(raw.clone()))) { return None; }
    let mut ids: Vec<&Value> = ["id", "superseded_by"].iter().filter_map(|k| raw.get(*k)).collect();
    for k in ["supersedes", "conflicts_with"] { if let Some(Value::Array(a)) = raw.get(k) { ids.extend(a); } }
    if !ids.iter().all(|v| v.as_str().is_some_and(|s| ID_RE.is_match(s))) { return None; }
    let st = |k: &str| raw.get(k).and_then(Value::as_str).map(String::from);
    let id = st("id").filter(|s| !s.is_empty())?;
    let scope = st("scope").filter(|s| scope_ok(s))?;
    let m = Memory {
        id, r#type: one_of(&TYPES, raw.get("type"))?, scope, subject: st("subject")?, claim: st("claim")?,
        status: one_of(&STATUSES, raw.get("status"))?, confidence: one_of(&CONFS, raw.get("confidence"))?,
        sources: raw.get("sources")?.as_array()?.iter().map(parse_source).collect::<Option<Vec<_>>>()?,
        created: st("created")?, updated: st("updated")?, last_verified: None, supersedes: strs(raw.get("supersedes"))?, superseded_by: None, conflicts_with: strs(raw.get("conflicts_with"))?, approved_by: None, valid_from: None, valid_to: None,
    };
    let opt = |k: &str| match raw.get(k) { None => Some(None), Some(Value::String(s)) => Some(Some(s.clone())), Some(_) => None };
    let day = |k: &str| opt(k).filter(|d| d.as_deref().is_none_or(is_day));
    Some(Memory { last_verified: opt("last_verified")?, superseded_by: opt("superseded_by")?, approved_by: opt("approved_by")?, valid_from: day("valid_from")?, valid_to: day("valid_to")?, ..m })
}

/// projectFolder from src/patterns.ts: one safe Windows folder name, "Unsorted" if nothing is left or it is a device name.
pub fn project_folder(name: &str) -> String {
    static RESERVED: LazyLock<Regex> = LazyLock::new(|| re(r"^(?:(?i-u:con|prn|aux|nul|conin\$|conout\$)|(?i-u:com|lpt)[0-9\x{b9}\x{b2}\x{b3}])(?:\..*)?$"));
    let s: String = name.chars().map(|c| if matches!(c, '\0'..='\u{1f}' | '\u{7f}' | '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}') { ' ' } else { c }).collect();
    let s = ws_runs_to_space(&s);
    let s = s.trim_matches(|c| c == '.' || c == ' ');
    // slice(0, 60) counts UTF-16 units; a pair cut in half would be a lone surrogate, which Rust cannot hold, so the half is dropped.
    let mut n = 0;
    let cut: String = s.chars().take_while(|c| { n += c.len_utf16(); n <= 60 }).collect();
    let s = cut.trim_end_matches(|c| c == '.' || c == ' ');
    if s.is_empty() || RESERVED.is_match(s) { "Unsorted".into() } else { s.into() }
}

/// Path relative to the vault root. The id and project name are sanitized so a hostile value cannot leave the folder.
pub fn note_path(m: &Memory) -> String {
    let id: String = m.id.chars().map(|c| if c.is_ascii_alphanumeric() || "._-".contains(c) { c.to_string() } else { "_".repeat(c.len_utf16()) }).collect();
    let dots = id.len() - id.trim_start_matches('.').len();
    let file = format!("{}{}.md", if dots > 0 { "_" } else { "" }, &id[dots..]);
    match m.scope.strip_prefix("project:") {
        Some(p) => format!("Gideon/Memory/Projects/{}/{file}", project_folder(p)),
        None => format!("Gideon/Memory/Global/{file}"),
    }
}

#[cfg(test)]
mod valid_time_tests {
    use super::*;
    use serde_json::json;
    fn prop(extra: serde_json::Value) -> Result<Proposal, String> {
        let mut v = json!({ "type": "fact", "scope": "global", "subject": "build.tool", "claim": "Build uses cargo.", "source": { "kind": "agent", "ref": "" } });
        v.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
        validate_proposal(&v)
    }
    #[test]
    fn bad_dates_are_refused_and_an_agent_cannot_redate_an_approved_note() {
        for bad in [json!({ "valid_from": "2026-13-01" }), json!({ "valid_to": "soon" }), json!({ "valid_from": "2026-05-02", "valid_to": "2026-05-01" })] { assert!(prop(bad).is_err()); }
        let now = "2026-06-01T00:00:00.000Z";
        let id = || "mem-20260601-abcdef".to_string();
        let first = decide(&prop(json!({ "approved_by": "user" })).unwrap(), &[], now, id, "", "user").writes.remove(0);
        let agent = decide(&prop(json!({ "valid_to": "2026-01-01" })).unwrap(), std::slice::from_ref(&first), now, id, "", "coder");
        assert!(agent.writes.iter().all(|m| m.valid_to.is_none()));
        let user = decide(&prop(json!({ "valid_to": "2026-09-01", "approved_by": "user" })).unwrap(), &[first], now, id, "", "user");
        assert_eq!(user.writes[0].valid_to.as_deref(), Some("2026-09-01"));

        assert!(prop(json!({ "valid_to": "2028-02-29" })).is_ok() && prop(json!({ "valid_to": "2027-02-29" })).is_err() && prop(json!({ "valid_to": "2026-04-31" })).is_err());
        assert_eq!((prev_day("2027-01-01"), prev_day("2028-03-01")), ("2026-12-31".into(), "2028-02-29".into()));
        // A weaker source cannot hide a stronger note, and dates cannot cross.
        let tested = Memory { approved_by: None, sources: vec![Source { kind: "test".into(), ..user.writes[0].sources[0].clone() }], valid_from: Some("2026-09-01".into()), valid_to: None, ..user.writes[0].clone() };
        for extra in [json!({ "valid_to": "2030-01-01" }), json!({ "valid_to": "2026-08-01", "approved_by": "user" })] {
            let d = decide(&prop(extra).unwrap(), std::slice::from_ref(&tested), now, id, "", "coder");
            assert!(d.writes.iter().all(|m| m.valid_to.is_none()) && d.message.contains("Dates ignored"));
        }
    }
}
