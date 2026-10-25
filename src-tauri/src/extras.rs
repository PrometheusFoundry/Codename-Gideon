use std::collections::{HashMap, HashSet};
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

type Pending = Arc<Mutex<HashMap<u64, mpsc::Sender<String>>>>;

/// Local, token-protected endpoint on 127.0.0.1:
/// - /<token>/<console id>/<event>: the agent CLIs' own hooks (body = hook JSON);
/// - /<token>/api: the control API used by the `gideon` command (body = {cmd, args, caller}).
pub struct HookServer {
    port: u16,
    token: String,
    pending: Pending,
}

impl HookServer {
    pub fn api_url(&self) -> String {
        format!("http://127.0.0.1:{}/{}/api", self.port, self.token)
    }
}

#[derive(Clone, serde::Serialize)]
struct ApiCall {
    rid: u64,
    body: String,
}
static RID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, serde::Serialize)]
struct HookEvent {
    id: String,
    event: String,
    body: String,
}

pub fn start_hook_server(app: AppHandle) -> HookServer {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind hook server");
    let port = listener.local_addr().unwrap().port();
    // Per-launch secret so other local processes can't fake agent status.
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
    let token = format!("{:016x}", h.finish());
    let pending: Pending = Arc::default();
    let server = HookServer { port, token: token.clone(), pending: pending.clone() };
    write_cli(&app, &server.api_url());
    let t = token;
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (app, t, pending) = (app.clone(), t.clone(), pending.clone());
            std::thread::spawn(move || serve(stream, &t, &app, &pending));
        }
    });
    server
}

fn serve(s: TcpStream, token: &str, app: &AppHandle, pending: &Pending) -> Option<()> {
    let (mut s, path, body) = read_request(s)?;
    let parts: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    match parts[..] {
        [t, "api"] if t == token => {
            // Hand the call to the UI (which owns the board) and wait for its answer.
            let rid = RID.fetch_add(1, Ordering::Relaxed);
            let (tx, rx) = mpsc::channel();
            pending.lock().unwrap().insert(rid, tx);
            let _ = app.emit("api-call", ApiCall { rid, body: String::from_utf8_lossy(&body).into() });
            let reply = rx
                .recv_timeout(std::time::Duration::from_secs(300))
                .unwrap_or_else(|_| r#"{"ok":false,"error":"Gideon did not answer in time"}"#.into());
            pending.lock().unwrap().remove(&rid);
            let head = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                reply.len()
            );
            s.write_all(head.as_bytes()).ok()?;
            s.write_all(reply.as_bytes()).ok()
        }
        [t, id, event] if t == token => {
            let _ = s.write_all(b"HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            let _ = app.emit("agent-hook", HookEvent { id: id.into(), event: event.into(), body: String::from_utf8_lossy(&body).into() });
            Some(())
        }
        _ => s.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").ok(),
    }
}

/// The UI's answer to an `api-call`.
#[tauri::command]
pub fn api_reply(hooks: State<HookServer>, rid: u64, json: String) {
    if let Some(tx) = hooks.pending.lock().unwrap().remove(&rid) {
        let _ = tx.send(json);
    }
}

#[tauri::command]
pub fn make_dir(path: String) -> Result<(), String> {
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_file(path: String) -> Result<(), String> {
    std::fs::remove_file(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn home_dir() -> String {
    std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default()
}

/// The `gideon` command: small scripts in <app data>/bin that post to the control API.
/// Consoles get that folder on PATH and PADDOCK_API set; outside Gideon the scripts read api.json.
const CLI_PS1: &str = r#"# Gideon CLI: talks to the running Gideon app over its local, token-protected API.
$api = $env:PADDOCK_API
if (-not $api) {
  $cfg = Join-Path $PSScriptRoot '..\api.json'
  if (-not (Test-Path $cfg)) { [Console]::Error.WriteLine('Gideon is not running.'); exit 2 }
  $api = (Get-Content $cfg -Raw | ConvertFrom-Json).url
}
$a = @($args)
if ($a.Count -eq 0) { $a = @('help') }
$body = @{ cmd = [string]$a[0]; args = @($a | Select-Object -Skip 1 | ForEach-Object { [string]$_ }); caller = "$env:PADDOCK_CONSOLE_ID" } | ConvertTo-Json -Compress
try {
  $r = Invoke-RestMethod -Method Post -Uri $api -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8' -TimeoutSec 310
} catch { [Console]::Error.WriteLine("Gideon is not reachable: $_"); exit 2 }
if ($r.ok) { if ($r.text) { $r.text } } else { [Console]::Error.WriteLine($r.error); exit 1 }
"#;
const CLI_CMD: &str = "@powershell -NoProfile -ExecutionPolicy Bypass -File \"%~dpn0.ps1\" %*\r\n";
const CLI_SH: &str = r#"#!/bin/sh
# Gideon CLI: talks to the running Gideon app over its local, token-protected API.
api="${PADDOCK_API:-$(sed -n 's/.*"url" *: *"\([^"]*\)".*/\1/p' "$(dirname "$0")/../api.json" 2>/dev/null)}"
[ -n "$api" ] || { echo "Gideon is not running." >&2; exit 2; }
esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
cmd="${1:-help}"; [ $# -gt 0 ] && shift
args=""; for a in "$@"; do args="$args${args:+,}\"$(esc "$a")\""; done
resp=$(curl -s -m 310 -X POST -H 'Content-Type: application/json' --data-binary "{\"cmd\":\"$(esc "$cmd")\",\"args\":[$args],\"caller\":\"$PADDOCK_CONSOLE_ID\"}" "$api") || { echo "Gideon is not reachable." >&2; exit 2; }
# Windows' python3 is often only a Store stub, so Node (always present for agent CLIs) prints the answer when it can.
if command -v node >/dev/null 2>&1; then
  printf '%s' "$resp" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);if(r.ok){if(r.text)console.log(r.text)}else{console.error(r.error);process.exit(1)}})'
else
  printf '%s' "$resp" | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r.get("text","")) if r.get("ok") else (print(r.get("error"),file=sys.stderr), sys.exit(1))'
fi
"#;

fn write_cli(app: &AppHandle, url: &str) {
    let Ok(dir) = app.path().app_data_dir() else { return };
    let bin = dir.join("bin");
    let _ = std::fs::create_dir_all(&bin);
    let _ = std::fs::write(dir.join("api.json"), serde_json::json!({ "url": url }).to_string());
    // `paddock` stays as an alias for the old name, so running agents and saved prompts keep working.
    for name in ["gideon", "paddock"] {
        let _ = std::fs::write(bin.join(format!("{name}.ps1")), CLI_PS1);
        let _ = std::fs::write(bin.join(format!("{name}.cmd")), CLI_CMD);
        let _ = std::fs::write(bin.join(name), CLI_SH);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(bin.join(name), std::fs::Permissions::from_mode(0o755));
        }
    }
}

pub fn cli_dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("bin"))
}

/// Process id -> parent id for every process on the machine.
#[cfg(windows)]
pub fn parent_map() -> HashMap<u32, u32> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::*;
    let mut m = HashMap::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return m;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snap, &mut e) != 0 {
            loop {
                m.insert(e.th32ProcessID, e.th32ParentProcessID);
                if Process32NextW(snap, &mut e) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
    }
    m
}
#[cfg(not(windows))]
pub fn parent_map() -> HashMap<u32, u32> {
    let out = std::process::Command::new("ps").args(["-A", "-o", "pid=", "-o", "ppid="]).output();
    let text = out.map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
    text.lines()
        .filter_map(|l| {
            let mut it = l.split_whitespace().filter_map(|x| x.parse::<u32>().ok());
            Some((it.next()?, it.next()?))
        })
        .collect()
}

/// (pid, port) for every listening TCP socket.
pub fn listening() -> Vec<(u32, u16)> {
    let mut out = vec![];
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let o = std::process::Command::new("netstat").args(["-ano", "-p", "TCP"]).creation_flags(0x0800_0000).output();
        let text = o.map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        for l in text.lines() {
            let f: Vec<&str> = l.split_whitespace().collect();
            // Proto, local, foreign, state, pid. A listening socket's foreign address is 0.0.0.0:0 / [::]:0
            // (checked instead of the state word, which Windows translates).
            if f.len() == 5 && f[0] == "TCP" && (f[2] == "0.0.0.0:0" || f[2] == "[::]:0") {
                if let (Some(port), Ok(pid)) = (f[1].rsplit(':').next().and_then(|p| p.parse().ok()), f[4].parse()) {
                    out.push((pid, port));
                }
            }
        }
    }
    #[cfg(not(windows))]
    {
        let o = std::process::Command::new("lsof").args(["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]).output();
        let text = o.map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        let mut pid = 0u32;
        for l in text.lines() {
            if let Some(p) = l.strip_prefix('p') {
                pid = p.parse().unwrap_or(0);
            } else if let Some(n) = l.strip_prefix('n') {
                if let Some(port) = n.rsplit(':').next().and_then(|p| p.parse().ok()) {
                    out.push((pid, port));
                }
            }
        }
    }
    out
}

fn read_request(s: TcpStream) -> Option<(TcpStream, String, Vec<u8>)> {
    s.set_read_timeout(Some(std::time::Duration::from_secs(2))).ok()?;
    let mut r = BufReader::new(s.try_clone().ok()?);
    let mut line = String::new();
    r.read_line(&mut line).ok()?;
    let path = line.split_whitespace().nth(1)?.to_string();
    let mut len = 0usize;
    loop {
        let mut h = String::new();
        if r.read_line(&mut h).ok()? == 0 || h == "\r\n" {
            break;
        }
        if let Some(v) = h.to_ascii_lowercase().strip_prefix("content-length:") {
            len = v.trim().parse().unwrap_or(0);
        }
    }
    let mut body = vec![0u8; len.min(256 * 1024)];
    r.read_exact(&mut body).ok()?;
    Some((s, path, body))
}

fn app_subdir(app: &AppHandle, sub: &str) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join(sub);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

#[tauri::command]
pub fn app_dir(app: AppHandle, sub: String) -> Result<String, String> {
    Ok(app_subdir(&app, &sub)?.to_string_lossy().into())
}

/// Writes a Claude Code settings file (loaded with `--settings`) whose hooks report this console's
/// state and session id. The user's own ~/.claude settings are never touched.
#[tauri::command]
pub fn claude_hook_settings(app: AppHandle, hooks: State<HookServer>, id: String) -> Result<String, String> {
    let curl = if cfg!(windows) { "curl.exe" } else { "curl" };
    let cmd = |ev: &str| {
        serde_json::json!([{ "matcher": "", "hooks": [{ "type": "command", "timeout": 5,
            "command": format!("{curl} -s -m 2 -X POST --data-binary @- http://127.0.0.1:{}/{}/{id}/{ev}", hooks.port, hooks.token) }] }])
    };
    let settings = serde_json::json!({ "hooks": {
        "SessionStart": cmd("start"),
        "UserPromptSubmit": cmd("working"),
        "PreToolUse": cmd("working"),
        "Notification": cmd("needs"),
        "Stop": cmd("done"),
        "SessionEnd": cmd("end"),
        // Sub-agents Claude spawns, so Gideon can draw them live under their orchestrator.
        "SubagentStart": cmd("sub-start"),
        "SubagentStop": cmd("sub-stop"),
    }});
    let path = app_subdir(&app, "hooks")?.join(format!("{id}.json"));
    std::fs::write(&path, settings.to_string()).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into())
}

/// URL a CLI's notify hook can POST to for this console (used for Codex's `notify`).
#[tauri::command]
pub fn hook_url(hooks: State<HookServer>, id: String, event: String) -> String {
    format!("http://127.0.0.1:{}/{}/{id}/{event}", hooks.port, hooks.token)
}

/// Commands we start are top-level sessions, even if Gideon was launched from inside Claude Code.
fn strip_claude_session_env(c: &mut std::process::Command) {
    for (k, _) in std::env::vars() {
        if k == "CLAUDECODE" || k.starts_with("CLAUDE_CODE_") {
            c.env_remove(k);
        }
    }
}

#[derive(serde::Serialize)]
pub struct CmdOut {
    code: i32,
    stdout: String,
    stderr: String,
}

/// Runs a program to completion. `stdin` lets callers pass long prompts without shell quoting.
#[tauri::command]
pub async fn run_cmd(cwd: String, program: String, args: Vec<String>, stdin: Option<String>) -> Result<CmdOut, String> {
    use std::process::Stdio;
    let mut c = std::process::Command::new(program);
    c.args(args).current_dir(cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    strip_claude_session_env(&mut c);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console flash
    }
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    let mut pipe = child.stdin.take().unwrap();
    let input = stdin.unwrap_or_default();
    let feeder = std::thread::spawn(move || {
        let _ = pipe.write_all(input.as_bytes());
    });
    let o = child.wait_with_output().map_err(|e| e.to_string())?;
    let _ = feeder.join();
    Ok(CmdOut {
        code: o.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&o.stdout).into(),
        stderr: String::from_utf8_lossy(&o.stderr).into(),
    })
}

#[derive(serde::Serialize, Default)]
pub struct UsageRow {
    day: String,
    project: String,
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
}

fn jsonl_files(dir: &Path, out: &mut Vec<PathBuf>) {
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.is_dir() {
            jsonl_files(&p, out);
        } else if p.extension().is_some_and(|x| x == "jsonl") {
            out.push(p);
        }
    }
}

/// Token usage from Claude Code's local transcripts (<config dir>/projects/**/*.jsonl), per day and project.
/// `dirs` are config dirs; "" means the default ~/.claude. Nothing leaves the machine.
#[tauri::command]
pub async fn claude_usage(dirs: Vec<String>, since: String) -> Vec<UsageRow> {
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    let mut files = vec![];
    for d in dirs {
        let root = if d.is_empty() { Path::new(&home).join(".claude") } else { PathBuf::from(d) }.join("projects");
        let mut found = vec![];
        jsonl_files(&root, &mut found);
        files.extend(found.into_iter().map(|f| (root.clone(), f)));
    }
    let mut seen = HashSet::new();
    let mut agg: HashMap<(String, String), UsageRow> = HashMap::new();
    for (root, f) in files {
        // The first folder under projects/ is the project; subagent logs nest deeper inside it.
        let project = f.strip_prefix(&root).ok().and_then(|r| r.components().next())
            .map(|c| c.as_os_str().to_string_lossy().into_owned()).unwrap_or_default();
        let Ok(file) = std::fs::File::open(&f) else { continue };
        for line in BufReader::new(file).lines().map_while(Result::ok) {
            if !line.contains("\"usage\"") {
                continue;
            }
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
            let day = v["timestamp"].as_str().unwrap_or("").get(..10).unwrap_or("").to_string();
            let u = &v["message"]["usage"];
            if day < since || !u.is_object() {
                continue;
            }
            // One API response is logged once per content block; count it once (same rule as ccusage).
            let key = format!("{}:{}", v["message"]["id"].as_str().unwrap_or(""), v["requestId"].as_str().unwrap_or(""));
            if key != ":" && !seen.insert(key) {
                continue;
            }
            let n = |k: &str| u[k].as_u64().unwrap_or(0);
            let row = agg.entry((day.clone(), project.clone())).or_insert_with(|| UsageRow { day, project: project.clone(), ..Default::default() });
            row.input += n("input_tokens");
            row.output += n("output_tokens");
            row.cache_read += n("cache_read_input_tokens");
            row.cache_write += n("cache_creation_input_tokens");
        }
    }
    agg.into_values().collect()
}

const SKIP: [&str; 6] = [".git", "node_modules", "target", "dist", ".next", "__pycache__"];

#[derive(serde::Serialize)]
pub struct Entry {
    name: String,
    path: String,
    dir: bool,
}

/// One folder level for the code tree: folders first, then files, both by name.
#[tauri::command]
pub fn list_dir(path: String) -> Result<Vec<Entry>, String> {
    let mut v: Vec<Entry> = std::fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let dir = e.file_type().ok()?.is_dir();
            (!(dir && SKIP.contains(&name.as_str()))).then(|| Entry { path: e.path().to_string_lossy().into(), name, dir })
        })
        .collect();
    v.sort_by(|a, b| b.dir.cmp(&a.dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(v)
}

/// Every file under `root` with extension `ext` ("*" for all), as paths relative to root.
#[tauri::command]
pub fn list_files(root: String, ext: String) -> Vec<String> {
    fn walk(dir: &Path, root: &Path, ext: &str, out: &mut Vec<String>) {
        for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let p = e.path();
            let name = e.file_name().to_string_lossy().into_owned();
            if p.is_dir() {
                // Hidden folders (.claude, .omc, …) hold tool state, not the project's notes.
                if !name.starts_with('.') && !SKIP.contains(&name.as_str()) && out.len() < 5000 {
                    walk(&p, root, ext, out);
                }
            } else if ext == "*" || p.extension().is_some_and(|x| x.eq_ignore_ascii_case(ext)) {
                out.push(p.strip_prefix(root).unwrap_or(&p).to_string_lossy().replace('\\', "/"));
            }
        }
    }
    let mut out = vec![];
    walk(Path::new(&root), Path::new(&root), &ext, &mut out);
    out.sort();
    out
}

#[tauri::command]
pub fn read_text(path: String) -> Result<String, String> {
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err("File is larger than 2 MB".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.iter().take(8000).any(|&b| b == 0) {
        return Err("Binary file".into());
    }
    Ok(String::from_utf8_lossy(&bytes).into())
}

#[tauri::command]
pub fn write_file(path: String, text: Option<String>, bytes: Option<Vec<u8>>) -> Result<(), String> {
    if let Some(dir) = Path::new(&path).parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, bytes.unwrap_or_else(|| text.unwrap_or_default().into_bytes())).map_err(|e| e.to_string())
}

/// Codex writes its plan's rate limits into its session logs; return the newest `rate_limits` object.
#[tauri::command]
pub async fn codex_usage(home: String) -> Option<serde_json::Value> {
    let home = if home.is_empty() {
        let h = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).ok()?;
        Path::new(&h).join(".codex")
    } else {
        PathBuf::from(home)
    };
    let mut files = vec![];
    jsonl_files(&home.join("sessions"), &mut files);
    files.sort_by_key(|f| std::fs::metadata(f).and_then(|m| m.modified()).ok());
    for f in files.iter().rev().take(5) {
        let text = std::fs::read_to_string(f).ok()?;
        for line in text.lines().rev().filter(|l| l.contains("rate_limits")) {
            let v: serde_json::Value = serde_json::from_str(line).ok()?;
            let rl = v.pointer("/payload/rate_limits").or_else(|| v.pointer("/payload/info/rate_limits")).or_else(|| v.get("rate_limits"));
            if let Some(rl) = rl.filter(|r| r.is_object()) {
                return Some(rl.clone());
            }
        }
    }
    None
}

/// POST JSON to an OpenAI-compatible endpoint from Rust, so the webview's CORS rules don't apply.
#[tauri::command]
pub async fn http_post_json(url: String, key: String, body: String, timeout_secs: Option<u64>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut req = ureq::post(&url).set("Content-Type", "application/json").timeout(std::time::Duration::from_secs(timeout_secs.unwrap_or(60)));
        if !key.is_empty() {
            req = req.set("Authorization", &format!("Bearer {key}"));
        }
        match req.send_string(&body) {
            Ok(r) => r.into_string().map_err(|e| e.to_string()),
            Err(ureq::Error::Status(code, r)) => Err(format!("{code}: {}", r.into_string().unwrap_or_default())),
            Err(e) => Err(e.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// NVIDIA Build free endpoints. The key comes from the NVIDIA_API_KEY environment variable and never leaves the Rust core.
/// Calls share one budget of 35 a minute (NVIDIA's free tier is ~40/min per key), a 429 is retried once after Retry-After,
/// and every call is recorded (model, status, time, token usage) in <app data>/llm-usage.jsonl.
static NV_CALLS: Mutex<std::collections::VecDeque<std::time::Instant>> = Mutex::new(std::collections::VecDeque::new());

fn nvidia_api_key() -> Option<String> {
    std::env::var("NVIDIA_API_KEY").ok().map(|k| k.trim().to_string()).filter(|k| !k.is_empty())
}

#[tauri::command]
pub fn nvidia_key() -> bool {
    nvidia_api_key().is_some()
}

#[tauri::command]
pub async fn nvidia_post(app: AppHandle, path: String, body: Option<String>, timeout_secs: Option<u64>) -> Result<String, String> {
    if path != "models" && path != "chat/completions" {
        return Err("Only models and chat/completions are allowed.".into());
    }
    let key = nvidia_api_key().ok_or("NVIDIA_API_KEY is not set for Gideon.")?;
    let log = app_subdir(&app, "").ok().map(|d| d.join("llm-usage.jsonl"));
    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://integrate.api.nvidia.com/v1/{path}");
        let model = body.as_deref().and_then(|b| serde_json::from_str::<serde_json::Value>(b).ok())
            .and_then(|v| v["model"].as_str().map(String::from)).unwrap_or_default();
        let t0 = std::time::Instant::now();
        let mut out = Err(String::new());
        for attempt in 0..2 {
            loop {
                let mut q = NV_CALLS.lock().unwrap();
                while q.front().is_some_and(|t| t.elapsed().as_secs() >= 60) { q.pop_front(); }
                if q.len() < 35 { q.push_back(std::time::Instant::now()); break; }
                let wait = std::time::Duration::from_secs(60).saturating_sub(q.front().unwrap().elapsed());
                drop(q);
                std::thread::sleep(wait.max(std::time::Duration::from_millis(200)));
            }
            let timeout = std::time::Duration::from_secs(timeout_secs.unwrap_or(120));
            let auth = format!("Bearer {key}");
            let res = match &body {
                Some(b) => ureq::post(&url).set("Content-Type", "application/json").set("Authorization", &auth).timeout(timeout).send_string(b),
                None => ureq::get(&url).set("Authorization", &auth).timeout(timeout).call(),
            };
            out = match res {
                Ok(r) => r.into_string().map_err(|e| e.to_string()),
                Err(ureq::Error::Status(429, r)) if attempt == 0 => {
                    let secs = r.header("Retry-After").and_then(|s| s.parse::<u64>().ok()).unwrap_or(20).min(60);
                    std::thread::sleep(std::time::Duration::from_secs(secs));
                    continue;
                }
                Err(ureq::Error::Status(code, r)) => Err(format!("NVIDIA {code}: {}", r.into_string().unwrap_or_default().chars().take(400).collect::<String>())),
                Err(e) => Err(e.to_string()),
            };
            break;
        }
        let out = out.map_err(|e| e.replace(&key, "[key]"));
        if let (Some(log), false) = (log, model.is_empty()) {
            let usage = out.as_ref().ok().and_then(|r| serde_json::from_str::<serde_json::Value>(r).ok()).map(|v| v["usage"].clone()).unwrap_or_default();
            let line = serde_json::json!({ "at": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0),
                "provider": "nvidia", "model": model, "ok": out.is_ok(), "ms": t0.elapsed().as_millis() as u64, "usage": usage });
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(log) { let _ = writeln!(f, "{line}"); }
        }
        out
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn open_devtools(window: tauri::WebviewWindow) {
    window.open_devtools();
}

#[derive(Clone, serde::Serialize)]
struct StreamChunk {
    id: String,
    chunk: String,
}
#[derive(Clone, serde::Serialize)]
struct StreamDone {
    id: String,
    code: i32,
    stderr: String,
}

/// Like run_cmd, but streams stdout as `stream-out` events (for live previews) and ends with `stream-done`.
#[tauri::command]
pub fn run_stream(app: AppHandle, id: String, cwd: String, program: String, args: Vec<String>, stdin: String) -> Result<(), String> {
    use std::process::Stdio;
    let mut c = std::process::Command::new(program);
    c.args(args).current_dir(cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    strip_claude_session_env(&mut c);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    let mut pipe = child.stdin.take().unwrap();
    std::thread::spawn(move || {
        let _ = pipe.write_all(stdin.as_bytes());
    });
    let mut out = child.stdout.take().unwrap();
    let mut err = child.stderr.take().unwrap();
    let err_text = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = err.read_to_string(&mut s);
        s
    });
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        let mut pending: Vec<u8> = vec![];
        while let Ok(n) = out.read(&mut buf) {
            if n == 0 {
                break;
            }
            pending.extend_from_slice(&buf[..n]);
            // Only emit whole UTF-8 characters; keep a split one for the next read.
            let cut = match std::str::from_utf8(&pending) {
                Ok(_) => pending.len(),
                Err(e) => e.valid_up_to(),
            };
            let chunk = String::from_utf8_lossy(&pending[..cut]).into_owned();
            pending.drain(..cut);
            let _ = app.emit("stream-out", StreamChunk { id: id.clone(), chunk });
        }
        let code = child.wait().ok().and_then(|s| s.code()).unwrap_or(-1);
        let stderr = err_text.join().unwrap_or_default();
        let _ = app.emit("stream-done", StreamDone { id, code, stderr });
    });
    Ok(())
}

#[derive(serde::Serialize, Default, Clone)]
pub struct ModelTokens {
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
}

#[derive(serde::Serialize)]
pub struct TranscriptTokens {
    file: String,
    by_model: HashMap<String, ModelTokens>,
}

/// Tokens per model in one Claude Code transcript (each API response counted once).
fn transcript_tokens(path: &Path) -> HashMap<String, ModelTokens> {
    let mut by: HashMap<String, ModelTokens> = HashMap::new();
    let mut seen = HashSet::new();
    let Ok(text) = std::fs::read_to_string(path) else { return by };
    for line in text.lines().filter(|l| l.contains("\"usage\"")) {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { continue };
        let u = &v["message"]["usage"];
        if !u.is_object() {
            continue;
        }
        let key = format!("{}:{}", v["message"]["id"].as_str().unwrap_or(""), v["requestId"].as_str().unwrap_or(""));
        if key != ":" && !seen.insert(key) {
            continue;
        }
        let model = v["message"]["model"].as_str().unwrap_or("unknown").to_string();
        let n = |k: &str| u[k].as_u64().unwrap_or(0);
        let e = by.entry(model).or_default();
        e.input += n("input_tokens");
        e.output += n("output_tokens");
        e.cache_read += n("cache_read_input_tokens");
        e.cache_write += n("cache_creation_input_tokens");
    }
    by
}

/// A mission's token use: the orchestrator's own transcript plus every sub-agent transcript under it.
/// Looks in ~/.claude/projects/*/<session>.jsonl and its <session>/subagents/ folder.
#[tauri::command]
pub async fn mission_tokens(session_id: String, config_dir: String) -> Vec<TranscriptTokens> {
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    let root = if config_dir.is_empty() { Path::new(&home).join(".claude") } else { PathBuf::from(config_dir) }.join("projects");
    let mut out = vec![];
    for proj in std::fs::read_dir(&root).into_iter().flatten().flatten() {
        let main = proj.path().join(format!("{session_id}.jsonl"));
        if !main.is_file() {
            continue;
        }
        out.push(TranscriptTokens { file: "orchestrator".into(), by_model: transcript_tokens(&main) });
        let mut subs = vec![];
        jsonl_files(&proj.path().join(&session_id), &mut subs);
        for f in subs {
            let name = f.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            out.push(TranscriptTokens { file: name, by_model: transcript_tokens(&f) });
        }
        break;
    }
    out
}

#[derive(serde::Serialize)]
pub struct DayTokens {
    day: String,
    input: u64,
    output: u64,
}

/// Codex tokens per day: each session log carries a running `total_token_usage`; the last one is the session's total.
#[tauri::command]
pub async fn codex_tokens(home: String, since: String) -> Vec<DayTokens> {
    let home = if home.is_empty() {
        let h = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
        Path::new(&h).join(".codex")
    } else {
        PathBuf::from(home)
    };
    let mut files = vec![];
    jsonl_files(&home.join("sessions"), &mut files);
    let mut per: HashMap<String, (u64, u64)> = HashMap::new();
    for f in files {
        let Ok(text) = std::fs::read_to_string(&f) else { continue };
        let Some(line) = text.lines().rev().find(|l| l.contains("total_token_usage")) else { continue };
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { continue };
        let day = v["timestamp"].as_str().unwrap_or("").get(..10).unwrap_or("").to_string();
        let u = v.pointer("/payload/info/total_token_usage").or_else(|| v.pointer("/info/total_token_usage"));
        let Some(u) = u else { continue };
        if day < since {
            continue;
        }
        let e = per.entry(day).or_default();
        e.0 += u["input_tokens"].as_u64().unwrap_or(0);
        e.1 += u["output_tokens"].as_u64().unwrap_or(0);
    }
    per.into_iter().map(|(day, (input, output))| DayTokens { day, input, output }).collect()
}
