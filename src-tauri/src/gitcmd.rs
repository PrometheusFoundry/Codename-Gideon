//! `git_run`: git and nothing else, with one optional environment variable (GIT_INDEX_FILE) for floor checkpoints.
//! Why not `run_cmd`: that command takes any program and has no environment, and widening it would widen what the webview can start.
//! What is allowed (subcommands, options, the index file's place) is decided by gideon_core::gitrun and tested there. The working folder and the
//! index file must also pass the same allowed-roots check as read_text and write_file. Like those, this thin command has no test of its own: it needs a Tauri AppHandle.
use gideon_core::gitrun;
use std::path::Path;
use tauri::AppHandle;

#[derive(serde::Serialize)]
pub struct GitOut { code: i32, stdout: String, stderr: String }

#[tauri::command]
pub async fn git_run(app: AppHandle, cwd: String, args: Vec<String>, index: Option<String>) -> Result<GitOut, String> {
    gitrun::check_args(&args, index.is_some())?;
    if let Some(i) = &index { gitrun::check_index(i)?; }
    let roots = crate::extras::allowed_roots(&app);
    crate::scope::check(Path::new(&cwd), &roots)?;
    if let Some(i) = &index { crate::scope::check(Path::new(i), &roots)?; }
    tauri::async_runtime::spawn_blocking(move || {
        let mut c = std::process::Command::new("git");
        c.args(&args).current_dir(&cwd).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
        if let Some(i) = &index { c.env("GIT_INDEX_FILE", i); }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let o = c.output().map_err(|e| e.to_string())?;
        Ok(GitOut { code: o.status.code().unwrap_or(-1), stdout: String::from_utf8_lossy(&o.stdout).into(), stderr: String::from_utf8_lossy(&o.stderr).into() })
    })
    .await
    .map_err(|e| e.to_string())?
}
