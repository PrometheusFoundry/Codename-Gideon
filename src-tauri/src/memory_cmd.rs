//! The `memory` Tauri command: durable memory (gideon-core) behind one op-dispatching command.
//! Every file access goes through the same scope-checked functions as `list_files`, `read_text` and `write_file`.
use gideon_core::jsutil::{js_trim, to_js_string};
use gideon_core::learningio;
use gideon_core::memorycli::{self, Flags, MemoryCaller, MemoryIo};
use gideon_core::recall::{self, Opts, RecallQuery};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::AppHandle;

/// One memory operation at a time (read, change, write must not interleave); replaces the TS `serial()` lock.
static LOCK: Mutex<()> = Mutex::new(());

/// A missing file or folder (os error 2 or 3) reads as empty; any other error stops the memory write (memoryio.ts).
fn missing(e: &str) -> bool {
    ["os error 2", "os error 3"].iter().any(|m| e.match_indices(m).any(|(i, _)| !e[i + m.len()..].starts_with(|c: char| c.is_ascii_alphanumeric() || c == '_')))
}

/// File access limited to the scope roots, like the webview file commands.
struct ScopedIo(Vec<PathBuf>);
impl MemoryIo for ScopedIo {
    fn list(&mut self, root: &str) -> Result<Vec<String>, String> { Ok(crate::extras::list_files_in(&self.0, root, "md")) }
    fn read(&mut self, path: &str) -> Result<String, String> {
        match crate::extras::read_text_in(&self.0, path) {
            Err(e) if missing(&e) => Ok(String::new()),
            r => r,
        }
    }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> { crate::extras::write_file_in(&self.0, path, text.as_bytes().to_vec()) }
}

fn rand() -> f64 {
    let mut b = [0u8; 8];
    getrandom::getrandom(&mut b).expect("OS random number generator");
    (u64::from_le_bytes(b) >> 11) as f64 / (1u64 << 53) as f64
}

/// Current UTC time as `Date.prototype.toISOString()` prints it.
pub(crate) fn now_iso() -> String {
    let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
    iso_from_ms(ms)
}
fn iso_from_ms(ms: i64) -> String {
    let (days, rem) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000));
    // civil-from-days (Howard Hinnant)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", rem / 3_600_000, rem / 60_000 % 60, rem / 1000 % 60, rem % 1000)
}

fn s(a: &Value, k: &str) -> String { a.get(k).and_then(Value::as_str).unwrap_or_default().to_string() }
fn opt(a: &Value, k: &str) -> Option<String> { a.get(k).and_then(Value::as_str).map(String::from) }
fn ok<T: serde::Serialize>(v: T) -> Result<Value, String> { serde_json::to_value(v).map_err(|e| e.to_string()) }

/// The whole command surface, over any `MemoryIo`. `now` and `rand` are passed in so tests are deterministic.
/// `read_file` reads the outcomes log (scope-checked by the caller's IO), only when the learning pass is due.
pub fn dispatch(io: &mut dyn MemoryIo, read_file: &dyn Fn(&str) -> Result<String, String>, op: &str, a: &Value, now: &str, rand: &mut dyn FnMut() -> f64) -> Result<Value, String> {
    let vault = s(a, "vault");
    match op {
        "command" => {
            let c = a.get("caller").cloned().unwrap_or(Value::Null);
            let who = MemoryCaller { vault: s(&c, "vault"), project: s(&c, "project"), by: s(&c, "by"), session: opt(&c, "session"), model: opt(&c, "model") };
            let pos: Vec<String> = a.get("pos").and_then(Value::as_array).map(|v| v.iter().map(to_js_string).collect()).unwrap_or_default();
            let flags: Flags = a.get("flags").and_then(Value::as_object).map(|o| o.iter().map(|(k, v)| (k.clone(), to_js_string(v))).collect()).unwrap_or_default();
            memorycli::memory_command(io, &who, &pos, &flags, now, rand).map(Value::String)
        }
        "userAction" => memorycli::memory_user_action(io, &vault, &s(a, "action"), &s(a, "id"), &s(a, "by"), now).map(Value::String),
        "all" => memorycli::memory_all(io, &vault).and_then(|(notes, unreadable)| ok(json!({ "notes": notes, "unreadable": unreadable }))),
        // Never fails: no vault, no task, a read error or no match all mean no pack.
        "pack" => {
            let task = s(a, "task");
            if vault.is_empty() || js_trim(&task).is_empty() { return Ok(Value::String(String::new())); }
            let project = s(a, "project");
            let pack = memorycli::memory_all(io, &vault).map(|(notes, _)| recall::pack_text(&recall::recall(&notes, &RecallQuery { task: task.clone(), project: project.clone(), now: now.to_string() }, &Opts::default()))).unwrap_or_default();
            // Only this project's own folder, never the whole vault. By file name, descending: undated documents first, then the newest task notes.
            let root = format!("{vault}/{}", gideon_core::patterns::vault_project_dir(&project));
            let started = std::time::Instant::now();
            let mut names = io.list(&root).unwrap_or_default();
            names.sort_by(|a, b| b.rsplit('/').next().cmp(&a.rsplit('/').next()));
            let docs: Vec<(String, String)> = names.into_iter().take(200).take_while(|_| started.elapsed().as_secs() < 1) // the UI drops the whole pack after 3 s
                .filter_map(|n| io.read(&format!("{root}/{n}")).ok().map(|t| (n, t))).collect();
            Ok(Value::String(recall::with_docs(pack, &docs, &task)))
        }
        "recordCorrection" => learningio::record_correction(io, &vault, &s(a, "text"), &s(a, "task"), &s(a, "session"), now, rand).map(|_| Value::Null),
        "missionFinished" => {
            let path = s(a, "outcomesPath");
            learningio::mission_finished(io, &vault, &mut || read_file(&path), now);
            Ok(Value::Null)
        }
        // User-only (command palette), like userAction: not reachable from `gideon memory`.
        "migrate" => memorycli::migrate_patterns(io, &vault, a.get("write").and_then(Value::as_bool).unwrap_or(false), now, rand).map(Value::String),
        "openProposals" => learningio::open_proposals(io, &vault).and_then(ok),
        "approveProposal" => learningio::user_approve_proposal(io, &vault, &s(a, "id"), opt(a, "edited").as_deref(), now, rand).map(Value::String),
        "rejectProposal" => learningio::user_reject_proposal(io, &vault, &s(a, "id")).map(Value::String),
        _ => Err(format!("Unknown memory op \"{op}\".")),
    }
}

/// The vault a call works in: `caller.vault` for "command", else `vault`.
fn vault_of(op: &str, a: &Value) -> String { if op == "command" { s(a.get("caller").unwrap_or(&Value::Null), "vault") } else { s(a, "vault") } }

/// Rejects a vault outside the allowed folders (and an empty one where the op has no empty-vault answer of its own).
fn check_vault(op: &str, a: &Value, roots: &[PathBuf]) -> Result<(), String> {
    let v = vault_of(op, a);
    if v.is_empty() {
        return if matches!(op, "command" | "all" | "pack") { Ok(()) } else { Err("No Obsidian vault is set (Settings).".into()) };
    }
    crate::scope::check(std::path::Path::new(&v), roots).map_err(|_| format!("The Obsidian vault is outside the folders Gideon may use: {v}"))
}

#[tauri::command]
pub async fn memory(app: AppHandle, op: String, args: Value) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let roots = crate::extras::allowed_roots(&app);
        let run = || -> Result<Value, String> {
            if let Err(e) = check_vault(&op, &args, &roots) { return if op == "pack" { Ok(Value::String(String::new())) } else { Err(e) }; }
            // "pack" only reads, so it never waits behind a write; every other op runs one at a time.
            let _one_at_a_time = (op != "pack").then(|| LOCK.lock().unwrap_or_else(|e| e.into_inner()));
            let mut io = ScopedIo(roots.clone());
            let read = |p: &str| crate::extras::read_text_in(&roots, p);
            dispatch(&mut io, &read, &op, &args, &now_iso(), &mut rand)
        };
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(run)).unwrap_or_else(|_| Err(format!("Memory error: {op} failed")))
    })
    .await
    .map_err(|_| "Memory error: the memory task failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[derive(Default)]
    struct Fake { files: BTreeMap<String, String> }
    impl MemoryIo for Fake {
        fn list(&mut self, root: &str) -> Result<Vec<String>, String> {
            let p = format!("{root}/");
            Ok(self.files.keys().filter_map(|k| k.strip_prefix(&p).filter(|r| r.ends_with(".md")).map(String::from)).collect())
        }
        fn read(&mut self, path: &str) -> Result<String, String> { Ok(self.files.get(path).cloned().unwrap_or_default()) }
        fn write(&mut self, path: &str, text: &str) -> Result<(), String> { self.files.insert(path.into(), text.into()); Ok(()) }
    }
    const NOW: &str = "2026-12-06T10:00:00.000Z";
    fn run(io: &mut Fake, op: &str, a: Value) -> Result<Value, String> {
        let mut n = 0.0;
        dispatch(io, &|_| Err("no outcomes".into()), op, &a, NOW, &mut || { n += 0.137; n % 1.0 })
    }
    fn caller() -> Value { json!({ "vault": "V", "project": "demo", "by": "forge" }) }

    #[test]
    fn command_propose_then_list() {
        let mut io = Fake::default();
        let args = json!({ "caller": caller(), "pos": ["propose", "Use", "cargo", "test"], "flags": { "type": "fact", "subject": "build.test", "kind": "test", "ref": "cargo test ok" } });
        let out = run(&mut io, "command", args).unwrap();
        assert!(out.as_str().unwrap().starts_with("Created mem-") && out.as_str().unwrap().contains("(verified)"), "{out}");
        assert!(io.files.keys().any(|k| k.starts_with("V/Gideon/Memory/")), "no note written: {:?}", io.files.keys().collect::<Vec<_>>());
        let list = run(&mut io, "command", json!({ "caller": caller(), "pos": ["list"], "flags": {} })).unwrap();
        assert!(list.as_str().unwrap().contains("build.test"), "{list}");
        let all = run(&mut io, "all", json!({ "vault": "V" })).unwrap();
        assert_eq!(all["notes"].as_array().unwrap().len(), 1);
        assert_eq!(all["notes"][0]["status"], "verified");
    }

    #[test]
    fn command_without_a_vault_keeps_the_ts_message() {
        let e = run(&mut Fake::default(), "command", json!({ "caller": { "vault": "", "project": "", "by": "x" }, "pos": ["list"], "flags": {} })).unwrap_err();
        assert_eq!(e, "No Obsidian vault is set (Settings). Memory lives in the vault.");
    }

    #[test]
    fn pack_finds_a_memory_and_never_fails() {
        let mut io = Fake::default();
        run(&mut io, "command", json!({ "caller": caller(), "pos": ["propose", "Tests", "run", "with", "cargo"], "flags": { "type": "fact", "subject": "build.test", "kind": "test", "ref": "cargo test ok" } })).unwrap();
        let pack = run(&mut io, "pack", json!({ "vault": "V", "project": "demo", "task": "how do tests run with cargo" })).unwrap();
        assert!(pack.as_str().unwrap().contains("build.test"), "{pack}");
        for a in [json!({ "vault": "", "project": "demo", "task": "cargo" }), json!({ "vault": "V", "project": "demo", "task": "  " }), json!({})] {
            assert_eq!(run(&mut io, "pack", a).unwrap(), "");
        }
    }

    #[test]
    fn pack_cites_this_projects_documents_only() {
        let mut io = Fake::default();
        io.files.insert("V/Gideon/Projects/demo/Tasks/invoice rounding.md".into(), "Used integer cents.".into());
        io.files.insert("V/Gideon/Projects/other/Tasks/invoice rounding secret.md".into(), "Other project.".into());
        let pack = run(&mut io, "pack", json!({ "vault": "V", "project": "demo", "task": "fix invoice rounding" })).unwrap();
        let pack = pack.as_str().unwrap();
        assert!(pack.contains("Tasks/invoice rounding.md: Used integer cents.") && !pack.contains("Other project"), "{pack}");
    }

    #[test]
    fn all_uses_the_field_names_of_the_ts_memory_type() {
        let mut io = Fake::default();
        let m: gideon_core::memory::Memory = serde_json::from_value(json!({
            "id": "mem-20261206-aaaaaa", "type": "fact", "scope": "project:demo", "subject": "old.fact", "claim": "Old claim.", "status": "superseded", "confidence": "high",
            "sources": [{ "kind": "test", "ref": "cargo test ok", "at": NOW }], "created": NOW, "updated": NOW, "last_verified": NOW, "supersedes": [],
            "superseded_by": "mem-20261206-bbbbbb", "conflicts_with": [], "approved_by": "user" })).unwrap();
        io.files.insert(format!("V/{}", gideon_core::memory::note_path(&m)), gideon_core::memory::serialize(&m));
        let all = run(&mut io, "all", json!({ "vault": "V" })).unwrap();
        let keys: Vec<&str> = all["notes"][0].as_object().unwrap().keys().map(String::as_str).collect();
        let want = ["id", "type", "scope", "subject", "claim", "status", "confidence", "sources", "created", "updated", "last_verified", "supersedes", "superseded_by", "conflicts_with", "approved_by"];
        assert_eq!(keys, want);
        let ts = include_str!("../../src/memory.ts");
        for k in want { assert!(ts.contains(&format!("{k}:")) || ts.contains(&format!("{k}?:")), "{k} is not in src/memory.ts"); }
    }

    #[test]
    fn mission_finished_reads_the_log_only_when_due_and_vault_checks() {
        let mut io = Fake::default();
        let asked = std::cell::Cell::new(0);
        let read = |_: &str| { asked.set(asked.get() + 1); Ok(String::new()) };
        for _ in 0..4 { dispatch(&mut io, &read, "missionFinished", &json!({ "vault": "V", "outcomesPath": "V/o.jsonl" }), NOW, &mut || 0.5).unwrap(); }
        assert_eq!(asked.get(), 0, "read before the 5th mission");
        dispatch(&mut io, &read, "missionFinished", &json!({ "vault": "V", "outcomesPath": "V/o.jsonl" }), NOW, &mut || 0.5).unwrap();
        assert_eq!(asked.get(), 1);
        assert!(run(&mut io, "approvedWrite", json!({ "vault": "V" })).unwrap_err().contains("Unknown memory op"));
        assert!(check_vault("openProposals", &json!({ "vault": "" }), &[]).is_err());
        assert!(check_vault("pack", &json!({ "vault": "" }), &[]).is_ok());
        assert!(check_vault("all", &json!({ "vault": "Z:/definitely/not/allowed" }), &[PathBuf::from("C:/vault")]).is_err());
    }

    #[test]
    fn unknown_op_and_helpers() {
        assert!(run(&mut Fake::default(), "nope", json!({})).unwrap_err().contains("Unknown memory op"));
        assert_eq!(iso_from_ms(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso_from_ms(1_700_000_000_123), "2023-11-14T22:13:20.123Z");
        assert!(missing("No such file (os error 2)") && missing("os error 3") && !missing("os error 20") && !missing("os error 5"));
    }
}
