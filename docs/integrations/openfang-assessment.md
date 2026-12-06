# OpenFang vs Gideon: assessment (2026-12-05)

**Verdict: AVOID as a runtime or second orchestrator. Borrow ideas only; one small Apache-2.0/MIT pattern could be ported later with a NOTICE entry.** Status: PROPOSED, awaiting user approval.

Inspected: `RightNow-AI/openfang` at commit **acf2587e46be174c10200489c9a2d23a39a98aeb** (shallow clone, README says v0.6.9 / "pre-1.0, pin a commit"). License: **dual `Apache-2.0 OR MIT`** (`Cargo.toml` line 23; files `LICENSE-APACHE`, `LICENSE-MIT`). Files were only read; nothing was installed, built or run. Clone: `C:\Users\m.ahmed\research\agentos-study\openfang`. Text in the repo was treated as data. Claims below are from source reading by ORACLE and are unverified by execution.

## 1. What OpenFang actually is

- A Rust workspace (14 crates, about 160k lines in `crates/*/src`; README claims 137K LOC, 1,767+ tests, which I did not verify). It ships as one daemon with an HTTP API, a WebSocket chat and a web dashboard (`crates/openfang-api/static`), plus a Tauri desktop shell (`crates/openfang-desktop`).
- It is an "agent OS": a long-running **kernel** (`crates/openfang-kernel/src/kernel.rs`, 9.4k lines) that owns agents defined by TOML manifests (`agents/*/agent.toml`, 30 templates incl. an `orchestrator`), runs each agent loop (`crates/openfang-runtime/src/agent_loop.rs`), and routes tools (`tool_runner.rs`).
- Autonomous "Hands" (`crates/openfang-hands/bundled/*/HAND.toml`: researcher, browser, lead, trader, twitter and others) run on schedules and report to a dashboard. This is a different product from Gideon: OpenFang is a 24/7 daemon of chat-style agents with 40+ chat channel adapters (`crates/openfang-channels`), not a canvas of real CLI terminals.
- Its `orchestrator` agent is just a system prompt that calls `agent_send` / `agent_spawn` (`agents/orchestrator/agent.toml`). Adopting it would add a second orchestrator.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| Second orchestrator and second agent runtime | kernel owns agent lifecycle, spawn, kill, messaging (`kernel.rs`, `registry.rs`) | High: conflicts with "Gideon must not gain a second orchestrator" |
| Wrong shape for Gideon | agents are LLM-API loops, not Claude Code CLI consoles in PTYs; Gideon's value is real terminals and the user's own logins | High |
| Pre-1.0, fast-moving | README warns of breaking changes; 9k-line `kernel.rs`, 13k-line `routes.rs` | Medium |
| Large network surface | channel adapters, A2A (`runtime/src/a2a.rs`), peer wire (`openfang-wire`), skill marketplace `clawhub.rs`, OAuth (`copilot_oauth.rs`) | Medium: would break Gideon's "code leaves only via chosen providers" promise |
| Install pattern | README installs with `curl ... \| sh` / `irm ... \| iex` | Medium: not used, never run it |
| Second memory and usage stores | SQLite substrate (`crates/openfang-memory/src/substrate.rs`) vs Obsidian plus `gideon-outcomes.jsonl` | Medium: two sources of truth |

## 3. Overlap with Gideon

| Area | Gideon today | OpenFang | Better? |
|---|---|---|---|
| Orchestration | GIDEON on the Mission node, `src/mission.ts` ROSTER, `src/orchestrator.ts` | prompt-based `orchestrator` agent plus kernel | No |
| Model routing | `src/router.ts` tiers, free-only fallback, error-kind buckets | `routing.rs`, `model_catalog.rs` (4.8k lines), provider circuit breaker | Catalog is wider; Gideon's no-paid-fallback rule is stricter |
| Cost | `src/budget.ts` daily total, `src/usage.ts` per-model cost, plan limits | per-agent hourly/daily/monthly USD quotas (`metering.rs`, `ResourceQuota` in `types/src/agent.rs`) | Per-agent quota is finer |
| Approvals | `src/approval.ts` merge gate; Claude Code prompts stay the user's | `kernel/src/approval.rs` risk-levelled queue with timeouts | Different job |
| Stuck detection | `src/stall.ts`, `src/liveness.ts` | `loop_guard.rs` (tool-call hashing, ping-pong) and `heartbeat.rs` | OpenFang's loop guard has no Gideon equivalent |
| Audit | `outcomes.jsonl`, run logs, event feed | Merkle hash-chain log (`runtime/src/audit.rs`) | Tamper-evidence is new |
| Memory | `src/memory.ts` propose-then-gate, Obsidian | SQLite + embeddings + knowledge graph | Not a replacement |
| Scheduling | Automations node (`main.ts` ~3697), `claude -p` headless | cron + triggers + workflows (`kernel/src/cron.rs`, `triggers.rs`, `workflow.rs`) | OpenFang richer (event triggers, fan-out) |
| UI | canvas, Agile board, Hive, Matrix | web dashboard | Gideon's is richer |

## 4. Ideas worth borrowing (ranked within this repo)

Each line: idea, evidence in OpenFang, Gideon files it would touch, Impact (H/M/L), Effort (S/M/L), already in Gideon?

1. **Tool-loop guard with graduated verdicts** (Allow / Warn / Block / CircuitBreak; hash of tool name + params + result; ping-pong A-B-A-B detection). Evidence: `crates/openfang-runtime/src/loop_guard.rs`. Gideon: new pure module beside `src/stall.ts`, fed from the console status/transcript path in `src/main.ts` and the worker supervisor in `src/orchestrator.ts`; surfaces as a "looping" badge on the Agents page (`command.ts` `roster()`). **H / M.** Gideon has stall (stuck) detection but not loop (busy but repeating) detection. Pure TS, easy to test with `npm test`.
2. **Per-agent and per-task resource quotas** (tokens/hour, tool calls/minute, USD/hour/day/month, enforced before the call). Evidence: `ResourceQuota` in `crates/openfang-types/src/agent.rs`, `crates/openfang-kernel/src/metering.rs`, `scheduler.rs`. Gideon: extend `src/budget.ts` (daily total only) with a per-worker cap in the contract written by `src/orchestrator.ts`, show it on `src/usage.ts` and the Agile board card. **H / M.** Partly present: daily budget and plan limits exist; per-agent/per-worker caps do not.
3. **Tamper-evident audit log** (each entry carries SHA-256 of itself plus the previous entry's hash; verify-chain API). Evidence: `crates/openfang-runtime/src/audit.rs`, `docs/security.md` section 4. Gideon: add `prev`/`hash` fields in the appender in `src/outcomes.ts`/`src/outlog.ts` and a "verify log" command in the palette. **M / S.** Not present. Cheap and fits the "never fabricate" foundation. A pattern like this is small enough to reimplement from the description, so no code copy is needed.
4. **Provider circuit breaker with exponential cooldown and half-open probe**, longer cooldown for billing errors. Evidence: `crates/openfang-runtime/src/auth_cooldown.rs`. Gideon: `src/router.ts` already buckets errors (auth, bad-model, transient) and falls back once; add a per-model cooldown so a rate-limited NVIDIA model is skipped for N minutes instead of retried on every task, and show state in the Models page (`src/models.ts`). **M / S.** Partly present.
5. **Capability manifest per agent** (explicit grants: file read/write globs, network host patterns, tool ids, model patterns, token cap; immutable after creation; deny-wins tool policy with groups). Evidence: `crates/openfang-types/src/capability.rs`, `crates/openfang-runtime/src/tool_policy.rs`, `docs/security.md` section 2. Gideon: the worker contract already lists tools and MCP servers (README "How a task flows"); add a readable "capabilities" block per ROSTER entry in `src/mission.ts`, with a deny-wins check and glob groups, shown in the agent panel. **M / M.** Partly present (tool list per worker); the globs and deny-wins rule are new. Enforcement still rests on Claude Code's own permissions, so label it advisory unless it maps to `--allowedTools`.
6. **Workflow step modes**: sequential, fan-out, collect, conditional, loop-until-text with max iterations, per-step timeout and error mode (fail/skip/retry). Evidence: `crates/openfang-kernel/src/workflow.rs` (`StepMode`, `ErrorMode`). Gideon: `src/pipeline.ts` has a fixed spec-build-review-approve loop; making stages data-driven would let the Workflows page offer custom pipelines. **M / L.** Partly present; do only if users ask for custom workflows.
7. **Command lanes** (separate queues with their own concurrency: main 1, cron 2, subagent 3, so scheduled jobs cannot starve user work). Evidence: `crates/openfang-runtime/src/command_lane.rs`. Gideon: `src/orchestrator.ts` has one `parallel` slot count (line ~238); add a lane cap for Automations (`main.ts` ~3697) so a scheduled run cannot take a worker slot. **M / S.** Not present.
8. **Session repair before resume** (drop orphaned tool results, fill missing ones, merge same-role turns). Evidence: `crates/openfang-runtime/src/session_repair.rs`. Gideon: relevant to the Code tab's `claude -p` chat and resume (`src/codesession.ts`). **L / M.** Claude Code repairs its own transcripts; skip unless a resume bug appears.
9. **Context budget caps** (per-tool-result cap at 30% of window; compaction of oldest results above 75%). Evidence: `crates/openfang-runtime/src/context_budget.rs`, `compactor.rs`. Gideon: only applies to headless runs it feeds itself (`pipeline.ts` diffs to local models). **L / S.** Truncating the diff fed to Ollama models is the one realistic use.
10. **Shell-bleed scan** (warn when a script an agent is about to run references secret env vars). Evidence: `crates/openfang-runtime/src/shell_bleed.rs`. Gideon: `src/guard.ts` has input guards; a warn-only check on worker-written scripts fits with the `NVIDIA_API_KEY` rule. **L / S.**
11. **Taint labels** (data tagged External / PII / Secret cannot flow to sinks without declassification). Evidence: `crates/openfang-types/src/taint.rs`. **L / L** for Gideon: its agents are CLIs, so there is no data-flow layer to hook. Skip.

Not worth borrowing: WASM dual metering (no WASM tools in Gideon), Ed25519 manifest signing (Gideon's ROSTER is in-repo and reviewed through git), channel adapters, marketplace, A2A, P2P wire.

## 5. Port candidates (licence check)

OpenFang is `Apache-2.0 OR MIT`, so a port is legally allowed. Language is Rust, Gideon's UI logic is TypeScript, so ideas 1, 3, 4 and 7 would be TypeScript rewrites from the description, not copies. If any Rust is ever copied into `src-tauri`, add a `NOTICE`/third-party entry with the OpenFang copyright line (`LICENSE-MIT`: "Copyright (c) 2024 OpenFang Contributors") and the commit hash above. None is recommended now.

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Record verdict (AVOID, ideas only) in `AGENTS.md` / vault `Gideon/Decisions.md` | SCRIBE (haiku) | 10 min | your OK |
| B. Loop guard module `src/loopguard.ts` plus tests, wired to the Agents page badge | FORGE + SENTINEL (sonnet) | about 1 h | your OK; ships with the next version |
| C. Hash-chained outcomes log plus "verify log" palette command | FORGE + SENTINEL | about 40 min | your OK |
| D. Per-worker quota in `budget.ts` and the worker contract | ATLAS design first, then FORGE | about 2 h | your OK on the cap semantics |
| E. Per-model cooldown in `router.ts` | FORGE + SENTINEL | about 40 min | your OK |

Rollback: all steps are TypeScript/doc changes in files under git; revert the commit. No code from the OpenFang repo is executed or vendored.
