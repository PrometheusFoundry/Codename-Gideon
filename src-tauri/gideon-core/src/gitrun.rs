//! Argument check for the app's git-only command (T3 Code plan, floor checkpoints).
//! The command runs `git` with one extra environment variable, GIT_INDEX_FILE, so a snapshot can be built in a throwaway index.
//! This module decides what is allowed; it runs nothing. The command refuses anything it does not list: a subcommand outside SUBCOMMANDS,
//! a global option that moves the repo or loads code, `--output`, or an index file outside <repo>/.paddock/.
const SUBCOMMANDS: [&str; 12] = ["add", "ls-files", "write-tree", "read-tree", "rev-parse", "commit-tree", "update-ref", "for-each-ref", "diff-tree", "diff", "clean", "reset"];
/// The only `-c` settings allowed: the commit author for commit-tree. Exact text, nothing else.
const ALLOWED_C: [&str; 2] = ["user.name=Gideon", "user.email=gideon@localhost"];
const BAD_PREFIX: [&str; 12] = ["--git-dir", "--work-tree", "--exec-path", "--config", "--upload-pack", "--receive-pack", "--output", "--namespace", "--super-prefix", "--paginate", "--ext-diff", "--textconv"];

/// `args` is what follows `git`. Returns Ok when every part is allowed.
pub fn check_args(args: &[String]) -> Result<(), String> {
    let mut i = 0;
    while args.get(i).map(String::as_str) == Some("-c") {
        let v = args.get(i + 1).ok_or("git -c needs a value")?;
        if !ALLOWED_C.contains(&v.as_str()) { return Err(format!("git setting not allowed: {v}")); }
        i += 2;
    }
    let sub = args.get(i).ok_or("no git subcommand")?;
    if !SUBCOMMANDS.contains(&sub.as_str()) { return Err(format!("git subcommand not allowed: {sub}")); }
    for a in &args[i + 1..] {
        if a == "-C" || a == "-c" || a == "--exec" || BAD_PREFIX.iter().any(|p| a.starts_with(p)) { return Err(format!("git option not allowed: {a}")); }
        if a.contains('\0') { return Err("NUL in argument".into()); }
    }
    Ok(())
}

/// The index file must be directly under <something>/.paddock/ with a name that starts with `gideon-index`, and no `..` anywhere.
pub fn check_index(path: &str) -> Result<(), String> {
    let p = path.replace('\\', "/");
    if p.split('/').any(|c| c == "..") { return Err("index path must not contain ..".into()); }
    let (dir, name) = p.rsplit_once('/').ok_or("index path must be absolute")?;
    if !dir.ends_with("/.paddock") { return Err("index file must be directly under .paddock".into()); }
    if !name.starts_with("gideon-index") || name.len() > 80 || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.' || c == '_') { return Err("index file name not allowed".into()); }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn v(a: &[&str]) -> Vec<String> { a.iter().map(|s| s.to_string()).collect() }

    #[test]
    fn the_snapshot_commands_pass() {
        for a in [&["add", "-A", "--", ".", ":(exclude).gea"][..], &["ls-files", "-z"], &["write-tree"], &["read-tree", "--reset", "-u", "abc"], &["for-each-ref", "--format=%(refname)", "refs/gideon/checkpoints/t/"],
            &["update-ref", "refs/gideon/checkpoints/t/0001-baseline", "abc", ""], &["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", "abc", "-p", "def", "-m", "m"], &["clean", "-fdq", "-e", ".gea"]] {
            assert!(check_args(&v(a)).is_ok(), "{a:?}");
        }
    }

    #[test]
    fn anything_else_is_refused() {
        for a in [&["push", "origin"][..], &["config", "core.editor", "x"], &["-c", "core.sshCommand=evil", "ls-files"], &["-C", "..", "ls-files"], &["ls-files", "-C"], &["diff", "--output=x"], &["--git-dir=x", "add"], &["add", "--exec-path=x"],
            &["merge", "x"], &["checkout", "x"], &["-c"], &[], &["add", "a\0b"], &["diff", "--ext-diff"]] {
            assert!(check_args(&v(a)).is_err(), "{a:?}");
        }
    }

    #[test]
    fn the_index_file_lives_only_in_paddock() {
        assert!(check_index("C:\\proj\\.paddock\\gideon-index-t1").is_ok());
        assert!(check_index("/home/u/proj/.paddock/gideon-index.tmp").is_ok());
        for p in ["C:\\proj\\.git\\index", "C:\\proj\\.paddock\\sub\\gideon-index", "C:\\proj\\.paddock\\..\\gideon-index", "C:\\proj\\.paddock\\other", "gideon-index", "C:\\proj\\.paddock\\gideon-index x", "C:\\x\\.paddock-evil\\gideon-index"] {
            assert!(check_index(p).is_err(), "{p}");
        }
    }
}
