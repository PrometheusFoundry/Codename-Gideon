# Runtime bottlenecks, ranked (2026-12-25, measured on this machine)

Data set: `~/.claude/projects`, 782 transcripts, 1.6 GB. Benchmark: `src-tauri/gideon-core/examples/bench_usage.rs` (release build, median of 5-7 runs, warm OS cache).
Flame graph: `claude-usage-before.svg` (phase profile with timers; sampled profilers were not used).

| # | Bottleneck | Cost | Status |
|---|---|---|---|
| 1 | `claude_usage` reads and parses all 1.6 GB of transcripts on every call (every 60 s from `updatePills`, and on each Usage page refresh), on an async worker thread | 8,865 ms per call | FIXED, see below |
| 2 | `updateBranch`: `git status -sb` per project every 15 s | 316 ms per project per tick (process spawn) | OPEN |
| 3 | `updatePorts`: `netstat -ano` every 8 s | 249 ms per tick (process spawn) | OPEN |
| 4 | `renderControl` every 2 s, `refreshShell` every 3 s, 700 ms status loop | not measured | NOT RUN |
| 5 | Bundle: 47 MB of ONNX wasm in dist (voice), 2.1 MB kokoro chunk | startup not measured | NOT RUN |

## Fix log for #1 (before and after, same data, rows identical to the old code)

| Step | 1-day window | 14-day window (frozen copy) |
|---|---|---|
| Before (`legacy_scan`) | 8,865 ms | 4,572 ms |
| Fix 1: skip transcripts last written before the window | 887 ms (10.0x) | 4,308 ms (1.1x) |
| Fix 2: typed parse instead of full `serde_json::Value` | 550 ms (13.6x) | 1,404 ms (3.3x) |
| Fix 3: per-file cache by (size, mtime) + metadata from the directory listing, cold | 265 ms | 1,424 ms |
| Fix 3, warm (every call after the first) | 164 ms (45x) | 28 ms (165x) |
| Also: `spawn_blocking` so the scan no longer holds an async worker | not timed | |

Parity: unit tests compare all variants with the old code (duplicates across files, garbage lines, no-id lines, windows, file growth, deletion). A live-directory run showed a mismatch only because this session's own transcript grew between runs; on a frozen copy parity is true.
Not run: a full `cargo build` of `src-tauri` (extras.rs edit compiles only inside the Tauri crate), the app itself.

## Fix log for #2 and #3 (src/main.ts, polling)

Both costs are process spawns (about 250 to 900 ms each on this machine, noisy), so the win is spawns avoided, not a faster spawn.

| Poll | Before | After |
|---|---|---|
| `updateBranch` (git status) | 1 spawn per project every 15 s = 240/h/project, even with the window hidden | `.git/HEAD` read (0.4 ms) on 3 of 4 ticks; git on a HEAD change or every 60 s = 60/h/project; 0 when the window is hidden; `-uno --no-optional-locks` so it no longer fights the user's own git for the index lock |
| `updatePorts` (netstat) | 1 spawn every 8 s = 450/h, always | 0 when the window is hidden or no console runs |

Checks: `tsc --noEmit` clean; 490 JS tests pass. App behaviour NOT RUN (no build or launch). Worktree repos (a `.git` file, not a folder) fall back to git on every tick.

## Review and evaluation before shipping (2026-12-26)

Flame graphs (phase profiles from timers, not a sampling profiler; the BEFORE profile uses a leaner read loop than the old code, so it shows 2.3 s where the old call took 6.5 to 8.9 s):
- claude-usage-before.svg: 1.6 GB, 782 transcripts. Reading lines from disk 54%, JSON parse 22%, opening files 9%.
- claude-usage-after-cold.svg (empty cache, 1-day window): 663 ms, listing 199 ms plus parsing 36 in-window transcripts 445 ms.
- claude-usage-after-warm.svg (every call after the first): 186 ms, directory listing 165 ms (89%). The next 10x would need a different way to find changed files, for example a directory watcher.

Rerun on a frozen 2-day copy (146 MB, parity true for every variant): typed 3.2x, cached cold 155 ms, cached warm 6.2 ms (75x vs the old 467 ms). On the full 1.6 GB live data set: 8,865 ms before, 164 ms warm.

Independent review (static read; one finding fixed each):
1. Ahead/behind stayed stale up to 60 s after a commit, because HEAD does not change. FIXED: the change signature now also reads refs/heads/<branch> and refs/remotes/origin/<branch>.
2. Nothing refreshed on return from a hidden window. FIXED: a visibilitychange handler runs both polls at once.
3. One mutex was held for the whole scan, so a cold scan blocked other callers. FIXED: one lock per folder set; the map lock is brief.
4. Cache keeps entries of files that later age out of the window (a few MB). Left as is.
5. read_text may reject a project folder that was never granted; the code then runs git every tick (slower, never wrong). UNVERIFIED which projects are in scope.
Data correctness: no bug found; parity checked by test and by reading the code against the old algorithm.
