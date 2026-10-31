//! Claude Code on free models. When free mode is on, every `claude` Gideon starts talks to this translator (Anthropic
//! /v1/messages in, NVIDIA or local Ollama chat out) instead of Anthropic, so the console, its tools, hooks and sub-agents
//! keep working when Claude is capped or down. Lives on the token-protected hook server. Claude's own permission
//! prompts still run in the CLI. There is never a paid fallback: a route that is not nv: or local: is skipped.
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
static ROUTES: Mutex<Option<Routes>> = Mutex::new(None);
static BASE: Mutex<String> = Mutex::new(String::new());
static LAST: Mutex<Option<(String, Instant)>> = Mutex::new(None);
static CALL: AtomicU64 = AtomicU64::new(1);

/// Turn free mode on or off for `claude` processes started from now on, and set the models it uses.
#[tauri::command]
pub fn free_mode(hooks: State<extras::HookServer>, active: bool, light: String, general: String, strong: String, fallback: String) {
    *BASE.lock().unwrap() = hooks.free_url();
    *ROUTES.lock().unwrap() = Some(Routes { light, general, strong, fallback });
    ACTIVE.store(active, Ordering::Relaxed);
}

/// Environment that points a `claude` command at the translator; empty unless free mode is on. The auth token only stops the
/// CLI asking for a login: nothing reaches Anthropic, and the real NVIDIA key stays in this process.
pub fn env_for(command: &str) -> Vec<(&'static str, String)> {
    if !ACTIVE.load(Ordering::Relaxed) || !command.trim_start().starts_with("claude") { return vec![]; }
    vec![("ANTHROPIC_BASE_URL", BASE.lock().unwrap().clone()), ("ANTHROPIC_AUTH_TOKEN", "gideon-free".into()), ("ANTHROPIC_API_KEY", String::new()),
        ("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "1".into()), ("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1".into())]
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

/// The free models to try for what Claude Code asked for: local Qwen first, then the NVIDIA model for its tier (the maintainer's order, 2026-10-31).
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
    let mut last = LAST.lock().unwrap();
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
    let routes = ROUTES.lock().unwrap().clone().unwrap_or_default();
    let list = candidates(&routes, req["model"].as_str().unwrap_or_default());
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

/// Handle /<token>/free/v1/<rest>. `rest` is ["messages?beta=true"] or ["messages", "count_tokens?beta=true"].
pub fn serve(app: &AppHandle, mut s: TcpStream, rest: &[&str], body: &[u8]) -> Option<()> {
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
    s.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").ok()?;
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
    fn a_context_error_is_not_a_failover() {
        assert!(too_long("NVIDIA 400: This model's maximum context length is 128000"));
        assert!(!too_long("NVIDIA 429: too many"));
    }
}
