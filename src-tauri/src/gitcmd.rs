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

/// `git_restore`: the four restore steps of a floor checkpoint (gideon_core::gitrun::check_restore_args), only inside a floor folder, only after the app asked the person.
/// The approval dialog is in the UI (src/floorrestore.ts); this command cannot ask, so it is as narrow as it can be: exact argument shapes, a floor as working folder, the same allowed-roots check, no index file. `git_run` still refuses these steps.
#[tauri::command]
pub async fn git_restore(app: AppHandle, cwd: String, args: Vec<String>) -> Result<GitOut, String> {
    gitrun::check_restore_args(&args)?;
    let roots = crate::extras::allowed_roots(&app);
    crate::scope::check(Path::new(&cwd), &roots)?;
    tauri::async_runtime::spawn_blocking(move || {
        // Check the real folder, not the text: a junction or an emptied floor folder would otherwise let git walk up into the project's own checkout.
        let real = std::fs::canonicalize(&cwd).map_err(|e| format!("no such folder: {e}"))?;
        gitrun::check_restore_cwd(real.to_string_lossy().trim_start_matches(r"\\?\"))?;
        if !real.join(".git").is_file() { return Err("not a floor worktree (no .git file)".into()); }
        if args[0] == "read-tree" {
            let trees = floor_git(&cwd, &["for-each-ref", "--format=%(tree)", "refs/gideon/checkpoints/"])?;
            if !gitrun::is_checkpoint_tree(&trees.stdout, &args[3]) { return Err("that tree is not a saved checkpoint".into()); }
        }
        floor_git(&cwd, &args.iter().map(String::as_str).collect::<Vec<_>>())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// git in a floor, without the repo's fsmonitor or hooks and without inherited GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE.
fn floor_git(cwd: &str, args: &[&str]) -> Result<GitOut, String> {
    let mut c = std::process::Command::new("git");
    c.args(["-c", "core.fsmonitor=false", "-c", if cfg!(windows) { "core.hooksPath=NUL" } else { "core.hooksPath=/dev/null" }])
        .args(args).current_dir(cwd).env_remove("GIT_DIR").env_remove("GIT_WORK_TREE").env_remove("GIT_INDEX_FILE")
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let o = c.output().map_err(|e| e.to_string())?;
    Ok(GitOut { code: o.status.code().unwrap_or(-1), stdout: String::from_utf8_lossy(&o.stdout).into(), stderr: String::from_utf8_lossy(&o.stderr).into() })
}
