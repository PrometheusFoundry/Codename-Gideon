# Usage research: Claude Code tokens, cost, plan limits (2026-11-07, ORACLE)

Hard rule respected: no credential file read. Status: V = VERIFIED, U = UNVERIFIED.

## 1. Local transcripts
- V: ~/.claude/projects/<proj>/<session>.jsonl assistant lines have top-level keys `timestamp` (ISO UTC), `requestId`, `sessionId`, `message` (read on a real file; only key names and numbers printed).
- V: `message.model` (e.g. claude-opus-5-5) and `message.usage`: input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, plus `cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens` (5m vs 1h write split), `service_tier`, `speed`.
- V: existing code: `transcript_tokens` (src-tauri/src/extras.rs:990-1013) sums the four fields per model, dedupes on message.id + requestId. `mission_tokens` (extras.rs:1018) reads one session plus its subagents/ folder. TS side: `TokenRow`, `updateTokens` in src/mission.ts:142,621. There is a per-day type `DayTokens` at extras.rs:1040 (not inspected further).
- Gap: transcript_tokens drops `timestamp`, so it cannot bucket by 5h window or week. Needs a scan of all projects with timestamp bucketing (U: not implemented; subagent files live under <session>/subagents/).
- Gap: it does not split 5m vs 1h cache writes; those price differently.

## 2. Plan limits without credentials
- V: statusline stdin JSON has `rate_limits.five_hour.used_percentage`, `.resets_at` (epoch s), `rate_limits.seven_day.used_percentage`, `.resets_at`. Present only for claude.ai Pro/Max/Ultra, only after the first API response in a session; each window may be absent. Also `context_window.used_percentage`, `cost`. https://code.claude.com/docs/en/statusline (sections "Available data", "Rate limit usage")
- V: this is the only credential-free source of limit percentages. Gideon cannot call it itself; it must be fed by a statusLine command. Mechanism: a small statusLine script that tees the stdin JSON to a Gideon-owned file (e.g. %APPDATA%\com.paddock.app\statusline.json), then Gideon reads that file. This changes ~/.claude/settings.json statusLine (U: user may already have one; needs user approval, chain not replace). Statusline only refreshes while a Claude Code session is running, so the file can be stale: show its age and drop a window once `resets_at` has passed (Claude Code does the same).
- U: `/usage` output (shows session and weekly bars per a third-party summary) is an interactive TUI, with no verified machine-readable flag. Not recommended.
- U: no local cache file with limit percentages was found or checked. Do not scrape Anthropic's usage endpoints (needs the OAuth token, forbidden).

## 3. Pricing (USD per MTok), official
Source: https://platform.claude.com/docs/en/about-claude/pricing (V, fetched 2026-11-07). Columns: input / 5m write / 1h write / cache read / output.
- Opus 5.5: 4 / 5 / 8 / 0.20 / 20
- Opus 5 and 4.5-4.8: 5 / 6.25 / 10 / 0.50 / 25
- Sonnet 5.5: 2 / 2.50 / 4 / 0.10 / 10
- Sonnet 5: 2 / 2.50 / 4 / 0.20 / 10 (note ^3 on input/output, not read)
- Sonnet 4.6, 4.5: 3 / 3.75 / 6 / 0.30 / 15
- Haiku 5.5 (prompts up to 100k): 0.10 / 0.125 / 0.20 / 0.01 / 0.50 (long-prompt Haiku tier and Haiku 4.x rows not read: U)
- Multipliers: 5m write = 1.25x input, 1h write = 2x input, read = 0.1x input (0.05x on the newest rows). V from table. Footnote 2 on the 5.5 cache-hit price was not read: U.
- ccusage method (U: not fetched, from general knowledge): sums the four token types per model times a per-model price table, usually via LiteLLM. Estimate only; ignores subscription plan and speed/long-context surcharges. Label Gideon's figure "estimated API-equivalent cost", not a bill.
- Prices change: keep the table in one editable file and show "unknown model" for ids not in it, never a guess.

## 4. Window semantics
- V: "The period starts when you send your first message, and your limit resets in full five hours later." Weekly limits "reset at a fixed time each week that is assigned to your account", across all models; some plans have a separate Fable weekly cap. Claude Code shares the same limit as other Claude surfaces. https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work
- V: statusline calls the 5h window "rolling". Third-party blogs disagree on weekly details (U).
- Consequence: a transcript-derived "5h window" is an approximation (start = first message after the previous window expired). Claude.ai web usage also counts against the limit but is invisible in local files.

## Recommendation
1. Tokens and cost (today / local 5h block / week, per model): scan ~/.claude/projects/**/*.jsonl including subagents, bucket by `timestamp`, dedupe by message.id+requestId, price from the table above using the 5m/1h split. Extend `transcript_tokens`; local-only, no credentials.
2. Limit percentages and reset times: only via the statusLine tee file (needs user approval to touch settings.json). Show age of the data.
3. Show "not available": plan limit % when there is no fresh statusline file, or on API-key / non-subscriber accounts; exact plan caps (Anthropic publishes no token or message counts); web/desktop chat usage; cost for models missing from the price table; the 5h window start as an exact value (show "estimated from local activity" unless a fresh `resets_at` exists, in which case start = resets_at - 5h).
