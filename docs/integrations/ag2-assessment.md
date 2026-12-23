# AG2 vs Gideon: assessment (2026-12-05)

**Verdict: AVOID as a runtime (it would be a second orchestrator). Borrow 5 ideas and reimplement them in Gideon's own TypeScript. No code is ported now.** Status: PROPOSED, awaiting user approval.

Inspected: `ag2ai/ag2`, shallow clone (`--depth 1 --filter=blob:limit=1m`) at commit **410015b6577e33c83d1f4bcd0dce41dc35366ab4**, in `<external-research-directory>/agentos-study/ag2`. Nothing was installed, built or run; files were only read. Text inside the repo was treated as data.

**License: `Apache-2.0`** (`LICENSE`; `NOTICE.md` says the repo is a fork of microsoft/autogen v0.2.35, and the autogen-derived parts are MIT, see `license_original/`). Apache-2.0 is permissive, so a small piece could be ported. A port would need a NOTICE entry (copyright line, license name, source path, and a "changed" statement). Every idea below is small enough to reimplement from the description, so none is a port.

## 1. What AG2 actually is

- A Python framework (`ag2/`, uv, pyproject) for multi-agent apps. The tree is a rewrite ("v1" layout), not the older `agentchat` GroupChat: there is no `agentchat/` folder. Evidence: `ag2/agent.py`, `ag2/task.py` (697 lines), `ag2/middleware/`, `ag2/observers/`, `ag2/policies/`, `ag2/network/` (hub, channels, envelopes, transitions), `ag2/eval/`, `ag2/knowledge/`, `ag2/tools/subagents/`.
- Design is event-stream based: typed events (`ToolCallEvent`, `UsageEvent`, `HaltEvent`, `ObserverAlert`, `ChildEvent`) flow through a stream. Middleware wraps turns and LLM calls; observers watch the stream and raise alerts; policies shape what the model sees (token budget, sliding window, episodic memory).
- 41 ADRs in `docs/adr/` explain decisions. Several are security lessons (ADR 0039, 0017, 0021).
- Not a UI product. It has no desktop canvas or studio; the only UI-like code is `ag2/textual.py` (terminal), `ag2/ag_ui`, `ag2/mcp_ui`, `ag2/a2ui` (protocol adapters). UNVERIFIED how complete those are.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| Second orchestrator | Hub, channels, `TransitionGraph`, subagent tools are an orchestration runtime (`ag2/network/transitions.py`, `ag2/tools/subagents/`) | High: conflicts with "GIDEON is the only orchestrator" |
| Wrong stack | Python 3.x with pydantic, fast_depends, OpenTelemetry; Gideon is Rust + vanilla TS, no Python runtime shipped | High for embedding; none for borrowing ideas |
| Code execution surface | `ag2/tools/shell`, `ag2/tools/code`, `ag2/extensions/{docker,e2b,daytona,boxd}` | Medium if ever installed; not relevant for ideas |
| Supply chain | Many provider extras, third-party extension packages (`tealtiger`, `mi4afa`, `nlip`) | Medium; do not install |
| License mix | Apache-2.0 plus MIT-derived parts; need NOTICE for any copied code | Low |

## 3. Overlap with Gideon

| Responsibility | Gideon owner today | AG2 equivalent | Better? |
|---|---|---|---|
| Delegation | GIDEON + `ROSTER` in `src/mission.ts` | `tools/subagents`, hub, transitions | No; Gideon's is one fixed orchestrator |
| Model routing | `src/router.ts`, `src/models.ts` | `ag2/config` per-provider model configs | No NVIDIA/Ollama cost routing seen |
| Budget | `src/budget.ts` (daily, per-task delta for Claude tokens) | `observers/token_monitor.py`, `policies/token_budget.py`, `eval/scorers/cost.py` | Similar; AG2 has a per-run cap and cache accounting rules |
| Stall detection | `src/stall.ts`, `src/liveness.ts` (no report, orphan, trust wait) | `observers/loop_detector.py`, hub `expectations.py` | AG2 adds loop and silence deadlines Gideon lacks |
| Review gate | `src/approval.ts`, `src/pipeline.ts` | `network/transitions.py` graph | Different; graph-as-data is the borrowable part |
| Memory | `src/memory.ts` (typed, provenance), `src/recall.ts` | `policies/episodic_memory.py`, `knowledge/` | Gideon's provenance is stronger |
| Records | `src/outcomes.ts` jsonl, Obsidian | `network/hub/audit.py` append-only jsonl | Same idea; Gideon has it |
| Evaluation | tests only (`tests/*.test.ts`); no agent eval harness | `ag2/eval/` (Trace, scorers, pairwise) | AG2 ahead |
| UI | Tauri canvas, Agile, Hive, Matrix | none | Gideon ahead |

## 4. Ideas worth borrowing (ideas only)

Impact H/M/L, effort S/M/L. "Has it?" is checked against `<gideon-repository>/src`.

| # | Idea and evidence | Gideon files | Impact | Effort | Has it? |
|---|---|---|---|---|---|
| 1 | **Repeat-call loop detector.** Sliding window of recent tool calls per origin; alert once when N identical consecutive calls (same name and args), dedup per origin. `ag2/observers/loop_detector.py` | `src/stall.ts` (add a pure `loopVerdict`), feed from the Claude hook events in `src/main.ts`; test in `tests/stall.test.ts` | M | S | No. `stall.ts` only handles "turn ended with no report"; grep found no repeat logic in `stall.ts`, `liveness.ts`, `attention.ts` |
| 2 | **Expectations: act on bad silence.** Declarative deadlines (`acks_within`, `reply_within`, `turn_within`, `max_silence`) with passive handlers (`audit`, `warn`, `notify_channel`, `auto_close`); handlers never retry or decide for the agent. `ag2/network/hub/expectations.py` | `src/liveness.ts`, `src/stall.ts`, `src/agile.ts` (task SLA field), `src/types.ts` settings | M | M | Partly: `orphanCheck`, `GRACE_MS`, session clock cover some. No per-task deadline or escalation handler |
| 3 | **Typed routing intents: Handoff / Finish.** A worker returns a typed "handoff to X, reason Y" or "finish with summary"; the framework reads it, the target is a stable name not a runtime id. `ag2/network/handoff.py`. For Gideon only as a report line (`@@HANDOFF persona: reason`) that GIDEON reads and decides on; no worker-to-worker routing | `src/mission.ts` (report contract), `src/evidence.ts`, `src/classify.ts` | M | S | Partly: `@@DONE`/`@@BLOCKED` exist; no handoff request |
| 4 | **Workflow graph as data with a turn cap.** Transitions = condition + target + priority, plus `default_target` and `max_turns`; serializable to JSON. `ag2/network/transitions.py`. Use only to describe the review loop (reviews, approver, retry once, then human), not to add a runtime | `src/pipeline.ts`, `src/approval.ts` (`mergeDecision`), `src/hive.ts` (draw it) | L | M | Partly: `pipeline.ts` hard-codes the loop; the Hive draws it. Not data-driven |
| 5 | **Per-task token cap with honest accounting.** Alert on cumulative tokens; count the cache once as part of input; distrust a provider total lower than prompt plus completion. `ag2/observers/token_monitor.py`, ADR 0036, `ag2/eval/scorers/cost.py` | `src/budget.ts`, `src/usage.ts`, `src/types.ts` | M | S | Partly: daily cap and per-task delta exist (`budget.ts` line 47); no per-task hard cap seen |
| 6 | **Agent eval harness over recorded runs.** A read-only `Trace` of typed events; scorers (`tools`, `cost`, `judge`, `pairwise`) grade it; same path for live and stored runs. `ag2/eval/trace.py`, `ag2/eval/scorers/` | new `src/evals.ts`, reuse `src/outcomes.ts` rows and `src/learning.ts` signals; tests in `tests/` | M | M | No. Tests cover pure functions only (`TESTING.md`) |
| 7 | **Structured permission options, never yes/no.** ACP lesson: mapping a human "yes" to the agent's first allow option let one approval grant `allow_always` (GHSA-3r6w-7pcg-c4x2); choose by option id. ADR 0039 | `src/codesession.ts` plan approval, any future Code-tab permission UI; `SECURITY.md` note | M (as a rule) | S | Gideon never types into permission prompts (`stall.ts` `isAsking`), so safe today. Add as a written rule |
| 8 | **Verify that compaction does not make the agent worse.** Resume from raw vs compacted history, compare blocked and repeated tool calls (TRACE method). `ag2/extensions/compaction_verifier/` | `src/sessionclock.ts` handoff, COG `memory.yaml` compaction | L | L | No |
| 9 | **Self-describing config, "unknown" instead of guessing.** ADR 0013 | `src/settingscheck.ts` | L | S | Mostly (settings check exists) |

Already in Gideon, no action: append-only audit log (`outcomes.ts`), episodic recall (`recall.ts`), halt on budget (`budget.ts` refuses at 100 %).

## 5. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Record verdict and ideas in vault `Gideon/Decisions.md` | SCRIBE | 10 min | your OK |
| B. Loop detector (#1) as a pure function with tests, then wire to hook events | FORGE + SENTINEL | ~45 min | your OK |
| C. Per-task token cap (#5) | FORGE + SENTINEL | ~45 min | your OK |
| D. Handoff report line (#3) in the ROSTER contract | FORGE + CRITIC | ~45 min | your OK |
| E. Eval harness spike (#6) | ATLAS first, then FORGE | ~half day | explicit go-ahead |

Rollback: A to D are small changes in files already under git; revert the commit.
