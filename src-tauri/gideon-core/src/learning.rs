//! Port of src/learning.ts (Phase 5, controlled learning). Pure: nothing here writes anything.
//!
//! Regex decisions: no lookaround crate. DIRECTIVE's two lookaheads are coded by hand (`directive`); normRule's split and its
//! lookahead are one `find` (the lookahead consumes, only the match start is used); everything else is plain `regex` with
//! JS `\s` = `outcomes::WS`, ASCII `\b`/`\w` and ASCII-only `/i` (`(?i-u:..)`).
use crate::jsutil::*;
use crate::memory::*;
use crate::outcomes::{WS, redact};
use regex::Regex;
use serde::{Deserialize, Serialize, Serializer};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

pub const MIN_SIGNALS: usize = 3;
pub const MIN_TASKS: usize = 2;
pub const MIN_SESSIONS: usize = 2;
pub const MAX_OPEN: usize = 5;
pub const RETIRE_TASKS: usize = 2;
pub const MAX_TEXT: usize = 300;
pub const LEARN_EVERY: f64 = 5.0;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Signal { pub id: String, pub kind: String, pub key: String, pub text: String, pub task: String, pub session: String, pub at: String, pub r#ref: String }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Evidence { pub task: String, pub session: String, pub r#ref: String }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LProposal {
    pub id: String, pub kind: String, pub status: String, pub created: String, pub key: String, pub rule: String, pub evidence: Vec<Evidence>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Violation { pub task: String, pub session: String, pub at: String }
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Applied { pub applied: f64, pub violated: Vec<Violation> }

/// A JS object used as a map: insertion order, except that integer-like keys enumerate first in ascending order.
#[derive(Clone, Debug, PartialEq, Default)]
pub struct JsMap<V>(pub Vec<(String, V)>);
impl<V> JsMap<V> {
    pub fn get(&self, k: &str) -> Option<&V> { self.0.iter().find(|e| e.0 == k).map(|e| &e.1) }
    pub fn get_mut(&mut self, k: &str) -> Option<&mut V> { self.0.iter_mut().find(|e| e.0 == k).map(|e| &mut e.1) }
    pub fn insert(&mut self, k: String, v: V) { match self.get_mut(&k) { Some(x) => *x = v, None => self.0.push((k, v)) } }
    pub fn entries(&self) -> Vec<&(String, V)> { js_key_order(&self.0) }
}
impl<V: Serialize> Serialize for JsMap<V> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeMap;
        let mut m = s.serialize_map(None)?;
        for (k, v) in self.entries().into_iter().map(|e| (&e.0, &e.1)) { m.serialize_entry(k, v)?; }
        m.end()
    }
}
impl<'de, V: Deserialize<'de>> Deserialize<'de> for JsMap<V> {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        Ok(JsMap(serde_json::Map::<String, serde_json::Value>::deserialize(d)?.into_iter().map(|(k, v)| V::deserialize(v).map(|v| (k, v)).map_err(serde::de::Error::custom)).collect::<Result<_, _>>()?))
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LearningState {
    pub signals: Vec<Signal>,
    pub suppressed: JsMap<f64>,
    pub proposals: Vec<LProposal>,
    pub applied: JsMap<Applied>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub missions: Option<f64>,
}
pub fn empty_state() -> LearningState { LearningState { signals: vec![], suppressed: JsMap(vec![]), proposals: vec![], applied: JsMap(vec![]), missions: None } }

// ---- intake ---------------------------------------------------------------------------------------------------------------------
/// Redact secrets, strip zero-width and bidi controls, flatten control characters and whitespace.
pub fn clean(s: &str) -> String {
    static INVISIBLE: LazyLock<Regex> = LazyLock::new(|| re(r"[\x{200b}-\x{200f}\x{202a}-\x{202e}\x{2066}-\x{2069}\x{feff}]"));
    static CTRL: LazyLock<Regex> = LazyLock::new(|| re(r"[\x00-\x1f\x7f]"));
    let t = redact_more(&redact(s));
    let t = INVISIBLE.replace_all(&t, "");
    let t = CTRL.replace_all(&t, " ");
    one_line(&t)
}

#[derive(Clone, Debug, PartialEq)]
pub struct Correction { pub rule: String, pub confidence: &'static str }

/// DIRECTIVE = /^(?:(don'?t|do not|never|always)\s+(?=\S+(?:\s+\S+){2,}\s*$)|(stop)\s+(?=\w+ing\b))(.+)/i, with both lookaheads in code.
fn directive(t: &str) -> bool {
    let l = t.to_ascii_lowercase();
    let after_ws = |rest: &str| -> Option<String> {
        let r = rest.trim_start_matches(is_js_space);
        (r.len() < rest.len()).then(|| r.to_string())
    };
    for kw in ["don't", "dont", "do not", "never", "always"] {
        if let Some(rest) = l.strip_prefix(kw).and_then(after_ws) {
            if rest.split(is_js_space).filter(|w| !w.is_empty()).count() >= 3 { return true; }
        }
    }
    if let Some(rest) = l.strip_prefix("stop").and_then(after_ws) {
        let w: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect();
        if w.len() >= 4 && w.ends_with("ing") { return true; }
    }
    false
}

pub fn detect_correction(text: &str) -> Option<Correction> {
    static NO: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^(?i-u:no)[,.!]?[{WS}]+")));
    static PLEASE: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^(?i-u:please)[{WS}]+")));
    static TOLD: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^(?i-u:i (?:already )?told you(?: to| not to| that)?)[,:]?[{WS}]*(.+)")));
    static INSTEAD: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^((?i-u:use)[{WS}]+.+[{WS}]+(?i-u:instead of)[{WS}]+.+)")));
    if has_secret(text) { return None; }
    let t = one_line(text);
    let no_prefix = NO.is_match(&t);
    let t = PLEASE.replace(&NO.replace(&t, ""), "").into_owned();
    let hi = |rule: String| Some(Correction { rule, confidence: "high" });
    if let Some(c) = TOLD.captures(&t) { return hi(norm_rule(&c[1])); }
    if directive(&t) { return hi(norm_rule(&t)); }
    if let Some(c) = INSTEAD.captures(&t) { return hi(norm_rule(&c[1])); }
    if no_prefix && u16len(&t) > 3 { return Some(Correction { rule: norm_rule(&t), confidence: "ambiguous" }); }
    None
}

/// The rule itself, without the chat around it: the first sentence, minus a trailing aside and filler.
fn norm_rule(s: &str) -> String {
    static SPLIT: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"[.!?;]+(?:[{WS}]|$)|[{WS}]+-[{WS}]+|,[{WS}]*(?i-u:(?:i|i'm|i've|you|we|please|again|thanks|thank you|ok|okay|remember|like))(?-u:\b)")));
    static DONT: LazyLock<Regex> = LazyLock::new(|| re(r"^(?:don'?t|do not)(?-u:\b)"));
    static FILLER: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"(?:[{WS},]+(?:please|thanks|thank you|again|ok|okay))+[.!?]*$")));
    static TAIL: LazyLock<Regex> = LazyLock::new(|| re(r"[.!?,]+$"));
    let core = SPLIT.find(s).map_or(s, |m| &s[..m.start()]);
    let n = normalize_claim(core);
    let n = DONT.replace(&n, "never");
    let n = FILLER.replace(&n, "");
    let n = TAIL.replace(&n, "");
    take_u16(&n, MAX_TEXT)
}

pub fn counter(p: &str) -> impl FnMut() -> String + 'static { let p = p.to_string(); let mut n = 0; move || { n += 1; format!("{p}-{n}") } }

fn field<'a>(o: &'a serde_json::Map<String, Value>, k: &str) -> Option<&'a Value> { o.get(k).filter(|v| !v.is_null()) }
/// Failure signals from outcome rows: review with blocking findings, a non-zero gate, or a "fail"/"rejected" verdict.
pub fn failure_signals(outcomes: &[Value], new_id: &mut dyn FnMut() -> String) -> Vec<Signal> {
    static VERDICT: LazyLock<Regex> = LazyLock::new(|| re(r"(?i-u)^(?:fail|reject|block)"));
    let mut out = vec![];
    for o in outcomes {
        let Value::Object(o) = o else { continue };
        if !matches!(o.get("kind").and_then(Value::as_str), Some("review" | "mission")) { continue; }
        let blocking = match o.get("findings") { Some(Value::Object(f)) => field(f, "blocking").map_or(0.0, to_js_number), _ => 0.0 };
        let gate_bad = o.get("gate_exit").and_then(Value::as_f64).is_some_and(|g| g != 0.0);
        let failed = blocking > 0.0 || gate_bad || VERDICT.is_match(&field(o, "verdict").map_or(String::new(), to_js_string));
        if !failed { continue; }
        let reasons: Vec<String> = match o.get("reasons") {
            Some(Value::Array(a)) if !a.is_empty() => a.iter().map(to_js_string).collect(),
            _ => vec![if gate_bad { "gate-failed" } else { "blocking-findings" }.into()],
        };
        let at = field(o, "ts").map_or(String::new(), to_js_string);
        let mission = clean(&field(o, "mission").map_or(String::new(), to_js_string));
        let task = if mission.is_empty() { "unknown".to_string() } else { mission };
        let session = field(o, "session").map_or_else(|| take_u16(&at, 10), to_js_string);
        let session = if session.is_empty() { "unknown".to_string() } else { session };
        for r in reasons {
            let text = take_u16(&clean(&r), MAX_TEXT);
            if !text.is_empty() && !has_secret(&r) {
                let role = clean(&field(o, "role").map_or(String::new(), to_js_string));
                out.push(Signal { id: new_id(), kind: "failure".into(), key: normalize_claim(&text), text, task: task.clone(), session: session.clone(), at: at.clone(), r#ref: format!("outcomes:{at}:{role}") });
            }
        }
    }
    out
}

// ---- polarity / conflict -----------------------------------------------------------------------------------------------------
pub fn polarity(rule: &str) -> (i32, String) {
    static LEAD: LazyLock<Regex> = LazyLock::new(|| re(r"^(?:you |we )?(?:should |must )?"));
    static NEG: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^(?:never|stop|avoid|do not|don'?t)[{WS}]+")));
    static POS: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^(?:always|must|use|ensure)[{WS}]+")));
    let n = normalize_claim(rule);
    let r = LEAD.replace(&n, "").into_owned();
    if NEG.is_match(&r) { return (-1, NEG.replace(&r, "").into_owned()); }
    if POS.is_match(&r) { return (1, POS.replace(&r, "").into_owned()); }
    (0, r)
}
/// Approved rule the candidate contradicts (same subject, opposite polarity), if any.
pub fn conflicts_with<'a>(rule: &str, approved: &'a [Memory]) -> Option<&'a Memory> {
    let c = polarity(rule);
    if c.0 == 0 { return None; }
    approved.iter().find(|m| m.r#type == "instruction" && m.status == "verified" && { let a = polarity(&m.claim); a.0 == -c.0 && a.1 == c.1 })
}

// ---- the pass -------------------------------------------------------------------------------------------------------------------
fn evidence_of(sigs: &[&Signal]) -> Vec<Evidence> {
    let mut seen = HashSet::new();
    sigs.iter().filter(|s| seen.insert(format!("{}\u{0}{}", s.task, s.session))).map(|s| Evidence { task: s.task.clone(), session: s.session.clone(), r#ref: s.r#ref.clone() }).collect()
}
pub fn qualifies(ev: &[Evidence]) -> bool {
    ev.len() >= MIN_SIGNALS && ev.iter().map(|e| &e.task).collect::<HashSet<_>>().len() >= MIN_TASKS && ev.iter().map(|e| &e.session).collect::<HashSet<_>>().len() >= MIN_SESSIONS
}
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Candidate { pub key: String, pub rule: String, pub evidence: Vec<Evidence>, #[serde(skip_serializing_if = "Option::is_none")] pub conflict: Option<String> }
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PassResult { pub raise: Vec<LProposal>, pub flagged: Vec<Candidate>, pub deferred: Vec<Candidate>, pub retire: Vec<LProposal>, pub refused: usize, pub state: LearningState }

/// `new_id` defaults (in the TS) to a counter named `prop-<YYYYMMDD>-<existing proposal count>`; pass `None` for that.
pub fn learning_pass(state: &LearningState, new_signals: &[Signal], approved: &[Memory], now: &str, new_id: Option<&mut dyn FnMut() -> String>) -> PassResult {
    let mut default_id = counter(&format!("prop-{}-{}", take_u16(now, 10).replace('-', ""), state.proposals.len()));
    let new_id: &mut dyn FnMut() -> String = match new_id { Some(f) => f, None => &mut default_id };
    let mut s = state.clone();
    let mut known: HashSet<String> = s.signals.iter().map(|x| x.id.clone()).collect();
    let mut refused = 0;
    for g in new_signals {
        if known.contains(&g.id) { continue; }
        if has_secret(&g.text) || has_secret(&g.key) || has_secret(&g.r#ref) { refused += 1; continue; }
        known.insert(g.id.clone());
        s.signals.push(g.clone());
    }
    let mut order: Vec<String> = vec![];
    let mut groups: HashMap<String, Vec<usize>> = HashMap::new();
    for (i, g) in s.signals.iter().enumerate() {
        if g.kind != "self-assessment" || !g.key.is_empty() {
            groups.entry(g.key.clone()).or_insert_with(|| { order.push(g.key.clone()); vec![] }).push(i);
        }
    }
    let (mut raise, mut flagged, mut deferred, mut retire) = (vec![], vec![], vec![], vec![]);
    let mut open = s.proposals.iter().filter(|p| p.status == "open").count();
    for key in &order {
        let sigs: Vec<&Signal> = groups[key].iter().map(|&i| &s.signals[i]).collect();
        let ev = evidence_of(&sigs);
        let rule = if sigs[0].kind == "failure" { format!("Avoid recurring failure: {}", sigs[0].text) } else { sigs[0].text.clone() };
        if let Some(p) = s.proposals.iter_mut().find(|p| p.kind == "raise" && &p.key == key && p.status != "rejected") {
            if p.status == "open" { p.evidence = ev; }
            continue;
        }
        if !qualifies(&ev) { continue; }
        if s.suppressed.get(key).is_some_and(|n| (ev.len() as f64) < 2.0 * n) { continue; }
        let cand = Candidate { key: key.clone(), rule: rule.clone(), evidence: ev.clone(), conflict: None };
        if let Some(clash) = conflicts_with(&rule, approved) { flagged.push(Candidate { conflict: Some(clash.id.clone()), ..cand }); continue; }
        if open >= MAX_OPEN { deferred.push(cand); continue; }
        let p = LProposal { id: new_id(), kind: "raise".into(), status: "open".into(), created: now.into(), key: key.clone(), rule, evidence: ev, target: None };
        s.proposals.push(p.clone());
        raise.push(p);
        open += 1;
    }
    // retire: an approved rule violated in 2+ distinct tasks
    let applied: Vec<(String, Applied)> = s.applied.entries().into_iter().map(|e| e.clone()).collect();
    for (rule_id, t) in applied {
        let ev: Vec<Evidence> = t.violated.iter().map(|v| Evidence { task: v.task.clone(), session: v.session.clone(), r#ref: format!("violation:{}", v.at) }).collect();
        if ev.iter().map(|e| &e.task).collect::<HashSet<_>>().len() < RETIRE_TASKS { continue; }
        if s.proposals.iter().any(|p| p.kind == "retire" && p.target.as_deref() == Some(&rule_id) && p.status != "rejected") { continue; }
        if open >= MAX_OPEN { continue; }
        let rule = approved.iter().find(|m| m.id == rule_id).map_or(rule_id.clone(), |m| m.claim.clone());
        let p = LProposal { id: new_id(), kind: "retire".into(), status: "open".into(), created: now.into(), key: format!("retire:{rule_id}"), rule, evidence: ev, target: Some(rule_id.clone()) };
        s.proposals.push(p.clone());
        retire.push(p);
        open += 1;
    }
    PassResult { raise, flagged, deferred, retire, refused, state: s }
}

// ---- state transitions (pure) --------------------------------------------------------------------------------------------------
fn applied_entry<'a>(s: &'a mut LearningState, id: &str) -> &'a mut Applied {
    if s.applied.get(id).is_none() { s.applied.insert(id.into(), Applied { applied: 0.0, violated: vec![] }); }
    s.applied.get_mut(id).unwrap()
}
pub fn record_applied(state: &LearningState, rule_id: &str) -> LearningState { let mut s = state.clone(); applied_entry(&mut s, rule_id).applied += 1.0; s }
pub fn record_violation(state: &LearningState, rule_id: &str, task: &str, session: &str, at: &str) -> LearningState {
    let mut s = state.clone();
    applied_entry(&mut s, rule_id).violated.push(Violation { task: task.into(), session: session.into(), at: at.into() });
    s
}
pub fn set_status(state: &LearningState, id: &str, status: &str) -> LearningState {
    let mut s = state.clone();
    let mut rejected_key = None;
    if let Some(p) = s.proposals.iter_mut().find(|x| x.id == id) {
        if p.status == "open" { p.status = status.into(); if status == "rejected" { rejected_key = Some((p.key.clone(), p.evidence.len() as f64)); } }
    }
    // s.suppressed["__proto__"] = n is a no-op in JS
    if let Some((k, n)) = rejected_key { if k != "__proto__" { s.suppressed.insert(k, n); } }
    s
}

// ---- rendering and approval --------------------------------------------------------------------------------------------------
fn line(s: &str, max: usize) -> String { md_safe(&take_u16(&clean(s), max)) }
pub fn render_proposal(p: &LProposal) -> Result<String, String> {
    static ID: LazyLock<Regex> = LazyLock::new(|| re(r"^[A-Za-z0-9][A-Za-z0-9-]{0,60}$"));
    let mut texts: Vec<&str> = vec![&p.id, &p.rule, &p.key, p.target.as_deref().unwrap_or("")];
    for e in &p.evidence { texts.extend([e.task.as_str(), e.session.as_str(), e.r#ref.as_str()]); }
    if texts.iter().any(|t| has_secret(t)) { return Err("proposal text looks like it holds a secret; refused".into()); }
    if !ID.is_match(&p.id) { return Err("bad proposal id".into()); }
    let ev = p.evidence.iter().map(|e| format!("- task: {}, session: {}, ref: {}", line(&e.task, 100), line(&e.session, 100), line(&e.r#ref, 200))).collect::<Vec<_>>().join("\n");
    Ok([
        "---".to_string(), format!("id: {}", p.id), format!("kind: {}", p.kind), format!("status: {}", p.status), format!("created: {}", p.created), format!("evidence: {}", p.evidence.len()), "---".into(), String::new(),
        format!("# Proposal {}", p.id), String::new(),
        if p.kind == "retire" { format!("## Proposed change: retire rule {}", line(p.target.as_deref().unwrap_or(""), 60)) } else { "## Proposed change: new instruction memory".into() }, String::new(),
        format!("> {}", line(&p.rule, MAX_TEXT)), String::new(), "## Evidence".into(), ev, String::new(),
    ].join("\n"))
}

/// The memory Proposal that approval would write. Needs an explicit approver; writes nothing.
pub fn proposal_to_memory(p: &LProposal, approved_by: &str) -> Result<Proposal, String> {
    static DASHES: LazyLock<Regex> = LazyLock::new(|| re(r"[^a-z0-9]+"));
    let by = js_trim(approved_by);
    if by.is_empty() { return Err("an explicit approver is required".into()); }
    if p.kind != "raise" { return Err("retire proposals retract the rule; use retract()".into()); }
    if has_secret(&p.rule) { return Err("rule looks like it holds a secret".into()); }
    let slug = take_u16(DASHES.replace_all(&p.key, "-").trim_matches('-'), 60);
    Ok(Proposal {
        r#type: "instruction".into(), scope: "global".into(), subject: format!("rule.{}", if slug.is_empty() { "x" } else { &slug }), claim: clean(&p.rule),
        source: ProposalSource { kind: "user".into(), r#ref: format!("proposal:{}", p.id), agent: None, model: None, task: None, session: None },
        confidence: Some("high".into()), approved_by: Some(take_u16(by, 100)), valid_from: None, valid_to: None,
    })
}
