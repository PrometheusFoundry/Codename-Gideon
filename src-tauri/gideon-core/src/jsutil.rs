//! Small JavaScript-semantics helpers shared by the memory, recall, memorycli, learning and learningio ports (one copy).
use crate::outcomes::WS;
use regex::Regex;
use serde_json::Value;
use std::cmp::Ordering;
use std::sync::LazyLock;

pub fn is_js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}' | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}')
}
pub fn js_trim(s: &str) -> &str { s.trim_matches(is_js_space) }
pub fn js_trim_end(s: &str) -> &str { s.trim_end_matches(is_js_space) }
/// JS `.length`.
pub fn u16len(s: &str) -> usize { s.encode_utf16().count() }
pub fn re(p: &str) -> Regex { Regex::new(p).unwrap_or_else(|e| panic!("bad regex {p}: {e}")) }
pub fn ws_runs_to_space(s: &str) -> String {
    static R: LazyLock<Regex> = LazyLock::new(|| re(&format!("[{WS}]+")));
    R.replace_all(s, " ").into_owned()
}
/// `s.replace(/\s+/g, " ").trim()`
pub fn one_line(s: &str) -> String { js_trim(&ws_runs_to_space(s)).to_string() }

/// JS `s.slice(a, b)` over UTF-16 units. Rust cannot hold a lone surrogate, so a pair cut in half drops that half (recorded divergence).
pub fn slice_u16(s: &str, a: usize, b: usize) -> String {
    let mut n = 0usize;
    let mut out = String::new();
    for c in s.chars() {
        let w = c.len_utf16();
        let (lo, hi) = (n, n + w);
        n = hi;
        if lo >= a && hi <= b { out.push(c); }
        if lo >= b { break; }
    }
    out
}
/// JS `s.slice(0, n)`.
pub fn take_u16(s: &str, n: usize) -> String { slice_u16(s, 0, n) }
/// JS `s.padEnd(n)`.
pub fn pad_end(s: &str, n: usize) -> String {
    let l = u16len(s);
    if l >= n { s.to_string() } else { format!("{s}{}", " ".repeat(n - l)) }
}

// ---- Date.parse ------------------------------------------------------------------------------------------------------
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}
/// `Date.parse` for ISO 8601 forms (date, date-time, offsets). Anything else is NaN. A date-time with no offset is read as UTC
/// (JS reads it as local time; recorded divergence, identical when the machine runs in UTC).
pub fn date_parse(s: &str) -> f64 {
    static R: LazyLock<Regex> = LazyLock::new(|| re(r"^([+-][0-9]{6}|[0-9]{4})(?:-([0-9]{2})(?:-([0-9]{2}))?)?(?:[Tt ]([0-9]{2}):([0-9]{2})(?::([0-9]{2})(?:\.([0-9]+))?)?(Z|z|[+-][0-9]{2}:?[0-9]{2})?)?$"));
    let Some(c) = R.captures(s) else { return f64::NAN };
    let n = |i: usize| c.get(i).map_or(0i64, |m| m.as_str().parse::<i64>().unwrap());
    let ys = &c[1];
    if ys == "-000000" { return f64::NAN; }
    let y: i64 = ys.parse().unwrap();
    let (mo, d) = (if c.get(2).is_some() { n(2) } else { 1 }, if c.get(3).is_some() { n(3) } else { 1 });
    if !(1..=12).contains(&mo) || !(1..=31).contains(&d) { return f64::NAN; }
    let (h, mi, se) = (n(4), n(5), n(6));
    let ms: i64 = c.get(7).map_or(0, |m| format!("{:0<3}", m.as_str())[..3].parse().unwrap());
    if mi > 59 || se > 59 || h > 24 || (h == 24 && (mi, se, ms) != (0, 0, 0)) { return f64::NAN; }
    let off = match c.get(8).map(|m| m.as_str()) {
        Some(t) if t.len() > 1 => {
            let t = t.replace(':', "");
            let (oh, om): (i64, i64) = (t[1..3].parse().unwrap(), t[3..5].parse().unwrap());
            if oh > 23 || om > 59 { return f64::NAN; }
            (if t.starts_with('-') { -1 } else { 1 }) * (oh * 60 + om)
        }
        _ => 0,
    };
    let day = days_from_civil(y, mo, 1) + d - 1;
    let t = (((day * 24 + h) * 60 + mi - off) * 60 + se) * 1000 + ms;
    if t.abs() > 8_640_000_000_000_000 { f64::NAN } else { t as f64 }
}

// ---- Value conversions ----------------------------------------------------------------------------------------------------
/// JS `String(v)` for a parsed JSON value.
pub fn to_js_string(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::String(s) => s.clone(),
        Value::Number(_) => crate::memory::js_stringify(v),
        Value::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { to_js_string(x) }).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}
/// JS `Number(string)`.
pub fn str_to_number(s: &str) -> f64 {
    static DEC: LazyLock<Regex> = LazyLock::new(|| re(r"^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$"));
    let t = js_trim(s);
    if t.is_empty() { return 0.0; }
    match t {
        "Infinity" | "+Infinity" => return f64::INFINITY,
        "-Infinity" => return f64::NEG_INFINITY,
        _ => {}
    }
    for (p, radix) in [("0x", 16), ("0X", 16), ("0o", 8), ("0O", 8), ("0b", 2), ("0B", 2)] {
        if let Some(r) = t.strip_prefix(p) {
            if r.is_empty() || !r.chars().all(|c| c.is_digit(radix)) { return f64::NAN; }
            return r.chars().fold(0.0, |a, c| a * radix as f64 + c.to_digit(radix).unwrap() as f64);
        }
    }
    if DEC.is_match(t) { t.parse().unwrap_or(f64::NAN) } else { f64::NAN }
}
/// JS `Number(v)` for a parsed JSON value (undefined is handled by the caller).
pub fn to_js_number(v: &Value) -> f64 {
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => *b as u8 as f64,
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => str_to_number(s),
        Value::Array(_) => str_to_number(&to_js_string(v)),
        Value::Object(_) => f64::NAN,
    }
}
/// JS `Math.max(a, b)` (NaN wins).
pub fn js_max(a: f64, b: f64) -> f64 { if a.is_nan() || b.is_nan() { f64::NAN } else { a.max(b) } }
/// JS `Math.round` for the values used here.
pub fn js_round(x: f64) -> f64 { (x + 0.5).floor() }
pub fn num(x: f64) -> Value { serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number) }

// ---- object key order -----------------------------------------------------------------------------------------------------
fn is_index_key(k: &str) -> Option<u64> {
    if k == "0" { return Some(0); }
    let b = k.as_bytes();
    if b.is_empty() || b[0] == b'0' || b.len() > 10 || !b.iter().all(u8::is_ascii_digit) { return None; }
    k.parse::<u64>().ok().filter(|n| *n < 4_294_967_295)
}
/// Entries in the order a JS object enumerates them: integer-like keys ascending first, then the rest in insertion order.
pub fn js_key_order<'a, V>(entries: &'a [(String, V)]) -> Vec<&'a (String, V)> {
    let mut ints: Vec<(u64, &(String, V))> = entries.iter().filter_map(|e| is_index_key(&e.0).map(|n| (n, e))).collect();
    ints.sort_by_key(|x| x.0);
    ints.into_iter().map(|x| x.1).chain(entries.iter().filter(|e| is_index_key(&e.0).is_none())).collect()
}

/// `JSON.stringify(v, null, indent)` with a one-space-per-level style, like `JSON.stringify(s, null, 1)`.
pub fn js_pretty(v: &Value, level: usize) -> String {
    let pad = |n: usize| " ".repeat(n);
    match v {
        Value::Array(a) if !a.is_empty() => format!("[\n{}\n{}]", a.iter().map(|x| format!("{}{}", pad(level + 1), js_pretty(x, level + 1))).collect::<Vec<_>>().join(",\n"), pad(level)),
        Value::Object(o) if !o.is_empty() => format!("{{\n{}\n{}}}", o.iter().map(|(k, x)| format!("{}{}: {}", pad(level + 1), crate::memory::js_stringify(&Value::String(k.clone())), js_pretty(x, level + 1))).collect::<Vec<_>>().join(",\n"), pad(level)),
        _ => crate::memory::js_stringify(v),
    }
}

// ---- localeCompare ------------------------------------------------------------------------------------------------------------
/// ASCII order of ICU's root collation, read off Node's `localeCompare` (letters: a < A < b < B ...).
const ORDER: &str = "\t\n\u{b}\u{c}\r _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$0123456789";
/// (primary, tertiary) of one char. Controls are ignorable. Non-ASCII is an approximation (UNVERIFIED): letters after `z` by code point, other symbols before digits.
fn weight(c: char) -> Option<(u32, u32)> {
    if c.is_ascii_alphabetic() { return Some((1000 + (c.to_ascii_lowercase() as u32 - 'a' as u32), c.is_ascii_uppercase() as u32)); }
    if let Some(i) = ORDER.chars().position(|x| x == c) { return Some((i as u32, 0)); }
    if c.is_ascii() { return None; }
    Some(if c.is_alphabetic() { (2000 + c as u32, 0) } else { (100 + (c as u32 % 800), 0) })
}
/// `a.localeCompare(b)` for the default collation: primary weights first, then case (lowercase first).
pub fn locale_compare(a: &str, b: &str) -> Ordering {
    let wa: Vec<_> = a.chars().filter_map(weight).collect();
    let wb: Vec<_> = b.chars().filter_map(weight).collect();
    wa.iter().map(|w| w.0).cmp(wb.iter().map(|w| w.0)).then_with(|| wa.iter().map(|w| w.1).cmp(wb.iter().map(|w| w.1)))
}
/// JS `a < b` string order (UTF-16 code units).
pub fn cmp_u16(a: &str, b: &str) -> Ordering { a.encode_utf16().cmp(b.encode_utf16()) }
