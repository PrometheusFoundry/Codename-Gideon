//! Port of the parts of src/patterns.ts that memorycli needs: cleanPatterns and vaultProjectDir (projectFolder lives in memory.rs).
use crate::jsutil::*;
use crate::memory::project_folder;
use crate::outcomes::{WS, redact};
use regex::Regex;
use std::collections::HashSet;
use std::sync::LazyLock;

pub const MAX_ENTRY_LINES: usize = 4;
const MAX_ENTRY_CHARS: usize = 1200;

#[derive(Debug, PartialEq)]
pub struct PatternResult { pub text: String, pub kept: usize, pub cleaned: usize, pub dropped: usize }

pub fn vault_project_dir(board: &str) -> String { format!("Gideon/Projects/{}", project_folder(board)) }

/// `text.split(/^(?=## )/m).filter((c) => c.startsWith("## "))`: `^` in a multiline regex also follows \r, U+2028 and U+2029.
pub fn split_entries(text: &str) -> Vec<String> {
    let mut starts = vec![];
    let mut prev: Option<char> = None;
    for (i, c) in text.char_indices() {
        if text[i..].starts_with("## ") && prev.is_none_or(|p| matches!(p, '\n' | '\r' | '\u{2028}' | '\u{2029}')) { starts.push(i); }
        prev = Some(c);
    }
    starts.iter().enumerate().map(|(k, &a)| text[a..starts.get(k + 1).copied().unwrap_or(text.len())].to_string()).collect()
}

pub fn clean_patterns(text: &str) -> PatternResult {
    static BRIEF: LazyLock<Regex> = LazyLock::new(|| re(&format!(r"^[{WS}]*[-*]?[{WS}]*((?i-u:goal|files|do|constraints|ownership|done when|return|skill))[{WS}]*:")));
    static CRLF: LazyLock<Regex> = LazyLock::new(|| re(r"\r\n?"));
    let text = CRLF.replace_all(text, "\n");
    let (mut out, mut kept, mut cleaned, mut dropped) = (vec![], 0, 0, 0);
    for chunk in split_entries(&text) {
        let mut parts = chunk.split('\n');
        let head = parts.next().unwrap();
        let lines: Vec<&str> = parts.map(js_trim_end).filter(|l| !js_trim(l).is_empty()).collect();
        let field = |l: &str| BRIEF.captures(l).map(|c| c[1].to_ascii_lowercase());
        let keys: HashSet<String> = lines.iter().filter_map(|l| field(l)).collect();
        let body: Vec<&str> = if keys.len() >= 2 { lines.iter().copied().filter(|l| !BRIEF.is_match(l)).collect() } else { lines.clone() };
        if body.len() != lines.len() { cleaned += 1; }
        let entry = std::iter::once(js_trim(head)).chain(body.iter().copied()).map(redact).collect::<Vec<_>>().join("\n");
        if body.is_empty() || body.len() > MAX_ENTRY_LINES || u16len(&entry) > MAX_ENTRY_CHARS { dropped += 1; continue; }
        kept += 1;
        out.push(entry);
    }
    PatternResult { text: if out.is_empty() { String::new() } else { out.join("\n\n") + "\n" }, kept, cleaned, dropped }
}
