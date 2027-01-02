//! Wire protocol of the background helper `gideon-agentd` (phase 03a, skeleton). Pure: no sockets, no files, no clock of its own.
//! One JSON object per line. The first request must be `hello` with the same protocol version and the right token; nothing else is answered before that.
//! This step only answers `hello`, `ping` and `status`. It owns no terminal and no mission yet (03b, 03c).
use serde::{Deserialize, Serialize};

pub const PROTOCOL_VERSION: u32 = 1;
/// A longer line is refused without being parsed, so a bad client cannot make the helper buffer without end.
pub const MAX_LINE: usize = 16 * 1024;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Request {
    Hello { version: u32, token: String },
    Ping,
    Status,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Response {
    Hello { version: u32, agentd: String },
    Pong,
    /// `sessions` is 0 until 03b: the helper owns no terminals yet.
    Status { version: u32, agentd: String, uptime_s: u64, sessions: u32 },
    /// `fatal` means the helper closes the connection after sending it.
    Error { code: &'static str, message: String, fatal: bool },
}

/// What the server knows. The caller feeds the uptime so this stays pure.
pub struct Session { token: String, agentd: String, authed: bool }

impl Session {
    pub fn new(token: &str, agentd_version: &str) -> Self { Session { token: token.into(), agentd: agentd_version.into(), authed: false } }

    /// Takes one line, returns the reply line and whether to close the connection. Never panics on any input.
    pub fn handle_line(&mut self, line: &str, uptime_s: u64) -> (String, bool) {
        let (resp, close) = self.handle(line, uptime_s);
        (serde_json::to_string(&resp).unwrap_or_else(|_| "{\"op\":\"error\",\"code\":\"internal\",\"message\":\"\",\"fatal\":true}".into()), close)
    }

    fn handle(&mut self, line: &str, uptime_s: u64) -> (Response, bool) {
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
            (Request::Status, true) => (Response::Status { version: PROTOCOL_VERSION, agentd: self.agentd.clone(), uptime_s, sessions: 0 }, false),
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
    fn s() -> Session { Session::new(T, "0.1.0") }
    fn hello(v: u32, t: &str) -> String { format!("{{\"op\":\"hello\",\"version\":{v},\"token\":\"{t}\"}}") }

    #[test]
    fn nothing_is_answered_before_a_good_hello() {
        for first in ["{\"op\":\"ping\"}", "{\"op\":\"status\"}", "garbage", "", &hello(1, "nope"), &hello(2, T)] {
            let (reply, close) = s().handle_line(first, 0);
            assert!(close, "{first}");
            assert!(reply.contains("\"fatal\":true"), "{reply}");
            assert!(!reply.contains("pong") && !reply.contains("uptime"), "{reply}");
        }
    }

    #[test]
    fn hello_then_ping_and_status_work() {
        let mut x = s();
        let (r, c) = x.handle_line(&hello(PROTOCOL_VERSION, T), 5);
        assert!(!c && r.contains("\"op\":\"hello\"") && r.contains("0.1.0"), "{r}");
        assert_eq!(x.handle_line("{\"op\":\"ping\"}", 5), ("{\"op\":\"pong\"}".to_string(), false));
        let (r, c) = x.handle_line("{\"op\":\"status\"}", 42);
        assert!(!c && r.contains("\"uptime_s\":42") && r.contains("\"sessions\":0"), "{r}");
    }

    #[test]
    fn after_hello_a_bad_line_is_an_error_but_the_connection_stays() {
        let mut x = s();
        x.handle_line(&hello(PROTOCOL_VERSION, T), 0);
        let (r, c) = x.handle_line("{\"op\":\"run_shell\"}", 0);
        assert!(!c && r.contains("bad_request") && r.contains("\"fatal\":false"), "{r}");
        let (r, c) = x.handle_line(&hello(PROTOCOL_VERSION, T), 0);
        assert!(!c && r.contains("already"), "{r}");
    }

    #[test]
    fn a_too_long_line_is_refused_before_parsing() {
        let mut x = s();
        let (r, c) = x.handle_line(&"a".repeat(MAX_LINE + 1), 0);
        assert!(c && r.contains("too_long"));
    }

    #[test]
    fn token_compare_is_exact() {
        assert!(same("abc", "abc"));
        assert!(!same("abc", "abd") && !same("abc", "ab") && !same("ab", "abc") && !same("", "a"));
        assert!(same("", ""));
    }
}
