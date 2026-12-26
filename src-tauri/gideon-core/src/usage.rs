//! Usage page maths, ported from src/usage.ts, `parseUsageLog` in src/budget.ts and the price table in src/models.ts.
//! All numbers are f64, as in JavaScript, and every sum adds in the TS order so the floats match. `summarize` is the contract of the
//! `usage_summary` Tauri command (tests/parity/gen-usage.ts holds the TS side).
use crate::jsutil::js_trim;
use serde_json::{Map, Value, json};
use std::collections::HashMap;

const H: f64 = 3_600_000.0;
const DAY: f64 = 24.0 * H;

#[derive(Clone, Debug, PartialEq)]
pub struct ClaudeRow { pub at: f64, pub model: String, pub input: f64, pub output: f64, pub cache_read: f64, pub cache_write_5m: f64, pub cache_write_1h: f64 }
#[derive(Clone, Debug, PartialEq)]
pub struct LlmRow { pub at: f64, pub provider: String, pub model: String, pub ok: bool, pub tokens: f64 }
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Totals { pub calls: f64, pub fresh: f64, pub cached: f64, pub cost_usd: f64, pub unpriced: f64 }
#[derive(Clone, Debug)]
pub struct DayBound { pub day: String, pub start: f64, pub end: f64 }
#[derive(Clone, Copy, Debug)]
pub struct Price { pub input: f64, pub write5m: f64, pub write1h: f64, pub read: f64, pub output: f64 }

/// Copy of PRICES in src/models.ts (USD per million tokens, fetched 2026-11-07). The parity fixture carries the TS table; a test fails if they differ.
pub const PRICES: [(&str, Price); 13] = [
    ("claude-opus-5-6", Price { input: 4.0, write5m: 5.0, write1h: 8.0, read: 0.2, output: 20.0 }),
    ("claude-opus-5-5", Price { input: 4.0, write5m: 5.0, write1h: 8.0, read: 0.2, output: 20.0 }),
    ("claude-opus-5", Price { input: 5.0, write5m: 6.25, write1h: 10.0, read: 0.5, output: 25.0 }),
    ("claude-opus-4-8", Price { input: 5.0, write5m: 6.25, write1h: 10.0, read: 0.5, output: 25.0 }),
    ("claude-opus-4-7", Price { input: 5.0, write5m: 6.25, write1h: 10.0, read: 0.5, output: 25.0 }),
    ("claude-opus-4-6", Price { input: 5.0, write5m: 6.25, write1h: 10.0, read: 0.5, output: 25.0 }),
    ("claude-opus-4-5", Price { input: 5.0, write5m: 6.25, write1h: 10.0, read: 0.5, output: 25.0 }),
    ("claude-sonnet-5-6", Price { input: 2.0, write5m: 2.5, write1h: 4.0, read: 0.1, output: 10.0 }),
    ("claude-sonnet-5-5", Price { input: 2.0, write5m: 2.5, write1h: 4.0, read: 0.1, output: 10.0 }),
    ("claude-sonnet-5", Price { input: 2.0, write5m: 2.5, write1h: 4.0, read: 0.2, output: 10.0 }),
    ("claude-sonnet-4-6", Price { input: 3.0, write5m: 3.75, write1h: 6.0, read: 0.3, output: 15.0 }),
    ("claude-sonnet-4-5", Price { input: 3.0, write5m: 3.75, write1h: 6.0, read: 0.3, output: 15.0 }),
    ("claude-haiku-5-5", Price { input: 0.1, write5m: 0.125, write1h: 0.2, read: 0.01, output: 0.5 }),
];

// ---- JS value helpers -------------------------------------------------------------------------------------------------
/// `num(v)`: a finite number above 0, else 0.
fn num(v: &Value) -> f64 { match v { Value::Number(n) => n.as_f64().filter(|x| x.is_finite() && *x > 0.0).unwrap_or(0.0), _ => 0.0 } }
fn get<'a>(v: &'a Value, k: &str) -> &'a Value { v.get(k).unwrap_or(&Value::Null) }
/// JS `Number.prototype.toString` for the cases that occur in ids: integers print without a fraction. Exponent forms (below 1e-6, from 1e21) print
/// as Rust prints them: recorded divergence, only for a number used as a model or provider name.
fn js_num(x: f64) -> String { if x == x.trunc() && x.abs() < 1e21 { format!("{}", x as i128) } else { format!("{x}") } }
/// JS `String(v)` for a JSON value (`null` elements inside arrays print as empty).
fn js_string(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.as_f64().map(js_num).unwrap_or_default(),
        Value::Bool(b) => b.to_string(),
        Value::Null => String::new(),
        Value::Array(a) => a.iter().map(js_string).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}
/// `String(v ?? dflt)`.
fn js_string_or(v: &Value, dflt: &str) -> String { if v.is_null() { dflt.into() } else { js_string(v) } }
/// A number for JSON output; JSON.stringify writes non-finite numbers as null.
fn jn(x: f64) -> Value { serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number) }

// ---- rows -------------------------------------------------------------------------------------------------------------
/// Rows from Rust (snake_case). Anything that is not a row with a usable time is dropped.
pub fn claude_rows(raw: &[Value]) -> Vec<ClaudeRow> {
    raw.iter().filter(|o| o.is_object() && num(get(o, "at")) > 0.0).map(|o| ClaudeRow {
        at: num(get(o, "at")), model: js_string_or(get(o, "model"), ""), input: num(get(o, "input")), output: num(get(o, "output")),
        cache_read: num(get(o, "cache_read")), cache_write_5m: num(get(o, "cache_write_5m")), cache_write_1h: num(get(o, "cache_write_1h")),
    }).collect()
}

/// One JSON object per line; blank, garbled or non-object lines are skipped. `at` is unix seconds in the file, ms in the rows.
pub fn parse_usage_log(text: &str) -> Vec<LlmRow> {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut rows = vec![];
    for (i, l) in lines.iter().enumerate() {
        let line = if i + 1 < lines.len() { l.strip_suffix('\r').unwrap_or(l) } else { l }; // /\r?\n/: the last piece has no newline after it
        if js_trim(line).is_empty() { continue; }
        let Ok(o) = serde_json::from_str::<Value>(line) else { continue };
        let Some(at) = get(&o, "at").as_f64().filter(|x| x.is_finite()).filter(|_| o.is_object()) else { continue };
        let u = get(&o, "usage");
        let (total, prompt, comp) = (num(get(u, "total_tokens")), num(get(u, "prompt_tokens")), num(get(u, "completion_tokens")));
        rows.push(LlmRow { at: at * 1000.0, provider: js_string_or(get(&o, "provider"), "unknown"), model: js_string_or(get(&o, "model"), ""), ok: get(&o, "ok") != &Value::Bool(false), tokens: if total != 0.0 { total } else { prompt + comp } });
    }
    rows
}

// ---- prices -----------------------------------------------------------------------------------------------------------
/// Longest listed prefix of the model id. The rest of the id may only be a date stamp ("-20260101").
pub fn price_for(model: &str) -> Option<Price> {
    PRICES.iter().filter(|(k, _)| model == *k || model.strip_prefix(k).and_then(|r| r.strip_prefix('-')).is_some_and(|d| d.len() == 8 && d.bytes().all(|b| b.is_ascii_digit())))
        .max_by_key(|(k, _)| k.len()).map(|(_, p)| *p)
}
/// USD for one row, or None when the model has no listed price. Never a guess.
pub fn cost_of(r: &ClaudeRow) -> Option<f64> {
    price_for(&r.model).map(|p| (r.input * p.input + r.output * p.output + r.cache_read * p.read + r.cache_write_5m * p.write5m + r.cache_write_1h * p.write1h) / 1e6)
}

// ---- totals -----------------------------------------------------------------------------------------------------------
fn add_claude(t: &mut Totals, r: &ClaudeRow) {
    let c = cost_of(r);
    t.calls += 1.0; t.fresh += r.input + r.output; t.cached += r.cache_read + r.cache_write_5m + r.cache_write_1h;
    match c { None => t.unpriced += 1.0, Some(c) => t.cost_usd += c }
}
fn add_llm(t: &mut Totals, r: &LlmRow) { if r.ok { t.calls += 1.0; t.fresh += r.tokens; if r.provider == "antigravity" { t.unpriced += 1.0; } } }

/// Per model id over [since, until), in first-seen order. Claude cost comes only from Claude rows.
pub fn totals(rows: &[ClaudeRow], llm: &[LlmRow], since: f64, until: f64) -> Vec<(String, Totals)> {
    let (mut out, mut at): (Vec<(String, Totals)>, HashMap<String, usize>) = (vec![], HashMap::new());
    let mut slot = |m: &str, out: &mut Vec<(String, Totals)>| *at.entry(m.to_string()).or_insert_with(|| { out.push((m.to_string(), Totals::default())); out.len() - 1 });
    for r in rows.iter().filter(|r| r.at >= since && r.at < until) { let i = slot(&r.model, &mut out); add_claude(&mut out[i].1, r); }
    for r in llm.iter().filter(|r| r.at >= since && r.at < until) { let i = slot(&r.model, &mut out); add_llm(&mut out[i].1, r); }
    out
}
fn add_totals(a: &mut Totals, x: &Totals) { a.calls += x.calls; a.fresh += x.fresh; a.cached += x.cached; a.cost_usd += x.cost_usd; a.unpriced += x.unpriced; }
fn sum(rows: &[ClaudeRow], llm: &[LlmRow], a: f64, b: f64) -> Totals {
    let mut t = Totals::default();
    for (_, x) in totals(rows, llm, a, b) { add_totals(&mut t, &x); }
    t
}
fn totals_json(t: &Totals) -> Value { json!({ "calls": jn(t.calls), "fresh": jn(t.fresh), "cached": jn(t.cached), "costUsd": jn(t.cost_usd), "unpriced": jn(t.unpriced) }) }
fn totals_map_json(l: &[(String, Totals)]) -> Value { Value::Object(l.iter().map(|(k, t)| (k.clone(), totals_json(t))).collect::<Map<_, _>>()) }

/// One total per local day window, oldest first.
pub fn by_day(rows: &[ClaudeRow], llm: &[LlmRow], days: &[DayBound]) -> Vec<(String, Totals)> { days.iter().map(|d| (d.day.clone(), sum(rows, llm, d.start, d.end))).collect() }

pub struct Window5h { pub start_ms: f64, pub end_ms: f64, pub live: bool, pub total: Totals }
/// Estimated 5 h window: a block starts at the first row and runs 5 h; the next row at or after its end starts a new block. Local activity only.
pub fn window_5h(rows: &[ClaudeRow], now: f64) -> Option<Window5h> {
    let mut at: Vec<f64> = rows.iter().map(|r| r.at).filter(|t| *t <= now).collect();
    at.sort_by(|a, b| a.total_cmp(b));
    let mut start = *at.first()?;
    for t in &at { if *t >= start + 5.0 * H { start = *t; } }
    let (end, mut total) = (start + 5.0 * H, Totals::default());
    for r in rows.iter().filter(|r| r.at >= start && r.at < end && r.at <= now) { add_claude(&mut total, r); }
    Some(Window5h { start_ms: start, end_ms: end, live: now < end, total })
}
/// Rolling [now - 7 d, now].
pub fn window_7d(rows: &[ClaudeRow], now: f64) -> Totals {
    let kept: Vec<ClaudeRow> = rows.iter().filter(|r| r.at <= now).cloned().collect();
    sum(&kept, &[], now - 7.0 * DAY, f64::INFINITY)
}

// ---- limits file ------------------------------------------------------------------------------------------------------
/// ~/.paddock/claude-limits.json is untrusted: numbers only, pct clamped to 0-100, a window whose reset has passed is dropped.
pub fn limits_view(raw: &str, now: f64) -> Value {
    let none = || json!({ "state": "none" });
    let Ok(o) = serde_json::from_str::<Value>(raw) else { return none() };
    let w0 = num(get(&o, "written_at"));
    let w = if w0 > 0.0 && w0 < 1e11 { w0 * 1000.0 } else { w0 };
    if w > now + 60000.0 || w == 0.0 { return none(); }
    let win = |x: &Value| -> Option<Value> {
        let (used, reset) = (get(x, "used_percentage").as_f64().filter(|v| v.is_finite()), get(x, "resets_at").as_f64().filter(|v| v.is_finite()));
        let (used, resets_at) = (used?, reset? * 1000.0);
        (resets_at > now).then(|| json!({ "pct": jn(used.max(0.0).min(100.0)), "resetsAt": jn(resets_at) }))
    };
    let rl = get(&o, "rate_limits");
    let mut m = Map::new();
    m.insert("state".into(), "ok".into());
    m.insert("ageMs".into(), jn((now - w).max(0.0)));
    if let Some(v) = win(get(rl, "five_hour")) { m.insert("fiveHour".into(), v); }
    if let Some(v) = win(get(rl, "seven_day")) { m.insert("sevenDay".into(), v); }
    Value::Object(m)
}

// ---- the summary ------------------------------------------------------------------------------------------------------
/// Everything the Usage page shows, computed once per scan: Claude totals today, per model and window over the last 7 days, the limits view,
/// per-day buckets for Claude, NVIDIA and Ollama, and per-model last-used and failure facts.
pub fn summarize(rows: &[ClaudeRow], llm: &[LlmRow], limits_raw: &str, now: f64, today_start: f64, days: &[DayBound]) -> Value {
    let since = now - 7.0 * DAY;
    let is_claude = |k: &str| { let k = k.to_lowercase(); ["claude", "opus", "sonnet", "haiku"].iter().any(|w| k.contains(w)) };
    let mut today = Totals::default();
    for (_, t) in totals(rows, llm, today_start, f64::INFINITY).iter().filter(|(k, _)| is_claude(k)) { add_totals(&mut today, t); }
    let by = |l: &[LlmRow], p: &str| -> Value { let sel: Vec<LlmRow> = l.iter().filter(|r| r.provider == p).cloned().collect(); day_json(&by_day(&[], &sel, days)) };
    let mut facts: Vec<(String, [f64; 5])> = vec![];
    let mut at: HashMap<String, usize> = HashMap::new();
    let mut slot = |m: &str, f: &mut Vec<(String, [f64; 5])>| *at.entry(m.to_string()).or_insert_with(|| { f.push((m.to_string(), [0.0; 5])); f.len() - 1 });
    for r in rows { let i = slot(&r.model, &mut facts); let x = &mut facts[i].1; x[1] = x[1].max(r.at); if r.at >= since { x[0] = x[0].max(r.at); } }
    for r in llm { let i = slot(&r.model, &mut facts); let x = &mut facts[i].1; x[3] = x[3].max(r.at); if r.at >= since { x[2] = x[2].max(r.at); if !r.ok { x[4] += 1.0; } } }
    let facts = Value::Object(facts.iter().map(|(k, x)| (k.clone(), json!({ "claudeLast7": jn(x[0]), "claudeLastAll": jn(x[1]), "llmLast7": jn(x[2]), "llmLastAll": jn(x[3]), "llmFail7": jn(x[4]) }))).collect());
    let mut m = Map::new();
    m.insert("nowMs".into(), jn(now));
    m.insert("claudeToday".into(), totals_json(&today));
    m.insert("tot7".into(), totals_map_json(&totals(rows, llm, since, f64::INFINITY)));
    m.insert("w7".into(), totals_json(&window_7d(rows, now)));
    if let Some(w) = window_5h(rows, now) { m.insert("w5".into(), json!({ "startMs": jn(w.start_ms), "endMs": jn(w.end_ms), "live": w.live, "total": totals_json(&w.total) })); }
    m.insert("limits".into(), limits_view(limits_raw, now));
    m.insert("days".into(), json!({ "claude": day_json(&by_day(rows, &[], days)), "nvidia": by(llm, "nvidia"), "ollama": by(llm, "ollama") }));
    m.insert("facts".into(), facts);
    Value::Object(m)
}
fn day_json(l: &[(String, Totals)]) -> Value { Value::Array(l.iter().map(|(d, t)| json!({ "day": d, "total": totals_json(t) })).collect()) }

/// `summarize` from the raw inputs the fixture holds: Rust scan rows as JSON objects, the log text, the limits text.
pub fn summarize_json(input: &Value) -> Value {
    let rows = claude_rows(get(input, "rows").as_array().map_or(&[][..], |a| a.as_slice()));
    let days: Vec<DayBound> = get(input, "days").as_array().map_or(vec![], |a| a.iter().map(|d| DayBound { day: js_string(get(d, "day")), start: get(d, "start").as_f64().unwrap_or(0.0), end: get(d, "end").as_f64().unwrap_or(0.0) }).collect());
    summarize(&rows, &parse_usage_log(get(input, "logText").as_str().unwrap_or("")), get(input, "limitsRaw").as_str().unwrap_or(""), get(input, "nowMs").as_f64().unwrap_or(0.0), get(input, "todayStartMs").as_f64().unwrap_or(0.0), &days)
}

// ---- history (Usage page periods) -------------------------------------------------------------------------------------
/// Every estimated 5 h block of Claude activity, oldest first, at most the newest `max`. Same block rule as `window_5h`.
pub fn sessions(rows: &[ClaudeRow], now: f64, max: usize) -> Vec<Window5h> {
    let mut kept: Vec<&ClaudeRow> = rows.iter().filter(|r| r.at <= now).collect();
    kept.sort_by(|a, b| a.at.total_cmp(&b.at));
    let mut out: Vec<Window5h> = vec![];
    for r in kept {
        if out.last().is_none_or(|w| r.at >= w.end_ms) { out.push(Window5h { start_ms: r.at, end_ms: r.at + 5.0 * H, live: false, total: Totals::default() }); }
        let w = out.last_mut().expect("a block was just pushed");
        add_claude(&mut w.total, r);
    }
    for w in &mut out { w.live = now < w.end_ms; }
    let skip = out.len().saturating_sub(max);
    out.drain(..skip);
    out
}

/// `sessions`, but the current block is the plan's real 5 h window `anchor` = (start, end) when it is still running (from the status line bridge: resets_at - 5 h .. resets_at).
/// Rows before the anchor form the estimated blocks; the last of those is cut off where the real window starts.
pub fn sessions_anchored(rows: &[ClaudeRow], now: f64, max: usize, anchor: Option<(f64, f64)>) -> Vec<Window5h> {
    let Some((a, b)) = anchor.filter(|(a, b)| a.is_finite() && b.is_finite() && *a < *b && *a <= now && now < *b) else { return sessions(rows, now, max) };
    let before: Vec<ClaudeRow> = rows.iter().filter(|r| r.at < a).cloned().collect();
    let mut out = sessions(&before, now, max.saturating_sub(1));
    if let Some(w) = out.last_mut() { w.end_ms = w.end_ms.min(a); w.live = false; }
    let mut total = Totals::default();
    for r in rows.iter().filter(|r| r.at >= a && r.at < b && r.at <= now) { add_claude(&mut total, r); }
    out.push(Window5h { start_ms: a, end_ms: b, live: true, total });
    out
}

/// Daily buckets for the long views: a day with scanned activity takes the scan (transcripts are complete for it); a day without keeps what an
/// earlier run stored, because Claude Code deletes old transcripts (30 days by default). Returns the merged days and the store to write back
/// (only days with calls, newest `keep`).
pub fn merge_days(scanned: &[(String, Totals)], stored: &[(String, Totals)], requested: &[String], keep: usize) -> (Vec<(String, Totals)>, Vec<(String, Totals)>) {
    let mut all: Vec<(String, Totals)> = stored.to_vec();
    for (d, t) in scanned.iter().filter(|(_, t)| t.calls > 0.0) {
        match all.iter_mut().find(|(k, _)| k == d) { Some(x) => x.1 = *t, None => all.push((d.clone(), *t)) }
    }
    all.sort_by(|a, b| a.0.cmp(&b.0));
    let merged = requested.iter().map(|d| (d.clone(), all.iter().find(|(k, _)| k == d).map(|x| x.1).unwrap_or_default())).collect();
    let skip = all.len().saturating_sub(keep);
    all.drain(..skip);
    (merged, all)
}

pub fn totals_to_json(t: &Totals) -> Value { totals_json(t) }
pub fn totals_from_json(v: &Value) -> Totals { Totals { calls: num(get(v, "calls")), fresh: num(get(v, "fresh")), cached: num(get(v, "cached")), cost_usd: num(get(v, "costUsd")), unpriced: num(get(v, "unpriced")) } }
pub fn sessions_json(l: &[Window5h]) -> Value { Value::Array(l.iter().map(|w| json!({ "startMs": jn(w.start_ms), "endMs": jn(w.end_ms), "live": w.live, "total": totals_json(&w.total) })).collect()) }

#[cfg(test)]
mod history_tests {
    use super::*;
    fn row(at: f64) -> ClaudeRow { ClaudeRow { at, model: "claude-sonnet-5-5".into(), input: 10.0, output: 5.0, cache_read: 0.0, cache_write_5m: 0.0, cache_write_1h: 0.0 } }
    fn t(calls: f64, fresh: f64) -> Totals { Totals { calls, fresh, ..Totals::default() } }
    #[test]
    fn sessions_split_at_five_hours_and_keep_the_newest() {
        let rows = [row(0.0), row(H), row(5.0 * H), row(6.0 * H), row(20.0 * H)];
        let s = sessions(&rows, 21.0 * H, 10);
        assert_eq!(s.iter().map(|w| (w.start_ms, w.total.calls)).collect::<Vec<_>>(), vec![(0.0, 2.0), (5.0 * H, 2.0), (20.0 * H, 1.0)]);
        assert!(s[2].live && !s[1].live);
        assert_eq!(sessions(&rows, 21.0 * H, 1).len(), 1);
        assert!(sessions(&rows, -1.0, 5).is_empty());
    }
    #[test]
    fn anchored_block_replaces_the_estimate_and_cuts_the_one_before() {
        let rows = [row(0.0), row(H), row(10.0 * H), row(11.0 * H)];
        let s = sessions_anchored(&rows, 12.0 * H, 9, Some((9.0 * H, 14.0 * H)));
        assert_eq!(s.iter().map(|w| (w.start_ms, w.end_ms, w.live, w.total.calls)).collect::<Vec<_>>(), vec![(0.0, 5.0 * H, false, 2.0), (9.0 * H, 14.0 * H, true, 2.0)]);
        assert_eq!(sessions_anchored(&rows, 12.0 * H, 9, Some((9.0 * H, 11.0 * H))).len(), sessions(&rows, 12.0 * H, 9).len()); // window already over: plain estimate
        assert_eq!(sessions_anchored(&rows, 12.0 * H, 9, None).len(), sessions(&rows, 12.0 * H, 9).len());
    }
    #[test]
    fn last_block_matches_window_5h() {
        let rows = [row(0.0), row(H), row(5.0 * H), row(7.0 * H)];
        let (w, s) = (window_5h(&rows, 8.0 * H).unwrap(), sessions(&rows, 8.0 * H, 9));
        assert_eq!((s.last().unwrap().start_ms, s.last().unwrap().total.fresh), (w.start_ms, w.total.fresh));
    }
    #[test]
    fn merge_prefers_scan_keeps_old_days_and_trims_the_store() {
        let stored = vec![("2026-01-01".to_string(), t(3.0, 30.0)), ("2026-01-02".to_string(), t(1.0, 10.0))];
        let scanned = vec![("2026-01-02".to_string(), t(2.0, 20.0)), ("2026-01-03".to_string(), Totals::default())];
        let req: Vec<String> = ["2026-01-01", "2026-01-02", "2026-01-03"].iter().map(|s| s.to_string()).collect();
        let (m, store) = merge_days(&scanned, &stored, &req, 5);
        assert_eq!(m.iter().map(|x| x.1.fresh).collect::<Vec<_>>(), vec![30.0, 20.0, 0.0]);
        assert_eq!(store.len(), 2);
        assert_eq!(merge_days(&scanned, &stored, &req, 1).1[0].0, "2026-01-02");
    }
}
