//! Two small safety helpers for child processes, no Tauri needed so they can be tested here.
//!
//! 1. `KillGate`: stops a "kill this process by number" call from running after the process is already finished.
//!    On Windows a process number can be handed to a new, unrelated program once the old one is gone and its handle is closed.
//!    The gate makes "finished" and "kill" take turns: a kill only runs while the process is still registered as running,
//!    and the code that marks it finished waits for a kill that is already in progress.
//! 2. `push_lock_env`: git settings, passed as environment variables, that make every push from an agent's console go nowhere.
//!    Fetch and pull are unaffected. It is a guard against an agent that forgets its instructions, not a wall against one that tries:
//!    it stops pushes to any remote that has no push address of its own on any Git from 2.31, and (per OpenFactory's notes, not re-tested here)
//!    remotes with their own push address only on Git 2.46 or newer. It does not stop `gh` or other tools that talk to GitHub's API.
use std::collections::HashMap;
use std::sync::Mutex;

pub struct KillGate {
    finished: Mutex<bool>,
}

impl KillGate {
    pub fn new() -> Self {
        KillGate { finished: Mutex::new(false) }
    }
    /// Runs `kill` only if `finish` has not been called. Holds the gate while it runs, so `finish` waits for it.
    /// Returns whether `kill` ran.
    pub fn kill_if_running<F: FnOnce()>(&self, kill: F) -> bool {
        let done = self.finished.lock().unwrap_or_else(|e| e.into_inner());
        if *done {
            return false;
        }
        kill();
        drop(done);
        true
    }
    /// Call as soon as the process has ended, while its handle is still open. After this returns, no kill will start.
    pub fn finish(&self) {
        *self.finished.lock().unwrap_or_else(|e| e.into_inner()) = true;
    }
}

impl Default for KillGate {
    fn default() -> Self {
        Self::new()
    }
}

/// The env variable a console's settings carry to ask for the push lock.
pub const PUSH_LOCK_FLAG: &str = "GIDEON_NO_PUSH";
const NOWHERE: &str = "gideon-no-push::";

pub fn wants_push_lock(env: &HashMap<String, String>) -> bool {
    env.get(PUSH_LOCK_FLAG).is_some_and(|v| v == "1")
}

/// `existing` is the GIT_CONFIG_COUNT already set (0 if none). Returns every variable to set, including the new GIT_CONFIG_COUNT,
/// so settings that were already there stay and the lock is added after them.
pub fn push_lock_env(existing: usize) -> Vec<(String, String)> {
    let rules: [(&str, &str); 1] = [
        // An empty prefix matches every address, so every push is rewritten to one that no Git helper answers.
        ("url.gideon-no-push::.pushInsteadOf", ""),
    ];
    let mut out = vec![("GIT_CONFIG_COUNT".to_string(), (existing + rules.len()).to_string())];
    for (i, (k, v)) in rules.iter().enumerate() {
        out.push((format!("GIT_CONFIG_KEY_{}", existing + i), (*k).to_string()));
        out.push((format!("GIT_CONFIG_VALUE_{}", existing + i), (*v).to_string()));
    }
    debug_assert!(rules[0].0.contains(NOWHERE.trim_end_matches(':')));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Arc;

    #[test]
    fn kill_runs_while_running() {
        let g = KillGate::new();
        let n = AtomicUsize::new(0);
        assert!(g.kill_if_running(|| { n.fetch_add(1, Ordering::SeqCst); }));
        assert_eq!(n.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn kill_never_runs_after_finish() {
        let g = KillGate::new();
        g.finish();
        let n = AtomicUsize::new(0);
        assert!(!g.kill_if_running(|| { n.fetch_add(1, Ordering::SeqCst); }));
        assert_eq!(n.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn finish_waits_for_a_kill_in_progress() {
        let g = Arc::new(KillGate::new());
        let order = Arc::new(Mutex::new(Vec::<&'static str>::new()));
        let (g2, o2) = (g.clone(), order.clone());
        let (tx, rx) = std::sync::mpsc::channel();
        let t = std::thread::spawn(move || {
            g2.kill_if_running(|| {
                tx.send(()).unwrap();
                std::thread::sleep(std::time::Duration::from_millis(150));
                o2.lock().unwrap().push("kill done");
            });
        });
        rx.recv().unwrap(); // the kill has started
        g.finish(); // must wait for it
        order.lock().unwrap().push("finished");
        t.join().unwrap();
        assert_eq!(*order.lock().unwrap(), vec!["kill done", "finished"]);
    }

    #[test]
    fn push_lock_starts_after_existing_settings() {
        let v = push_lock_env(2);
        let get = |k: &str| v.iter().find(|(a, _)| a == k).map(|(_, b)| b.as_str());
        assert_eq!(get("GIT_CONFIG_COUNT"), Some("3"));
        assert_eq!(get("GIT_CONFIG_KEY_2"), Some("url.gideon-no-push::.pushInsteadOf"));
        assert_eq!(get("GIT_CONFIG_VALUE_2"), Some(""));
        assert_eq!(get("GIT_CONFIG_KEY_0"), None);
    }

    #[test]
    fn flag_must_be_exactly_one() {
        let mut m = HashMap::new();
        assert!(!wants_push_lock(&m));
        m.insert(PUSH_LOCK_FLAG.to_string(), "0".to_string());
        assert!(!wants_push_lock(&m));
        m.insert(PUSH_LOCK_FLAG.to_string(), "1".to_string());
        assert!(wants_push_lock(&m));
    }

    /// Real git, if present: a push is refused under the lock, a fetch still works, and a plain push works.
    #[test]
    fn git_push_is_refused_under_the_lock() {
        use std::process::Command;
        if Command::new("git").arg("--version").output().is_err() { return; }
        let base = std::env::temp_dir().join(format!("gideon-pushlock-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let null_dev = if cfg!(windows) { "NUL" } else { "/dev/null" };
        let run = |dir: &std::path::Path, args: &[&str], lock: bool| {
            let mut c = Command::new("git");
            c.current_dir(dir).args(args).env("GIT_CONFIG_GLOBAL", null_dev).env("GIT_CONFIG_SYSTEM", null_dev);
            c.env_remove("GIT_CONFIG_COUNT");
            if lock { for (k, v) in push_lock_env(0) { c.env(k, v); } }
            c.output().unwrap()
        };
        let (remote, work) = (base.join("remote.git"), base.join("w"));
        std::fs::create_dir_all(&remote).unwrap();
        assert!(run(&remote, &["init", "-q", "--bare"], false).status.success());
        assert!(run(&base, &["clone", "-q", remote.to_str().unwrap(), "w"], false).status.success());
        for a in [&["config", "user.email", "a@b"][..], &["config", "user.name", "t"], &["checkout", "-q", "-b", "main"], &["commit", "-q", "--allow-empty", "-m", "one"]] {
            assert!(run(&work, a, false).status.success(), "{a:?}");
        }
        assert!(run(&work, &["fetch", "origin"], true).status.success(), "fetch must still work");
        assert!(!run(&work, &["push", "origin", "main"], true).status.success(), "push must be refused");
        assert!(!run(&work, &["push", remote.to_str().unwrap(), "main"], true).status.success(), "push by address must be refused");
        assert!(run(&remote, &["rev-parse", "-q", "--verify", "refs/heads/main"], false).stdout.is_empty(), "nothing reached the remote");
        assert!(run(&work, &["push", "origin", "main"], false).status.success(), "without the lock a push works");
        let _ = std::fs::remove_dir_all(&base);
    }
}
