# Gideon programme: verified implementation plan

Date: 2026-12-27. Base: `origin/main` at 0089b83 (PR #123). Source: the Master Roadmap (105 items). Status words: VERIFIED, PARTIALLY VERIFIED, UNVERIFIED, NOT RUN, BLOCKED, PROPOSED, AWAITING USER APPROVAL.

## 1. Check of the roadmap against the code

| Claim in the roadmap | Result | How checked |
|---|---|---|
| Audit base is 0089b83, PR #123 | VERIFIED. `origin/main` HEAD is 0089b83. Nothing changed since the audit. | `git log origin/main` |
| PRs #1 to #123 are present | PARTLY. #71 and #72 are MERGED (the roadmap says they are not). #80, #81, #82 are CLOSED (superseded). | `gh pr view` |
| `interrupted()` has no caller | VERIFIED. Only `runlog.rs` mentions it. | grep |
| Checkpoint restore is not wired | VERIFIED, and it is blocked on purpose: `gitrun.rs` refuses `read-tree --reset`, `clean`, `reset` (a test asserts it). | `gitcmd.rs`, `gitrun.rs` |
| T5: no read command for the run log | VERIFIED. Only `runlog_append` is registered in `lib.rs`. | grep |
| Provider adapter has no caller | VERIFIED. No file imports `provider.ts` or `providers.ts`. | grep |
| `requireIndependent` is off | VERIFIED (default false in `DEFAULT_SETTINGS`). `requireGea` and `engineeringLayer` are off too. | `types.ts` |
| Missions are not recovered after a restart | PARTLY WRONG. `mission.ts` already marks a running mission as stopped on start (`interruptedByRestart`) and offers "Continue from handoff". Sub-agents saved as running are closed by `endStaleSubs`. What is missing is the link to the run log and to workflow/floor effects. | `mission.ts:317`, `liveness.ts` |
| Only floor land and discard write effect rows | NEW FINDING. These two are the only `effect_start` writers. Every other crash-sensitive step has no effect row. | grep `effect_start` |

Not re-checked (still UNVERIFIED): every "Implemented, unverified" row elsewhere. I did not run the gate or the app yet.

## 2. State of each area

| Area | Complete | Partly wired | Missing |
|---|---|---|---|
| A. PHOENIX | Run log with hash chain, `interrupted()`, `replay()` (Rust, tested). Checkpoint capture and pure restore (`wscheckpoint.ts`, tested). Restart marks missions stopped. | Floor land/discard write effect rows. | Startup scan of the run log. Restore command and approval. Validation of recovered state. Effect rows for missions and workflow steps. Crash drills. |
| B. Providers | Contract and wrappers (`provider.ts`, `providers.ts`). Router with breaker. | Both paths exist side by side. | No caller of the contract. Fallback tests through the contract. |
| C. T3 | Run log write and verify. Rust replay. | Only floor, composer and checkpoint events are logged. | Read command, UI view, live feed (T5), mission events in the log. T6 is design only. |
| D. Assurance | GEA CLI, evidence, gate, independence check (warns). | Switches exist (#122) but are off. | Native `gideon-verify native` run. Proof that a gate blocks. Real second-model review. |
| E. FounderOS | Contracts, stats, workflow executor, v1 context pack. | Scoreboard is display only. | Routing advice, Context Packages v2, valid-time facts, skill drafts, scheduling, templates. |
| Multi-machine | Phase 0 plan (project file). | none | Everything. Decisions 4, 5, 6 are unanswered. |

## 3. Dependencies

- Run log read command (C) is the base for the PHOENIX scan (A), the live feed (C), mission history (C) and later sync.
- PHOENIX restore (A) needs your approval of a new narrow restore command, because it widens a security boundary.
- Provider wiring (B) must land before the model-independent core and before routing advice (E).
- Routing advice (E) needs trusted scoreboard data, which needs real runs (Priority 2).
- Multi-machine needs the run log (C), PHOENIX (A) and decisions 4 to 6.

## 4. Order, size, risk

| Phase | Work | Size | Risk | Needs approval |
|---|---|---|---|---|
| 1A-1 | Read-only run log scan at startup, review list, close by hand | S | low | no |
| 1A-2 | Effect rows for workflow steps and missions, validation of recovered state | M | medium | no |
| 1A-3 | Restore command with approval | M | high (deletes files) | YES: security boundary |
| 1A-4 | Crash drills in the real app | S | low | needs your PC |
| 1C-1 | Run log read in the UI, then live feed | M | low | no |
| 1B | Call provider contract from the router, remove one duplicate path | L | medium | no |
| 1D | GEA native run, gate-blocks tests, switch trial of `requireIndependent` | M | medium | switch change |
| 1E | Valid-time facts, Context Packages v2, routing advice in the preview | M | low | data migration: yes |
| 2 | Live app tests, one record per test | M | low | needs your PC |
| 3 | Multi-machine | XL | high | decisions 4 to 6 |

## 5. Acceptance criteria

- **1A-1.** Start with a log that holds an open effect: the app lists it with its task, type and time. A destructive one is never retried by itself. Closing it writes one `effect_done` and it is not listed again. A broken hash chain is reported, not hidden. Tests: Rust and TypeScript unit tests, plus one drill in the app. Gate passes.
- **1A-2.** A workflow or mission killed mid-step restarts at that step. A finished step does not run twice (tested with the same effect id). The recovered state is checked against the repo before resuming.
- **1A-3.** Restore asks first. It refuses staged or uncaptured work unless approved. It saves a `pre-restore` checkpoint. A failed restore rolls back (already tested in the pure module). The new Rust command accepts one fixed shape of arguments.
- **1C-1.** The Activity view shows the log, newest first, with the chain status. It reads the file only; it never writes.
- **1B.** One call path per provider. Claude, NVIDIA, local model server and Antigravity keep working. A failing provider falls back as before (router tests plus provider contract tests).
- **Every phase.** Tests added. `npm run gate` passes. GEA record written. Independent review by CRITIC. Roadmap row updated. Report written.

## 6. Decisions I need from you (not made by me)

1. **Restore command (1A-3).** Recommended: a new, separate Rust command `checkpoint_restore` with one fixed argument shape and an approval dialog. Do not widen `git_run`. Say yes or no.
2. **Multi-machine decisions 4, 5, 6** (hub machine, Tailscale, Windows Task Scheduler). Your answers are needed before Phase 2 identity work. I will present them with a recommendation when we reach Priority 3.
3. **Data migration for valid-time facts** (1E). I will propose an additive format that old files still read.

## 7. Progress log

- 2026-12-27, 1A-1 built on `claude/phoenix-recovery`: read-only run log scan at start (`runlog::scan`, `runlog_scan`, `src/phoenix.ts`), palette command "Review interrupted actions". Gate PASS, GEA standard VERIFIED. Independent review (CRITIC, sonnet) found 7 issues; all fixed. NOT RUN in the real app yet (needs the local machine).
- You approved the narrow restore command (1A-3) on 2026-12-27. Not built yet.
- 2026-12-27, 1A-3 built on `claude/phoenix-restore`: narrow `git_restore` command (floor worktrees only, four fixed git steps, only a saved checkpoint tree), restore flow with an approval dialog, palette command "Restore floor checkpoint". Security review (AEGIS) found a floor-check escape and two other issues; fixed. Known limits: the approval is enforced by the UI, not by the command; repo smudge filters still run; the floor should have no agent writing during a restore. NOT RUN in the real app.
- Found while verifying: two GEA runs at the same time break the evidence chain order (records are named by start time, chained by write order).
- 2026-12-27, 1A-2 built on `claude/phoenix-step-recovery`: each workflow step writes effect rows to the run log. After a restart, a step with a logged outcome is settled from the log, not run again. Resume checks the skills and asks if the commit changed. Missions need no new rows: a stopped mission waits for Continue, and floor actions already log. NOT RUN in the real app.
