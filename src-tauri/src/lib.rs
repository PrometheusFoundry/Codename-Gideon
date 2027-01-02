mod extras;
mod freeproxy;
mod gitcmd;
mod memory_cmd;
mod task_cmd;
mod usage_cmd;
mod scope;

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

struct Pty {
    seq: u64,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
struct Ptys(Mutex<HashMap<String, Pty>>);

static SEQ: AtomicU64 = AtomicU64::new(1);

impl Ptys {
    /// The map, even after a panic poisoned the lock: one crashed command must not kill every console afterwards.
    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<String, Pty>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
    /// True while `seq` is still the live process for `id` (a restart replaces it under the same id).
    fn is_current(&self, id: &str, seq: u64) -> bool {
        self.map().get(id).is_some_and(|p| p.seq == seq)
    }
}

#[derive(Clone, serde::Serialize)]
struct Data {
    id: String,
    // ponytail: bytes as a JSON number array; switch to a binary Channel if 20+ busy consoles lag
    data: Vec<u8>,
}

/// The console's process. An empty command opens the user's interactive shell. On Windows an agent command runs from
/// a small launch file through cmd.exe: it starts in a fraction of a second, PATH and npm .cmd shims resolve, and the
/// program receives its arguments exactly as written. (PowerShell can stall at startup, and Windows PowerShell 5.1
/// mangles double quotes in arguments to native programs.) The shell stays open after the agent exits.
fn shell_command(app: &AppHandle, id: &str, command: &str, shell: &str) -> Result<CommandBuilder, String> {
    if cfg!(windows) {
        if command.is_empty() {
            return Ok(match shell {
                "cmd" => CommandBuilder::new("cmd.exe"),
                "wsl" => CommandBuilder::new("wsl.exe"),
                "pwsh" => {
                    let mut c = CommandBuilder::new("pwsh.exe");
                    c.arg("-NoLogo");
                    c
                }
                _ => {
                    let mut c = CommandBuilder::new("powershell.exe");
                    c.arg("-NoLogo");
                    c
                }
            });
        }
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("launch");
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file = dir.join(format!("{id}.cmd"));
        // In a batch file % starts a variable; double it so the command runs as written.
        std::fs::write(&file, format!("@echo off\r\n{}\r\n@echo on\r\n", command.replace('%', "%%"))).map_err(|e| e.to_string())?;
        let mut c = CommandBuilder::new("cmd.exe");
        c.args(["/d", "/k"]);
        c.arg(file.to_string_lossy().as_ref());
        Ok(c)
    } else {
        let _ = (app, id, shell);
        let sh = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".into());
        let mut c = CommandBuilder::new(&sh);
        if command.is_empty() {
            c.arg("-l");
        } else {
            c.args(["-lc", &format!("{command}; exec {sh} -l")]);
        }
        Ok(c)
    }
}

#[tauri::command]
fn pty_spawn(
    app: AppHandle,
    ptys: State<Ptys>,
    hooks: State<extras::HookServer>,
    id: String,
    command: String,
    cwd: String,
    env: HashMap<String, String>,
    cols: u16,
    rows: u16,
    shell: Option<String>,
) -> Result<(), String> {
    if !scope::valid_id(&id) {
        return Err(format!("invalid console id: {id}"));
    }
    let pair = native_pty_system()
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;
    let mut cmd = shell_command(&app, &id, &command, shell.as_deref().unwrap_or("powershell"))?;
    if !cwd.is_empty() {
        cmd.cwd(cwd);
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("PADDOCK_CONSOLE_ID", &id);
    // If Gideon itself was started from inside Claude Code, these would mark every agent here as a nested
    // child session (no transcripts: no resume, no usage stats).
    for (k, _) in std::env::vars() {
        if extras::drop_from_child_env(&k) {
            cmd.env_remove(k);
        }
    }
    // The `gideon` command and its API, so agents in a console can drive the board.
    cmd.env("PADDOCK_API", hooks.api_url());
    if let Some(bin) = extras::cli_dir(&app) {
        // Keep the variable's existing spelling ("Path" on Windows) so no second copy is created.
        let (key, val) = std::env::vars().find(|(k, _)| k.eq_ignore_ascii_case("PATH")).unwrap_or(("PATH".into(), String::new()));
        let sep = if cfg!(windows) { ";" } else { ":" };
        cmd.env(key, format!("{}{sep}{val}", bin.to_string_lossy()));
    }
    for (k, v) in freeproxy::env_for(&command) {
        cmd.env(k, v);
    }
    let lock_push = gideon_core::procguard::wants_push_lock(&env);
    let git_settings = env.get("GIT_CONFIG_COUNT").cloned().or_else(|| std::env::var("GIT_CONFIG_COUNT").ok()).and_then(|v| v.trim().parse::<usize>().ok()).unwrap_or(0);
    for (k, v) in env {
        cmd.env(k, v);
    }
    // Agent consoles that must never push (pipeline builder, orchestrator workers) get a git setting that sends every push nowhere.
    // Set after the webview's map so it cannot be undone from there. A guard against forgetting, not a wall: see gideon-core/src/procguard.rs.
    if lock_push {
        for (k, v) in gideon_core::procguard::push_lock_env(git_settings) {
            cmd.env(k, v);
        }
    }
    // Last word: CommandBuilder::new also reads the registry's user/system environment, so the key can be in the base env even when
    // Gideon's own process lacks it, and the webview-supplied map above must not bring it back.
    cmd.env_remove("NVIDIA_API_KEY");
    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    drop(pair.slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    // Register before reading: ConPTY opens with a cursor-position query (ESC[6n) and blocks until
    // the terminal answers, so the answer must find this PTY in the map.
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    if let Some(mut old) = ptys.map().insert(id.clone(), Pty { seq, master: pair.master, writer, child }) {
        let _ = old.child.kill();
    }

    let (tid, tapp) = (id, app.clone());
    std::thread::spawn(move || {
        let ptys = tapp.state::<Ptys>();
        let mut buf = [0u8; 16384];
        while let Ok(n) = reader.read(&mut buf) {
            // A replaced or killed process must not write into, or end, its successor's console.
            if n == 0 || !ptys.is_current(&tid, seq) {
                break;
            }
            let _ = tapp.emit("pty-data", Data { id: tid.clone(), data: buf[..n].to_vec() });
        }
        let mut map = ptys.map();
        if map.get(&tid).is_some_and(|p| p.seq == seq) {
            map.remove(&tid);
            drop(map);
            let _ = tapp.emit("pty-exit", tid.clone());
        }
    });
    Ok(())
}

#[tauri::command]
fn pty_write(ptys: State<Ptys>, id: String, data: String) -> Result<(), String> {
    match ptys.map().get_mut(&id) {
        Some(p) => p.writer.write_all(data.as_bytes()).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[tauri::command]
fn pty_resize(ptys: State<Ptys>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    match ptys.map().get(&id) {
        Some(p) => p
            .master
            .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
            .map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

/// Listening TCP ports opened by each console's process tree (dev servers and the like).
#[tauri::command]
async fn console_ports(app: AppHandle) -> HashMap<String, Vec<u16>> {
    let roots: Vec<(String, u32)> = {
        let ptys = app.state::<Ptys>();
        let map = ptys.map();
        map.iter().filter_map(|(id, p)| Some((id.clone(), p.child.process_id()?))).collect()
    };
    if roots.is_empty() {
        return HashMap::new();
    }
    let parents = extras::parent_map();
    let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
    for (&pid, &ppid) in &parents {
        children.entry(ppid).or_default().push(pid);
    }
    let socks = extras::listening();
    roots
        .into_iter()
        .map(|(id, root)| {
            let mut tree = std::collections::HashSet::from([root]);
            let mut stack = vec![root];
            while let Some(p) = stack.pop() {
                for &c in children.get(&p).into_iter().flatten() {
                    if c != p && tree.insert(c) {
                        stack.push(c);
                    }
                }
            }
            let mut ports: Vec<u16> = socks.iter().filter(|(pid, _)| tree.contains(pid)).map(|&(_, port)| port).collect();
            ports.sort_unstable();
            ports.dedup();
            (id, ports)
        })
        .filter(|(_, p)| !p.is_empty())
        .collect()
}

#[tauri::command]
fn pty_kill(ptys: State<Ptys>, id: String) {
    if let Some(mut p) = ptys.map().remove(&id) {
        let _ = p.child.kill();
    }
}

fn state_file(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("boards.json"))
}

/// Daily copies of the boards outside the app-data folder (which an uninstaller may delete): ~/.paddock/boards-<day number>.json.
fn safety_dir(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().home_dir().ok().map(|h| h.join(".paddock"))
}
fn newest_safety_copy(app: &AppHandle) -> Option<String> {
    let mut files: Vec<_> = std::fs::read_dir(safety_dir(app)?).ok()?.flatten().map(|e| e.path())
        .filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("boards-"))).collect();
    files.sort();
    files.iter().rev().find_map(|p| std::fs::read_to_string(p).ok().filter(|s| s.contains("\"boards\":[{")))
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<String, String> {
    let path = state_file(&app)?;
    if !path.exists() {
        // First launch, or the app-data folder was wiped: bring back the newest daily copy if there is one.
        return Ok(newest_safety_copy(&app).unwrap_or_default());
    }
    // A save from another process can hold the file for a moment: retry, then fall back to the backup.
    for _ in 0..10 {
        if let Ok(s) = std::fs::read_to_string(&path) {
            if !s.trim().is_empty() {
                return Ok(s);
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(150));
    }
    std::fs::read_to_string(path.with_extension("bak")).map_err(|e| format!("boards.json could not be read: {e}"))
}

/// Atomic write with one backup, so a crash mid-save never loses the board.
#[tauri::command]
fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    let path = state_file(&app)?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    if path.exists() {
        let _ = std::fs::copy(&path, path.with_extension("bak"));
    }
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    // One copy per day outside app data, the last 14 kept. Never written for an empty board list.
    if let (Some(dir), Ok(s)) = (safety_dir(&app), std::fs::read_to_string(&path)) {
        if s.contains("\"boards\":[{") && std::fs::create_dir_all(&dir).is_ok() {
            let day = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() / 86400).unwrap_or(0);
            let _ = std::fs::write(dir.join(format!("boards-{day}.json")), s);
            let mut old: Vec<_> = std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.path())
                .filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("boards-") && !n.to_string_lossy().contains("restored"))).collect();
            old.sort();
            for p in old.iter().rev().skip(14) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    Ok(())
}

/// Claude Code's native installer puts `claude` in ~/.local/bin and edits PATH for *new* sessions; an app started
/// before that (or from a stale Explorer environment) wouldn't find it. Add the folder for this process and its children.
fn ensure_agent_paths() {
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    let bin = std::path::Path::new(&home).join(".local").join("bin");
    let (key, val) = std::env::vars().find(|(k, _)| k.eq_ignore_ascii_case("PATH")).unwrap_or(("PATH".into(), String::new()));
    let sep = if cfg!(windows) { ';' } else { ':' };
    let have = val.split(sep).any(|p| std::path::Path::new(p) == bin);
    if bin.is_dir() && !have {
        // SAFETY: called first thing in `run`, before Tauri or any other thread starts.
        unsafe { std::env::set_var(key, format!("{}{sep}{val}", bin.to_string_lossy())) };
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    ensure_agent_paths();
    tauri::Builder::default()
        // A second launch focuses the running window instead of starting a copy that fights over boards.json.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Ptys::default())
        .manage(extras::Granted::default())
        .register_uri_scheme_protocol("gdoc", |ctx, req| extras::serve_doc(ctx.app_handle(), req.uri().path()))
        .setup(|app| {
            app.manage(extras::startup_roots(app.handle()));
            app.manage(extras::startup_planner(app.handle()));
            app.manage(extras::start_hook_server(app.handle().clone()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pty_spawn, pty_write, pty_resize, pty_kill, load_state, save_state,
            extras::app_dir, extras::claude_hook_settings, extras::run_cmd, extras::claude_usage, extras::usage_scan, extras::usage_llm_log, extras::usage_log_write,
            memory_cmd::memory, task_cmd::task_files, task_cmd::outcome_append, task_cmd::runlog_append, task_cmd::runlog_scan, task_cmd::runlog_read, gitcmd::git_run, gitcmd::git_restore, usage_cmd::usage_summary, usage_cmd::usage_history, extras::list_dir, extras::list_files, extras::read_text, extras::write_file, extras::codex_usage,
            extras::http_post_json, extras::open_devtools, extras::hook_url, extras::run_stream, extras::stream_kill, extras::claude_sessions, extras::claude_session_messages, extras::claude_session_search, extras::codex_tokens,
            extras::api_reply, extras::home_dir, extras::remove_file, extras::make_dir, extras::mission_tokens, extras::nvidia_key, extras::nvidia_post, freeproxy::free_mode, freeproxy::claude_probe, extras::pick_folder, extras::pick_save, extras::new_project_dir, console_ports
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
