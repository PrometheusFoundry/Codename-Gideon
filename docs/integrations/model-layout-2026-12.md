# Model layout per agent (2026-12-12)

Goal: cut Claude token spend without losing quality. In this branch: the contract line in `src/mission.ts` that keeps Explore, tester and docs on haiku, and Sonnet 5.5 as the default GIDEON orchestrator (the maintainer's decision 2026-12-13). Other rows are PROPOSED.

## Orchestrator bench (2026-12-13)

Same 8 tasks, `scripts/bench/run.mjs`, one run each side. Opus 5.5: $2.741, 2.38M tokens, 5 of 8 passed. Sonnet 5.5: $1.740, 2.69M tokens, 5 of 8 passed. Opus won the architectural refactor (5/5; Sonnet 2/5 in all four Sonnet runs). Opus hit the $0.50 task budget on handoff and resume, so that task went unscored; Sonnet passed it. Every other task scored the same, with Opus costing 1.2 to 3 times as much. Decision: Sonnet 5.5 default, Opus 5.5 picked per mission for refactors and architecture.

## Evidence

- Usage: 14 days of Claude Code transcripts on the local machine, 4,481 calls (read-only scan by the four-stacks thread, 2026-12-12). Cache writes were not reported, so the USD figures below cover cache reads and output only.
- Prices: platform.claude.com/docs/en/about-claude/pricing, read 2026-12-12. Same as `PRICES` in `src/models.ts`.
- Benchmark: `docs/integrations/BENCHMARK_RESULTS.md` (branch claude/project-thread-j3k6gv). Eight tasks with GIDEON on Sonnet cost $1.36 and scored full marks on 6 of 8.

| Line | Cache reads | Output | Approx. USD (reads + output) |
|---|---|---|---|
| Main session, Opus 5.5 | 353M | 1.5M (Opus total) | 71 + 30 = 101 |
| Main session, Opus 4.8 | 108M | (in Opus total) | 54 |
| FORGE, Sonnet 5.5 | 201M | 1.3M | 20 + 13 = 33 |
| Other Sonnet sub-agents (SENTINEL 16M reads) | ~16M+ | 0.6M | ~8 |
| All Haiku sub-agents | 18M | 0.29M | ~1 |

The main session is about 80% of spend. Sub-agent model choice is about 20%. The average main-session call carries 199k tokens of context, and FORGE 186k: long contexts re-read on every call cost more than any per-agent swap.

## Why SENTINEL and ORACLE ran on Sonnet

The Claude Code docs (code.claude.com/docs/en/sub-agents, read 2026-12-12) resolve a sub-agent's model in this order: the model passed on the Agent call, then the agent file's `model`, then `CLAUDE_CODE_SUBAGENT_MODEL`, then the main model. The variable only wins over the agent file when `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` is set. The global rules say "pass `model` on every Agent call", so the most likely cause is the main session passing `sonnet` for those calls. INFERRED: not checked against the transcripts' Agent call inputs. Check: count Agent tool_use inputs with `subagent_type` oracle or sentinel by their `model` field.

## Per-agent table

| Agent (mission name) | Now | Recommended | Effect | Risk |
|---|---|---|---|---|
| GIDEON, missions | Opus 5.5 | Sonnet 5.5 by default; Opus 5.5 picked per mission for risky or large work | Orchestrator cost about -50% (reads $0.20 to $0.10, output $20 to $10) | Medium. Reverses the 2026-12-05 decision. No Opus-vs-Sonnet benchmark yet |
| Main session, interactive | opusplan (since 2026-12-11) | Keep. Find what still runs Opus 4.8 and move it to 5.5 | Opus 4.8 line about -60% (reads $0.50 to $0.20): ~$32 per 14 days | None for quality. Source of 4.8 calls unknown (not in Gideon's code) |
| ATLAS (architect) | sonnet, high | Keep | - | - |
| FORGE (coder) | sonnet | Keep sonnet; tighten briefs (exact files, maxTurns 40 to 25) | Context-driven: each 50k less average context is about -25% of FORGE reads | Low |
| SHERLOCK (debugger) | sonnet | Keep | - | - |
| AEGIS (security) | sonnet | Keep | - | Security quality matters more than the cents |
| CRITIC (reviewer) | sonnet | Keep | - | - |
| INTEGRATOR, VECTOR, PHOENIX, EVOLVE | sonnet | Keep (rarely run) | Negligible | - |
| ORACLE (Explore) | haiku, ran sonnet 87% | haiku, enforced | Small (cents to a few dollars) | Low |
| SENTINEL (tester) | haiku, ran sonnet 76% | haiku, enforced | ~$1 per 14 days | Low |
| SCRIBE (docs), SAFO, DISPATCH, TRANSCRIBER, RELEASE | haiku | Keep | - | - |
| Text-only jobs | NVIDIA / Qwen | Keep (free) | - | - |

Haiku 5.5 is priced by prompt length: above 100k tokens it costs 5x more ($0.05 reads, $2.50 output). Moving a 186k-context agent like FORGE to Haiku saves only 2x on reads and is not worth the quality risk.

## Biggest lever: context size, not model

1. Start a fresh main session per task instead of one long session. A 199k average falling to 100k halves the largest line.
2. Keep `lean` (no MCP) on for missions; it already strips tool schemas.
3. Keep agent briefs off (benchmark: +17 to +29% tokens, no gain).
