# gideon-agentd (phase 03a, skeleton)

A small background helper. In this step it only answers three questions and owns nothing: no terminals, no missions. The Gideon app does not start it. It exists so that install, restart and the protocol can be proven on a real PC before anything moves into it (03b terminals, 03c missions).

- Run: `gideon-agentd --dir <folder>`. It listens on `127.0.0.1` only, on a random port.
- `<folder>/agentd.json` holds `port`, `token`, `pid`, `version`, `protocol`. Keep that folder private to your Windows user; the token is a password for this helper.
- Protocol: one JSON object per line. The first line must be `{"op":"hello","version":1,"token":"..."}`. After that: `{"op":"ping"}` and `{"op":"status"}`. Anything before a good hello closes the connection.
- A second start with a live helper in the same folder exits with "already running".
- Code: the protocol is pure and tested in `src-tauri/gideon-core/src/agentd.rs`; the server is `src-tauri/agentd/`.
- Not done yet: Task Scheduler entry, stay-awake, terminals, missions, any network access beyond this PC.
