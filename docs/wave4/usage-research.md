# Usage research: Claude Code tokens, cost, plan limits (2026-11-07, ORACLE)

Hard rule respected: no credential file read. Status: V = VERIFIED, U = UNVERIFIED.

## 1. Local transcripts
- V: `message.model` (e.g. claude-opus-5-5) and `message.usage`: input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, plus `cache_creation.ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens` (5m vs 1h write split), `service_tier`, `speed`.
- V: existing code: `transcript_tokens` (src-tauri/src/extras.rs:990-1013) sums the four fields per model, dedupes on message.id + requestId. `mission_tokens` (extras.rs:1018) reads one session plus its subagents/ folder. TS side: `TokenRow`, `updateTokens` in src/mission.ts:142,621. There is a per-day type `DayTokens` at extras.rs:1040 (not inspected further).
- Gap: transcript_tokens drops `timestamp`, so it cannot bucket by 5h window or week. Needs a scan of all projects with timestamp bucketing (U: not implemented; subagent files live under <session>/subagents/).
- Gap: it does not split 5m vs 1h cache writes; those price differently.

## 2. Plan limits without credentials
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

## Recommendation
2. Limit percentages and reset times: only via the statusLine tee file (needs user approval to touch settings.json). Show age of the data.
3. Show "not available": plan limit % when there is no fresh statusline file, or on API-key / non-subscriber accounts; exact plan caps (Anthropic publishes no token or message counts); web/desktop chat usage; cost for models missing from the price table; the 5h window start as an exact value (show "estimated from local activity" unless a fresh `resets_at` exists, in which case start = resets_at - 5h).


Provider-specific plan-limit telemetry is intentionally excluded from the product contract. Usage reporting should rely on documented, user-authorized provider data and clearly label estimates or unavailable values.
