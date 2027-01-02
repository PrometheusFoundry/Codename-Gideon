# gideon-agentd (phase 03b: terminals)

A small background helper that owns terminal sessions, so a terminal can outlive the window that started it. The Gideon app does not start it or use it yet (that is 03b-2, behind a Settings switch). Missions and schedules come in 03c.

- Run: `gideon-agentd --dir <folder>`. It listens on `127.0.0.1` only, on a random port.
- `<folder>/agentd.json` holds `port`, `token`, `pid`, `version`, `protocol`. The token is a password for full control of this helper's terminals, so the folder must be private to your Windows user. On Linux and macOS the file is written owner-only.
- Protocol (version 2): one JSON object per line. The first line must be `{"op":"hello","version":2,"token":"..."}`. Anything before a good hello closes the connection.
  - `ping`, `status`, `list`
  - `spawn {id, program, args, cwd, env, cols, rows}`: runs the program as given, with no shell added. A live session with the same id is refused, never replaced.
  - `write {id, data}`, `resize {id, cols, rows}`, `kill {id}`
  - `read {id, since, max}`: the output since a byte offset. The helper keeps the newest 1 MiB of each terminal, addressed by absolute offset, so a client that left can come back and ask from where it stopped. `lost: true` says older output was already dropped.
- Limits: 256 KiB per request line, 64 KiB per write, 64 sessions, 200 env entries, ids of 1 to 64 letters, digits, `-` or `_`.
- A second start with a live helper in the same folder exits with "already running".
- Code: the protocol, limits and ring buffer are pure and tested in `src-tauri/gideon-core/src/agentd.rs`; the server is `src-tauri/agentd/`. An integration test starts a real shell, closes the connection, attaches a second one and keeps using the same terminal.

Not done yet: the app using it (03b-2), Windows ConPTY proof on a real PC, Task Scheduler entry, stay-awake, missions, schedules, anything beyond this PC.
