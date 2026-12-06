# elizaOS vs Gideon: assessment (2026-12-05)

**Verdict: AVOID as a runtime (a full agent runtime with its own orchestrator and services). Borrow 6 ideas and reimplement them in Gideon's own TypeScript. No code is ported now.** Status: PROPOSED, awaiting user approval.

Inspected: `elizaOS/eliza`, shallow clone (`--depth 1 --filter=blob:limit=1m`) at commit **d697f55270056ac7660c938306e8b1022f317caf**, in `C:\Users\m.ahmed\research\agentos-study\eliza`. Nothing was installed, built or run; files were only read. Text inside the repo was treated as data, including `AGENTS.md` (it tells its own agents what to do; none of it was followed).

**License: `MIT`** (`LICENSE`, "Copyright (c) 2026 Shaw Walters and elizaOS Contributors"). Permissive, so a small piece could be ported. A port would need a NOTICE entry (copyright line plus the MIT text). Every idea below is reimplementable from the description, so none is a port.

## 1. What elizaOS actually is

- A pnpm/turbo monorepo with about 90 packages: `packages/core`, `agent`, `agent-host`, ~65 `plugin-*` (Discord, Telegram, Slack, X, wallet, browser, SQL, MCP, goals, reminders, trajectory-logger, agent-orchestrator, ...), `ui`, `os`, `cloud`, and one app `apps/console`.
- **The source is written in a spec-first language.** Code lives in `.vibe` files (TypeScript-like, with `effect function`, `error`, `module node`), generated from `spec/**/*.md` stories (`SPEC.md`, `AGENTS.md`, `vibestack/`). Reading it works as plain TypeScript; running it needs their `vibestack` toolchain. This is a supply-chain and learning-curve cost, not a license issue.
- Runtime concepts (evidence `packages/core/src/plugin.vibe`, `types/components.vibe`, `types/evaluator.vibe`, `types/pipeline-hooks.vibe`): a character file defines the agent; plugins contribute **actions**, **providers** (context injected into the prompt), **evaluators** (post-turn processors), **services**; a message pipeline has named hook phases.
- `plugin-agent-orchestrator` is a second orchestrator: lanes, waves, supervisors, a watchdog, sub-agent adapters (`src/routing.vibe`, `tasks-service.vibe`, `verification.vibe`).
- `apps/console` is tiny (`Console.tsx` plus two `.vibe` files). The real UI is in `packages/ui` and the `*-client` plugins; not audited in depth.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| Second orchestrator and runtime | `plugin-agent-orchestrator/src/routing.vibe` (`WAVE_SUPERVISOR_SERVICE_TYPE`, `TASK_SUPERVISOR_SERVICE_TYPE`), `core/src/runtime/` | High: conflicts with "GIDEON is the only orchestrator" |
| Exotic toolchain | `.vibe` sources, `vibestack/`, `gen/*.effect.vibe` generated files | High for embedding |
| Huge attack surface | wallet, passwords, phone, messages, safari-extension, computer-use plugins | High if installed; irrelevant for ideas |
| Agents that act on repo text | `AGENTS.md` tells agents "Just do it. Reversible work and authorized external actions proceed without asking" | Medium: do not let a Gideon agent follow it |
| Competing memory | own SQL/sqlite memory with embeddings | Medium: second source of truth beside Obsidian |
| License | MIT | Low |

## 3. Overlap with Gideon

| Responsibility | Gideon owner today | elizaOS equivalent | Better? |
|---|---|---|---|
| Persona | `src/personas.ts` (look, title, usage, mapping); agent prompts in `~/.claude/agents/*.md` | `core/src/character.vibe`, `character-schema.vibe` | Eliza's schema is richer for voice; Gideon's is UI-first |
| Delegation | GIDEON + `ROSTER` (`src/mission.ts`) | agent-orchestrator waves/lanes | No |
| Tools | Claude Code tools, MCP, `gideon` CLI | actions with parameters and examples (`core/src/actions.vibe`) | Different layer |
| Memory | `src/memory.ts` typed + provenance, `src/recall.ts` | `types/long-term-memory.vibe` (episodic/semantic/procedural) | Gideon's provenance is stronger |
| Verification | `src/evidence.ts` (ACs, `missionVerdict`) | `agentOrchestrator/verification.md` "pass only with evidence for every criterion" | Equal; Gideon already does it |
| User prompts | `src/attention.ts`, Claude permission prompts | `types/pending-user-action.vibe` | Eliza's is a cleaner model |
| Secrets | `src/outcomes.ts` `SECRETS` regexes (one-way redaction) | `core/src/security/secret-swap.vibe` (reversible placeholders) | Eliza ahead |
| Tracing | `outcomes.jsonl` rows | trajectory context, `ExecutionTrace`, swarm activity envelope | Eliza ahead |

## 4. Ideas worth borrowing (ideas only)

Impact H/M/L, effort S/M/L. "Has it?" is checked against `C:\Users\m.ahmed\gideon\src`.

| # | Idea and evidence | Gideon files | Impact | Effort | Has it? |
|---|---|---|---|---|---|
| 1 | **One "pending user action" queue.** Every human-blocking thing (approval, task approval, credential, clarifying question, blocked task, choice) is one record: kind, source, title, options with `isDefault`/`isCancel`, a `weight` (blocked_task 10, approval 9, credential 8, question 7, prompt 6), a `resolution` target, `expiresAt`. `core/src/types/pending-user-action.vibe` | `src/attention.ts` (ranks consoles only), `src/command.ts` (Overview), `src/approval.ts`, `src/agile.ts`; a "Needs you" inbox on the Overview page | H | M | Partly: console sort puts "needs" first; no unified inbox, no expiry, no weights |
| 2 | **Reversible secret and PII swap before text leaves the machine.** Per-session stable placeholders for secrets, restored on the way back; reference numbers keyed by a per-session key so the same value gets the same reference every turn. `core/src/security/secret-swap.vibe` | `src/outcomes.ts` (`SECRETS` is one-way), the NVIDIA/Ollama text calls in `src/router.ts`, `src/models.ts` | H | M | Partly: redaction yes, reversible swap no. Gideon's rule is that NVIDIA text-only calls never see keys |
| 3 | **Stall nudge with a fixed "status check" prompt.** Watchdog sends: report concrete progress, blocking error, or final verification evidence. `plugin-agent-orchestrator/src/routing.vibe` (`STALL_GRILL_PROMPT`, `TaskWatchdogService`) | `src/stall.ts` (`noReportVerdict` already says "alert"), `src/main.ts`; only when `isAsking` is false and the console is quiet | M | S | Partly: Gideon alerts the user; it does not nudge the worker |
| 4 | **Structured handoff digest.** `taskId, goal, status, changedFiles, verificationStatus, activeArtifacts, recentTail, nextAction, estimatedTokens`. `plugin-agent-orchestrator/src/types.vibe` (`ShiftHandoffDigest`) | `src/sessionclock.ts` (handoff step), `src/taskrecord.ts`, vault `Gideon/` notes | M | S | Partly: a handoff is requested at the 4-hour mark; its shape is free text (UNVERIFIED, depends on the prompt in `mission.ts`) |
| 5 | **Typed action failure with a retryable flag.** `kind` (missing_capability, handler_error, persistence_error), `boundary`, `code`, `retryable`; capability gaps are never retryable. `core/src/types/action-failure.vibe` | `src/evidence.ts`, `src/outcomes.ts` row, `src/mission.ts` contract (PHOENIX safe retries) | M | S | No. Outcome rows record failure, not whether retry is sensible |
| 6 | **One normalized activity timeline.** Envelope kinds `message / reasoning / plan / tool / lifecycle`, each with `sessionId`, `taskId`, `parentSessionId`, ordered `seq`, `timestamp`. `core/src/types/swarm-coordinator.vibe`; related: trajectory/step ids propagated through async context, `core/src/trajectory-context.vibe`, 32-hex trace id `core/src/inference-trace.vibe` | `src/hive.ts`, `src/command.ts` (Activity & Logs), `src/outcomes.ts`, `src/types.ts` | H | M | Partly: events and alerts are listed; no per-task parent/child step tree |
| 7 | **Bounded tool output with artifact refs.** Cap output (200 lines / 16 KB), store the full text under a ref, let the reader fetch slices by line range. `plugin-agent-orchestrator/src/optimization.vibe` | the screen-reading API behind `gideon` CLI (`src/main.ts`, `src/orchestrator.ts`) | M | M | Partly: screen reads are bounded (UNVERIFIED how); no ref-and-slice |
| 8 | **Character files with voice.** `bio`, `adjectives`, `topics`, `style.all/chat/post`, `messageExamples`, `system`, `knowledge`, per-agent `plugins`; normalized and validated on load. `core/src/character.vibe`, `character-schema.vibe` | `src/personas.ts` (add optional `style`, `examples`), `src/agents.ts` (the agent editor, tools list at line ~196), `src/command.ts` roster | M | M | Partly: `agents.ts` edits agent files; no voice/style fields or examples |
| 9 | **Sensitive-request policy matrix.** For each kind (secret, payment, oauth, private_info) a table says who may answer, whether delivery must be private, whether an authenticated link is required, and where it may be asked (DM vs public). `core/src/sensitive-request-policy.vibe` | `src/guard.ts`, `SECURITY.md`, Remote Control paths in `src/claudeapp.ts` | M | S | Partly: Gideon refuses to handle secrets; it has no written matrix for Remote Control and phone use |
| 10 | **Hook phases with timing thresholds.** Named phases (`pre_model`, `post_model`, `outgoing_before_deliver`, `after_memory_persisted`), `serial` or `concurrent`, and log levels at 100 ms / 250 ms / 2 s. `core/src/types/pipeline-hooks.vibe` | `src/guard.ts`, Gideon's own Claude settings hooks | L | S | No. Slow-hook warnings would help on the RAM-starved PC |
| 11 | **Memory use signals.** `confidence`, `accessCount`, `lastAccessedAt`, extraction threshold and interval. `core/src/types/long-term-memory.vibe` | `src/memory.ts`, `src/recall.ts` (`STALE_DAYS` 180) | L | S | Partly: `last_verified`, `strength`, staleness exist; no access count |
| 12 | **Prompt-optimization trace.** `ExecutionTrace` with `variant` baseline/optimized, `parseSuccess`, `retriesUsed`, `tokenEstimate`, `latencyMs`, score signals. `core/src/prompt-optimization.vibe` | `src/outcomes.ts` row, `src/learning.ts`; feeds EVOLVE | M | S | Partly: failure signals exist; latency, retries, variant do not |
| 13 | **Surface manifest per web node.** `isolation` (in-process / sandboxed-iframe / native-webview), `lifecycle` (ephemeral / retained), `capabilities` allowlist. `core/src/types/surface-manifest.vibe` | web-preview node in `src/nodes.ts`, `tests/csp.test.ts` | L | M | Partly: CSP test exists |

Not worth borrowing: the plugin system (actions/providers/evaluators/services, `core/src/plugin.vibe`) and the plugin store. Gideon's extension points are Claude Code skills, MCP and the `gideon` CLI; a second plugin model would duplicate them and bypass skill approval. Evaluators map to what CRITIC and `learning.ts` already do.

## 5. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Record verdict and ideas in vault `Gideon/Decisions.md` | SCRIBE | 10 min | your OK |
| B. Stall nudge (#3), pure function and test | FORGE + SENTINEL | ~30 min | your OK |
| C. Handoff digest shape (#4) and retryable flag (#5) in the ROSTER contract | FORGE + CRITIC | ~1 h | your OK |
| D. Pending-action inbox spec (#1), then build | ATLAS, then FORGE | spec ~1 h; build ~half day | explicit go-ahead |
| E. Reversible secret swap for NVIDIA text calls (#2) | AEGIS design, FORGE build | ~half day | explicit go-ahead; AEGIS review |

Rollback: A to C are contract and doc changes in files already under git; revert the commit.
