# Wave 4: usage inside Gideon (requirements)

Status: DRAFT for GIDEON review. Requested by the maintainer, 2026-11-07. Nothing is implemented.
Evidence: read src/models.ts, src/budget.ts, src/router.ts, src/mission.ts (updateTokens, totals), src/command.ts (budgetCard, providerCards, models), src-tauri/src/extras.rs (log_line, nvidia_post, mission_tokens), src-tauri/src/freeproxy.rs (log_llm call sites). Not run: no tests, no app run.

## Goal
Show inside Gideon: (a) provider usage across configured routes (limits, tokens, and estimated cost); (b) usage for every model Gideon can route to (configured hosted models; local model server qwen3.5:0.8b; the NVIDIA models in src/models.ts). For each model: is it active, calls, tokens, cost, fallbacks. Shown as a summary on the top bar and a detail page.

## Requirements (each testable)
1. **R1 Top-bar cell.** The top bar shows one usage cell: fresh Claude tokens today against the daily budget, plus the active Claude model. Test: render the top bar with a fixture; the value equals budget.ts `tally` for the same rows.
2. **R2 One row per model.** The detail page has one row per entry in MODELS, plus one row per routed id that is not in MODELS (labelled "unregistered"). Columns: provider, tier(s) routed, active flag, calls, fresh tokens, cached tokens, cost, fallbacks. Test: fixture with 3 providers gives one row each, plus one unregistered row.
3. **R3 Claude tokens per model.** Claude counts come from `mission_tokens` (transcripts), grouped by model family, with input, output, cache_read and cache_write. "Fresh" uses the existing `fresh()` rule. Cached tokens are shown apart and not added to fresh. Test: `totals()` on a fixture equals hand-computed sums.
4. **R4 NVIDIA and local model server counts.** Calls, ok/failed and tokens come from `llm-usage.jsonl` (parseUsageLog). Test: a fixture of 4 rows (2 ok, 1 failed, 1 without usage) gives 3 counted calls, 4 total rows, and the token sum.
5. **R5 Direct local model server calls are logged.** `router.ts` `ollama()` calls `http_post_json` and does not write to `llm-usage.jsonl`. Only freeproxy.rs `log_llm` writes local model server rows, and only in free mode. Requirement: every local call is recorded exactly once. Test: one direct `ollama()` call adds one row. Design choice is open (Q3).
6. **R6 Fallback record.** Each `askTier` / `askChat` fallback is stored with time, wanted model, fallback model and error class. Today `router.ts` only returns a `note` and keeps nothing. Test: a forced transient error creates one record that appears on the page with the right models.
7. **R7 Cost.** Claude cost is an estimate: token counts times a dated price table. The table must be stored in the repo and labelled as an estimate. NVIDIA shows "free endpoint, limits not published". local model server shows "free, local; electricity not measured". Test: the cost function on a fixture gives the expected USD figure; the UI shows the estimate label.
8. **R8 Plan limits (session and weekly).** Show the percentage used and reset time for the provider plan and weekly limits. If the data is not available locally, the UI shows "Not available without credentials" and no number. Test: no number is rendered; the label is present.
9. **R9 Credential boundary.** New code does not open, read or parse `.credentials.json`, `auth.json`, `.env` or any other credential file, and does not call a usage endpoint with a token it reads itself. Test: grep of changed files for `credentials` and `auth.json` finds no reads; code review confirms.
10. **R10 Refresh.** Figures update at least every 10 s while the page or top bar is visible (same cadence as `updateTokens`). Hidden views do not poll. Test: manual check with the app running.
11. **R11 One budget definition.** The daily budget keeps its current meaning (budget.ts `budgetLevel`, `dailyTokens`). The usage page shows the same number as the budget card. Test: existing tests still pass; the two displays match.
12. **R12 No sensitive content.** The page shows model ids, counts and costs only. No prompts, responses, API key, or file contents. Test: the rendered HTML contains no key value and no transcript text.
13. **R13 Read-only except for R5 and R6.** The page does not change routing, budget or settings. Test: diff review.

## Data sources per metric
| Metric | Source | Status |
|---|---|---|
| Fresh and cached tokens, today and per work period | `mission_tokens` (task usage records), Mission `spent` | AVAILABLE locally |
| Claude tokens per model family | `mission_tokens` `by_model` | AVAILABLE locally |
| Claude call count | Count of usage records in transcripts (format not inspected) | NEEDS RESEARCH |
| Claude cost (USD) | Transcripts hold no price; no price table in repo | NEEDS RESEARCH (dated price table) |
| Provider plan and weekly limit % and reset | the provider's documented usage interface; plan data not in repo | NOT AVAILABLE without credentials; check whether the configured provider exposes it without credentials (e.g. a documented status input) |
| Codex plan limits | `extras.rs` ~line 761 reads Codex session logs | Codex only; provider-specific |
| NVIDIA calls, ok/failed, tokens | `llm-usage.jsonl` via `log_line` | AVAILABLE locally |
| NVIDIA own 35/min budget used | Local counter in `nv_blocking` | AVAILABLE locally (counts only Gideon's calls) |
| NVIDIA remaining quota or limits | Not published | NOT AVAILABLE |
| local model server calls and tokens, free mode | `llm-usage.jsonl` via freeproxy `log_llm` | AVAILABLE locally |
| local model server calls, direct (not free mode) | `router.ts` `ollama()` does not log | GAP: needs R5 |
| local model server cost | Local, free | Cost unknown (not measured) |
| Active model per tier | `routeFor(settings, tier)`, `freeReason()` | AVAILABLE locally |
| Fallback events | `router.ts` note only, not stored | GAP: needs R6 |

## Acceptance criteria
- AC1: `npx tsc --noEmit` exits 0 and `npm test` passes. New pure functions (cost, grouping, fallback record) have node tests in `tests/`, in the style of budget.ts.
- AC2: With the app running, the top bar cell and detail page show values that match a hand-computed fixture. Result recorded as VERIFIED only if actually run.
- AC3: R9 grep check passes on every changed file.
- AC4: Every NOT AVAILABLE and GAP item shows its label in the UI. No invented numbers.
- AC5: Reports use the status words from AGENTS.md. Anything not run is NOT RUN.

## Out of scope
- Reading any credential file, or calling Claude's usage endpoint with a locally read token.
- Reconciling against Anthropic invoices or the plan's billing.
- Changing routing rules, budget defaults, or NVIDIA call limits.
- Logging prompts or responses.
- Codex usage (beyond the existing reader).
- Committing or pushing (project rule: commit only when asked).

## Open questions (max 3)
1. **Detail page location:** extend the existing Models page (src/command.ts `models()`), or add a new Usage entry to NAV?
2. **Claude cost:** does the maintainer want an estimated USD figure from a dated price table (needs a source for prices), or tokens only?
3. **Direct local model server logging (R5):** may `ollama()` in src/router.ts write to `llm-usage.jsonl` like the free-mode proxy does? This file is read by scripts/perf.mjs, so the row format must stay the same.
