//! The Rust command guard against the shared vectors (tests/fixtures/parity/cmdguard/block.json, also read by tests/cmdguard-parity.test.ts), plus the hook plumbing.
use gideon_core::cmdguard::*;
use serde_json::{Value, json};

#[test]
fn blocks_match_shared_vectors() {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/parity/cmdguard/block.json");
    let cases: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap();
    assert!(cases.len() > 50);
    for c in cases {
        let cmd = c["cmd"].as_str().unwrap();
        assert_eq!(block_reason(cmd).is_some(), c["block"].as_bool().unwrap(), "{cmd:?} -> {:?}", block_reason(cmd));
    }
}

#[test]
fn reason_says_what_was_blocked() {
    assert!(block_reason("git push --force-with-lease").unwrap().contains("force push"));
    assert!(block_reason("git reset --hard").unwrap().contains("reset --hard"));
    assert!(block_reason("git clean -fd").unwrap().contains("git clean"));
    assert!(block_reason("rm -rf ~").unwrap().contains("recursive delete of ~"));
}

#[test]
fn odd_input_never_panics() {
    for s in ["", "\"", "'", "&&", "&", ";;;", "git", "git -C", "git -C x", "rm", "rm -rf", "\u{0}\u{feff}é\u{1F600}rm -rf /é", "%appdata%", "git push +"] {
        let _ = block_reason(s);
    }
    assert!(block_reason("git push +").is_none());
}

fn decision(body: &str) -> (Value, Option<String>) { let (j, r) = guard_response(body.as_bytes()); (serde_json::from_str(&j).unwrap(), r) }

#[test]
fn response_denies_a_blocked_bash_or_powershell_command() {
    for tool in ["Bash", "PowerShell"] {
        let (v, r) = decision(&json!({ "tool_name": tool, "tool_input": { "command": "git push -f" } }).to_string());
        assert_eq!(v["hookSpecificOutput"]["hookEventName"], "PreToolUse");
        assert_eq!(v["hookSpecificOutput"]["permissionDecision"], "deny");
        let why = v["hookSpecificOutput"]["permissionDecisionReason"].as_str().unwrap();
        assert!(why.contains("force push") && why.contains("Ask the user") && why.contains("Do not try another"), "{why}");
        assert_eq!(r.as_deref(), Some(why));
    }
}

#[test]
fn response_is_empty_when_allowed() {
    for body in [
        json!({ "tool_input": { "command": "git push" } }).to_string(),
        json!({ "tool_input": { "command": "git stash" } }).to_string(),
        json!({ "tool_input": {} }).to_string(),
        json!({}).to_string(),
    ] {
        assert_eq!(decision(&body), (json!({}), None), "{body}");
    }
}

#[test]
fn malformed_body_fails_closed() {
    for body in ["", "not json", "[1]", "null", "{\"tool_input\":"] {
        let (v, r) = decision(body);
        assert_eq!(v["hookSpecificOutput"]["permissionDecision"], "deny", "{body:?}");
        assert!(r.unwrap().contains("Ask the user"));
    }
}

#[test]
fn version_gate() {
    assert!(version_supports_block("2.1.334 (Claude Code)"));
    assert!(version_supports_block("2.1.295"));
    assert!(version_supports_block("v2.2.0"));
    assert!(version_supports_block("3.0.0"));
    assert!(!version_supports_block("2.1.294"));
    assert!(!version_supports_block("1.9.999"));
    assert!(!version_supports_block(""));
    assert!(!version_supports_block("claude: command not found"));
}

#[test]
fn settings_without_guard_are_unchanged() {
    let cmd = |ev: &str| json!([{ "matcher": "", "hooks": [{ "type": "command", "timeout": 5,
        "command": format!("curl.exe -s -m 2 -X POST --data-binary @- http://127.0.0.1:5000/tok/c1/{ev}") }] }]);
    let old = json!({ "hooks": {
        "SessionStart": cmd("start"), "UserPromptSubmit": cmd("working"), "PreToolUse": cmd("working"), "Notification": cmd("needs"),
        "Stop": cmd("done"), "SessionEnd": cmd("end"), "SubagentStart": cmd("sub-start"), "SubagentStop": cmd("sub-stop"),
    }});
    let got = hook_settings("curl.exe", 5000, "tok", "c1", false);
    assert_eq!(got.to_string(), old.to_string());
}

#[test]
fn settings_with_guard_add_one_blocking_http_entry() {
    let off = hook_settings("curl", 5000, "tok", "c1", false);
    let on = hook_settings("curl", 5000, "tok", "c1", true);
    let pre = on["hooks"]["PreToolUse"].as_array().unwrap();
    assert_eq!(pre.len(), 2);
    assert_eq!(pre[0], off["hooks"]["PreToolUse"][0]);
    assert_eq!(pre[1], json!({ "matcher": "Bash|PowerShell", "hooks": [{ "type": "http", "url": "http://127.0.0.1:5000/tok/c1/guard", "timeout": 5, "onFailure": "block" }] }));
    let mut rest_on = on.clone();
    rest_on["hooks"]["PreToolUse"] = off["hooks"]["PreToolUse"].clone();
    assert_eq!(rest_on, off);
}
