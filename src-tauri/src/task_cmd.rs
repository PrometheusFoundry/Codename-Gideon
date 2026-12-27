//! The `task_files` and `outcome_append` Tauri commands: task records (taskrecord.rs) and the outcomes log (outcomes.rs) in gideon-core.
//! Every file access goes through the same scope-checked functions as `read_text` and `write_file`. Both commands are best effort, like the
//! TS they replace: a failure is logged and the command still returns Ok, so the work that called them never stops.
use gideon_core::outcomes::{self, FileIo};
use gideon_core::runlog;
use gideon_core::taskrecord;
use serde_json::Value;
use std::collections::BTreeSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::AppHandle;

/// One outcome append at a time (read, rotate, write must not interleave), and the archive names handed out so far; replaces the TS promise chain.
static OUTCOMES: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());
/// One run-log append at a time (read, verify, write must not interleave).
static RUNLOG: Mutex<()> = Mutex::new(());

struct ScopedIo(Vec<PathBuf>);
impl FileIo for ScopedIo {
    fn read(&mut self, path: &str) -> Result<String, String> { crate::extras::read_text_in(&self.0, path) }
    fn write(&mut self, path: &str, text: &str) -> Result<(), String> { crate::extras::write_file_in(&self.0, path, text.as_bytes().to_vec()) }
}

/// Runs `f` off the UI thread; a panic or a failed task is logged, never returned.
async fn best_effort(what: &'static str, f: impl FnOnce() -> Result<(), String> + Send + 'static) -> Result<(), String> {
    let r = tauri::async_runtime::spawn_blocking(move || std::panic::catch_unwind(std::panic::AssertUnwindSafe(f)).unwrap_or_else(|_| Err("panic".into()))).await;
    let err = match r { Ok(Ok(())) => None, Ok(Err(e)) => Some(e), Err(e) => Some(e.to_string()) };
    if let Some(e) = err { eprintln!("{what} failed: {e}"); }
    Ok(())
}

#[tauri::command]
pub async fn task_files(app: AppHandle, cwd: String, vault: String, record: Value, gideon: bool) -> Result<(), String> {
    let roots = crate::extras::allowed_roots(&app);
    best_effort("task record", move || taskrecord::write_task_files(&mut ScopedIo(roots), &cwd, &vault, &record, gideon)).await
}

#[tauri::command]
pub async fn outcome_append(app: AppHandle, repo: String, row: Value) -> Result<(), String> {
    let roots = crate::extras::allowed_roots(&app);
    best_effort("outcome log", move || {
        let mut used = OUTCOMES.lock().unwrap_or_else(|e| e.into_inner());
        outcomes::append_row(&mut ScopedIo(roots), &mut used, &repo, &row, &crate::memory_cmd::now_iso, outcomes::MAX_LOG_BYTES)
    })
    .await
}

/// Read-only: the run log's chain status and its unfinished effects (runlog::scan, tested in gideon-core). Used once at start by PHOENIX (src/phoenix.ts); it writes nothing.
#[tauri::command]
pub async fn runlog_scan(app: AppHandle, repo: String) -> Result<Value, String> {
    let roots = crate::extras::allowed_roots(&app);
    tauri::async_runtime::spawn_blocking(move || runlog::scan(&mut ScopedIo(roots), &repo)).await.map_err(|e| e.to_string())?
}

/// Read-only: the last rows of the run log and its chain status, for the Run log tab (runlog::read_tail, tested in gideon-core). Writes nothing.
#[tauri::command]
pub async fn runlog_read(app: AppHandle, repo: String, limit: Option<usize>) -> Result<Value, String> {
    let roots = crate::extras::allowed_roots(&app);
    tauri::async_runtime::spawn_blocking(move || runlog::read_tail(&mut ScopedIo(roots), &repo, limit.unwrap_or(200))).await.map_err(|e| e.to_string())?
}

/// Appends one row to the run log (runlog.rs). Paths go through ScopedIo, the same allowed-roots check as outcome_append; the row logic is tested in gideon-core (append_value). Like outcome_append this thin command has no test of its own: it needs a Tauri AppHandle. Best effort like the outcomes log: a failure is logged, never returned, so a floor action never stops on it.
#[tauri::command]
pub async fn runlog_append(app: AppHandle, repo: String, row: Value) -> Result<(), String> {
    let roots = crate::extras::allowed_roots(&app);
    best_effort("run log", move || {
        let _one = RUNLOG.lock().unwrap_or_else(|e| e.into_inner());
        runlog::append_value(&mut ScopedIo(roots), &repo, &row, &crate::memory_cmd::now_iso).map(|_| ())
    })
    .await
}
