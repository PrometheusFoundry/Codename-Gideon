//! Blocking subset of src/cmdguard.ts: recursive delete of a root or protected path, force push, `git reset --hard`, `git clean -f`.
//! Reads command text only (no expansion, aliases, scripts or subshells): it stops mistakes, not a hostile agent.
//! Kept in step with the TS by tests/fixtures/parity/cmdguard/block.json. Never panics; odd input gives None.
use regex::Regex;
use serde_json::{Value, json};
use std::sync::LazyLock;

const DEFAULT_ROOTS: [&str; 5] = ["%APPDATA%\\com.paddock.app", "AppData/Roaming/com.paddock.app", "~/.paddock", "Obsidian Vault", "~/.claude"];
const DANGER: [&str; 10] = ["/", "/*", "~", "~/", "~/*", "*", "c:", "c:/", "c:/*", "./*"];

fn re(p: &str) -> Regex { Regex::new(p).expect("static regex") }
static APPDATA: LazyLock<Regex> = LazyLock::new(|| re(r"%appdata%|\$\{?(env:)?appdata\}?"));
static HOME: LazyLock<Regex> = LazyLock::new(|| re(r"%userprofile%|\$\{?(env:)?(home|userprofile)\}?"));
static SLASHES: LazyLock<Regex> = LazyLock::new(|| re(r"/{2,}"));
static ASSIGN: LazyLock<Regex> = LazyLock::new(|| re(r"^[A-Za-z_][A-Za-z0-9_]*="));
static PREFIX: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^(then|do|else|elif|if|while|until|time|!|\{)$"));
static WRAP: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^(sudo|command|env|nohup)$"));
static WRAP_OPT2: LazyLock<Regex> = LazyLock::new(|| re(r"^(-[ugpCDRTU]|--(user|group|prompt|unset|chdir))$"));
static TIMEOUT_OPT2: LazyLock<Regex> = LazyLock::new(|| re(r"^(-[ks]|--(kill-after|signal))$"));
static DURATION: LazyLock<Regex> = LazyLock::new(|| re(r"^[0-9][0-9.]*[smhd]?$"));
static DRIVE: LazyLock<Regex> = LazyLock::new(|| re(r"^(/mnt)?(/[a-z]|[a-z]:)(/\*?)?$"));
static HOMEDIR: LazyLock<Regex> = LazyLock::new(|| re(r"^(/mnt)?(/[a-z]/users|[a-z]:/users|/home|/users)/[^/]+(/\*?)?$"));
static RM_FLAG: LazyLock<Regex> = LazyLock::new(|| re(r"^(--recursive|-[A-Za-z]*[rR][A-Za-z]*)$"));
static WIN_RD: LazyLock<Regex> = LazyLock::new(|| re(r"^(rmdir|rd|del|erase)$"));
static WIN_S: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^/s$"));
static PS_RM: LazyLock<Regex> = LazyLock::new(|| re(r"^(remove-item|ri)$"));
static PS_RECURSE: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^-r(e(c(u(r(s(e)?)?)?)?)?)?$")); // any unambiguous prefix of -Recurse
static GIT_OPT2: LazyLock<Regex> = LazyLock::new(|| re(r"^(-[Cc]|--(git-dir|work-tree|namespace|super-prefix|config-env))$")); // global options whose value is the next word
static SH_C: LazyLock<Regex> = LazyLock::new(|| re(r"^-[A-Za-z]*c$"));
static CMD_C: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^/[ck]$"));
static PS_C: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^-c(o(m(m(a(n(d)?)?)?)?)?)?$"));
static SH_NAME: LazyLock<Regex> = LazyLock::new(|| re(r"^(bash|sh|zsh|dash)$"));
static DRY: LazyLock<Regex> = LazyLock::new(|| re(r"^-[A-Za-z]*n"));
static SWITCH: LazyLock<Regex> = LazyLock::new(|| re(r"^/[A-Za-z]$"));
static REDIR: LazyLock<Regex> = LazyLock::new(|| re(r"^[0-9]*>"));
static SHORT_F: LazyLock<Regex> = LazyLock::new(|| re(r"^-[A-Za-z]*f"));

/// Splits on `;`, `|`, `&`, newlines and `&&` (not the & of 2>&1 or &>file), honouring quotes. Mirrors `segments` in cmdguard.ts.
/// `hash`: # starts a comment (not in cmd.exe).
fn segments(cmd: &str, hash: bool) -> Vec<Vec<String>> {
    let c: Vec<char> = cmd.chars().collect();
    let (mut out, mut seg, mut cur, mut has, mut quote, mut i) = (Vec::<Vec<String>>::new(), Vec::<String>::new(), String::new(), false, None::<char>, 0);
    while i < c.len() {
        let ch = c[i];
        if let Some(q) = quote { if ch == q { quote = None } else { cur.push(ch) } i += 1; continue; }
        if ch == '\\' && (c.get(i + 1) == Some(&'\n') || (c.get(i + 1) == Some(&'\r') && c.get(i + 2) == Some(&'\n'))) { i += if c[i + 1] == '\n' { 2 } else { 3 }; continue; } // line continuation: joined
        if hash && ch == '#' && !has { while i + 1 < c.len() && c[i + 1] != '\n' && c[i + 1] != '\r' { i += 1; } i += 1; continue; } // a comment starts a word only
        let dbl = ch == '&' && c.get(i + 1) == Some(&'&');
        let lit = ch == '&' && !dbl && ((i > 0 && matches!(c[i - 1], '>' | '<')) || c.get(i + 1) == Some(&'>'));
        let sep = matches!(ch, ';' | '|' | '(' | ')' | '\n' | '\r') || dbl || (ch == '&' && !lit);
        if ch == '"' || ch == '\'' { quote = Some(ch); has = true; }
        else if sep || ch.is_whitespace() || ch == '\u{feff}' {
            if has { seg.push(std::mem::take(&mut cur)); has = false; }
            if sep && !seg.is_empty() { out.push(std::mem::take(&mut seg)); }
            if dbl { i += 1; }
        } else { cur.push(ch); has = true; }
        i += 1;
    }
    if has { seg.push(cur); }
    if !seg.is_empty() { out.push(seg); }
    out
}

fn norm(p: &str) -> String {
    let s = p.replace('\\', "/").to_lowercase();
    let s = APPDATA.replace_all(&s, "~/appdata/roaming");
    let s = HOME.replace_all(&s, "~");
    SLASHES.replace_all(&s, "/").into_owned()
}
fn is_danger(p: &str) -> bool { let n = norm(p); DANGER.contains(&n.as_str()) || DRIVE.is_match(&n) || HOMEDIR.is_match(&n) }
fn in_root(p: &str) -> bool {
    let t = norm(p) + "/";
    DEFAULT_ROOTS.iter().any(|raw| {
        let r = norm(raw);
        let r = r.trim_end_matches('/');
        if r.is_empty() { return false; }
        if let Some(s) = r.strip_prefix("~/") {
            return t.starts_with(&format!("~/{s}/")) || re(&format!("(^|/)(home|users)/[^/]+/{}/", regex::escape(s))).is_match(&t);
        }
        t.starts_with(&format!("{r}/")) || t.contains(&format!("/{r}/"))
    })
}

/// The script a shell is asked to run (-c, /c, -Command), if any. cmd and PowerShell take the rest of the line.
fn inner(name: &str, args: &[String]) -> Option<String> {
    let at = |r: &Regex| args.iter().position(|a| r.is_match(a));
    if SH_NAME.is_match(name) { return args.get(at(&SH_C)? + 1).cloned(); }
    let i = at(match name { "cmd" => &CMD_C, "powershell" | "pwsh" => &PS_C, _ => return None })?;
    Some(args[i + 1..].join(" "))
}

/// Why this command text must be blocked, or None.
pub fn block_reason(cmd: &str) -> Option<String> { scan(cmd, 0, true) }

fn scan(cmd: &str, depth: u8, hash: bool) -> Option<String> {
    for raw in segments(cmd, hash) {
        let mut k = 0; // skip assignments, simple wrappers, shell keywords and `timeout [opts] N`
        loop {
            let Some(w) = raw.get(k) else { break };
            if WRAP.is_match(w) {
                k += 1;
                while raw.get(k).is_some_and(|a| a.starts_with('-')) { k += if WRAP_OPT2.is_match(&raw[k]) { 2 } else { 1 }; }
            } else if ASSIGN.is_match(w) || PREFIX.is_match(w) { k += 1; }
            else if w.eq_ignore_ascii_case("timeout") {
                k += 1;
                while raw.get(k).is_some_and(|a| a.starts_with('-')) { k += if TIMEOUT_OPT2.is_match(&raw[k]) { 2 } else { 1 }; }
                if raw.get(k).is_some_and(|a| DURATION.is_match(a)) { k += 1; }
            } else { break; }
        }
        let Some(first) = raw.get(k) else { continue };
        let base = first.rsplit(['\\', '/']).next().unwrap_or(first).to_lowercase();
        let name = base.strip_suffix(".exe").unwrap_or(&base);
        let args = &raw[k + 1..];
        let flag = |r: &Regex| args.iter().any(|a| r.is_match(a));
        if depth < 3 { if let Some(r) = inner(name, args).and_then(|s| scan(&s, depth + 1, name != "cmd")) { return Some(r); } }
        if name == "git" {
            let mut i = 0;
            while i < args.len() && args[i].starts_with('-') { i += if GIT_OPT2.is_match(&args[i]) { 2 } else { 1 }; }
            let sub = args.get(i).map(String::as_str);
            let rest = args.get(i + 1..).unwrap_or(&[]);
            match sub {
                Some("clean") if rest.iter().any(|a| a == "--force" || SHORT_F.is_match(a)) && !rest.iter().any(|a| a == "--dry-run" || DRY.is_match(a)) => return Some("git clean -f deletes untracked files".into()),
                Some("reset") if rest.iter().any(|a| a == "--hard") => return Some("git reset --hard discards uncommitted work".into()),
                Some("push") if rest.iter().any(|a| a.starts_with("--force") || SHORT_F.is_match(a) || (a.chars().count() > 1 && a.starts_with('+'))) =>
                    return Some("force push can overwrite remote history".into()),
                _ => {}
            }
        } else if (name == "rm" && flag(&RM_FLAG)) || (WIN_RD.is_match(name) && (flag(&WIN_S) || flag(&PS_RECURSE))) || (PS_RM.is_match(name) && flag(&PS_RECURSE)) {
            let hit = args.iter().filter(|a| !a.starts_with('-') && (name == "rm" || !SWITCH.is_match(a)) && !REDIR.is_match(a)).find(|p| is_danger(p) || in_root(p));
            if let Some(p) = hit { return Some(format!("recursive delete of {p}")); }
        }
    }
    None
}

const ASK: &str = "Ask the user to confirm or run it themselves. Do not try another way to get the same effect.";
fn deny(reason: &str) -> String {
    json!({ "hookSpecificOutput": { "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason } }).to_string()
}

/// Answer for the PreToolUse guard hook: the JSON body to send, and the reason when it blocks.
/// Fails closed: a body that is not a JSON object is blocked.
pub fn guard_response(body: &[u8]) -> (String, Option<String>) {
    let v: Value = match serde_json::from_slice(body) {
        Ok(v @ Value::Object(_)) => v,
        _ => {
            let why = format!("Blocked by Gideon command guard: it could not read the tool call. {ASK}");
            return (deny(&why), Some(why));
        }
    };
    match v["tool_input"]["command"].as_str().and_then(block_reason) {
        Some(r) => { let why = format!("Blocked by Gideon command guard: {r}. {ASK}"); (deny(&why), Some(why)) }
        None => ("{}".into(), None),
    }
}

/// Claude Code 2.1.295 added `onFailure` on hooks; without it a failed or slow guard lets the command through.
pub fn version_supports_block(out: &str) -> bool {
    let s = out.trim().trim_start_matches('v');
    let v: Vec<u32> = s.split(|c: char| !c.is_ascii_digit() && c != '.').next().unwrap_or("").split('.').map_while(|p| p.parse().ok()).collect();
    v.len() >= 3 && (v[0], v[1], v[2]) >= (2, 1, 295)
}

/// The per-console Claude Code settings: status hooks, plus (guard on) the blocking command guard for shell tools.
pub fn hook_settings(curl: &str, port: u16, token: &str, id: &str, guard: bool) -> Value {
    let cmd = |ev: &str| json!([{ "matcher": "", "hooks": [{ "type": "command", "timeout": 5,
        "command": format!("{curl} -s -m 2 -X POST --data-binary @- http://127.0.0.1:{port}/{token}/{id}/{ev}") }] }]);
    let mut pre = cmd("working");
    if guard {
        pre.as_array_mut().unwrap().push(json!({ "matcher": "Bash|PowerShell", "hooks": [{ "type": "http",
            "url": format!("http://127.0.0.1:{port}/{token}/{id}/guard"), "timeout": 5, "onFailure": "block" }] }));
    }
    json!({ "hooks": {
        "SessionStart": cmd("start"),
        "UserPromptSubmit": cmd("working"),
        "PreToolUse": pre,
        "Notification": cmd("needs"),
        "Stop": cmd("done"),
        "SessionEnd": cmd("end"),
        // Sub-agents Claude spawns, so Gideon can draw them live under their orchestrator.
        "SubagentStart": cmd("sub-start"),
        "SubagentStop": cmd("sub-stop"),
    }})
}
