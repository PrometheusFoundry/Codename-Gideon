//! Claude Code on free models. When free mode is on, every `claude` Gideon starts talks to this translator (Anthropic
//! /v1/messages in, NVIDIA or local Ollama chat out) instead of Anthropic, so the console, its tools, hooks and sub-agents
//! keep working when Claude is capped or down. Lives on the token-protected hook server. Claude's own permission
//! prompts still run in the CLI. There is never a paid fallback: a route that is not nv: or local: is skipped.
use crate::extras::LockOk;
use crate::extras;
use serde_json::{json, Value};
use std::io::Write;
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

#[derive(Clone, Default, PartialEq, Debug)]
struct Routes { light: String, general: String, strong: String, fallback: String }

static ACTIVE: AtomicBool = AtomicBool::new(false);
static HYBRID: AtomicBool = AtomicBool::new(false);
static ROUTES: Mutex<Option<Routes>> = Mutex::new(None);
static BASE: Mutex<String> = Mutex::new(String::new());
static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);
static CALL: AtomicU64 = AtomicU64::new(1);

/// Turn free mode on or off for `claude` processes started from now on, and set the models it uses.
#[tauri::command]
pub fn free_mode(hooks: State<extras::HookServer>, active: bool, hybrid: bool, light: String, general: String, strong: String, fallback: String) {
    *BASE.lock_ok() = hooks.free_url();
    *ROUTES.lock_ok() = Some(Routes { light, general, strong, fallback });
    ACTIVE.store(active, Ordering::Relaxed);
    HYBRID.store(hybrid, Ordering::Relaxed);
}

/// Environment that points a `claude` command at the translator; empty unless free mode is on. The auth token only stops the
/// CLI asking for a login: nothing reaches Anthropic, and the real NVIDIA key stays in this process.
pub fn env_for(command: &str) -> Vec<(&'static str, String)> {
    let light = ROUTES.lock_ok().as_ref().map(|r| r.light.clone()).unwrap_or_default();
    env_with(ACTIVE.load(Ordering::Relaxed), HYBRID.load(Ordering::Relaxed), &light, &BASE.lock_ok(), command)
}

/// Is this command line Claude Code? `claude`, a full or quoted path to claude(.exe/.cmd), or npx @anthropic-ai/claude-code.
fn is_claude(command: &str) -> bool {
    let t = command.trim_start();
    let first = match t.strip_prefix('"') { Some(r) => r.split('"').next().unwrap_or(""), None => t.split_whitespace().next().unwrap_or("") };
    let name = first.rsplit(['\\', '/']).next().unwrap_or("").to_ascii_lowercase();
    let stem = [".exe", ".cmd", ".ps1", ".bat"].iter().find_map(|e| name.strip_suffix(e)).unwrap_or(&name);
    stem == "claude" || t.contains("@anthropic-ai/claude-code")
}

/// Free mode: the CLI is pointed at the translator with a fake token. Hybrid (free mode off, light route is nv:): only the base URL
/// changes, so the CLI keeps sending its own login and the proxy forwards whatever is not a Haiku call to Anthropic.
fn env_with(active: bool, hybrid: bool, light: &str, base: &str, command: &str) -> Vec<(&'static str, String)> {
    if !is_claude(command) { return vec![]; }
    if active {
        return vec![("ANTHROPIC_BASE_URL", base.into()), ("ANTHROPIC_AUTH_TOKEN", "gideon-free".into()), ("ANTHROPIC_API_KEY", String::new()),
            ("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1".into()), ("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1".into())];
    }
    if hybrid && light.starts_with("nv:") && !base.is_empty() { return vec![("ANTHROPIC_BASE_URL", base.into())]; }
    vec![]
}

/// Is real Claude answering again? The smallest call the CLI can make, never through the translator: no tools, no project,
/// a one-line prompt on the cheapest model. A limit, a logged-out CLI or a minute of retries all count as no.
#[tauri::command]
pub async fn claude_probe() -> bool {
    tauri::async_runtime::spawn_blocking(|| {
        use std::process::{Command, Stdio};
        let cli = r#"claude -p --model haiku --tools "" --strict-mcp-config --setting-sources "" --system-prompt "Reply OK." --no-session-persistence"#;
        #[cfg(windows)]
        let mut c = { use std::os::windows::process::CommandExt; let mut c = Command::new("cmd.exe"); c.raw_arg(format!("/d /s /c \"{cli}\"")); c }; // raw: args() would escape the inner quotes
        #[cfg(not(windows))]
        let mut c = { let mut c = Command::new("sh"); c.args(["-lc", cli]); c };
        c.current_dir(std::env::temp_dir()).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        extras::strip_claude_session_env(&mut c);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000);
        }
        let Ok(mut child) = c.spawn() else { return false };
        if let Some(mut pipe) = child.stdin.take() { let _ = pipe.write_all(b"Reply with exactly: OK"); }
        let t0 = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(st)) => return st.success() && child.wait_with_output().is_ok_and(|o| !o.stdout.iter().all(u8::is_ascii_whitespace)),
                Ok(None) if t0.elapsed().as_secs() < 90 => std::thread::sleep(Duration::from_millis(500)),
                _ => { let _ = child.kill(); return false; }
            }
        }
    }).await.unwrap_or(false)
}

/// The free models to try for what Claude Code asked for: local Qwen first, then the NVIDIA model for its tier (the maintainer's preferred order, 2026-10-31).
fn candidates(r: &Routes, model: &str) -> Vec<String> {
    let m = model.to_ascii_lowercase();
    let tier = if m.contains("haiku") { &r.light } else if m.contains("sonnet") { &r.general } else { &r.strong };
    let mut out: Vec<String> = vec![];
    for x in [&r.fallback, tier] {
        if (x.starts_with("nv:") || x.starts_with("local:")) && !out.contains(x) { out.push(x.clone()); }
    }
    out
}

fn text_of(content: &Value) -> String {
    match content {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(|c| match c["type"].as_str() {
            Some("text") => c["text"].as_str().unwrap_or_default().to_string(),
            Some("image") => "[image omitted: this model cannot see images here]".to_string(),
            _ => String::new(),
        }).filter(|t| !t.is_empty()).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}

fn clip(s: &str, max: usize) -> String {
    if s.len() <= max { return s.to_string(); }
    let mut end = max;
    while !s.is_char_boundary(end) { end -= 1; }
    format!("{}…", &s[..end])
}

/// Anthropic request to OpenAI chat messages. Thinking blocks are dropped: their signatures mean nothing to another model.
fn to_chat(req: &Value) -> Vec<Value> {
    let mut out = vec![];
    // Claude Code also sends hook context as system-role messages: 50k chars here. They are not the user speaking.
    let mut sys = text_of(&req["system"]);
    for m in req["messages"].as_array().into_iter().flatten().filter(|m| m["role"] == "system") {
        sys += &format!("\n\n{}", text_of(&m["content"]));
    }
    let sys = sys.trim();
    if !sys.is_empty() { out.push(json!({ "role": "system", "content": sys })); }
    for m in req["messages"].as_array().into_iter().flatten().filter(|m| m["role"] != "system") {
        let role = m["role"].as_str().unwrap_or("user");
        let blocks = m["content"].as_array().cloned().unwrap_or_default();
        if role == "assistant" {
            let calls: Vec<Value> = blocks.iter().filter(|c| c["type"] == "tool_use").map(|c| json!({ "id": c["id"], "type": "function",
                "function": { "name": c["name"], "arguments": c["input"].to_string() } })).collect();
            let text = text_of(&m["content"]);
            if text.is_empty() && calls.is_empty() { continue; } // only thinking
            let mut a = json!({ "role": "assistant", "content": if text.is_empty() { Value::Null } else { Value::String(text) } });
            if !calls.is_empty() { a["tool_calls"] = Value::Array(calls); }
            out.push(a);
        } else {
            for c in blocks.iter().filter(|c| c["type"] == "tool_result") {
                let body = text_of(&c["content"]);
                out.push(json!({ "role": "tool", "tool_call_id": c["tool_use_id"], "content": if c["is_error"] == true { format!("ERROR: {body}") } else { body } }));
            }
            let text = text_of(&m["content"]);
            if !text.is_empty() { out.push(json!({ "role": "user", "content": text })); }
        }
    }
    out
}

/// Anthropic tools to OpenAI functions, descriptions cut to `max` chars (Agent keeps its list of sub-agents).
fn to_functions(req: &Value, max: usize) -> Vec<Value> {
    req["tools"].as_array().into_iter().flatten().filter(|t| t["input_schema"].is_object()).map(|t| {
        let name = t["name"].as_str().unwrap_or_default();
        let desc = t["description"].as_str().unwrap_or_default();
        json!({ "type": "function", "function": { "name": name, "description": if name == "Agent" { desc.to_string() } else { clip(desc, max) }, "parameters": t["input_schema"] } })
    }).collect()
}

/// An OpenAI-shaped reply (Ollama's is normalised to it) to an Anthropic message. An empty answer is an error, never a result.
fn to_message(v: &Value, label: &str) -> Result<Value, String> {
    let choice = &v["choices"][0];
    let msg = &choice["message"];
    let text = msg["content"].as_str().unwrap_or_default();
    let text = strip_between(text, "<think>", "</think>");
    let text = text.trim();
    let mut content = vec![];
    if !text.is_empty() { content.push(json!({ "type": "text", "text": text })); }
    let seq = CALL.fetch_add(1, Ordering::Relaxed);
    for (i, c) in msg["tool_calls"].as_array().into_iter().flatten().enumerate() {
        let args = &c["function"]["arguments"];
        // A bad JSON string becomes {}: Claude Code rejects it and the model gets a chance to correct itself.
        let input = match args { Value::String(s) => serde_json::from_str::<Value>(s).ok().filter(Value::is_object).unwrap_or(json!({})), Value::Object(_) => args.clone(), _ => json!({}) };
        // Claude accepts only these characters, and it reads these ids when it resumes the session later.
        let id = c["id"].as_str().map(|s| s.replace(|ch: char| !ch.is_ascii_alphanumeric() && ch != '_' && ch != '-', "_")).unwrap_or_else(|| format!("call_{seq}_{i}"));
        content.push(json!({ "type": "tool_use", "id": id, "name": c["function"]["name"], "input": input }));
    }
    if content.is_empty() { return Err(format!("{label} returned an empty answer")); }
    let stop = if content.iter().any(|c| c["type"] == "tool_use") { "tool_use" } else if choice["finish_reason"] == "length" { "max_tokens" } else { "end_turn" };
    Ok(json!({ "id": format!("msg_free_{seq}"), "type": "message", "role": "assistant", "model": label, "content": content, "stop_reason": stop, "stop_sequence": null,
        "usage": { "input_tokens": v["usage"]["prompt_tokens"].as_u64().unwrap_or(0), "output_tokens": v["usage"]["completion_tokens"].as_u64().unwrap_or(0) } }))
}

/// A whole message as Anthropic's stream events: the upstream call does not stream, so the text arrives in one piece.
fn sse(msg: &Value) -> String {
    let mut out = String::new();
    let mut ev = |name: &str, mut data: Value| { data["type"] = json!(name); out += &format!("event: {name}\ndata: {data}\n\n"); };
    let mut start = msg.clone();
    start["content"] = json!([]);
    start["stop_reason"] = Value::Null;
    start["usage"]["output_tokens"] = json!(0);
    ev("message_start", json!({ "message": start }));
    for (i, c) in msg["content"].as_array().into_iter().flatten().enumerate() {
        if c["type"] == "text" {
            ev("content_block_start", json!({ "index": i, "content_block": { "type": "text", "text": "" } }));
            ev("content_block_delta", json!({ "index": i, "delta": { "type": "text_delta", "text": c["text"] } }));
        } else {
            ev("content_block_start", json!({ "index": i, "content_block": { "type": "tool_use", "id": c["id"], "name": c["name"], "input": {} } }));
            ev("content_block_delta", json!({ "index": i, "delta": { "type": "input_json_delta", "partial_json": c["input"].to_string() } }));
        }
        ev("content_block_stop", json!({ "index": i }));
    }
    ev("message_delta", json!({ "delta": { "stop_reason": msg["stop_reason"], "stop_sequence": null }, "usage": { "output_tokens": msg["usage"]["output_tokens"] } }));
    ev("message_stop", json!({}));
    out
}

fn strip_between(text: &str, open: &str, close: &str) -> String {
    let (mut out, mut rest) = (String::new(), text);
    while let Some(a) = rest.find(open) {
        out += &rest[..a];
        match rest[a..].find(close) { Some(b) => rest = &rest[a + b + close.len()..], None => { rest = ""; } }
    }
    out + rest
}

const LOCAL_TOOLS: [&str; 6] = ["Read", "Edit", "Write", "Grep", "Glob", "Bash"];
const LOCAL_SYSTEM: &str = "You are GIDEON on a very small local model, because Claude and the free cloud models are unavailable. Work in small steps and use the tools to read, search, edit and run commands; read a file before editing it. Answer briefly. Never claim a command ran or a test passed unless a tool result shows it. If the task is too big or too hard for you, say so plainly instead of guessing.";

/// A prompt a tiny model can hold: a short system prompt, six tools without their long descriptions, the task, and as much
/// recent history as fits in `ctx` tokens (about 3 characters each). Claude Code's own prompt is over 30k tokens.
fn shrink(req: &Value, ctx: usize) -> (Vec<Value>, Vec<Value>) {
    let mut tools = to_functions(req, 200);
    tools.retain(|t| LOCAL_TOOLS.contains(&t["function"]["name"].as_str().unwrap_or_default()));
    for t in &mut tools {
        let first = t["function"]["description"].as_str().unwrap_or_default().lines().next().unwrap_or_default().to_string();
        t["function"]["description"] = json!(first);
        if let Some(props) = t["function"]["parameters"]["properties"].as_object_mut() {
            props.retain(|k, _| !k.starts_with('-') && k != "multiline" && k != "head_limit" && k != "offset" && k != "dangerouslyDisableSandbox" && k != "run_in_background");
            for p in props.values_mut() { if let Some(o) = p.as_object_mut() { o.remove("description"); } }
        }
    }
    let cwd = text_of(&req["system"]).lines().find(|l| l.contains("Primary working directory")).map(|l| l.trim().trim_start_matches("- ").to_string()).unwrap_or_default();
    let sys = format!("{LOCAL_SYSTEM}\n{cwd}");
    let chat: Vec<Value> = to_chat(req).into_iter().filter(|m| m["role"] != "system").map(|mut m| {
        let text = strip_between(m["content"].as_str().unwrap_or_default(), "<system-reminder>", "</system-reminder>");
        if m["content"].is_string() { m["content"] = json!(clip(text.trim(), 2000)); }
        m
    }).filter(|m| m["content"] != "" || m["tool_calls"].is_array()).collect();
    let budget = (ctx * 3).saturating_sub(sys.len() + tools.iter().map(|t| t.to_string().len()).sum::<usize>() + 1500);
    let (mut used, mut start) = (0, chat.len());
    while start > 0 {
        let size = chat[start - 1].to_string().len();
        if used + size > budget && start < chat.len() { break; }
        used += size;
        start -= 1;
    }
    // History must open on a user message or an assistant call, never an orphaned tool result; the task always stays.
    while start < chat.len() && chat[start]["role"] == "tool" { start += 1; }
    let mut msgs = vec![json!({ "role": "system", "content": sys })];
    if chat.get(start).is_some_and(|m| m["role"] != "user") {
        if let Some(task) = chat[..start].iter().rev().find(|m| m["role"] == "user") { msgs.push(task.clone()); }
    }
    for m in &chat[start..] {
        let mut m = m.clone();
        if m["role"] == "tool" { m["content"] = json!(clip(m["content"].as_str().unwrap_or_default(), budget / 3)); }
        msgs.push(m);
    }
    (msgs, tools)
}

/// Native /api/chat, because only it takes num_ctx. With about 2 GB of commit memory free llama-server dies loading a big context (2026-10-31): retry smaller.
fn ollama(app: &AppHandle, model: &str, req: &Value) -> Result<Value, String> {
    let label = format!("local:{model}");
    let t0 = Instant::now();
    let mut last = String::new();
    for ctx in [8192usize, 4096] {
        let (mut msgs, tools) = shrink(req, ctx);
        // Ollama wants tool-call arguments as objects, not JSON strings.
        for m in &mut msgs {
            for c in m["tool_calls"].as_array_mut().into_iter().flatten() {
                if let Some(s) = c["function"]["arguments"].as_str() { c["function"]["arguments"] = serde_json::from_str(s).unwrap_or(json!({})); }
            }
            if m["content"].is_null() { m["content"] = json!(""); }
        }
        let body = json!({ "model": model, "stream": false, "think": false, "messages": msgs, "tools": tools, "options": { "num_ctx": ctx, "num_predict": 1024, "temperature": 0.2 } });
        match ureq::post("http://127.0.0.1:11434/api/chat").set("Content-Type", "application/json").timeout(Duration::from_secs(120)).send_string(&body.to_string()) {
            Ok(r) => {
                let v: Value = r.into_string().ok().and_then(|s| serde_json::from_str(&s).ok()).ok_or("Ollama sent an unreadable reply")?;
                let usage = json!({ "prompt_tokens": v["prompt_eval_count"], "completion_tokens": v["eval_count"] });
                extras::log_llm(app, "ollama", model, true, t0, &usage);
                let reply = json!({ "choices": [{ "message": v["message"], "finish_reason": if v["done_reason"] == "length" { "length" } else { "stop" } }], "usage": usage });
                return to_message(&reply, &label);
            }
            Err(ureq::Error::Status(code, r)) => {
                last = format!("Ollama {code}: {}", clip(&r.into_string().unwrap_or_default(), 300));
                if !(last.contains("terminated") || last.contains("mem_buffer") || last.contains("memory")) { break; }
            }
            Err(e) => { last = format!("Ollama: {e}"); break; }
        }
    }
    extras::log_llm(app, "ollama", model, false, t0, &Value::Null);
    Err(last)
}

fn nvidia(app: &AppHandle, model: &str, req: &Value) -> Result<Value, String> {
    let key = extras::nvidia_api_key().ok_or("NVIDIA_API_KEY is not set for Gideon")?;
    // Off for the same reason as src/router.ts: with reasoning on these models can spend the whole budget and answer nothing.
    let mut body = json!({ "model": model, "messages": to_chat(req), "max_tokens": req["max_tokens"].as_u64().unwrap_or(4096).min(8192), "temperature": 0.2, "stream": false,
        "chat_template_kwargs": { "enable_thinking": false } });
    let tools = to_functions(req, 2000);
    if !tools.is_empty() { body["tools"] = Value::Array(tools); }
    let raw = extras::nv_blocking(extras::usage_log(app), key, "chat/completions".into(), Some(body.to_string()), Some(600))?;
    let v: Value = serde_json::from_str(&raw).map_err(|e| format!("NVIDIA sent an unreadable reply: {e}"))?;
    to_message(&v, &format!("nv:{model}"))
}

/// Tell the app (notification bell) which third-party model is in use: on each change, and every 5 minutes while it stays the same.
fn notice(app: &AppHandle, model: &str, why: &str) {
    let mut last = LAST.lock_ok();
    if !why.is_empty() || last.as_ref().is_none_or(|(m, t)| m != model || t.elapsed().as_secs() >= 300) {
        *last = Some((model.to_string(), Instant::now()));
        let _ = app.emit("free-model", json!({ "model": model, "why": why }));
    }
}

fn too_long(e: &str) -> bool {
    let e = e.to_ascii_lowercase();
    e.contains("400") && (e.contains("context") || e.contains("too long") || e.contains("too many tokens"))
}

/// Qwen 0.8b often answers a task with a command as plain text and does nothing (3 of 3 runs, 2026-10-31). A reply with tools on offer and none used goes to NVIDIA; with NVIDIA out, it stands.
fn did_nothing(req: &Value, reply: &Value) -> bool {
    req["tools"].as_array().is_some_and(|t| !t.is_empty()) && reply["stop_reason"] != "tool_use"
}

/// Qwen can fix a bug and then repeat the same Write and Bash calls for minutes (2026-10-31). A call it has already made twice in this conversation counts as stuck.
fn is_stuck(req: &Value, reply: &Value) -> bool {
    let past: Vec<&Value> = req["messages"].as_array().into_iter().flatten().filter(|m| m["role"] == "assistant")
        .flat_map(|m| m["content"].as_array().into_iter().flatten()).filter(|c| c["type"] == "tool_use").collect();
    reply["content"].as_array().into_iter().flatten().filter(|c| c["type"] == "tool_use")
        .any(|c| past.iter().filter(|p| p["name"] == c["name"] && p["input"] == c["input"]).count() >= 2)
}

fn answer(app: &AppHandle, req: &Value) -> Result<Value, (u16, String)> {
    let routes = ROUTES.lock_ok().clone().unwrap_or_default();
    answer_with(app, req, candidates(&routes, req["model"].as_str().unwrap_or_default()))
}

fn answer_with(app: &AppHandle, req: &Value, list: Vec<String>) -> Result<Value, (u16, String)> {
    if list.is_empty() { return Err((503, "No free model is set (Settings → Model router).".into())); }
    let (mut why, mut held) = (String::new(), None);
    for (i, m) in list.iter().enumerate() {
        notice(app, m, &why);
        let r = match m.strip_prefix("nv:") { Some(id) => nvidia(app, id, req), None => ollama(app, m.trim_start_matches("local:"), req) };
        match r {
            Ok(v) if m.starts_with("local:") && i + 1 < list.len() && did_nothing(req, &v) => { why = format!("{m} answered without doing the work"); held = Some(v); }
            Ok(v) if m.starts_with("local:") && i + 1 < list.len() && is_stuck(req, &v) => { why = format!("{m} is repeating itself"); held = Some(v); }
            Ok(v) => return Ok(v),
            Err(e) if too_long(&e) => return Err((400, format!("prompt is too long: {}", clip(&e, 300)))), // Claude Code compacts on this
            Err(e) => why = format!("{m} failed ({})", clip(&e, 200)),
        }
    }
    held.ok_or((503, why))
}

fn error_json(code: u16, msg: &str) -> Value {
    json!({ "type": "error", "error": { "type": if code == 400 { "invalid_request_error" } else { "api_error" }, "message": msg } })
}

/// Hybrid decision: only a POST /v1/messages for a Haiku model, with an nv: light route, is served by NVIDIA. Everything else is Anthropic's.
/// Haiku turns that carry tools but none that edit files. Live test 2026-11-08: a Haiku coder on NVIDIA lightning said it had
/// written a file without making any tool call; the tester caught it. Read-only agents (Explore, tester) go to NVIDIA, editors stay on Claude.
fn read_only_tools(req: &Value) -> bool {
    // Allowlist, exact and case-sensitive: anything else (Bash, MCP tools that write or click, Agent, unknown names) stays on Claude.
    const READ_ONLY: [&str; 7] = ["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch", "TodoWrite"];
    req["tools"].as_array().is_some_and(|t| !t.is_empty() && t.iter().all(|x| x["name"].as_str().is_some_and(|n| READ_ONLY.contains(&n))))
}
/// Only Haiku turns that carry tools (sub-agent work) go to NVIDIA; tool-less Haiku calls (titles, Bash permission prefix checks) stay on Claude (AEGIS).
fn hybrid_route(r: &Routes, method: &str, rest: &[&str], model: &str, has_tools: bool) -> Option<String> {
    let messages = rest.len() == 1 && rest[0].split('?').next() == Some("messages");
    (method.eq_ignore_ascii_case("POST") && messages && has_tools && model.to_ascii_lowercase().contains("haiku") && r.light.starts_with("nv:")).then(|| r.light.clone())
}

/// Request headers worth forwarding: all but the ones describing this hop or the body we re-send. Values are never touched or logged.
fn forward_headers(h: &[(String, String)]) -> Vec<(&str, &str)> {
    const DROP: [&str; 10] = ["host", "content-length", "connection", "keep-alive", "transfer-encoding", "te", "trailer", "upgrade", "expect", "accept-encoding"];
    h.iter().filter(|(k, _)| { let k = k.to_ascii_lowercase(); !DROP.contains(&k.as_str()) && !k.starts_with("proxy-") }).map(|(k, v)| (k.as_str(), v.as_str())).collect()
}

const ANTHROPIC: &str = "https://api.anthropic.com";

/// The Anthropic URL for /v1/<rest>. The host is fixed; a path that could climb out of /v1 is refused.
fn upstream_url(base: &str, rest: &[&str]) -> Option<String> {
    let bad = |p: &str| { let p = p.split('?').next().unwrap_or_default(); p.is_empty() || p == ".." || p == "." || p.contains('\\') || p.contains('%') };
    if rest.is_empty() || rest.iter().any(|p| bad(p)) { return None; }
    Some(format!("{base}/v1/{}", rest.join("/")))
}

/// Pass one call to Anthropic unchanged and stream the answer back (SSE included). No redirects, no logging of any header.
fn forward(mut s: TcpStream, base: &str, method: &str, rest: &[&str], headers: &[(String, String)], body: &[u8]) -> Option<()> {
    let fail = |s: &mut TcpStream, code: &str, msg: &str| {
        let j = error_json(502, msg).to_string();
        s.write_all(format!("HTTP/1.1 {code}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{j}", j.len()).as_bytes()).ok()
    };
    let Some(url) = upstream_url(base, rest) else { return fail(&mut s, "400 Bad Request", "bad path") };
    let agent = ureq::AgentBuilder::new().redirects(0).timeout_connect(Duration::from_secs(15)).timeout_write(Duration::from_secs(60)).timeout_read(Duration::from_secs(600)).build();
    let mut req = agent.request(method, &url).set("Accept-Encoding", "identity");
    for (k, v) in forward_headers(headers) { req = req.set(k, v); }
    let res = if body.is_empty() && !method.eq_ignore_ascii_case("POST") { req.call() } else { req.send_bytes(body) };
    let resp = match res { Ok(r) => r, Err(ureq::Error::Status(_, r)) => r, Err(_) => return fail(&mut s, "502 Bad Gateway", "Anthropic could not be reached") };
    let mut head = format!("HTTP/1.1 {} {}\r\n", resp.status(), resp.status_text());
    for name in resp.headers_names() {
        if ["content-length", "transfer-encoding", "connection", "keep-alive", "content-encoding"].contains(&name.to_ascii_lowercase().as_str()) { continue; }
        if let Some(v) = resp.header(&name) { head += &format!("{name}: {v}\r\n"); }
    }
    head += "Connection: close\r\n\r\n";
    s.write_all(head.as_bytes()).ok()?;
    let mut r = resp.into_reader();
    let mut buf = [0u8; 8192];
    loop { // each chunk goes out as it arrives, so SSE streams
        match std::io::Read::read(&mut r, &mut buf) {
            Ok(0) | Err(_) => return Some(()),
            Ok(n) => { s.write_all(&buf[..n]).ok()?; s.flush().ok()?; }
        }
    }
}

/// Handle /<token>/free/v1/<rest>. `rest` is ["messages?beta=true"] or ["messages", "count_tokens?beta=true"].
pub fn serve(app: &AppHandle, mut s: TcpStream, method: &str, rest: &[&str], headers: &[(String, String)], body: &[u8]) -> Option<()> {
    if !ACTIVE.load(Ordering::Relaxed) && HYBRID.load(Ordering::Relaxed) {
        let routes = ROUTES.lock_ok().clone().unwrap_or_default();
        let req: Value = serde_json::from_slice(body).unwrap_or(Value::Null);
        if let Some(nv) = hybrid_route(&routes, method, rest, req["model"].as_str().unwrap_or_default(), read_only_tools(&req)) {
            // A NVIDIA failure falls through to Anthropic: that is what would have happened anyway, not a paid fallback.
            if let Ok(m) = answer_with(app, &req, vec![nv]) {
                if req["stream"] == true {
                    s.write_all(b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").ok()?;
                    return s.write_all(sse(&m).as_bytes()).ok();
                }
                let j = m.to_string();
                return s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{j}", j.len()).as_bytes()).ok();
            }
        }
        return forward(s, ANTHROPIC, method, rest, headers, body);
    }
    let reply = |s: &mut TcpStream, status: &str, json: String| {
        s.write_all(format!("HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{json}", json.len()).as_bytes()).ok()
    };
    if !rest.first().is_some_and(|p| p.starts_with("messages")) { return reply(&mut s, "404 Not Found", "{}".into()); }
    if rest.len() > 1 { return reply(&mut s, "200 OK", json!({ "input_tokens": body.len() / 4 }).to_string()); }
    let Ok(req) = serde_json::from_slice::<Value>(body) else { return reply(&mut s, "400 Bad Request", error_json(400, "bad JSON").to_string()); };
    if req["stream"] != true {
        return match answer(app, &req) {
            Ok(m) => reply(&mut s, "200 OK", m.to_string()),
            Err((code, e)) => reply(&mut s, if code == 400 { "400 Bad Request" } else { "503 Service Unavailable" }, error_json(code, &e).to_string()),
        };
    }
    s.write_all(b"HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").ok()?;
    let (tx, rx) = mpsc::channel();
    let app2 = app.clone();
    std::thread::spawn(move || { let _ = tx.send(answer(&app2, &req)); });
    loop { // Pings keep the CLI from timing out a slow model; the write fails, and we stop, when the user interrupts.
        match rx.recv_timeout(Duration::from_secs(10)) {
            Ok(Ok(m)) => return s.write_all(sse(&m).as_bytes()).ok(),
            Ok(Err((code, e))) => return s.write_all(format!("event: error\ndata: {}\n\n", error_json(code, &e)).as_bytes()).ok(),
            Err(mpsc::RecvTimeoutError::Timeout) => s.write_all(b"event: ping\ndata: {\"type\":\"ping\"}\n\n").ok()?,
            Err(mpsc::RecvTimeoutError::Disconnected) => return None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn routes() -> Routes { Routes { light: "nv:l".into(), general: "nv:g".into(), strong: "nv:s".into(), fallback: "local:q".into() } }

    #[test]
    fn picks_tier_then_fallback_and_never_a_paid_model() {
        assert_eq!(candidates(&routes(), "claude-haiku-5-5"), ["local:q", "nv:l"]);
        assert_eq!(candidates(&routes(), "claude-sonnet-5-5"), ["local:q", "nv:g"]);
        assert_eq!(candidates(&routes(), "claude-opus-5-5"), ["local:q", "nv:s"]);
        let r = Routes { strong: "claude-opus-5-5".into(), fallback: "claude-sonnet-5-5".into(), ..routes() };
        assert!(candidates(&r, "opus").is_empty());
    }

    #[test]
    fn translates_a_tool_turn_and_drops_thinking() {
        let req = json!({ "system": [{ "type": "text", "text": "sys" }], "messages": [
            { "role": "user", "content": "fix it" },
            { "role": "assistant", "content": [{ "type": "thinking", "thinking": "hm", "signature": "x" }, { "type": "text", "text": "reading" },
                { "type": "tool_use", "id": "t1", "name": "Read", "input": { "file_path": "a" } }] },
            { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": "t1", "is_error": true, "content": [{ "type": "text", "text": "gone" }] }, { "type": "text", "text": "more" }] },
            { "role": "assistant", "content": [{ "type": "thinking", "thinking": "only thinking" }] },
        ] });
        let mut with_hook = req.clone();
        with_hook["messages"].as_array_mut().unwrap().insert(1, json!({ "role": "system", "content": [{ "type": "text", "text": "hook context" }] }));
        let hooked = to_chat(&with_hook);
        assert_eq!(hooked.len(), 5);
        assert_eq!(hooked[0]["content"], "sys\n\nhook context");
        assert_eq!(hooked[1]["content"], "fix it");
        let c = to_chat(&req);
        assert_eq!(c.len(), 5);
        assert_eq!(c[0]["content"], "sys");
        assert_eq!(c[2]["tool_calls"][0]["function"]["arguments"], "{\"file_path\":\"a\"}");
        assert_eq!(c[3], json!({ "role": "tool", "tool_call_id": "t1", "content": "ERROR: gone" }));
        assert_eq!(c[4]["content"], "more");
    }

    #[test]
    fn reply_becomes_a_message_and_empty_is_an_error() {
        let v = json!({ "choices": [{ "finish_reason": "tool_calls", "message": { "content": "<think>x</think>ok", "tool_calls": [{ "id": "functions.Read:0", "function": { "name": "Read", "arguments": "{\"p\":1}" } }, { "function": { "name": "Bash", "arguments": "not json" } }] } }], "usage": { "prompt_tokens": 7, "completion_tokens": 2 } });
        let m = to_message(&v, "nv:x").unwrap();
        assert_eq!(m["stop_reason"], "tool_use");
        assert_eq!(m["content"][0]["text"], "ok");
        assert_eq!(m["content"][1]["input"]["p"], 1);
        assert_eq!(m["content"][1]["id"], "functions_Read_0");
        assert_eq!(m["content"][2]["input"], json!({}));
        assert_eq!(m["usage"]["input_tokens"], 7);
        assert!(to_message(&json!({ "choices": [{ "message": { "content": "<think>all budget</think>" } }] }), "nv:x").is_err());
    }

    #[test]
    fn stream_events_rebuild_the_message() {
        let m = json!({ "id": "m", "content": [{ "type": "tool_use", "id": "t", "name": "Read", "input": { "a": 1 } }], "stop_reason": "tool_use", "usage": { "input_tokens": 9, "output_tokens": 3 } });
        let s = sse(&m);
        let names: Vec<&str> = s.lines().filter_map(|l| l.strip_prefix("event: ")).collect();
        assert_eq!(names, ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"]);
        assert!(s.contains(r#"\"a\":1"#));
        assert!(s.contains(r#""input_tokens":9"#));
    }

    #[test]
    fn shrink_keeps_the_task_and_no_orphan_results_and_fits() {
        let mut messages = vec![json!({ "role": "user", "content": [{ "type": "text", "text": "<system-reminder>huge</system-reminder>the task" }] })];
        for i in 0..40 {
            messages.push(json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": format!("t{i}"), "name": "Read", "input": {} }] }));
            messages.push(json!({ "role": "user", "content": [{ "type": "tool_result", "tool_use_id": format!("t{i}"), "content": "x".repeat(2000) }] }));
        }
        let req = json!({ "system": "long\n- Primary working directory: C:\\p\nmore", "messages": messages, "tools": [
            { "name": "Read", "description": "d".repeat(5000), "input_schema": { "type": "object", "properties": { "file_path": { "type": "string", "description": "long" } } } },
            { "name": "WebSearch", "description": "no", "input_schema": { "type": "object" } }] });
        let (m, t) = shrink(&req, 4096);
        assert_eq!(t.len(), 1);
        assert!(t[0]["function"]["parameters"]["properties"]["file_path"].get("description").is_none());
        assert!(m[0]["content"].as_str().unwrap().contains("Primary working directory: C:\\p"));
        assert_eq!(m[1], json!({ "role": "user", "content": "the task" }));
        assert_eq!(m[2]["role"], "assistant");
        assert_eq!(m.last().unwrap()["role"], "tool");
        let size: usize = m.iter().map(|x| x.to_string().len()).sum();
        assert!(size < 4096 * 3, "{size}");
    }

    #[test]
    fn a_reply_that_ignores_the_tools_counts_as_nothing() {
        let (text, call) = (json!({ "stop_reason": "end_turn" }), json!({ "stop_reason": "tool_use" }));
        let req = json!({ "tools": [{ "name": "Read" }] });
        assert!(did_nothing(&req, &text));
        assert!(!did_nothing(&req, &call));
        assert!(!did_nothing(&json!({ "messages": [] }), &text), "no tools offered");
    }

    #[test]
    fn a_call_made_twice_before_counts_as_stuck() {
        let call = json!({ "type": "tool_use", "id": "a", "name": "Bash", "input": { "command": "python t.py" } });
        let turn = json!({ "role": "assistant", "content": [{ "type": "tool_use", "id": "b", "name": "Bash", "input": { "command": "python t.py" } }] });
        let reply = json!({ "content": [call] });
        assert!(!is_stuck(&json!({ "messages": [turn] }), &reply));
        assert!(is_stuck(&json!({ "messages": [turn, turn] }), &reply));
        assert!(!is_stuck(&json!({ "messages": [turn, turn] }), &json!({ "content": [{ "type": "tool_use", "name": "Bash", "input": { "command": "ls" } }] })));
    }

    #[test]
    fn hybrid_sends_only_haiku_messages_to_nvidia() {
        let r = routes();
        assert_eq!(hybrid_route(&r, "POST", &["messages?beta=true"], "claude-haiku-4-5", true).as_deref(), Some("nv:l"));
        assert_eq!(hybrid_route(&r, "POST", &["messages"], "HAIKU", true).as_deref(), Some("nv:l"));
        assert_eq!(hybrid_route(&r, "POST", &["messages"], "claude-sonnet-5-5", true), None);
        assert_eq!(hybrid_route(&r, "POST", &["messages", "count_tokens?beta=true"], "haiku", true), None);
        assert_eq!(hybrid_route(&r, "GET", &["messages"], "haiku", true), None);
        for ok in ["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch", "TodoWrite"] {
            assert!(read_only_tools(&json!({ "tools": [{ "name": ok }] })), "{ok}");
        }
        assert!(read_only_tools(&json!({ "tools": [{ "name": "Read" }, { "name": "Grep" }, { "name": "Glob" }, { "name": "LS" }, { "name": "WebFetch" }, { "name": "WebSearch" }, { "name": "TodoWrite" }] })));
        for bad in ["Bash", "MultiEdit", "mcp__supabase__apply_migration", "mcp__github__create_pull_request", "Agent", "read", "SomethingNew", ""] { // one unlisted tool sends the turn to Claude
            assert!(!read_only_tools(&json!({ "tools": [{ "name": "Read" }, { "name": bad }] })), "{bad}");
        }
        assert!(!read_only_tools(&json!({ "tools": [{ "name": "Read" }, { "nope": 1 }] })));
        assert!(!read_only_tools(&json!({})));
        assert!(!read_only_tools(&json!({ "tools": [{ "name": "Read" }, { "name": "Edit" }] })));
        assert!(!read_only_tools(&json!({ "tools": [] })));
        assert_eq!(hybrid_route(&r, "POST", &["messages"], "haiku", false), None); // no tools: a background call, stays on Claude
        assert_eq!(hybrid_route(&Routes { light: "local:q".into(), ..r }, "POST", &["messages"], "haiku", true), None);
    }

    #[test]
    fn env_differs_in_free_hybrid_and_off() {
        let k = |v: Vec<(&'static str, String)>| v.into_iter().map(|(k, _)| k).collect::<Vec<_>>();
        assert!(k(env_with(false, false, "nv:l", "http://b", "claude -p")).is_empty());
        assert_eq!(k(env_with(false, true, "nv:l", "http://b", "claude -p")), ["ANTHROPIC_BASE_URL"]);
        assert!(k(env_with(false, true, "local:q", "http://b", "claude -p")).is_empty(), "no nv light route, no proxy");
        assert!(k(env_with(false, true, "nv:l", "http://b", "npm test")).is_empty());
        for c in [r"C:\Users\me\.local\bin\claude.exe -p", r#""C:\Program Files\x\claude.cmd" -p"#, "/usr/bin/claude", "npx -y @anthropic-ai/claude-code -p"] {
            assert_eq!(k(env_with(false, true, "nv:l", "http://b", c)), ["ANTHROPIC_BASE_URL"], "{c}");
        }
        assert!(k(env_with(false, true, "nv:l", "http://b", "claudette run")).is_empty());
        let free = k(env_with(true, true, "nv:l", "http://b", "claude"));
        assert!(free.contains(&"ANTHROPIC_AUTH_TOKEN") && free.contains(&"ANTHROPIC_BASE_URL"));
    }

    #[test]
    fn forwarding_drops_hop_headers_and_keeps_values_untouched() {
        let h: Vec<(String, String)> = [("Host", "127.0.0.1:1"), ("Content-Length", "9"), ("Connection", "keep-alive"), ("Accept-Encoding", "gzip"), ("Proxy-Authorization", "x"),
            ("Authorization", "Bearer  s3cret=="), ("x-api-key", "k"), ("anthropic-version", "2023-06-01"), ("Cookie", "a=b")].iter().map(|(a, b)| (a.to_string(), b.to_string())).collect();
        assert_eq!(forward_headers(&h), [("Authorization", "Bearer  s3cret=="), ("x-api-key", "k"), ("anthropic-version", "2023-06-01"), ("Cookie", "a=b")]);
    }

    #[test]
    fn upstream_is_the_fixed_host_and_refuses_traversal() {
        assert_eq!(upstream_url(ANTHROPIC, &["messages?beta=true"]).as_deref(), Some("https://api.anthropic.com/v1/messages?beta=true"));
        assert_eq!(upstream_url(ANTHROPIC, &["messages", "count_tokens?beta=true"]).as_deref(), Some("https://api.anthropic.com/v1/messages/count_tokens?beta=true"));
        assert_eq!(upstream_url(ANTHROPIC, &[".."]), None);
        assert_eq!(upstream_url(ANTHROPIC, &[]), None);
        assert_eq!(upstream_url(ANTHROPIC, &["%2e%2e"]), None);
    }

    #[test]
    fn forward_sends_headers_unchanged_and_streams_status_back() {
        // A local stand-in for Anthropic: forward() targets a fixed host, so check the same ureq path against a listener.
        use std::io::{BufRead, BufReader, Read};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let t = std::thread::spawn(move || {
            let (mut c, _) = l.accept().unwrap();
            let mut r = BufReader::new(c.try_clone().unwrap());
            let (mut seen, mut line, mut len) = (vec![], String::new(), 0usize);
            r.read_line(&mut line).unwrap();
            loop { line.clear(); r.read_line(&mut line).unwrap(); if line == "\r\n" { break; } if line.to_lowercase().starts_with("content-length:") { len = line[15..].trim().parse().unwrap(); } seen.push(line.trim().to_string()); }
            let mut b = vec![0; len]; r.read_exact(&mut b).unwrap();
            c.write_all(b"HTTP/1.1 429 Too Many\r\ncontent-type: text/event-stream\r\nContent-Length: 2\r\n\r\nok").unwrap();
            (seen, b)
        });
        let h = vec![("Authorization".to_string(), "Bearer  tok==".to_string()), ("Host".to_string(), "x".to_string())];
        let front = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let mut client = TcpStream::connect(front.local_addr().unwrap()).unwrap();
        let (server_side, _) = front.accept().unwrap();
        forward(server_side, &format!("http://127.0.0.1:{port}"), "POST", &["messages?beta=true"], &h, b"{}");
        let mut got = String::new();
        std::io::Read::read_to_string(&mut client, &mut got).unwrap();
        assert!(got.starts_with("HTTP/1.1 429 "), "{got}");
        assert!(got.contains("content-type: text/event-stream") && got.ends_with("ok"), "{got}");
        let (seen, body) = t.join().unwrap();
        assert!(seen.iter().any(|l| l.eq_ignore_ascii_case("authorization: Bearer  tok==") && l.starts_with(|c: char| c.is_ascii_alphabetic())), "{seen:?}");
        assert!(!seen.iter().any(|l| l.starts_with("Host: x")), "{seen:?}");
        assert_eq!(body, b"{}");
    }

    #[test]
    fn a_context_error_is_not_a_failover() {
        assert!(too_long("NVIDIA 400: This model's maximum context length is 128000"));
        assert!(!too_long("NVIDIA 429: too many"));
    }
}
