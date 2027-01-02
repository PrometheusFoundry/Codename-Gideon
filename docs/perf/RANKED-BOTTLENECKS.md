# Runtime bottlenecks, ranked

Measurements are machine-specific and are not recorded in the repository. Reproduce them with `src-tauri/gideon-core/examples/bench_usage.rs` (release build, median of several runs) and `docs/perf/flame.mjs`.

| # | Bottleneck | Status |
|---|---|---|
| 1 | `claude_usage` read and parsed every transcript on each call. Fixed by skipping files older than the window, typed parsing, a per-file cache keyed by (size, mtime) and `spawn_blocking`. Parity tests compare the result with the old code. | FIXED |
| 2 | `updateBranch` spawned `git status` per project on a timer. Now reads `.git/HEAD` and the branch refs, and runs git only on a change or once a minute. | FIXED |
| 3 | `updatePorts` spawned `netstat` on a timer. Now skipped when the window is hidden or no console runs. | FIXED |
| 4 | Frequent UI timers (`renderControl`, `refreshShell`, status loop) | NOT MEASURED |
| 5 | Bundle size (voice wasm, kokoro chunk) | NOT MEASURED |

Review findings fixed: branch state stayed stale after a commit (the change signature now includes the branch ref files), and polls did not run on return from a hidden window (a `visibilitychange` handler runs both).
