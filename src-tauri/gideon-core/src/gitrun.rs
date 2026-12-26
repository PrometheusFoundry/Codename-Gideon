//! Argument check for the app's git-only command (T3 Code plan, floor checkpoints).
//! The command runs `git` with one extra environment variable, GIT_INDEX_FILE, so a snapshot can be built in a throwaway index.
//! This module decides what is allowed; it runs nothing. It accepts only the exact argument shapes a snapshot needs (see wscheckpoint.ts),
//! not "these subcommands with any options": git accepts abbreviated long options, so a denylist of option names is not safe.
//! Nothing here can change the user's files, index, branches or config: restore steps (read-tree --reset, clean, reset) are not allowed and need their own approval path.
//! `has_index` says the caller passed an index file; shapes that build a snapshot require it, and the shape that reads the real repo forbids it.

fn is_oid(s: &str) -> bool { (s.len() == 40 || s.len() == 64) && s.bytes().all(|b| b.is_ascii_hexdigit()) }
/// refs/gideon/checkpoints/<task>/<nnnn>-<kind>, with only characters the checkpoint code produces.
fn is_cp_ref(s: &str) -> bool {
    s.strip_prefix("refs/gideon/checkpoints/").is_some_and(|r| r.len() <= 140 && !r.contains("..") && !r.contains("//") && r.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'/' | b'.' | b'_' | b'-')))
}
fn is_cp_dir(s: &str) -> bool { s.ends_with('/') && is_cp_ref(s) }

pub fn check_args(args: &[String], has_index: bool) -> Result<(), String> {
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    if a.iter().any(|x| x.contains('\0')) { return Err("NUL in argument".into()); }
    let (needs_index, ok) = match a.as_slice() {
        ["rev-parse", "-q", "--verify", "HEAD"] => (false, true),
        ["read-tree", "HEAD"] | ["read-tree", "--empty"] => (true, true),
        ["add", "-A", "--", ".", ":(exclude).gea"] => (true, true),
        ["ls-files", "-z"] | ["write-tree"] => (true, true),
        ["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", tree, rest @ ..] => (false, is_oid(tree) && match rest {
            ["-m", m] => m.len() <= 200,
            ["-p", p, "-m", m] => is_oid(p) && m.len() <= 200,
            _ => false,
        }),
        ["update-ref", r, oid, ""] => (false, is_cp_ref(r) && is_oid(oid)),
        ["for-each-ref", "--format=%(refname) %(objectname) %(tree)", dir] => (false, is_cp_dir(dir)),
        ["diff-tree", "-r", "--name-only", t1, t2] => (false, is_oid(t1) && is_oid(t2)),
        _ => return Err(format!("git command not allowed: {}", a.first().copied().unwrap_or(""))),
    };
    if !ok { return Err(format!("git arguments not allowed for {}", a.iter().find(|x| !x.starts_with('-')).copied().unwrap_or(""))); }
    if needs_index != has_index && (needs_index || has_index && !matches!(a[0], "rev-parse")) {
        return Err(if needs_index { "this git command needs the index file".into() } else { "this git command must not use the index file".into() });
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
    const OID: &str = "0123456789abcdef0123456789abcdef01234567";

    #[test]
    fn the_snapshot_shapes_pass() {
        let yes: Vec<(Vec<&str>, bool)> = vec![
            (vec!["rev-parse", "-q", "--verify", "HEAD"], false), (vec!["read-tree", "HEAD"], true), (vec!["read-tree", "--empty"], true),
            (vec!["add", "-A", "--", ".", ":(exclude).gea"], true), (vec!["ls-files", "-z"], true), (vec!["write-tree"], true),
            (vec!["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", OID, "-p", OID, "-m", "gideon checkpoint t 1 baseline"], false),
            (vec!["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", OID, "-m", "m"], false),
            (vec!["update-ref", "refs/gideon/checkpoints/t1/0001-baseline", OID, ""], false),
            (vec!["for-each-ref", "--format=%(refname) %(objectname) %(tree)", "refs/gideon/checkpoints/t1/"], false),
            (vec!["diff-tree", "-r", "--name-only", OID, OID], false),
        ];
        for (a, idx) in yes { assert!(check_args(&v(&a), idx).is_ok(), "{a:?}"); }
    }

    #[test]
    fn anything_else_is_refused_including_abbreviated_options_and_the_destructive_steps() {
        let no: Vec<Vec<&str>> = vec![
            vec!["push", "origin"], vec!["config", "core.editor", "x"], vec!["-c", "core.sshCommand=evil", "ls-files"], vec!["ls-files", "-z", "extra"],
            vec!["diff", "--outp=x", "HEAD"], vec!["diff", "--ext", "HEAD"], vec!["reset", "--hard", "HEAD~50"], vec!["reset", "-q", "--mixed", "HEAD"],
            vec!["clean", "-fdx"], vec!["clean", "-fdq", "-e", ".gea"], vec!["read-tree", "--reset", "-u", OID], vec!["update-ref", "-d", "refs/heads/main"],
            vec!["update-ref", "refs/heads/main", OID, ""], vec!["update-ref", "refs/gideon/checkpoints/../../heads/x", OID, ""], vec!["update-ref", "refs/gideon/checkpoints/t/0001-baseline", "HEAD", ""],
            vec!["add", "-A", "--", "."], vec!["add", "-A", "--", ".", ":(exclude).gea", "x"], vec!["for-each-ref", "--format=%(refname)", "refs/heads/"], vec!["for-each-ref", "--format=%(refname) %(objectname) %(tree)", "refs/gideon/checkpoints/t1"],
            vec!["diff-tree", "-r", "--name-only", "HEAD", OID], vec!["-c", "user.name=Gideon", "-c", "user.email=gideon@localhost", "commit-tree", OID, "-m"], vec!["-c", "user.name=x", "commit-tree", OID, "-m", "m"], vec![], vec!["add", "a\0b"],
        ];
        for a in no { assert!(check_args(&v(&a), true).is_err() && check_args(&v(&a), false).is_err(), "{a:?}"); }
    }

    #[test]
    fn index_use_must_match_the_shape() {
        assert!(check_args(&v(&["write-tree"]), false).is_err());
        assert!(check_args(&v(&["add", "-A", "--", ".", ":(exclude).gea"]), false).is_err());
        assert!(check_args(&v(&["update-ref", "refs/gideon/checkpoints/t/0001-baseline", OID, ""]), true).is_err());
        assert!(check_args(&v(&["for-each-ref", "--format=%(refname) %(objectname) %(tree)", "refs/gideon/checkpoints/t/"]), true).is_err());
        assert!(check_args(&v(&["rev-parse", "-q", "--verify", "HEAD"]), true).is_ok(), "the HEAD check also runs next to an index");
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
