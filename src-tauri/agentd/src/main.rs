//! gideon-agentd, phase 03b: owns terminal sessions (spawn, write, resize, kill, read since an offset). Off unless someone starts it; the Gideon app does not start it yet.
//! Listens on 127.0.0.1 only (random port). The port and a random token go to <dir>/agentd.json; a client must say hello with that token first.
//! Usage: gideon-agentd --dir <folder for agentd.json>
use gideon_core::agentd::{Host, RingBuf, Session, SessionInfo, MAX_LINE, PROTOCOL_VERSION, RING_BYTES};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};

const VERSION: &str = env!("CARGO_PKG_VERSION");

fn token() -> String {
    let mut b = [0u8; 32];
    getrandom::getrandom(&mut b).expect("random bytes");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// True when the helper named in `info` answers a hello with its own token: one is already running.
fn already_running(info: &serde_json::Value) -> bool {
    let (Some(port), Some(tok)) = (info["port"].as_u64(), info["token"].as_str()) else { return false };
    let Ok(mut s) = TcpStream::connect_timeout(&format!("127.0.0.1:{port}").parse().unwrap(), Duration::from_millis(500)) else { return false };
    let _ = s.set_read_timeout(Some(Duration::from_millis(500)));
    if writeln!(s, "{{\"op\":\"hello\",\"version\":{PROTOCOL_VERSION},\"token\":\"{tok}\"}}").is_err() { return false; }
    let mut line = String::new();
    BufReader::new(s).read_line(&mut line).is_ok() && line.contains("\"op\":\"hello\"")
}

struct Term {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
    buf: Arc<Mutex<RingBuf>>,
    exit: Option<i32>,
}

impl Term {
    /// None while the process runs; the exit code once it ended (remembered).
    fn exited(&mut self) -> Option<i32> {
        if self.exit.is_none() { if let Ok(Some(st)) = self.child.try_wait() { self.exit = Some(st.exit_code() as i32); } }
        self.exit
    }
}

/// All terminals of this helper. Cloning shares the table, so every connection sees the same sessions: a client can leave and come back.
#[derive(Clone, Default)]
struct Terms(Arc<Mutex<HashMap<String, Term>>>);

impl Terms {
    fn map(&self) -> std::sync::MutexGuard<'_, HashMap<String, Term>> { self.0.lock().unwrap_or_else(|e| e.into_inner()) }
}

impl Host for Terms {
    fn spawn(&mut self, id: &str, program: &str, args: &[String], cwd: &str, env: &BTreeMap<String, String>, cols: u16, rows: u16) -> Result<(), String> {
        let pair = native_pty_system().openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())?;
        let mut cmd = CommandBuilder::new(program);
        cmd.args(args);
        if !cwd.is_empty() { cmd.cwd(cwd); }
        cmd.env("TERM", "xterm-256color");
        for (k, v) in env { cmd.env(k, v); }
        let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let buf = Arc::new(Mutex::new(RingBuf::new(RING_BYTES)));
        let sink = buf.clone();
        std::thread::spawn(move || {
            let mut chunk = [0u8; 16384];
            while let Ok(n) = reader.read(&mut chunk) {
                if n == 0 { break; }
                sink.lock().unwrap_or_else(|e| e.into_inner()).push(&chunk[..n]);
            }
        });
        // a dead session with this id is replaced (the protocol already refused a live one); the old process is gone
        self.map().insert(id.to_string(), Term { master: pair.master, writer, child, buf, exit: None });
        Ok(())
    }
    fn write(&mut self, id: &str, data: &[u8]) -> Result<(), String> {
        let mut m = self.map();
        let t = m.get_mut(id).ok_or("no such session")?;
        t.writer.write_all(data).and_then(|_| t.writer.flush()).map_err(|e| e.to_string())
    }
    fn resize(&mut self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let m = self.map();
        m.get(id).ok_or("no such session")?.master.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())
    }
    fn kill(&mut self, id: &str) -> Result<(), String> {
        let mut m = self.map();
        let t = m.get_mut(id).ok_or("no such session")?;
        let _ = t.child.kill();
        Ok(())
    }
    fn read(&mut self, id: &str, since: u64, max: usize) -> Result<(u64, u64, bool, Vec<u8>, bool, Option<i32>), String> {
        let mut m = self.map();
        let t = m.get_mut(id).ok_or("no such session")?;
        let code = t.exited();
        let (from, data, lost) = t.buf.lock().unwrap_or_else(|e| e.into_inner()).read_since(since, max);
        Ok((from, from + data.len() as u64, lost, data, code.is_none(), code))
    }
    fn list(&mut self) -> Vec<SessionInfo> {
        let mut m = self.map();
        let mut v: Vec<SessionInfo> = m.iter_mut().map(|(id, t)| SessionInfo { id: id.clone(), alive: t.exited().is_none(), total_bytes: t.buf.lock().unwrap_or_else(|e| e.into_inner()).end() }).collect();
        v.sort_by(|a, b| a.id.cmp(&b.id));
        v
    }
}

fn serve(mut s: TcpStream, tok: String, started: Instant, mut terms: Terms) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(10))); // a client that never says hello is dropped
    let Ok(clone) = s.try_clone() else { return };
    let mut reader = BufReader::new(clone);
    let mut session = Session::new(&tok, VERSION);
    loop {
        let mut buf = Vec::new();
        // read at most MAX_LINE + 1 bytes of one line; a longer line is handed over as is and refused by the protocol
        let n = match (&mut reader).take(MAX_LINE as u64 + 1).read_until(b'\n', &mut buf) { Ok(n) => n, Err(_) => return };
        if n == 0 { return; }
        let too_long = !buf.ends_with(b"\n") && buf.len() > MAX_LINE;
        let line = String::from_utf8_lossy(&buf);
        let (reply, close) = session.handle_line(if too_long { &line[..] } else { line.trim_end() }, started.elapsed().as_secs(), &mut terms);
        if writeln!(s, "{reply}").is_err() || close { return; }
        let _ = s.set_read_timeout(Some(Duration::from_secs(300)));
    }
}

/// The file holds the token, which is full control of this helper's terminals: owner only on Unix; on Windows it inherits the folder's access, so the folder must be private to the user.
#[cfg(unix)]
fn private(p: &std::path::Path) -> std::io::Result<()> { use std::os::unix::fs::PermissionsExt; std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600)) }
#[cfg(not(unix))]
fn private(_: &std::path::Path) -> std::io::Result<()> { Ok(()) }

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let Some(dir) = args.iter().position(|a| a == "--dir").and_then(|i| args.get(i + 1)) else { eprintln!("usage: gideon-agentd --dir <folder>"); std::process::exit(2) };
    let path = std::path::Path::new(dir).join("agentd.json");
    if let Ok(text) = std::fs::read_to_string(&path) {
        if serde_json::from_str::<serde_json::Value>(&text).is_ok_and(|v| already_running(&v)) { eprintln!("gideon-agentd is already running"); std::process::exit(0); }
    }
    let tok = token();
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind 127.0.0.1");
    let port = listener.local_addr().expect("addr").port();
    let info = serde_json::json!({ "port": port, "token": tok, "pid": std::process::id(), "version": VERSION, "protocol": PROTOCOL_VERSION });
    if let Err(e) = std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&path, info.to_string())).and_then(|_| private(&path)) { eprintln!("could not write {}: {e}", path.display()); std::process::exit(1); }
    eprintln!("gideon-agentd {VERSION} listening on 127.0.0.1:{port}");
    let started = Instant::now();
    let terms = Terms::default();
    for conn in listener.incoming().flatten() {
        let (tok, terms) = (tok.clone(), terms.clone());
        std::thread::spawn(move || serve(conn, tok, started, terms));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_64_hex_chars_and_differ() {
        let (a, b) = (token(), token());
        assert_eq!(a.len(), 64);
        assert!(a.bytes().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[test]
    fn a_real_connection_needs_hello_first_and_then_answers_ping() {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || { for c in l.incoming().flatten() { std::thread::spawn(move || serve(c, "tok".into(), Instant::now(), Terms::default())); } });
        let ask = |lines: &[&str]| -> Vec<String> {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            s.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            lines.iter().map(|l| { writeln!(s, "{l}").unwrap(); let mut o = String::new(); r.read_line(&mut o).unwrap(); o }).collect()
        };
        assert!(ask(&["{\"op\":\"ping\"}"])[0].contains("\"code\":\"auth\""));
        let ok = ask(&[&format!("{{\"op\":\"hello\",\"version\":{PROTOCOL_VERSION},\"token\":\"tok\"}}"), "{\"op\":\"ping\"}"]);
        assert!(ok[0].contains("\"op\":\"hello\"") && ok[1].contains("pong"), "{ok:?}");
    }

    /// Starts a helper in this process and returns a function that opens a new authenticated connection (each call is a new "window").
    fn helper() -> impl Fn() -> (TcpStream, BufReader<TcpStream>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let terms = Terms::default();
        std::thread::spawn(move || { for c in l.incoming().flatten() { let t = terms.clone(); std::thread::spawn(move || serve(c, "tok".into(), Instant::now(), t)); } });
        move || {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            writeln!(s, "{{\"op\":\"hello\",\"version\":{PROTOCOL_VERSION},\"token\":\"tok\"}}").unwrap();
            let mut o = String::new(); r.read_line(&mut o).unwrap();
            assert!(o.contains("\"op\":\"hello\""), "{o}");
            (s, r)
        }
    }
    fn call(c: &mut (TcpStream, BufReader<TcpStream>), line: &str) -> serde_json::Value {
        writeln!(c.0, "{line}").unwrap();
        let mut o = String::new(); c.1.read_line(&mut o).unwrap();
        serde_json::from_str(&o).unwrap_or_else(|_| panic!("not json: {o}"))
    }
    /// Reads until `needle` shows in the session's output (or 5 s pass); returns the text and the next offset.
    fn wait_for(c: &mut (TcpStream, BufReader<TcpStream>), id: &str, mut since: u64, needle: &str) -> (String, u64) {
        let (mut text, start) = (String::new(), Instant::now());
        while start.elapsed() < Duration::from_secs(5) {
            let r = call(c, &format!("{{\"op\":\"read\",\"id\":\"{id}\",\"since\":{since}}}"));
            let bytes: Vec<u8> = r["data"].as_array().unwrap().iter().map(|b| b.as_u64().unwrap() as u8).collect();
            text.push_str(&String::from_utf8_lossy(&bytes));
            since = r["next"].as_u64().unwrap();
            if text.contains(needle) { break; }
            std::thread::sleep(Duration::from_millis(50));
        }
        (text, since)
    }

    #[cfg(unix)]
    #[test]
    fn a_terminal_outlives_the_connection_that_started_it() {
        let open = helper();
        let mut a = open();
        let r = call(&mut a, "{\"op\":\"spawn\",\"id\":\"t1\",\"program\":\"/bin/sh\",\"args\":[],\"cols\":80,\"rows\":24,\"env\":{\"GIDEON_TEST_VAR\":\"seen\"}}");
        assert_eq!(r["op"], "spawned", "{r}");
        assert_eq!(call(&mut a, "{\"op\":\"write\",\"id\":\"t1\",\"data\":\"echo first-$GIDEON_TEST_VAR\\n\"}")["op"], "ok");
        let (text, seen) = wait_for(&mut a, "t1", 0, "first-seen");
        assert!(text.contains("first-seen"), "{text}");
        drop(a); // the window closes

        let mut b = open(); // a new window attaches to the same terminal
        let list = call(&mut b, "{\"op\":\"list\"}");
        assert_eq!(list["sessions"][0]["id"], "t1");
        assert_eq!(list["sessions"][0]["alive"], true);
        call(&mut b, "{\"op\":\"write\",\"id\":\"t1\",\"data\":\"echo second\\n\"}");
        let (text, _) = wait_for(&mut b, "t1", seen, "second");
        assert!(text.contains("second"), "{text}");
        // a live id cannot be taken over
        assert_eq!(call(&mut b, "{\"op\":\"spawn\",\"id\":\"t1\",\"program\":\"/bin/sh\",\"cols\":80,\"rows\":24}")["code"], "exists");
        // kill, then it reports dead
        assert_eq!(call(&mut b, "{\"op\":\"kill\",\"id\":\"t1\"}")["op"], "ok");
        let start = Instant::now();
        loop {
            let r = call(&mut b, "{\"op\":\"read\",\"id\":\"t1\",\"since\":0}");
            if r["alive"] == false { assert!(r["exit_code"].is_number()); break; }
            assert!(start.elapsed() < Duration::from_secs(5), "still alive after kill");
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_program_that_does_not_exist_is_an_error_not_a_session() {
        let open = helper();
        let mut a = open();
        let r = call(&mut a, "{\"op\":\"spawn\",\"id\":\"nope\",\"program\":\"/definitely/not/here\",\"cols\":80,\"rows\":24}");
        assert_eq!(r["code"], "spawn_failed", "{r}");
        assert_eq!(call(&mut a, "{\"op\":\"list\"}")["sessions"].as_array().unwrap().len(), 0);
    }
}
