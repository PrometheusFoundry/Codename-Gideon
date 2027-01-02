//! gideon-agentd, phase 03a skeleton. Off unless someone starts it; the Gideon app does not start it yet.
//! Listens on 127.0.0.1 only (random port). The port and a random token go to <dir>/agentd.json; a client must say hello with that token first.
//! Usage: gideon-agentd --dir <folder for agentd.json>
use gideon_core::agentd::{Session, MAX_LINE, PROTOCOL_VERSION};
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

fn serve(mut s: TcpStream, tok: String, started: Instant) {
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
        let (reply, close) = session.handle_line(if too_long { &line[..] } else { line.trim_end() }, started.elapsed().as_secs());
        if writeln!(s, "{reply}").is_err() || close { return; }
        let _ = s.set_read_timeout(Some(Duration::from_secs(300)));
    }
}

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
    if let Err(e) = std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&path, info.to_string())) { eprintln!("could not write {}: {e}", path.display()); std::process::exit(1); }
    eprintln!("gideon-agentd {VERSION} listening on 127.0.0.1:{port}");
    let started = Instant::now();
    for conn in listener.incoming().flatten() {
        let tok = tok.clone();
        std::thread::spawn(move || serve(conn, tok, started));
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
        std::thread::spawn(move || { for c in l.incoming().flatten() { std::thread::spawn(move || serve(c, "tok".into(), Instant::now())); } });
        let ask = |lines: &[&str]| -> Vec<String> {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            s.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            lines.iter().map(|l| { writeln!(s, "{l}").unwrap(); let mut o = String::new(); r.read_line(&mut o).unwrap(); o }).collect()
        };
        assert!(ask(&["{\"op\":\"ping\"}"])[0].contains("\"code\":\"auth\""));
        let ok = ask(&["{\"op\":\"hello\",\"version\":1,\"token\":\"tok\"}", "{\"op\":\"ping\"}"]);
        assert!(ok[0].contains("\"op\":\"hello\"") && ok[1].contains("pong"), "{ok:?}");
    }
}
