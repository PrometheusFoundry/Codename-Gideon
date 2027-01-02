# Gideon Intelligence Core (GIC): assessment and phase plan

Status: phases 0 and 1 (this file and `src/taskexec.ts`). Shadow only: GIC reads existing logs and recommends. It never routes, retries, edits prompts or starts work. GIDEON stays the only orchestrator.

## What exists (extend, do not rebuild)
| Need | Already in the repo | Gap |
|---|---|---|
| Execution records | `gideon-outcomes.jsonl` (`src/outcomes.ts`, `src/outlog.ts`, Rust outcomes), run log (`src/runlogio.ts`), `llm-usage.jsonl` (`src/budget.ts`, `src/usage.ts`), task records (`src/taskrecord.ts`, `src/taskstate.ts`) | No joined per-task record; fixed by `src/taskexec.ts` |
| Agent quality | `src/agentstats.ts` (`qualityStats`, `qualityTrend`), `src/scoreboard.ts` | No per task-category breakdown, no retries or QA-fail split |
| Model advice | `src/modelpolicy.ts`, `src/router.ts`, `routeHints` in `src/agentstats.ts`, `src/modelavail.ts` | Advice is not scored against one objective |
| Risk validation | `src/independence.ts`, `src/complexity.ts`, `src/assurance.ts`, `src/approval.ts` | Fine as is |
| Recovery | `src/phoenix.ts`, `src/checkpoint.ts`, `src/floorcheckpoint.ts`, `src/sessionclock.ts` | GIC state must join these later |
| Learning | `src/learning.ts` (memory rules, approve/reject) | Covers memory rules only |
| Health | `src/liveness.ts`, `src/stall.ts`, `src/settingscheck.ts` | No single health event log |

Missing entirely: experiments and baselines, a configurable objective function, simulation, predictive knowledge, config versioning with rollback, an INTELLIGENCE page.

## Rules
1. One orchestrator. GIC writes recommendations only.
2. Pure TypeScript modules like `agentstats.ts`; no new database. New stores, when needed, are append-only files under the repo's `.paddock/`.
3. Levels: automatic (routing, retries, context choice), proposed (prompts, skills, workflows, agents), restricted (credentials, permissions, security, deleting knowledge, governance). GIC cannot change its own level table.
4. Quality and reliability always outweigh speed and cost.
5. Every feature sits behind a setting, off until its checkpoint is reviewed.
6. Unknown stays unknown. A number with too few tasks says "not enough data" (`MIN_TASKS` in `agentstats.ts`).

## Phases
0. This assessment. 1. `TaskExecution` join record (this PR). 2. Agent Performance Intelligence: per-category scores, retries, QA fail rate. 3. Model Intelligence: model by category quality, latency, cost. Then pause for a week of real data. Later, only after review: objective function and proposals, config versions and experiments (shadow first), adaptive workflows and simulation, health events, predictive knowledge, INTELLIGENCE page.

## Known limits of phase 1
- The outcomes log holds no task text. Category comes from the mission summary (`note`, up to 500 characters) through `classifyTask`, and is marked `source: "summary"`. A later small change can log the category when a mission starts.
- `approvals` counts `approval` rows that share the mission id. It is a proxy for human touches, not a full count.
- Only the current log is read; rotated archives are not (same limit as `readOutcomes`).
