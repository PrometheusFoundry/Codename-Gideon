//! Wire protocol of the background helper `gideon-agentd` (phase 03a, skeleton). Pure: no sockets, no files, no clock of its own.
//! One JSON object per line. The first request must be `hello` with the same protocol version and the right token; nothing else is answered before that.
//! 03a answered `hello`, `ping` and `status`. 03b adds terminal sessions: `spawn`, `write`, `resize`, `kill`, `read` and `list`. Missions come in 03c.
//! The helper keeps each terminal's recent output in a ring buffer with absolute byte offsets, so a client can leave and come back and ask "what happened since offset N".
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

pub const PROTOCOL_VERSION: u32 = 2;
/// A longer line is refused without being parsed, so a bad client cannot make the helper buffer without end.
pub const MAX_LINE: usize = 256 * 1024;
pub const MAX_SESSIONS: usize = 64;
pub const MAX_WRITE: usize = 64 * 1024;
pub const MAX_ENV: usize = 200;
pub const RING_BYTES: usize = 1024 * 1024;
pub const MAX_READ: usize = 256 * 1024;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Request {
    Hello { version: u32, token: String },
    Ping,
    Status,
    /// Starts a terminal. `program` and `args` run as given (no shell is added). An existing session with the same id is refused, never replaced.
    Spawn { id: String, program: String, #[serde(default)] args: Vec<String>, #[serde(default)] cwd: String, #[serde(default)] env: BTreeMap<String, String>, cols: u16, rows: u16 },
    Write { id: String, data: String },
    Resize { id: String, cols: u16, rows: u16 },
    Kill { id: String },
    /// Output since byte offset `since` (0 = from the start of what is kept). At most `max` bytes (default and cap MAX_READ).
    Read { id: String, since: u64, #[serde(default)] max: Option<usize> },
    List,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Response {
    Hello { version: u32, agentd: String },
    Pong,
    /// `sessions` counts live terminals.
    Status { version: u32, agentd: String, uptime_s: u64, sessions: u32 },
    Spawned { id: String },
    Ok,
    /// `from` is where `data` starts, `next` is where to read from next time. `lost` is true when older output was already dropped from the buffer.
    Output { id: String, from: u64, next: u64, lost: bool, data: Vec<u8>, alive: bool, exit_code: Option<i32> },
    Sessions { sessions: Vec<SessionInfo> },
    /// `fatal` means the helper closes the connection after sending it.
    Error { code: &'static str, message: String, fatal: bool },
}

#[derive(Debug, Serialize, PartialEq, Clone)]
pub struct SessionInfo { pub id: String, pub alive: bool, pub total_bytes: u64 }

/// What the server side must provide. The protocol only checks and routes; the host does the real work.
pub trait Host {
    fn spawn(&mut self, id: &str, program: &str, args: &[String], cwd: &str, env: &BTreeMap<String, String>, cols: u16, rows: u16) -> Result<(), String>;
    fn write(&mut self, id: &str, data: &[u8]) -> Result<(), String>;
    fn resize(&mut self, id: &str, cols: u16, rows: u16) -> Result<(), String>;
    fn kill(&mut self, id: &str) -> Result<(), String>;
    /// (from, next, lost, data, alive, exit_code), or an error for an unknown id.
    fn read(&mut self, id: &str, since: u64, max: usize) -> Result<(u64, u64, bool, Vec<u8>, bool, Option<i32>), String>;
    fn list(&mut self) -> Vec<SessionInfo>;
}

/// A console id: letters, digits, `-` and `_`, 1 to 64 characters, so it is safe in a file name and a log line.
pub fn valid_id(id: &str) -> bool { !id.is_empty() && id.len() <= 64 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_') }

/// The newest `cap` bytes of a stream, addressed by absolute offset from the first byte ever pushed.
pub struct RingBuf { cap: usize, start: u64, data: VecDeque<u8> }
impl RingBuf {
    pub fn new(cap: usize) -> Self { RingBuf { cap: cap.max(1), start: 0, data: VecDeque::new() } }
    pub fn push(&mut self, bytes: &[u8]) {
        self.data.extend(bytes);
        let over = self.data.len().saturating_sub(self.cap);
        if over > 0 { self.data.drain(..over); self.start += over as u64; }
    }
    /// Offset one past the last byte.
    pub fn end(&self) -> u64 { self.start + self.data.len() as u64 }
    /// (from, data, lost). Asking from before what is kept starts at the oldest byte kept and sets `lost`; asking past the end gives nothing.
    pub fn read_since(&self, since: u64, max: usize) -> (u64, Vec<u8>, bool) {
        let lost = since < self.start;
        let from = since.max(self.start).min(self.end());
        let skip = (from - self.start) as usize;
        (from, self.data.iter().skip(skip).take(max).copied().collect(), lost)
    }
}

/// What the server knows. The caller feeds the uptime so this stays pure.
pub struct Session { token: String, agentd: String, authed: bool }

impl Session {
    pub fn new(token: &str, agentd_version: &str) -> Self { Session { token: token.into(), agentd: agentd_version.into(), authed: false } }

    /// Takes one line, returns the reply line and whether to close the connection. Never panics on any input.
    pub fn handle_line(&mut self, line: &str, uptime_s: u64, host: &mut dyn Host) -> (String, bool) {
        let (resp, close) = self.handle(line, uptime_s, host);
        (serde_json::to_string(&resp).unwrap_or_else(|_| "{\"op\":\"error\",\"code\":\"internal\",\"message\":\"\",\"fatal\":true}".into()), close)
    }

    fn handle(&mut self, line: &str, uptime_s: u64, host: &mut dyn Host) -> (Response, bool) {
        if line.len() > MAX_LINE { return fatal("too_long", "request line is too long"); }
        let req: Request = match serde_json::from_str(line) { Ok(r) => r, Err(_) => return if self.authed { (err("bad_request", "not a known request"), false) } else { fatal("bad_request", "say hello first") } };
        match (&req, self.authed) {
            (Request::Hello { version, token }, false) => {
                if *version != PROTOCOL_VERSION { return fatal("version", &format!("protocol {version} is not supported; this helper speaks {PROTOCOL_VERSION}")); }
                if !same(token, &self.token) { return fatal("auth", "wrong token"); }
                self.authed = true;
                (Response::Hello { version: PROTOCOL_VERSION, agentd: self.agentd.clone() }, false)
            }
            (Request::Hello { .. }, true) => (err("already", "already said hello"), false),
            (_, false) => fatal("auth", "say hello first"),
            (Request::Ping, true) => (Response::Pong, false),
            (Request::Status, true) => (Response::Status { version: PROTOCOL_VERSION, agentd: self.agentd.clone(), uptime_s, sessions: host.list().iter().filter(|s| s.alive).count() as u32 }, false),
            (Request::List, true) => (Response::Sessions { sessions: host.list() }, false),
            (Request::Spawn { id, program, args, cwd, env, cols, rows }, true) => {
                if !valid_id(id) { return (err("bad_id", "id must be 1 to 64 letters, digits, - or _"), false); }
                if program.is_empty() || program.len() > 1024 || args.len() > 200 || args.iter().any(|a| a.len() > 32 * 1024) || cwd.len() > 4096 { return (err("bad_spawn", "program, args or cwd are missing or too long"), false); }
                if env.len() > MAX_ENV || env.iter().any(|(k, v)| k.is_empty() || k.contains('=') || k.contains('\0') || v.contains('\0') || k.len() > 256 || v.len() > 32 * 1024) { return (err("bad_spawn", "env has too many entries or a bad name or value"), false); }
                if !(1..=1000).contains(cols) || !(1..=1000).contains(rows) { return (err("bad_size", "cols and rows must be 1 to 1000"), false); }
                if host.list().len() >= MAX_SESSIONS && !host.list().iter().any(|s| &s.id == id) { return (err("too_many", "too many sessions"), false); }
                if host.list().iter().any(|s| &s.id == id && s.alive) { return (err("exists", "a live session with this id exists; kill it first"), false); }
                match host.spawn(id, program, args, cwd, env, *cols, *rows) { Ok(()) => (Response::Spawned { id: id.clone() }, false), Err(e) => (err("spawn_failed", &e), false) }
            }
            (Request::Write { id, data }, true) => {
                if data.len() > MAX_WRITE { return (err("too_long", "write is too long; send it in pieces"), false); }
                match host.write(id, data.as_bytes()) { Ok(()) => (Response::Ok, false), Err(e) => (err("no_session", &e), false) }
            }
            (Request::Resize { id, cols, rows }, true) => {
                if !(1..=1000).contains(cols) || !(1..=1000).contains(rows) { return (err("bad_size", "cols and rows must be 1 to 1000"), false); }
                match host.resize(id, *cols, *rows) { Ok(()) => (Response::Ok, false), Err(e) => (err("no_session", &e), false) }
            }
            (Request::Kill { id }, true) => match host.kill(id) { Ok(()) => (Response::Ok, false), Err(e) => (err("no_session", &e), false) },
            (Request::Read { id, since, max }, true) => match host.read(id, *since, max.unwrap_or(MAX_READ).min(MAX_READ)) {
                Ok((from, next, lost, data, alive, exit_code)) => (Response::Output { id: id.clone(), from, next, lost, data, alive, exit_code }, false),
                Err(e) => (err("no_session", &e), false),
            },
        }
    }
}

fn err(code: &'static str, m: &str) -> Response { Response::Error { code, message: m.into(), fatal: false } }
fn fatal(code: &'static str, m: &str) -> (Response, bool) { (Response::Error { code, message: m.into(), fatal: true }, true) }

/// Compares without stopping at the first different byte, so the time taken does not say how much of a guess was right.
fn same(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let mut d = (a.len() ^ b.len()) as u8 as u32 | (a.len() != b.len()) as u32;
    for i in 0..a.len().max(b.len()) { d |= (a.get(i).copied().unwrap_or(0) ^ b.get(i).copied().unwrap_or(1)) as u32; }
    d == 0
}

#[cfg(test)]
mod tests {
    use super::*;
    const T: &str = "secret-token";
    fn s() -> Session { Session::new(T, "0.2.0") }
    fn hello(v: u32, t: &str) -> String { format!("{{\"op\":\"hello\",\"version\":{v},\"token\":\"{t}\"}}") }

    /// A fake host: sessions are ring buffers; `spawn` records the call.
    #[derive(Default)]
    struct Fake { sessions: BTreeMap<String, (RingBuf, bool)>, spawned: Vec<(String, String, Vec<String>)> }
    impl Host for Fake {
        fn spawn(&mut self, id: &str, program: &str, args: &[String], _: &str, _: &BTreeMap<String, String>, _: u16, _: u16) -> Result<(), String> {
            if program == "missing" { return Err("no such program".into()); }
            self.spawned.push((id.into(), program.into(), args.to_vec()));
            let mut r = RingBuf::new(8);
            r.push(b"hello");
            self.sessions.insert(id.into(), (r, true));
            Ok(())
        }
        fn write(&mut self, id: &str, data: &[u8]) -> Result<(), String> { self.sessions.get_mut(id).map(|s| s.0.push(data)).ok_or("unknown session".into()) }
        fn resize(&mut self, id: &str, _: u16, _: u16) -> Result<(), String> { self.sessions.get(id).map(|_| ()).ok_or("unknown session".into()) }
        fn kill(&mut self, id: &str) -> Result<(), String> { self.sessions.get_mut(id).map(|s| s.1 = false).ok_or("unknown session".into()) }
        fn read(&mut self, id: &str, since: u64, max: usize) -> Result<(u64, u64, bool, Vec<u8>, bool, Option<i32>), String> {
            let (r, alive) = self.sessions.get(id).ok_or("unknown session")?;
            let (from, data, lost) = r.read_since(since, max);
            Ok((from, from + data.len() as u64, lost, data, *alive, if *alive { None } else { Some(0) }))
        }
        fn list(&mut self) -> Vec<SessionInfo> { self.sessions.iter().map(|(k, v)| SessionInfo { id: k.clone(), alive: v.1, total_bytes: v.0.end() }).collect() }
    }
    fn ready() -> (Session, Fake) { let mut x = s(); let mut f = Fake::default(); x.handle_line(&hello(PROTOCOL_VERSION, T), 0, &mut f); (x, f) }

    #[test]
    fn nothing_is_answered_before_a_good_hello() {
        for first in ["{\"op\":\"ping\"}", "{\"op\":\"status\"}", "{\"op\":\"spawn\",\"id\":\"a\",\"program\":\"sh\",\"cols\":80,\"rows\":24}", "{\"op\":\"list\"}", "garbage", "", &hello(1, "nope"), &hello(PROTOCOL_VERSION + 1, T), &hello(PROTOCOL_VERSION, "nope")] {
            let mut f = Fake::default();
            let (reply, close) = s().handle_line(first, 0, &mut f);
            assert!(close, "{first}");
            assert!(reply.contains("\"fatal\":true"), "{reply}");
            assert!(f.spawned.is_empty() && f.sessions.is_empty());
        }
    }

    #[test]
    fn hello_then_ping_and_status_work() {
        let (mut x, mut f) = ready();
        assert_eq!(x.handle_line("{\"op\":\"ping\"}", 5, &mut f), ("{\"op\":\"pong\"}".to_string(), false));
        let (r, c) = x.handle_line("{\"op\":\"status\"}", 42, &mut f);
        assert!(!c && r.contains("\"uptime_s\":42") && r.contains("\"sessions\":0"), "{r}");
    }

    #[test]
    fn after_hello_a_bad_line_is_an_error_but_the_connection_stays() {
        let (mut x, mut f) = ready();
        let (r, c) = x.handle_line("{\"op\":\"run_shell\"}", 0, &mut f);
        assert!(!c && r.contains("bad_request") && r.contains("\"fatal\":false"), "{r}");
        let (r, c) = x.handle_line(&hello(PROTOCOL_VERSION, T), 0, &mut f);
        assert!(!c && r.contains("already"), "{r}");
    }

    #[test]
    fn a_too_long_line_is_refused_before_parsing() {
        let mut f = Fake::default();
        let (r, c) = s().handle_line(&"a".repeat(MAX_LINE + 1), 0, &mut f);
        assert!(c && r.contains("too_long"));
    }

    #[test]
    fn token_compare_is_exact() {
        assert!(same("abc", "abc"));
        assert!(!same("abc", "abd") && !same("abc", "ab") && !same("ab", "abc") && !same("", "a"));
        assert!(same("", ""));
    }

    #[test]
    fn spawn_checks_its_input_and_never_replaces_a_live_session() {
        let (mut x, mut f) = ready();
        let sp = |id: &str, prog: &str, cols: u16| format!("{{\"op\":\"spawn\",\"id\":\"{id}\",\"program\":\"{prog}\",\"args\":[\"-l\"],\"cols\":{cols},\"rows\":24}}");
        for (line, code) in [(sp("a b", "sh", 80), "bad_id"), (sp("", "sh", 80), "bad_id"), (sp("../x", "sh", 80), "bad_id"), (sp("a", "", 80), "bad_spawn"), (sp("a", "sh", 0), "bad_size"), (sp("a", "sh", 5000), "bad_size"), (sp("a", "missing", 80), "spawn_failed")] {
            let (r, c) = x.handle_line(&line, 0, &mut f);
            assert!(!c && r.contains(code), "{line} -> {r}");
        }
        assert!(f.sessions.is_empty());
        let (r, _) = x.handle_line(&sp("a", "sh", 80), 0, &mut f);
        assert!(r.contains("spawned"), "{r}");
        assert_eq!(f.spawned, vec![("a".to_string(), "sh".to_string(), vec!["-l".to_string()])]);
        let (r, _) = x.handle_line(&sp("a", "sh", 80), 0, &mut f);
        assert!(r.contains("exists"), "{r}");
        x.handle_line("{\"op\":\"kill\",\"id\":\"a\"}", 0, &mut f);
        let (r, _) = x.handle_line(&sp("a", "sh", 80), 0, &mut f); // a dead session's id can be used again
        assert!(r.contains("spawned"), "{r}");
    }

    #[test]
    fn env_and_write_limits_and_session_cap() {
        let (mut x, mut f) = ready();
        let (r, _) = x.handle_line("{\"op\":\"spawn\",\"id\":\"a\",\"program\":\"sh\",\"env\":{\"A=B\":\"1\"},\"cols\":80,\"rows\":24}", 0, &mut f);
        assert!(r.contains("bad_spawn"), "{r}");
        x.handle_line("{\"op\":\"spawn\",\"id\":\"a\",\"program\":\"sh\",\"cols\":80,\"rows\":24}", 0, &mut f);
        let big = "x".repeat(MAX_WRITE + 1);
        let (r, c) = x.handle_line(&format!("{{\"op\":\"write\",\"id\":\"a\",\"data\":\"{big}\"}}"), 0, &mut f);
        assert!(!c && r.contains("too_long"), "{}", &r[..60.min(r.len())]);
        for i in 0..MAX_SESSIONS { f.sessions.insert(format!("s{i}"), (RingBuf::new(4), true)); }
        let (r, _) = x.handle_line("{\"op\":\"spawn\",\"id\":\"zzz\",\"program\":\"sh\",\"cols\":80,\"rows\":24}", 0, &mut f);
        assert!(r.contains("too_many"), "{r}");
    }

    #[test]
    fn read_returns_output_from_an_offset_and_unknown_ids_are_errors() {
        let (mut x, mut f) = ready();
        x.handle_line("{\"op\":\"spawn\",\"id\":\"a\",\"program\":\"sh\",\"cols\":80,\"rows\":24}", 0, &mut f);
        let (r, _) = x.handle_line("{\"op\":\"read\",\"id\":\"a\",\"since\":2}", 0, &mut f);
        assert!(r.contains("\"from\":2") && r.contains("\"next\":5") && r.contains("\"data\":[108,108,111]") && r.contains("\"alive\":true"), "{r}");
        let (r, _) = x.handle_line("{\"op\":\"read\",\"id\":\"nope\",\"since\":0}", 0, &mut f);
        assert!(r.contains("no_session"), "{r}");
        let (r, _) = x.handle_line("{\"op\":\"list\"}", 0, &mut f);
        assert!(r.contains("\"id\":\"a\"") && r.contains("\"total_bytes\":5"), "{r}");
    }

    #[test]
    fn ring_buffer_keeps_the_newest_bytes_and_says_when_older_ones_are_gone() {
        let mut r = RingBuf::new(4);
        r.push(b"ab"); r.push(b"cdef");
        assert_eq!((r.end(), r.read_since(0, 100)), (6, (2, b"cdef".to_vec(), true)));
        assert_eq!(r.read_since(3, 2), (3, b"de".to_vec(), false));
        assert_eq!(r.read_since(99, 10), (6, vec![], false));
        assert!(valid_id("a-b_9") && !valid_id("a b") && !valid_id(&"a".repeat(65)));
    }
}
