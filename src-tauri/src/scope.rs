//! Pure path/URL scoping logic (std only, no crate:: imports) so it can be unit-tested anywhere:
//! `rustc --edition 2021 --test src/scope.rs -o /tmp/scope_test && /tmp/scope_test`
//! Paths are compared lexically, and `check` also compares the real path (symlinks and junctions resolved).

#![allow(dead_code)]
use std::path::{Path, PathBuf};

/// Lexically normalised form: separators unified to '/', `.` and `..` resolved (never above the root),
/// a `\\?\` prefix dropped, optionally lowercased. Relative paths keep a leading `..` run.
/// With `fold` (Windows rules), trailing dots and spaces are trimmed from each name, as Windows does on open.
fn norm_str(p: &Path, fold: bool) -> String {
    let mut s = p.to_string_lossy().replace('\\', "/");
    if let Some(rest) = s.strip_prefix("//?/") {
        // `\\?\UNC\server\share` (what canonicalize returns for network paths) is `\\server\share`.
        s = match rest.get(..4) {
            Some(u) if u.eq_ignore_ascii_case("unc/") => format!("//{}", &rest[4..]),
            _ => rest.to_string(),
        };
    }
    if fold {
        s = s.to_lowercase();
    }
    let unc = s.starts_with("//");
    let rooted = s.starts_with('/');
    let mut parts: Vec<&str> = Vec::new();
    let mut drive = "";
    for (i, seg) in s.split('/').enumerate() {
        if i == 0 && seg.len() == 2 && seg.ends_with(':') {
            drive = seg;
            continue;
        }
        let seg = if fold && seg != ".." { seg.trim_end_matches(['.', ' ']) } else { seg };
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            if parts.last().is_some_and(|l| *l != "..") {
                parts.pop();
            } else if !(rooted || !drive.is_empty()) {
                parts.push("..");
            }
            continue;
        }
        parts.push(seg);
    }
    let prefix = if !drive.is_empty() {
        format!("{drive}/")
    } else if unc {
        "//".to_string()
    } else if rooted {
        "/".to_string()
    } else {
        String::new()
    };
    format!("{prefix}{}", parts.join("/"))
}

fn is_abs_str(n: &str) -> bool {
    n.starts_with('/') || n.as_bytes().get(1) == Some(&b':') && n.as_bytes().get(2) == Some(&b'/')
}

/// Lexical normalisation; compared case-insensitively on Windows (the result is lowercased there).
pub fn normalize(p: &Path) -> PathBuf {
    PathBuf::from(norm_str(p, cfg!(windows)))
}

fn inside_with(p: &Path, roots: &[PathBuf], fold: bool) -> bool {
    let n = norm_str(p, fold);
    if !is_abs_str(&n) {
        return false;
    }
    roots.iter().any(|r| {
        let r = norm_str(r, fold);
        if r.is_empty() || !is_abs_str(&r) {
            return false;
        }
        let r = r.trim_end_matches('/');
        n.trim_end_matches('/') == r || n.starts_with(&format!("{r}/"))
    })
}

/// True when the absolute path `p` is a root or lies below one (whole components, so `C:\proj2` is not in `C:\proj`).
pub fn is_inside(p: &Path, roots: &[PathBuf]) -> bool {
    inside_with(p, roots, cfg!(windows))
}

/// Secret files that are off limits wherever they live (case-insensitive on every platform).
pub fn is_denied(p: &Path) -> bool {
    let n = norm_str(p, true);
    let comps: Vec<&str> = n.split('/').filter(|c| !c.is_empty()).collect();
    let Some(&name) = comps.last() else { return false };
    if comps.iter().any(|c| matches!(*c, ".ssh" | ".gnupg" | ".aws" | ".azure")) {
        return true;
    }
    if matches!(name, ".credentials.json" | ".npmrc" | ".netrc" | "_netrc" | ".git-credentials" | ".pgpass")
        || ["id_rsa", "id_ed25519", "id_ecdsa", "id_dsa"].iter().any(|k| name.starts_with(k))
        || [".pem", ".pfx", ".p12", ".key"].iter().any(|e| name.ends_with(e))
    {
        return true;
    }
    if name == "auth.json" && comps.len() >= 2 && comps[comps.len() - 2] == ".codex" {
        return true;
    }
    name == ".env" || (name.starts_with(".env.") && name != ".env.example")
}

/// A ':' anywhere but after the drive letter names an alternate data stream (`file::$DATA`) or a device.
pub fn has_stream(p: &Path) -> bool {
    let s = p.to_string_lossy().replace('\\', "/");
    let s = s.strip_prefix("//?/").unwrap_or(&s);
    s.char_indices().any(|(i, c)| c == ':' && i != 1)
}

/// MSIX-packaged apps (Claude Desktop, for one) redirect AppData writes into
/// `%LOCALAPPDATA%\Packages\<pkg>\LocalCache\{Roaming,Local}`, so in a Gideon started from one, files resolve there.
/// Maps such a path back to the AppData path the app sees, so the allowed roots still match. Lowercased (Windows rules).
fn unpackage(p: &Path, local: &str, roaming: &str) -> Option<PathBuf> {
    let n = norm_str(p, true);
    let base = norm_str(Path::new(local), true);
    let rest = n.strip_prefix(&format!("{}/packages/", base.trim_end_matches('/')))?;
    let rest = rest.split_once('/')?.1.strip_prefix("localcache/")?;
    let (kind, tail) = rest.split_once('/').unwrap_or((rest, ""));
    let to = match kind {
        "roaming" => roaming,
        "local" => local,
        _ => return None,
    };
    Some(PathBuf::from(norm_str(&Path::new(to).join(tail), true)))
}

/// The real path: the nearest existing ancestor canonicalized (symlinks and junctions resolved), plus the rest.
pub fn resolve(p: &Path) -> PathBuf {
    let mut cur = p;
    let mut tail = Vec::new();
    loop {
        if let Ok(mut r) = std::fs::canonicalize(cur) {
            r.extend(tail.iter().rev());
            if cfg!(windows) {
                if let (Ok(local), Ok(roaming)) = (std::env::var("LOCALAPPDATA"), std::env::var("APPDATA")) {
                    return unpackage(&r, &local, &roaming).unwrap_or(r);
                }
            }
            return r;
        }
        match (cur.parent(), cur.file_name()) {
            (Some(par), Some(name)) => {
                tail.push(name.to_os_string());
                cur = par;
            }
            _ => return p.to_path_buf(),
        }
    }
}

/// Checks `p` against the allowed roots and the deny list, both as written and as resolved on disk;
/// the error text is shown to the user.
pub fn check(p: &Path, roots: &[PathBuf]) -> Result<(), String> {
    let real = resolve(p);
    let real_roots: Vec<PathBuf> = roots.iter().map(|r| resolve(r)).collect();
    if !has_stream(p) && is_inside(p, roots) && !is_denied(p) && is_inside(&real, &real_roots) && !is_denied(&real) {
        Ok(())
    } else {
        Err(format!("path outside Gideon's allowed folders: {}", p.display()))
    }
}

/// Folder names for `app_dir`: relative, no `..`, only [A-Za-z0-9_./-]; empty is the app-data dir itself.
pub fn valid_sub(sub: &str) -> bool {
    sub.chars().all(|c| c.is_alphanumeric() && c.is_ascii() || matches!(c, '_' | '/' | '.' | '-'))
        && !sub.starts_with('/')
        && !sub.split('/').any(|s| s == "..")
}

/// Ids used in file names and URLs: non-empty, only [A-Za-z0-9_-].
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// (scheme, host) of an http(s) URL, host lowercased, userinfo rejected.
fn scheme_host(url: &str) -> Option<(String, String)> {
    let (scheme, rest) = url.split_once("://")?;
    let scheme = scheme.to_ascii_lowercase();
    if scheme != "http" && scheme != "https" {
        return None;
    }
    let auth = rest.split(['/', '?', '#']).next()?;
    if auth.is_empty() || auth.contains('@') || auth.contains('\\') {
        return None;
    }
    let host = if let Some(v6) = auth.strip_prefix('[') { format!("[{}", v6.split(']').next()?) + "]" } else { auth.split(':').next()?.to_string() };
    (!host.is_empty()).then(|| (scheme, host.to_ascii_lowercase()))
}

fn port_of(url: &str) -> Option<String> {
    let auth = url.split_once("://")?.1.split(['/', '?', '#']).next()?;
    Some(auth.rsplit_once(':').filter(|(h, _)| !h.ends_with(']') || h.contains(']')).map(|(_, p)| p.to_string()).unwrap_or_default())
}

/// http_post_json targets: local Ollama (port 11434), local llama-server tiers (8091, 8092) or an https URL on the planner URL's host.
pub fn post_url_allowed(url: &str, planner_url: &str) -> bool {
    let Some((scheme, host)) = scheme_host(url) else { return false };
    if scheme == "http" {
        return (host == "localhost" || host == "127.0.0.1") && matches!(port_of(url).as_deref(), Some("11434" | "8091" | "8092"));
    }
    scheme_host(planner_url).is_some_and(|(ps, ph)| ps == "https" && ph == host)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }
    fn inw(path: &str, roots: &[&str]) -> bool {
        inside_with(&p(path), &roots.iter().map(|r| p(r)).collect::<Vec<_>>(), true)
    }

    #[test]
    fn traversal() {
        assert_eq!(norm_str(&p(r"C:\proj\..\Windows\x"), false), "C:/Windows/x");
        assert!(!inw(r"C:\proj\..\Windows\x", &[r"C:\proj"]));
        assert!(inw(r"C:\proj\sub\..\file.txt", &[r"C:\proj"]));
        assert!(!inw(r"C:\proj\..\..\..\Windows", &[r"C:\proj"]));
        assert_eq!(norm_str(&p("/a/../../b"), false), "/b");
        assert!(!inw("..\\proj\\x", &[r"C:\proj"]));
        assert!(!inw("proj/x", &[r"C:\proj"]));
    }
    #[test]
    fn separators_and_case() {
        assert!(inw("C:/proj\\src/main.rs", &[r"C:\proj"]));
        assert!(inw(r"c:\PROJ\Src", &[r"C:\Proj"]));
        assert!(inw(r"\\?\C:\proj\a", &[r"C:\proj"]));
        assert!(inw(r"\\?\UNC\srv\share\p\a", &[r"\\srv\share\p"]));
        assert!(!inw(r"\\?\UNC\srv\share\q", &[r"\\srv\share\p"]));
        assert!(inw(r"C:\proj\", &[r"C:\proj"]));
        assert!(inw(r"C:\proj", &[r"C:\proj\"]));
        assert!(!inside_with(&p(r"c:\PROJ\Src"), &[p(r"C:\Proj")], false));
    }
    #[test]
    fn prefix_trick() {
        assert!(!inw(r"C:\proj2\x", &[r"C:\proj"]));
        assert!(!inw(r"C:\proj2", &[r"C:\proj"]));
        assert!(!inw(r"D:\proj\x", &[r"C:\proj"]));
        assert!(inw("/home/u/.paddock/x", &["/home/u/.paddock"]));
        assert!(!inw("/home/u/.paddock2", &["/home/u/.paddock"]));
        assert!(!inw(r"C:\proj\x", &[]));
        assert!(!inw(r"C:\proj\x", &[""]));
    }
    #[test]
    fn denied() {
        for d in [r"C:\Users\a\.claude\.credentials.json", r"C:\u\.codex\auth.json", r"C:\u\.SSH\id_ed25519", "/h/.gnupg/x",
            "/h/.aws/credentials", r"C:\u\.azure\x", "/x/id_rsa", "/x/id_rsa.pub", "/x/key.PEM", "/p/.env", "/p/.env.local", r"C:\p\.env.production"] {
            assert!(is_denied(&p(d)), "{d}");
        }
        for ok in ["/p/.env.example", "/p/auth.json", "/p/src/environment.ts", "/p/.envrc", "/p/readme.md", "/p/pem.txt", "/p/.claude/settings.json"] {
            assert!(!is_denied(&p(ok)), "{ok}");
        }
        assert!(is_denied(&p(r"C:\proj\..\u\.ssh\config")));
        for d in [r"C:\p\.env ", r"C:\p\.credentials.json.", r"C:\u\.ssh \config", r"C:\u\id_ed25519", "/h/.npmrc", "/h/.git-credentials", "/x/cert.pfx", "/x/server.key"] {
            assert!(is_denied(&p(d)), "{d}");
        }
        assert!(has_stream(&p(r"C:\p\.env::$DATA")) && has_stream(&p(r"\\?\C:\p\a:b")) && !has_stream(&p(r"C:\p\a")) && !has_stream(&p(r"\\?\C:\p")));
        assert!(check(&p(r"/p/a.txt::$DATA"), &[p("/p")]).is_err());
        assert!(check(&p("/p/.env"), &[p("/p")]).is_err());
        assert!(check(&p("/p/a.txt"), &[p("/p")]).is_ok());
        assert_eq!(check(&p("/q/a"), &[p("/p")]).unwrap_err(), "path outside Gideon's allowed folders: /q/a");
    }
    #[cfg(unix)]
    #[test]
    fn links_resolved() {
        let base = std::env::temp_dir().join(format!("scope-test-{}", std::process::id()));
        let (root, out) = (base.join("root"), base.join("out"));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&out).unwrap();
        std::os::unix::fs::symlink(&out, root.join("link")).unwrap();
        assert!(check(&root.join("a.txt"), &[root.clone()]).is_ok());
        assert!(check(&root.join("new/dir/a.txt"), &[root.clone()]).is_ok());
        assert!(check(&root.join("link/a.txt"), &[root.clone()]).is_err());
        std::fs::remove_dir_all(&base).unwrap();
    }
    #[test]
    fn msix_redirect() {
        let (l, a) = (r"C:\Users\u\AppData\Local", r"C:\Users\u\AppData\Roaming");
        let v = p(r"\\?\C:\Users\u\AppData\Local\Packages\Claude_pzs8\LocalCache\Roaming\com.paddock.app\boards.json");
        let u = unpackage(&v, l, a).unwrap();
        assert!(inw(&u.to_string_lossy(), &[r"C:\Users\u\AppData\Roaming\com.paddock.app"]));
        let v = p(r"C:\Users\u\AppData\Local\Packages\X\LocalCache\Local\Temp\a.txt");
        assert!(inw(&unpackage(&v, l, a).unwrap().to_string_lossy(), &[r"C:\Users\u\AppData\Local\Temp"]));
        assert!(unpackage(&p(r"C:\Users\u\AppData\Local\Packages\X\RoamingState\a"), l, a).is_none());
        assert!(unpackage(&p(r"C:\proj\a"), l, a).is_none());
    }
    #[test]
    fn ids_and_subs() {
        assert!(valid_id("abc-1_Z") && !valid_id("") && !valid_id("a/b") && !valid_id("..") && !valid_id("a b"));
        assert!(valid_sub("") && valid_sub("profiles/ab-1") && valid_sub("hooks") && valid_sub("a.b/c"));
        assert!(!valid_sub("../x") && !valid_sub("a/../b") && !valid_sub("/abs") && !valid_sub(r"C:\x") && !valid_sub("a\\b") && !valid_sub("C:/x"));
    }
    #[test]
    fn urls() {
        let pl = "https://api.groq.com/openai/v1";
        assert!(post_url_allowed("http://localhost:11434/api/chat", pl));
        assert!(post_url_allowed("http://127.0.0.1:11434/v1/chat", pl));
        assert!(!post_url_allowed("http://localhost:8080/x", pl));
        assert!(post_url_allowed("http://127.0.0.1:8092/v1/chat/completions", pl));
        assert!(post_url_allowed("http://localhost:8091/v1/chat/completions", pl));
        assert!(!post_url_allowed("http://192.168.1.5:8092/v1/chat/completions", pl));
        assert!(!post_url_allowed("http://localhost/x", pl));
        assert!(!post_url_allowed("http://localhost:11434@evil.com/x", pl));
        assert!(post_url_allowed("https://api.groq.com/openai/v1/chat/completions", pl));
        assert!(post_url_allowed("https://API.groq.com:443/x", pl));
        assert!(!post_url_allowed("https://evil.com/x", pl));
        assert!(!post_url_allowed("https://api.groq.com.evil.com/x", pl));
        assert!(!post_url_allowed("https://api.groq.com@evil.com/x", pl));
        assert!(!post_url_allowed("http://api.groq.com/x", pl));
        assert!(!post_url_allowed("https://api.groq.com/x", "http://api.groq.com"));
        assert!(!post_url_allowed("https://api.groq.com/x", ""));
        assert!(!post_url_allowed("ftp://localhost:11434/x", pl));
    }
}
