---
title: GAIL and Reliability Upgrade - audit and proposal
date: 2026-12-15
status: PROPOSED (AWAITING USER APPROVAL)
scope: research, audit and proposal only. No production code changed.
---

# GAIL and Reliability Upgrade: audit and proposal

Two ChatGPT write-ups were merged here because they overlap: "Intelligence & Reliability Upgrade" (four pillars) and "GAIL" (four loops). Both say: audit first, reuse, ask for approval. This note does that.

## 1. Summary

- Most of both write-ups **already exists** in Gideon: task states, dependency gate, retries, failover, budgets, 4 h session clock, stale flags, evidence verdicts, human-path gate, a Rust memory core with trust and versioning, an EVOLVE learning pass.
- Six capabilities are **missing in code**: task checkpoints and resume, parent-child tasks with a depth limit, file ownership claims, idempotency keys, per-agent and per-model success analytics, and an enforced "implemented vs verified" split.
- GAIL is **not a new engine**. It is a name for four loops that already run in pieces. Build the missing parts into `taskrecord.ts`, `taskstate.ts`, `pipeline.ts`. Do not add a framework.
- First build: **task checkpoints and resume** (Phase 1). It is the base for the Ralph loop, PHOENIX recovery and the 4 h handoff.

Audit basis: read-only sweep of the local checkout (`main`, 41 commits behind `origin/main`) plus spot checks on `origin/main`. Line numbers come from the local checkout. Status words: VERIFIED = file read; INFERRED = from structure.

## 2. Roster reality check

ChatGPT used 17 names. The real roster is in `CLAUDE.md` (16 named agents plus GIDEON) and `ROSTER` in `src/mission.ts:27-78` (10 in-app sub-agents).

| ChatGPT name | Real status |
|---|---|
| MNEMOS | Not an agent. Folded into SCRIBE (`AGENTS.md:81`, `src/personas.ts:44`). Its job runs in the Rust memory core (`gideon-core/src/memory.rs`). |
| SAFO | Agent exists on haiku. The Python version was dropped (`HANDOFF.md:222`). Task state lives in `src/taskrecord.ts`, `src/taskio.ts`, `~/.paddock/gideon-work.json`. |
| PHOENIX | Doc only (`docs/master-orchestration-v2.md:39`). No code. |
| SCOUT, KEEPER | Folded into ORACLE and RELEASE. |
| ATLAS model | `master-orchestration-v2.md:32` says opus. `CLAUDE.md` and `ROSTER` say sonnet. Treat `CLAUDE.md` as current. Fix the doc later. |

Rule used below: map each capability to a real agent. Add no agent.

## 3. Audit per pillar

### Pillar 1 - Coordination

| Need | State | Evidence |
|---|---|---|
| Unique task ids, registry | EXISTS | `taskrecord.ts:11`, `agile.ts:52`, `gideon-work.json` |
| Status model | EXISTS | `taskstate.ts:3` (17 states), `:9-25` transitions, `:26` canTransition |
| Dependencies, cycles | EXISTS | `taskstate.ts:53` findCycle, `:92` depGate |
| Parent-child tasks | MISSING | no parent field in TaskRecord |
| Delegation depth limit 3 | MISSING | INFERRED safe today: no ROSTER entry has the `Agent` tool (`mission.ts:28-73`) |
| Parallel limit | EXISTS (team mode) | `types.ts:50` maxWorkers, default 4 |
| Message protocol | PARTIAL | text contract and brief fields (`mission.ts:88-149`). Not a typed message. |
| File locks, conflict detection | MISSING | prompt rule only (`mission.ts:130`). Worktree isolation helps (`pipeline.ts:125`, `orchestrator.ts:693`). |
| Stale flags, board audit | EXISTS | `agile.ts:59` (6 h), `liveness.ts:53`, `evidence.ts:115`, `npm run board:audit` on origin/main |

### Pillar 2 - Memory

| Need | State | Evidence |
|---|---|---|
| Trust, verified, stale flags | EXISTS | `memory.ts:5`, `memory.rs:192`, `:439` decide() |
| Dedupe and contradiction | EXISTS | `memory.rs:439` supersede or conflict, `learning.rs:182` |
| Versioning, hash chain | EXISTS | `memory.rs:106` verify_chain, `:484` supersedes |
| Retrieval pack | EXISTS | `memoryio.ts:20` memoryPackFor, `memorycli.ts:9` search |
| Scoring | PARTIAL | `memory.rs:397` strength(), `learning.rs:262` use counts. `recall.rs` not read (UNVERIFIED). |
| Obsidian read and write | EXISTS | `memoryio.ts`, `learningio.rs:13-14` |
| Five memory types | MISSING | no `kind` field. Existing statuses cover trust, not type. |
| Task note before execution | PARTIAL | `Templates/Task note.md` exists. Not enforced. |
| Authoritative memory never silently overwritten | EXISTS | proposed -> verified flow in `decide()`. EVOLVE writes proposals. |

### Pillar 3 - Reliable execution

| Need | State | Evidence |
|---|---|---|
| 4 h cap and handoff | EXISTS | `sessionclock.ts:3` (handoff 3.25 h, stop 3.75 h), `mission.ts:521-547` writes HANDOFF.md |
| Bounded retries | EXISTS | `types.ts:51`, `orchestrator.ts:494-508`; review rounds capped at 2 (`pipeline.ts:17`) |
| Failover | EXISTS | `router.ts:202`, `mission.ts:442` |
| Token budgets | EXISTS | `types.ts:52-53`, `budget.ts:37` |
| Timeouts, liveness, loop detector | EXISTS | `liveness.ts:4`, `stall.ts:16-26` |
| Task checkpoints and resume | MISSING | only console resume (`codeparse.ts:22`) |
| Idempotency | MISSING | no matches |
| PHOENIX recovery | DOC ONLY | no code |

### Pillar 4 - Verification

| Need | State | Evidence |
|---|---|---|
| Evidence rows per AC | EXISTS | `evidence.ts:48-64` |
| Verdict levels | EXISTS | `evidence.ts:4`, `:39`, `:87`; label "done (unverified)" at `:124` |
| Verdict parsing, persona wiring | EXISTS | `pipeline.ts:251-256`, `outcomes.ts:6` |
| Human-required paths gate | EXISTS | `approval.ts:14-50` |
| Ship gate | RULE ONLY | `npm run gate`, `CLAUDE.md` rules |
| implemented / verified / completed as separate states | PARTIAL | `verifying` and `completed` exist, but `running -> completed` is a legal move (`taskstate.ts` `running` row). A task can skip `verifying`. |

### Loops

| Loop | State |
|---|---|
| Evaluator-optimizer | EXISTS in part: pipeline review rounds, capped at 2, verdict lines. Feedback is free text. |
| ReAct | Native to Claude Code sub-agents. Nothing to build. |
| Ralph (fresh-context outer loop) | MISSING. Needs checkpoints and a plan file. |
| Recursive delegation | MISSING (see depth limit) |
| Memory and evolution | EXISTS: EVOLVE every 5th mission (`mission.ts:738`, `learning.rs:202`), outcomes log (`outcomes.ts`, `outlog.ts`) |
| Per-agent and per-model success analytics | MISSING (only a review pass-rate chip, `command.ts:684`) |

## 4. Loop comparison

| Loop | Fit | Tokens | Latency | Needs | Verdict |
|---|---|---|---|---|---|
| ReAct | Every agent | Low | Low | Nothing | Keep as is |
| Evaluator-optimizer | FORGE -> SENTINEL/CRITIC | Medium (2 round cap) | Medium | Structured feedback | Extend |
| Plan-execute-verify-repair | Mission pipeline | Medium | Medium | Already the pipeline | Name it, keep |
| Persistent state machine | Task lifecycle | Low | Low | `taskstate.ts` exists | Harden |
| Ralph (fresh context) | Long coding tasks across the 4 h cap | High if unbounded | High | Checkpoints, plan file, stop rule | Build second |
| Recursive agent | Big decomposition | High | High | Parent ids, depth cap | Build after checkpoints, depth 3 hard cap |
| Memory feedback | Learning | Low | Off the critical path | Exists | Add analytics |

Rule: one engine. These are strategies inside the existing mission and pipeline code.

## 5. Target design

```
Loop A Intelligence : GIDEON + SCRIBE(memory pack)   -> TRANSCRIBER -> ATLAS plan -> GIDEON approves
Loop B Execution    : DISPATCH + SAFO(taskrecord) + specialists, bounded by depth, workers, budget, clock
Loop C Verification : SENTINEL + CRITIC + AEGIS -> evidence rows -> verdict
Loop D Evolution    : outcomes log -> EVOLVE proposals -> user approves -> SCRIBE writes vault
```

Principle (from the write-up, adopted): never confuse activity with progress. Every loop turn answers six questions: goal, done so far, evidence, blocker, next step, what to remember. Store the answers in the checkpoint.

Agent mapping (no new agents):

| Capability | Owner |
|---|---|
| Routing, depth and worker limits | DISPATCH |
| Task record, checkpoints, claims | SAFO (code in `taskrecord.ts`) |
| Memory pack, kinds, vault notes | SCRIBE |
| Resume and rollback | PHOENIX (give it code) |
| Tests and evidence | SENTINEL |
| Challenge | CRITIC |
| Security and path gates | AEGIS |
| Release readiness | RELEASE |
| Analytics proposals | EVOLVE |
| Final accept | GIDEON |

## 6. State machine

Keep the 17 existing states. Add no state. Change rules:

```
received -> analyzing -> planning -> awaiting_approval -> queued -> delegating -> running
running -> review -> verifying -> completed        (default path)
running -> completed                               (allowed ONLY if risk=low and evidence verdict=verified)
verifying -> running      (correction, counted as retry; same failure fingerprint twice => blocked, escalate to GIDEON)
any non-terminal -> paused  (session clock, budget) -> resume from last checkpoint
failed / cancelled / completed = terminal
```

Mapping of the write-up's three states:

| Write-up | In Gideon |
|---|---|
| IMPLEMENTATION_COMPLETE | event `implemented` on the checkpoint, state `review` |
| VERIFIED | evidence verdict `verified`, state `verifying` passed |
| COMPLETED | state `completed`, only after the verified verdict is recorded |

New record fields (additive, optional, so old records still load): `parentId`, `depth`, `checkpoints[]`, `idempotencyKey`, `claims[]`, `failureFingerprint`.

Checkpoint = `{ n, state, filesTouched, gitRef, testsRun, openIssues, nextAction, tokensLeft, ts }`. Stored with the task record. The vault gets the human-readable handoff; GitHub gets the code. The task record is the single source of live state. The vault and GitHub never hold live state.

## 7. Memory integration

- Add `kind` to memory entries: `episodic | semantic | procedural | working | strategic`. Default `semantic`. Additive field.
- Working memory is per task, lives in the checkpoint, and is never promoted without the existing proposed -> verified flow.
- Task note: create from `Templates/Task note.md` at task creation. A gate warns, not blocks, in phase 1.
- Scoring: reuse `strength()`. Add source authority only if retrieval tests show a need.
- EVOLVE writes proposals to `Gideon/Proposals` (path expected by `learningio.rs`, folder not yet created). Create it in the phase that first uses it.

## 8. Recovery and verification strategy

| Failure | Route |
|---|---|
| Model timeout | retry once, same model |
| Model unavailable | existing failover |
| Test failure | SHERLOCK, then FORGE |
| Integration conflict | INTEGRATOR |
| Security failure | AEGIS |
| Corrupt task state | PHOENIX: restore last checkpoint, verify git ref |
| Budget or clock limit | checkpoint, pause, resume next session |
| Same failure twice | stop. Escalate to GIDEON. Never retry the same fingerprint. |

Risk tiers set verification depth: low = SENTINEL; medium = + CRITIC; high or human-path hit = + AEGIS + user approval (existing `approval.ts`).

## 9. External repositories (verified 2026-12-15)

The ChatGPT links were partly wrong. Another thread covers the wider orchestrator survey. This note covers only these four.

| Claimed | Reality | License | Verdict |
|---|---|---|---|
| aisync-ai/aisync | 404. Closest: MaxonT/aisync, 53 stars, pushed 2026-12-12 | MIT | Reference only. Young. Overlaps SAFO claims. |
| coleam00/Archon | Exists, 24k stars, active | MIT | Reference only. Second orchestrator. Bun runtime. |
| backnotprop/plannotator | Exists, 17k stars, active | Apache-2.0 | Candidate for plan review. Its installer writes agent hooks. Needs your approval and a hook review first. |
| andyrewlee/fractal | 404. Closest: plasma-ai/fractal, 805 stars. Link to that user unproven | Apache-2.0 | Skip. |

Loop sources: Ralph (aipatternbook.com) and Anthropic "Building effective agents" were read through summaries only (PARTIALLY VERIFIED). LangGraph is MIT (46k stars) and has checkpointing. Copy the idea. Do not add the dependency; Gideon is TypeScript and Rust.

## 10. Roadmap

| Phase | Build | Size | Risk | Rollback |
|---|---|---|---|---|
| 0 | Completion gate: block `running -> completed` unless low risk + verified. Fix ATLAS model in `master-orchestration-v2.md`. | S | Low. May block old flows. | Revert one table row. |
| 1 | Checkpoints and resume: checkpoint array, write at state changes and at the 3.25 h handoff, `gideon resume <task>`. Gives PHOENIX its code. | M | Medium. New persisted fields. | Fields optional. Ignore them. Remove command. |
| 2 | Parent-child tasks, depth cap 3, delegation only through DISPATCH. | M | Medium | Cap set to 0 = off. |
| 3 | File claims: path claims per task with expiry; warn first, block later. | M | Medium. False conflicts. | Flag off. Worktree isolation stays. |
| 4 | Evaluator-optimizer upgrade: structured feedback, failure fingerprint, never retry same fingerprint. | S-M | Low | Back to free-text feedback. |
| 5 | Ralph runner: outer loop, fresh context, plan file, stop rules (budget, clock, 3 stalls). Opt-in per task. | L | High if unbounded | Opt-in. Stop switch. Existing stall detector. |
| 6 | Analytics: success rate per agent and model from `outcomes`; EVOLVE proposals. Memory `kind` field. | M | Low | Read-only views. |
| 7 | Idempotency keys for side-effect steps (file create, PR open, install). | M | Low | Keys optional. |

Tests per phase: node tests beside existing ones (`tests/taskstate.test.ts` style), Rust parity fixtures where the core is touched, `npm run gate` before any push. Each phase gets independent verification (SENTINEL, then CRITIC; AEGIS for phases 2, 3, 5).

## 11. Recommendation

Build **Phase 0 plus Phase 1** first. Phase 0 closes the one place where "done" can skip verification, in a few lines. Phase 1 fixes the biggest gap: an interrupted session restarts from nothing. Ralph, recursion and PHOENIX all need it.

Not recommended now: new agents, LangGraph, Archon, aisync, a second registry.

## 12. Open items

- `recall.rs` scoring, and whether `memory.yaml` exists on disk, were not verified.
- The local checkout is 41 commits behind `origin/main`. Re-run line references before building.
- Nothing was built, installed or merged.
