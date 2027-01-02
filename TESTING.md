# Testing

This file lists how Gideon is checked today, what the automated tests cover, and what they do not cover. A check that did not run is reported as NOT RUN.

## Commands

| Command | What it does | Notes |
|---|---|---|
| `npm test` | Runs `node --test --experimental-strip-types tests/*.test.ts` | Node's built-in test runner. No extra dependencies. Needs Node 22.6 or later. |
| `npx tsc --noEmit` | Type-checks the TypeScript sources | Exit 0 means no type errors. |
| `npm run check` | Runs `scripts/check.mjs`: repo checks and vault checks | Repo checks: required docs, valid JSON, secret patterns in tracked files, nested repos. Vault checks: broken wikilinks, orphan notes, the Home link. The vault path defaults to a Windows path. Pass `--vault <dir>` to use another. |
| `npm run build` | Runs `tsc`, then `vite build` | Frontend build. |
| `npx tauri build` | Builds the Windows installer (NSIS) | Before installing, run the install safety steps in `CLAUDE.md` and check free commit memory. |

## Last recorded run

On 2026-11-16, source only (on `main` at base 2678a44, built and installed as 0.9.49; no check of the fixes in the running app), GIDEON ran these checks on the final tree:

- `npm test`: 258 tests, 258 pass, 0 fail, 0 skipped (was 236 before the bug hunt and fix pass).
- `npx tsc --noEmit`: exit 0.
- `npx vite build`: exit 0.
- `cargo test --lib -j 1`: exit 0, 30 passed, 0 failed, 0 ignored.
- `npm run check`: NOT RUN.
- Any check in the running app: NOT RUN.

Earlier, on 2026-10-25, in the repository working copy (with uncommitted changes). The working copy was still changing during the session, so the counts are for the time of each run:

- `npm test`: 78 tests, 78 pass, 0 fail (the same command gave 75 earlier that day, before the working copy changed).
- `npx tsc --noEmit`: exit 0.
- `node scripts/check.mjs repo`: 0 fail, 0 warn (run before the latest changes).
- `npm run check` vault checks: NOT RUN. The vault is not on that machine.
- `vite build`: NOT RUN.
- `cargo test`: NOT RUN. There are no Rust tests.
- `npx tauri build` and the installer: NOT RUN.

## What the test files cover

- `tests/agile.test.ts`: maps consoles, pipeline stages and missions to board columns; metrics; the work ledger.
- `tests/check.test.ts`: `scripts/check.mjs` on fixtures: wikilinks, orphans, the Home link, invalid JSON, fake keys, non-ASCII file names.
- `tests/liveness.test.ts`: detects an orphaned orchestrator after an app restart, including the grace period and the trust-prompt rule.
- `tests/outcomes.test.ts`: dispatch warnings; outcome row validation; secret redaction; log rotation; concurrent appends.
- `tests/pipeline.test.ts`: the merge gate in `src/approval.ts`; approval row validation.
- `tests/router.test.ts`: error classification; one fallback to a free model; no fallback on auth or bad-model errors; a Claude fallback is refused; which Claude Code lines count as Claude being down, and that talk about limits does not.
- `src-tauri/src/freeproxy.rs` (`cargo test --lib freeproxy`, 7 tests): model order, request and reply translation, stream events, the small prompt for local models, a reply that ignores its tools. Live runs through a dev copy, 2026-10-31: `docs/free-mode.md`.
- `tests/sessionclock.test.ts`: the 3h, 3h15, 3h30 and 3h45 steps; wall-clock timing; no step repeats.
- `tests/taskstate.test.ts`: legal and illegal transitions; mappings from the older state enums; dependency cycle detection.
- `tests/orchestrator-graph.test.ts` (added 2026-11-16, source only): the dependency gate (a failed dependency blocks), the escalation rule that never downgrades, duplicate worker id suffixes, cycle breaking, diff clipping, and when a text-only reviewer needs a human.
- `tests/patterns.test.ts` (added 2026-11-22, Phase 0 of the second-brain plan): pattern entries mirrored to the vault drop copied brief fields, over-long entries and secrets; board names become one safe vault folder; `mission.ts` writes run logs and patterns under `Gideon/Projects/<board>/`.
- `tests/memory.test.ts` and the Rust `parity_memorycli.rs` (the old `tests/memorycli.test.ts` moved to Rust in 0.9.60) (added 2026-11-22, Phase 1 of the second-brain plan): memory proposals are validated; evidence sets the status (verified, inferred, proposed); a weaker or equal claim conflicts instead of overwriting; user-approved rules cannot be superseded by agents; the event log hash chain verifies; `gideon memory propose|correct|get|list|conflicts` writes notes under `Gideon/Memory/`, scopes reads to this project plus global, never approves, refuses `--kind user` and claims or refs that look like secrets, keeps global memories proposed, never rewrites a user-approved note, stops on a read error instead of truncating the event log, refuses new writes past 2000 notes, and serializes concurrent writes; the command palette's "Migrate patterns" turns Patterns.md entries into pattern memories (dry run first, asks before writing; user-only, an agent's `gideon memory migrate-patterns` is an unknown verb; Rust test `src-tauri/gideon-core/tests/migrate_patterns.rs`). Not tested: the real Tauri file commands behind `MemoryIo`.
- `tests/memorytab.test.ts`, the Rust `parity_recall.rs` and `recall_quality.rs` (the old `tests/recall.test.ts`) and the Phase 2 cases in `parity_memorycli.rs` (added 2026-11-22, Phase 2): recall never serves superseded, retracted, proposed or unapproved notes, stays in this project plus global, keeps the pack under 1,500 tokens, marks conflicts, and ranks a 41-note fixture vault at hit@5 10/10 (`tests/fixtures/recall-vault/`, gate in `src-tauri/gideon-core/tests/recall_quality.rs`: at least 8 of 10); `gideon memory search`; the pack reaches GIDEON, Team run and the pipeline (source checks); the user-only actions approve, keep one, keep both, undo and retract keep the chain valid, refuse stale states, never revive a retracted note, and are not reachable from the agent CLI; planted, duplicate or multi-line notes are not read; `index.md` is regenerated on every change; Memory tab filters and per-state buttons. Not tested: the Memory tab in the running app.
- `tests/taskrecord.test.ts` and `tests/taskcontinuity.test.ts` (added 2026-11-22, Phase 3): task records from GIDEON, Team run and pipeline fixtures; illegal state changes refused; the vault task note follows `Templates/Task note.md`, renders the same twice and always has "Next action (resume cold)" while unfinished, written only from fixed text and the request; agent text is redacted, one line and escaped; note paths are safe and unique per task; HANDOFF.md keeps everything outside its generated block (fences, front matter, CRLF); GIDEON writes a record on finish, cap, 3h15 handoff, a dead console and a restart; Continue reads `.paddock/tasks/CURRENT.md` first. Not tested: killing Gideon mid-task and pressing Continue in the running app.
- `tests/evidence.test.ts` Phase 4 cases and the "Phase 4 wiring" test in `tests/taskcontinuity.test.ts` (added 2026-11-25): numbered `AC-n:` criteria are parsed from a brief; only tester and reviewer EVIDENCE rows count, never the coder's; a seeded task with 3 criteria where one has no verifier row ends "unverified" and names it; 3 PASS rows end "verified"; any FAIL row ends "failed"; tasks without criteria keep the old rule; GIDEON stores the criteria at dispatch, and the task record lists one row per criterion. Not tested: a live mission where the tester and reviewer actually write the rows.
- `tests/ui-pendingsave.test.ts` (added 2026-11-16, source only): Markdown note autosave in `src/pendingsave.ts`: a failed save is kept and retried, a switch of note keeps each note's own path, and an edit made during a write is not cleared by the older write.

## Rust core (`gideon-core`, `cargo test -p gideon-core`)

Run with `CARGO_BUILD_JOBS=2` on this PC (linker out-of-memory otherwise). On 2026-12-07, in the worktree for slice 3: exit 0, 52 tests pass (5 unit, 3 `parity`, 12 `parity_core`, 8 `parity_learning`, 5 `parity_memorycli`, 3 `parity_recall`, 4 `parity_taskrecord`, 3 `parity_outcomes`, 2 `parity_usage`, 3 `migrate_patterns`, 1 `recall_quality`, 3 `scan_linear`). `npm test` on the same tree: 362 TS tests, 361 pass, 1 fail (`csp.test.ts`, onnxruntime-web is not installed in the worktree; known). Parity tests load frozen JSON from `tests/fixtures/parity/` (made once from the old TS) and must match it byte for byte.

- Slice 1 (memory): `parity.rs`, `parity_core.rs`, `parity_recall.rs`, `parity_memorycli.rs`, `parity_learning.rs` (fixtures `memory/`, `recall/`, `memorycli/`, `learning/`; their generators were removed with the TS, so those fixtures are frozen and not regenerated). `recall_quality.rs` is the retrieval gate: 41-note vault, 10 queries, hit@5 at least 8 of 10 (now 10/10). `migrate_patterns.rs`: the user-only palette command "Migrate patterns" (dry run, write, and an agent cannot reach it).
- Slice 2 (task records): `parity_taskrecord.rs` (73 records through note, path, Current-state block, JSON, file name, next action and outcome label; 17 file names; 128 HANDOFF.md merges; 13 file-write sequences of the old `writeTaskFiles`) and `parity_outcomes.rs` (200 row validations, 9 hashes, 24 appender scenarios: chain, rotation, read errors, clock reads). Regenerate with `npm run parity:gen:task` (`tests/parity/gen-taskrecord.ts`, `gen-outcomes-append.ts`, which run the TS functions that stay in `src/`). Accepted divergence: where JS cuts a surrogate pair in half at a length limit it keeps a lone surrogate; Rust drops that half (unit test in `taskrecord.rs`).
- Slice 3 (usage): `parity_usage.rs` (61 summary cases: zero and huge tokens, unknown and dated models, cache tokens, several days and DST, 5 h block edges, garbled and odd-shaped log lines, 24 limits-file shapes, 96 price lookups, and a check that the Rust price table equals the TS one). Regenerate with `npm run parity:gen:usage` (`tests/parity/gen-usage.ts`; its `summarize` is the contract of `usage_summary`). The sync budget helpers stay in TS. Divergences: `docs/rust-parity-checklist.md`, slice 3. Before the port, `tests/taskcap.test.ts` (10 tests) characterized the per-task token cap `checkTaskCap` and the daily gate in `give()` by running the real source cut out of `mission.ts` against fakes.
- Not tested: the Tauri commands `task_files` and `usage_summary` (`src-tauri/src/usage_cmd.rs`) and `outcome_append` (scope-checked file access in `src-tauri/src/task_cmd.rs`) at runtime; installed-app smoke test NOT RUN.

## What is not covered

- Most Rust code in `src-tauri/`. `scope.rs`, `freeproxy.rs` and `extras.rs` have tests (30 in total with `cargo test --lib`), and `npm test` also runs `npm run test:rust` (`cargo test -p gideon-core`). The `src-tauri/src/` command layer (`memory_cmd.rs`, `task_cmd.rs`) has no runtime test of its own beyond `memory_cmd.rs` unit tests; `cargo check` covers that it compiles.
- `src/main.ts` and the other DOM code. Much of the UI logic sits inside DOM mount functions that `node --test` cannot run.
- `src/orchestrator.ts`: the Team run scheduler, retries, escalation and merging. `src/taskstate.ts` defines the state table, but no runtime code uses it yet, so only the table is tested.
- Most of `src/mission.ts` and `src/pipeline.ts`. Only the session clock and the merge gate are tested.
- End-to-end scenarios A to G in the master plan. The audit records one manual run each for B, C and F, and none for A, D, E and G.
- Voice (`src/voice.ts`): speech input, speech output, and the planner's JSON parsing.
- Live model calls to NVIDIA and local model server. `docs/nvmatrix.mjs` and `docs/olmatrix.mjs` are recorded-run scripts, not tests.
- Performance. There are no baselines and no regression checks.
- Continuous integration. The repository has no CI workflow.
- As of 2026-11-16, `src/mission.ts`, `src/orchestrator.ts`, `src/pipeline.ts`, `src/main.ts`, `src/command.ts` and `src/studios.ts` are covered only through extracted pure helpers and source-text checks (tests that read the module's source as text, as `tests/mission-contract.test.ts` does). Their behaviour is not checked by running the modules.

## Adding a test

1. Put the logic in a pure module under `src/`. The module must not import the DOM, `window` or `@tauri-apps/*`. Existing examples are `liveness.ts`, `outcomes.ts`, `sessionclock.ts`, `approval.ts` and `taskstate.ts`.
2. Pass I/O in as arguments. `outcomes.ts` takes an `OutcomeIo` object, and `router.ts` takes `TierDeps`. Tests pass fakes.
3. Write only erasable TypeScript: no `enum`, no namespaces, no constructor parameter properties. The runner strips types and does not compile them.
4. Create `tests/<module>.test.ts`. Import `test` from `node:test` and `assert` from `node:assert/strict`, and import the module with its `.ts` extension. The `npm test` glob picks the file up without a config change.
5. Run `npm test` and `npx tsc --noEmit`. Report the results, and report anything that did not run as NOT RUN.
- `tests/learning.test.ts` and the Rust `parity_learning.rs` (the old `tests/learningio.test.ts`) (added 2026-11-25, Phase 5): one signal never proposes; three from one session or one task never propose; a rejected proposal stays suppressed until its evidence doubles; a proposal contradicting an approved rule is flagged, not raised; a rule violated in two tasks raises one retire proposal; a 6-session replay with the same correction three times gives one proposal with three evidence links; at most 5 proposals are open; a secret is refused at intake, in the note and in the memory proposal; the module imports no fs or Tauri; writes are confined to `<vault>/Gideon/`; Approve writes a verified instruction with `approved_by` and an event row, and the claim appears in the next recall pack; Edit is checked for secrets; Reject suppresses; a retire approval retracts; every 5th finished mission runs the pass; the state file loads cleanly with malformed entries and is capped; a retire card shows its target rule and refuses a missing or retracted target; an edited claim that contradicts an approved rule is refused; approval starts applied tracking, a correction contradicting an approved rule records a violation, and two tasks of violations raise a retire proposal; only the user's chat send records corrections; "stop the dev server" style commands are not rules; `mission.ts` calls the intake and pass hooks and no agent-facing file reaches the approve functions. Not tested: the Approve / Edit / Reject buttons in the Knowledge page, the live chat-to-signal path in a running app, ambiguous corrections (the light-model check is not built), and EVOLVE drafting through a real model.
- `tests/check-vault.test.ts` (added 2026-11-25, Phase 6): the plain-JS `hashOf` and chain check in `scripts/check.mjs` agree with `hashOf` and `verifyChain` in `src/memory.ts` on a fixture; an intact `Gideon/.memory/events.jsonl` passes and a missing log is skipped silently; a tampered row fails and names its line number; a `supersedes` id with no note fails; a conflicted note with no other live conflicted partner warns, and a live pair does not; a task note under `Gideon/Projects/*/Tasks/` whose Commits section lists a sha that is not 7-40 hex warns; `checkVault` writes nothing (directory listing, mtimes and sizes identical before and after). Not tested: the real vault, a log or note set of realistic size, commits that are valid hex but unknown to the repo (git is never run), dangling `superseded_by` or `conflicts_with` ids, and Windows line endings in the log beyond a trailing carriage return.
