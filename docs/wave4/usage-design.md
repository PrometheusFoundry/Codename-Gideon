# Wave 4: usage design (ATLAS, 2026-11-07)

Status: PROPOSED. Nothing implemented or run. Read: requirements, research, extras.rs (log_line, transcript_tokens, jsonl_files, claude_usage), budget.ts, models.ts, router.ts ollama(), scope.rs is_denied, command.ts NAV/topbar. The decisions from GIDEON are taken as given.

## Shape (smallest)
One Rust command reads transcripts. One pure TS module does all the maths. One tiny Rust command returns llm-usage.jsonl text. The UI is read-only. No new dependency, no new store.

## Rust (src-tauri/src/extras.rs, registered in lib.rs)
- usage_scan(since_ms: u64, config_dir: String) -> Vec<ClaudeRow>; ClaudeRow {at: u64 ms, model, input, output, cache_read, cache_write_5m, cache_write_1h: u64}.
- Read task and worker usage records from the application's configured project-data directory; include nested worker records where available.
- Per line (prefilter contains "usage" as today): read top-level timestamp (ISO) to ms; FORGE checks whether chrono/time is already in Cargo.toml, else a small RFC3339 parser. Skip at < since_ms. Dedupe key message.id:requestId in ONE HashSet across all files (a resumed session can repeat a message in two files). 5m/1h from usage.cache_creation.ephemeral_5m_input_tokens and ephemeral_1h_input_tokens; if that object is absent, all cache_creation_input_tokens go to 5m.
- Performance (VECTOR measures a baseline first): (1) skip files whose mtime < since_ms; (2) cap 200000 rows and 2 GB read, newest first so the cap drops the oldest; (3) per-file cache keyed (path, size, mtime) in a static Mutex<HashMap>; an unchanged file costs one stat; dedupe still runs on the merged rows; the cache holds numbers only, no text; (4) run in spawn_blocking; (5) the page asks for 8 days at most (7d window plus day edges).
- usage_llm_log() -> String: last 2 MB of the usage_log(app) file. No path argument. Existing parseUsageLog parses it.
- usage_log_write(model, ok, ms, prompt_tokens, completion_tokens): thin wrapper over log_llm for provider "ollama" (see below).
- Leave claude_usage and mission_tokens alone (budget and Mission use them). Overlap is accepted; merge later.
- Limits file: read with the existing read_text on ~/.paddock/claude-limits.json (same pattern as gideon-work.json). No new Rust.

## local model server logging (src/router.ts, FORGE)
In ollama(), record t0; after the call, invoke usage_log_write with prompt_eval_count and eval_count from the local model server response; in the failure path write ok=false with 0 tokens. Free-mode rows come from freeproxy.rs log_llm, a different path from router.ollama (FORGE greps to confirm no double count). Row format unchanged (scripts/perf.mjs reads it). The command never receives prompt or reply text.

## src/usage.ts (pure; imports only types from budget.ts and models.ts)
    export type ClaudeRow = { at: number; model: string; input: number; output: number; cacheRead: number; cacheWrite5m: number; cacheWrite1h: number };
    export type Price = { input: number; write5m: number; write1h: number; read: number; output: number }; // USD per MTok
    export type Totals = { calls: number; fresh: number; cached: number; costUsd: number; unpriced: number };
    export const COST_LABEL = "estimate (API-equivalent, not a bill)";
    export function claudeRows(raw: unknown[]): ClaudeRow[];  // snake_case from Rust, drops garbage
    export function priceFor(model: string, table?: Record<string, Price>): Price | undefined;  // longest prefix; undefined = unknown
    export function costOf(r: ClaudeRow, table?: Record<string, Price>): number | undefined;  // never a guess
    export function totals(rows: ClaudeRow[], llm: UsageRow[], sinceMs: number, untilMs?: number): Record<string, Totals>;  // key = model id
    export function byDay(rows: ClaudeRow[], llm: UsageRow[], nowMs: number, days: number): { day: string; total: Totals }[];  // local days
    export function window5h(rows: ClaudeRow[], nowMs: number): { startMs: number; endMs: number; live: boolean; total: Totals } | undefined;  // estimate
    export function window7d(rows: ClaudeRow[], nowMs: number): Totals;  // rolling [now-7d, now]
    export type LimitsView = { state: "none" } | { state: "ok"; ageMs: number; fiveHour?: { pct: number; resetsAt: number }; sevenDay?: { pct: number; resetsAt: number } };
    export function limitsView(raw: string, nowMs: number): LimitsView;
- fresh = input + output (reuse the existing fresh() rule, do not redefine); cached = cacheRead + cacheWrite5m + cacheWrite1h, shown apart.
- llm rows (parseUsageLog output): provider nvidia/ollama, cost 0, calls = rows with ok, tokens added to fresh. Claude cost comes only from Claude rows; an unpriced model adds to unpriced, not to cost.
- window5h: sort by time; start = first row after the last gap of 5 h or more; live while now < start + 5 h. The UI prefers resetsAt - 5 h when limits are fresh. Always labelled estimate.
- limitsView: JSON.parse in try; reads rate_limits.five_hour and seven_day (used_percentage, resets_at epoch seconds); drops a window whose resetsAt has passed; the wrapper writes written_at (ms) so age is known; no file or no written_at gives state none. UI text for none: "Not connected: needs the statusLine wrapper (needs your approval)".
- Prices: PRICES and PRICES_DATE in src/models.ts, rows from usage-research.md section 3, source URL in a comment. Unlisted ids (including long-prompt Haiku, not read) show "unknown".
- Fallbacks (R6): the router stores nothing today. Not in v1: the column shows "Not recorded". Later, append a fallback row through the same write command. Rejected for now: building it, since GIDEON said "if available".

## File split (no shared file)
- FORGE: src-tauri/src/extras.rs, src-tauri/src/lib.rs (handler list), src/usage.ts (new), src/models.ts (append PRICES), src/router.ts (ollama logging), tests/usage.test.ts (new).
- INTEGRATOR: src/command.ts (Page union, NAV entry, usage() panel, top-bar pill, Overview home card, 10 s refresh on the updateTokens cadence, no polling when hidden), src/styles.css, src/main.ts (wiring only: invoke usage_scan, usage_llm_log, read_text for limits; pass rows in).
- Contract: the usage.ts exports and the two command names. INTEGRATOR starts from the signatures with a fixture; neither edits budget.ts (R11: the pill uses tally unchanged).
- Order: usage.ts and tests, then Rust, then router.ts.

## Tests for SENTINEL
1. Dedupe: same message.id+requestId in two files counts once; lines with no ids are not deduped.
2. 5m and 1h writes priced separately; missing cache_creation object falls to 5m.
3. costOf: Opus 5.5 with 1M in and 1M out = 24 USD; unknown model returns undefined, unpriced increments, cost unchanged.
4. byDay at 23:59 and 00:01 local; window5h gap rule, live vs expired; window7d boundary.
5. llm merge: nvidia and ollama cost 0; failed rows not counted as calls; 4-row fixture gives 3 calls (R4).
6. limitsView: no file = none; expired window dropped; age computed; garbage JSON = none; no number rendered without the file (R8).
7. cargo test: temp dir with a subagents/ folder, mtime filter, cache hit equals cold scan, garbage lines skipped, timestamp parse.
8. ollama(): one call = one row (mock invoke), failure = one ok:false row, no prompt text in the row.
9. R12 rendered HTML has no key or transcript text. R9 grep for credentials and auth.json in changed files. Then npx tsc --noEmit, npm test, npm run check.

## Security notes for AEGIS
- usage_scan reads only <config>/projects/**/*.jsonl and returns numbers and model ids; message text is parsed and dropped. Fix the subfolder to projects, reject a config_dir that is missing or fails scope::is_denied. scope.rs is not edited, so credential files stay denied.
- usage_llm_log takes no path. usage_log_write takes a model id (cap 100 chars) and two numbers, no free text.
- Limits file: fixed path under ~/.paddock, not a denied location. Untrusted input: parse numbers only, clamp pct to 0-100, escape all rendered text. The wrapper must write only rate_limits and written_at, not the full statusline JSON (it can hold paths and cost). Installing it edits ~/.claude/settings.json: needs the user approval, and it must chain any existing statusLine.
- Risks: scan cost on large histories (VECTOR); the 5h window is an estimate and web chat use is invisible, so the UI says so; Claude Code may change the transcript schema, so unknown fields give zero rows, not a crash.
