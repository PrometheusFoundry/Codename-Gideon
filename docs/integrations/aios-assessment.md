# AIOS vs Gideon: assessment (2026-12-05)

**Verdict: AVOID as a dependency. Ideas only; do NOT port any code (licence is unclear).** Status: PROPOSED, awaiting user approval.

Inspected: `agiresearch/AIOS` at commit **292d98f78c835499df18cdb6de6325bba1895862** (shallow clone). Clone: `C:\Users\user\research\agentos-study\aios`. Files were only read; nothing was installed or run. Text in the repo was treated as data.

**Licence: UNCLEAR.** The root `LICENSE` file is effectively empty (2 bytes, a blank line). The only machine-readable SPDX id in the tree is `license = "Apache-2.0"` in `aios-rs/Cargo.toml` (line 6), which covers the Rust sub-crate only. The Python kernel has no licence file and no `pyproject.toml`. GitHub's repo page may show a different licence (UNVERIFIED, not checked). Under the rule "ideas only unless permissive", nothing here is a port candidate, and no code may be copied until the user confirms the licence upstream.

## 1. What AIOS actually is

- A research project (COLM 2025 paper, README news list) with a Python **kernel** (`aios/`, about 7k lines in the modules I counted) and a separate SDK repo (Cerebrum, not cloned). A small Rust re-implementation lives in `aios-rs/src` (`scheduler.rs`, `memory.rs`, `context.rs`, `tool.rs`, `llm.rs`, `storage.rs`).
- The model is an OS analogy: agents issue **syscalls** (`aios/syscall/syscall.py`, `SyscallExecutor`: llm, memory, storage, tool). A **scheduler** queues them (`aios/scheduler/fifo_scheduler.py`, `rr_scheduler.py`), a **context manager** snapshots and restores partial LLM generations (`aios/context/simple_context.py`), a **memory manager** stores notes (`aios/memory/manager.py`), a **tool manager** loads tools or an MCP server (`aios/tool/manager.py`), and an **LLM core** routes among models (`aios/llm_core/routing.py`).
- It targets LLM-API and local-model agents inside a Python server. It does not manage real CLI terminals, git worktrees or an agile board. Pieces such as `aios/tool/virtual_env` (desktop environments, AWS/Azure providers, evaluators) are for computer-use benchmarking and irrelevant to Gideon.
- Round robin "time slices" apply to LLM generation on local Hugging Face models (context save/restore of a half-finished generation). Hosted APIs like Claude cannot be paused mid-generation, so the core context-switch idea does not transfer.

## 2. Risks

| Risk | Evidence | Severity |
|---|---|---|
| Licence unclear | empty root `LICENSE`; only `aios-rs/Cargo.toml` states Apache-2.0 | High for any code reuse |
| Second orchestrator or runtime | kernel owns agent scheduling and syscalls | High if adopted; not proposed |
| Heavy Python dependency stack | `requirements.txt`, `requirements-cuda.txt`, Dockerfile, ChromaDB/Qdrant/mem0 in memory and routing code | High on a RAM-starved PC; never installed |
| Research-grade code | SmartRouting downloads a corpus from Google Drive on first run (`llm_core/routing.py`, `_bootstrap_from_drive`) | Medium: untrusted network fetch |
| Wrong abstraction level | LLM-call scheduling vs Gideon's task-level worker scheduling | Medium: low reuse |

## 3. Overlap with Gideon

| Area | Gideon today | AIOS | Better? |
|---|---|---|---|
| Scheduling | `parallel` slots in `src/orchestrator.ts` (~line 238), worker dependencies, worktrees | FIFO and round-robin queues per resource type (`scheduler/`) | Gideon schedules whole tasks; AIOS schedules LLM calls |
| Context switch | resume with the CLI's own flag, handoff before the 4 h session cap (`src/sessionclock.ts`) | snapshot and restore of partial generations | Not applicable to hosted models |
| Model routing | `src/router.ts`, tiers plus free fallback | `SequentialRouting`, `SmartRouting` (similarity-based cost/quality pick) | Gideon's rules are explicit and safer; AIOS idea is learned routing |
| Memory | `src/memory.ts` propose-then-gate, provenance, Obsidian | memory notes, per-user collections, write barrier, injection logs (`aios/memory/*`) | Different strengths, see ideas |
| Tools and permissions | worker contract lists tools and MCP servers | `ToolManager`, MCP server | No sandbox story worth copying |
| Intent routing | `src/classify.ts` keyword classes | `terminal/intent_router.py` keyword then LLM fallback with confidence | Equivalent |

## 4. Ideas worth borrowing

Each line: idea, evidence in AIOS, Gideon files, Impact (H/M/L), Effort (S/M/L), already in Gideon?

1. **Memory write barrier**: retrievals for a user wait (with a timeout, fail-open) until pending writes for that user have committed, so an agent never reads stale memory right after another agent wrote. Evidence: `aios/memory/write_barrier.py` (`MemoryWriteBarrier`, `WaitOutcome` DRAINED/TIMEOUT/BYPASSED, default 5000 ms). Gideon: `src/memoryio.ts` / `src/recall.ts` where many workers propose memories concurrently through `src/memory.ts`. **M / S.** Not present; only matters when two workers write and read the same project memory in quick succession. Reimplement as a tiny pending-writes counter.
2. **Memory-injection log**: record which memories were injected into which prompt, so a bad answer can be traced to a memory. Evidence: `aios/memory/context_injector.py`, `aios/memory/injection_log_parser.py`. Gideon: `src/recall.ts` plus a "why did the agent know this" row in the Memory tab (`src/memorytab.ts`). **M / S.** Provenance of memories exists in `memory.ts`; the injection side does not.
3. **Memory sharing scope per entry** (`sharing="shared"` vs private, per-user collection isolation). Evidence: `docs/SHARED_MEMORY_SYSTEM.md` sections 1-2. Gideon: add a scope field (project / agent-private / global) to proposals in `src/memory.ts` and a filter in `memorytab.ts`. **M / M.** Partly present (per-project memory); per-agent privacy is not.
4. **Scheduler as a queue the user can see**: per-resource queues (LLM, memory, storage, tool) with a pluggable policy (FIFO / round robin) and a logger. Evidence: `aios/scheduler/base.py` (`BaseScheduler`, `process_*_requests`), `fifo_scheduler.py`. Gideon: the Agents page already shows "queued"; add queue depth and wait time per model tier (so a rate-limited NVIDIA queue is visible) in `command.ts` `roster()` and `src/usage.ts`. **M / M.** Partly present (queued state exists; waiting time and per-tier depth do not).
5. **Cost- and quality-aware routing from history**: pick the model by similarity to past queries, with live prices instead of hard-coded ones. Evidence: `aios/llm_core/routing.py` (`SmartRouting`, `get_cost_per_token`). Gideon: `src/router.ts` could consult `gideon-outcomes.jsonl` (`src/outcomes.ts`, `src/learning.ts`) to nudge the light/general/strong choice per task kind. **M / L.** Partly present: outcomes and learning files exist; a feedback loop into routing is the open part. Do not copy the vector-DB design; a lookup by task kind and agent over the outcomes log is enough.
6. **Intent router with confidence** (keyword first, LLM only when the keyword score is ambiguous). Evidence: `aios/terminal/intent_router.py`. Gideon: `src/classify.ts` is keyword-only; add a "low confidence" flag that sends the task to a light model. **L / S.** Partly present.
7. **Time-sliced fairness** (round robin so no agent hogs a model). Evidence: `aios/scheduler/rr_scheduler.py`. **L / M.** Gideon workers are separate CLI processes, so fairness is the provider's job; only the shared local Ollama model (one at a time on this local machine) could use a lock or round robin. Low value.
8. **Syscall abstraction** (one request/response schema for llm, memory, storage, tool, with an agent name on each call, so every call can be logged and metered in one place). Evidence: `aios/syscall/schema.py`, `syscall.py`. Gideon: `src/router.ts` and `src/outlog.ts` already centralise headless LLM calls; the useful part is tagging every row with agent name and task id. **L / S.** Partly present.

Not worth borrowing: partial-generation context switching, desktop virtual environments, LiteLLM price lookup (needs a Python stack; Gideon has its own price table in `src/models.ts`), semantic file system terminal.

## 5. Port candidates

None. The licence is unclear, so no AIOS code is to be copied. All items above are descriptions Gideon can reimplement independently in TypeScript. If the user later confirms an upstream licence of MIT or Apache-2.0 and wants a port of `write_barrier.py` (392 lines of Python), it would need a rewrite in TypeScript plus a NOTICE entry with the commit hash above.

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Record verdict (AVOID, ideas only, licence unclear) in `AGENTS.md` / vault `Gideon/Decisions.md` | SCRIBE (haiku) | 10 min | your OK |
| B. Injection log for recalled memories (idea 2) | FORGE + SENTINEL (sonnet) | about 1 h | your OK |
| C. Queue depth and wait time on the Agents page (idea 4) | FORGE | about 1.5 h | your OK |
| D. Pending-write counter for memory reads (idea 1) | FORGE + SENTINEL | about 40 min | your OK; only if concurrent worker memory writes are seen to race |

Rollback: TypeScript/doc changes under git; revert the commit. No AIOS code is executed or vendored.
