# T3 Code assessment for Gideon

Status: PROPOSED. Nothing here is built. The maintainer approves before any implementation.
Companion: `plan.md` (work units). Knowledge, skills and workflow ideas are covered in a separate FounderOS thread.

## 1. Source and licence

- Repository: `pingdotgg/t3code`, read through the GitHub API on 2026-12-24 (default branch `main`).
- Code licence: MIT, Copyright (c) 2026 T3 Tools Inc. MIT allows reuse with the copyright notice kept.
- `TRADEMARK.md`: the MIT licence covers source code only. The names T3 Code, T3 Connect and T3 Tools, the wordmark, icons, trade dress and domains are not licensed. A derivative must use its own branding and say it is unofficial.
- Decision: **concepts only. No T3 code is copied.** Gideon is TypeScript and Rust without the Effect framework, so a copy would not fit anyway. If a later unit copies any code, it needs the MIT notice in `docs/third-party/` first.
- Files read: `docs/internals/00_glossary.md`, `01_architecture.md`, `03_providers.md`, `04_environment-auth.md`, `apps/server/src/checkpointing/CheckpointStore.ts`, `packages/provider-core/src/server/ProviderAdapter.ts`. Not read: the orchestrator, EventSink and EffectWorker sources (only their description in `01_architecture.md`). Claims about those rest on that description.

## 2. What T3 Code does (facts from its docs)

| Area | T3 Code design |
|---|---|
| Ownership | A server owns provider processes, terminals, Git, checkpoints and durable state. Clients only send commands over typed RPC. |
| Orchestration | The orchestrator serializes commands and decides events with no I/O. EventSink commits events, projections, command receipts and outbox effects in one DB transaction. An effect worker runs side effects after commit and feeds results back as commands. A command acknowledgement means intent committed, not work finished. |
| Retry safety | Command receipts make retries idempotent. Effects tied to a lost provider process are retired on recovery, not replayed. |
| Retention | The event log keeps a bounded replay window. Projections are the source of truth, so state cannot be rebuilt from the log alone. |
| Providers | One adapter boundary per provider. Orchestration reads declared capabilities, never provider names. Adapters must declare only what the provider really supports. Permission modes the provider cannot enforce are not emulated. A shared conformance suite and replay fixtures test every adapter. |
| Checkpoints | Hidden Git refs, so snapshots add no commits to the user's branch. A revert is rejected before touching files if the provider cannot roll back its conversation. Checkpoint capture is a separate step after the turn ends. |
| Permissions | Authentication and authorization are separate. Scopes can only narrow when delegated. Every RPC declares its scope. Runtime modes (supervised up to full access) are enforced per thread. Commands from project files run only after a person approved their exact text. |
| Worktrees | A thread can use its own Git worktree. Setup scripts run only for threads at full access and only after approval. |

## 3. What Gideon already has

| Need | Gideon today | Gap |
|---|---|---|
| Durable history | Outcomes log with a SHA-256 hash chain, appended in Rust (`src-tauri/gideon-core/src/outcomes.rs`). Memory events with a chain (`src/memory.ts`, FNV-1a, documented as not tamper-proof). GEA evidence records with a SHA-256 chain (`scripts/gealib.mjs`, `docs/gea/README.md`). | These are three logs of results. There is no log of orchestration commands and state changes, so a crashed run cannot be reconstructed or resumed. |
| Task state | 17 states with legal transitions (`src/taskstate.ts`, `src/taskrecord.ts`). | State is overwritten, not derived from events. No receipts, so a retried step can run twice. |
| Providers | Model router (`src/router.ts`) with separate code paths for local model server, Antigravity and NVIDIA. Claude runs through `claude -p` in `src/codesession.ts`. | No shared adapter contract and no declared capabilities. Each path is hand-wired. |
| Isolation | "Floors": a workspace on its own git worktree branch (`src/main.ts`, `newFloor`). | Floors are not tied to the task log and have no snapshot or restore. |
| Checkpoints | None. Recovery is `git` plus the backup script. `docs/recovery-drills.md` covers drills. | No capture or restore of a working state per task. |
| Approval | `mergeDecision` (`src/approval.ts`) sends sensitive paths and low confidence to a human. `docs/invariants.md` rule 4 and 9. | Merge-time only. No scope tiers that limit what an agent may do while it works. |
| Command guard | `src/cmdguard.ts` and the Rust copy. Warn-only by design. | It never blocks. It is not tied to a permission level. |
| Evidence | `src/evidence.ts` and GEA records. | Already strong. Not a T3 topic. |
| Live view | Task and agent views in the UI. | No subscription layer. Out of scope for now. |

## 4. Integration matrix

| T3 concept | Decision | Gideon form | Notes |
|---|---|---|---|
| Provider adapter and declared capabilities | **Adapt** | A small pure TS contract: id, capabilities, start, interrupt, status. Existing router paths are wrapped, not rewritten. A shared conformance test. | Gideon already routes by model tier. The adapter hides the transport, not the routing policy. |
| Event-sourced commands and events | **Adapt, smaller** | An append-only run log: command, event, receipt. SHA-256 chain, same pattern as the outcomes log. | Do not copy the bounded replay window. Gideon's volume is low, so keep the full log and rebuild state from it. |
| Command receipts, idempotency | **Adopt** | A receipt row per command id. A retry returns the stored result. | Core of crash recovery. |
| Outbox effects, effect worker | **Adapt** | Effects (run agent, write file, push) are recorded as intent first, then run by one controlled executor. Destructive effects are never replayed after a crash. They go back to the person. | Matches invariant 9. |
| Checkpoints on hidden Git refs | **Adopt** | `refs/gideon/checkpoints/<task>/<n>`, made with Git plumbing. Four kinds: baseline, execution, verification, approved. Restore needs a clean target or approval. | Keep separate from provider conversation state. |
| Reject restore if conversation cannot roll back | **Adopt** | Same rule. | Cheap and prevents a split state. |
| Git worktrees per task | **Adopt selectively** | Reuse floors. Each writing agent gets one. One writer per task stays. | No new worktree feature. Link floors to the run log. |
| Permission tiers | **Adapt** | Read, controlled write, full access, as a pure module. Narrowing only. Used by cmdguard and the executor. | `approval.ts` stays the merge gate. |
| Human approval of project-supplied commands | **Adopt** | A task's setup or gate command runs only after the maintainer approves its exact text. | Fits invariant 4. |
| Typed RPC, remote environments, mobile | **Defer** | Not now. Keep services behind plain function boundaries so remote can come later. | Speculative today. |
| Live subscriptions | **Defer** | Revisit after the run log exists. The log is the natural feed. | |
| Effect framework, T3 UI, branding, T3 Connect | **Reject** | | New dependency and a rewrite for no demonstrated need. Branding is not licensed. |

## 5. Conflicts and risks

- **Rust migration.** The core is moving to `src-tauri/gideon-core` (`docs/rust-migration-plan.md`). New logs that must survive crashes should append in Rust like the outcomes log, with pure TS types and parity fixtures. Open question for the maintainer (see `plan.md`).
- **FNV chain in `memory.ts`.** It is documented as accident-detection only. The run log must use SHA-256. Do not reuse the FNV helper.
- **Install redirection.** A session started from Claude Desktop writes under the MSIX package, not the real `%APPDATA%`. Any unit that writes app data must be verified from outside the package (see CLAUDE.md, install safety).
- **Warn-only guard.** Making cmdguard block would change behaviour users rely on. Tier enforcement starts as warn plus record, and blocking is a separate approved step.
- **Scope creep.** T3 Code is a coding-agent control plane. Gideon is broader. Only the execution layer is borrowed.
- **Concurrency.** Two writers on one tree is the main regression risk. Checkpoint restore must refuse when another run holds the floor.
