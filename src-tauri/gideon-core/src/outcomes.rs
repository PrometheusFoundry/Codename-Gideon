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
