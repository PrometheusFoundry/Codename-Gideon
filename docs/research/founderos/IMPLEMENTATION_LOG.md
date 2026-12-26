# Implementation log

## Unit 1: skill contract (2026-12-24)
- Files: `src/skillcontract.ts` (new), `tests/skillcontract.test.ts` (new).
- Dependencies: none.
- Tests: `node --test --experimental-strip-types tests/skillcontract.test.ts` -> 9 pass. Fast gate (type-check, all tests) PASS. VERIFIED. A review found 4 defects (runOrder ignored errors and cycles, version-only skills became draft, inherited-key input check); fixed with tests.
- Full gate and Rust tests: NOT RUN.
- Open: not wired into the Agents page or `npm run check` (unit 2).

## Unit 2: skill badges on the Agents page
- Files: `src/skillcontract.ts` (`badges`), `src/agents.ts` (inventory runs one contract check over all skills, project first; Skills chips show `· draft` or `⚠` with the errors in the tooltip, dimmed when not enabled), `tests/skillcontract.test.ts`.
- Legacy skills (no contract fields) stay plain, so third-party skills with their own `status` or `version` keys do not get warnings.
- Tests: fast gate PASS (type-check, lint, architecture, tests). The UI rendering was not run in the app: NOT RUN.
- Changed from the roadmap: the `npm run check` lint is not added. `scripts/check.mjs` is plain JavaScript and cannot import the TypeScript module without a build step; revisit if a skill CLI is needed.

## Units 3 and 5 (merged): agent stats and timeline, derived from outcomes
- Files: `src/agentstats.ts` (new: `agentStats`, `timeline`), `tests/agentstats.test.ts` (new, 3 tests), feature map entry.
- Per role: runs, last run, models, tokens, verdict counts, health (new, ok, watch, failing). Failure words come from `isFail` in `agile.ts` (plus a discarded approval); a review found the first copy of that list missed `changes` and `stopped`. One newest-first timeline of readable lines.
- Tests: fast gate PASS. NOT DONE: not shown in any page yet. Next step is to show health on the hive cells and the timeline on the Activity page.

## Agent record in the Command Matrix (units 3 and 5, UI)
- Files: `src/agentstats.ts` (`crewRecord`), `src/hive.ts` (`CrewMember.record`, `crewView` third argument), `src/command.ts` (two call sites), `src/matrix.ts` (a "Record" row in the hover card: runs, failed, health).
- The Activity page already lists events from the same sources, so `timeline()` is not wired in; it stays available. Dropped from the roadmap to avoid a second list of the same events.
- Tests: fast gate PASS. The hover card in the running app: NOT RUN.

## Unit 4: workflow core
- Files: `src/workflow.ts` (new), `tests/workflow.test.ts` (new, 11 tests), feature map entry.
- Spec: steps with `id`, `do`, `needs`, `when` (run only if a needed step ended ok or failed), `approve`, `retry` (0 to 5), `onFail` (stop or continue). Checks: duplicate ids, unknown needs, cycles, bad retry, 50-step cap.
- Run state is plain JSON: `startRun`, `ready`, `begin`, `finish`, `approve` (only `who === "user"`), `resume` (an interrupted step returns to pending; its attempt still counts). All functions return a new state.
- A stopping failure halts new work on every branch; `onFail: "continue"` lets later steps run.
- NOT DONE: nothing executes a workflow yet. The orchestrator must call `ready`, run the step, and report back with `finish`; run state must be saved to a file per run; steps must name enabled skills from the skill contract. Scheduling and templates are also not done.
- Review fixes (5): approval is a separate `approved` flag set only by `approve()` (a review showed agent text in `result` could forge it); each retry asks for approval again, a resume keeps it; a failed run reports `failed`, not `waiting`; a `when: failed` handler requires `onFail: continue` on its target; a skipped need still skips its dependants; malformed specs return errors instead of throwing.
- Caller duty: `approve()` takes `who` as a plain string. The UI layer must pass "user" itself and never forward agent output.

## Workflow run store (wiring piece 1)
- Files: `src/workflowstore.ts` (new), `tests/workflowstore.test.ts` (new, 7 tests), feature map entry.
- Specs: `.paddock/workflows/<name>.workflow.json`; runs: `.paddock/workflows/runs/<id>.json` (spec snapshot plus run state). File access is injected, so no Rust change.
- `parseSpec` and `checkSkills` (every step's `do` must be an enabled skill in the registry); `parseRunFile` checks that the run matches its own spec; `list` reports unreadable run files instead of hiding them; `resumeAll` resumes runs saved as `running`.
- NOT DONE: the real file functions are not connected (the Tauri `read_text`, `write_file`, `list_dir` adapter), and no UI or executor uses the store yet (pieces 2 and 3).
- Review fixes (6): names and ids are path-safe (a run file with `../` in its id could write outside the folder); a run file must be a state `settle` could produce (no approved flag on a step that needs none, no running ahead of needs, consistent status); `saved` is required; writes are queued per run; `resumeAll` skips unchanged runs and reports failed writes; run ids carry milliseconds and a random suffix.
- Limit, by design: a plain file cannot prove who approved a step. Anyone who can edit the run file can set `approved`; the files sit in the user's own repo, inside the trust boundary. Writes are not atomic (the injected `write` decides that); the real adapter should write a temp file and rename it.

## Workflows tab (wiring piece 2)
- `src/workflowio.ts` (new): Tauri adapter using the existing `read_text`, `write_file`, `list_dir`. `describeRun` in `workflowstore.ts`.
- `src/command.ts`: "Workflow runs" panel on the Workflows page and the project Workflows tab. Runs load with the outcomes. A step waiting for approval shows an Approve button; the click handler loads the run, calls `approve(..., "user")`, saves, and appends an `approval` row (`who: user`) to the outcomes log.
- Review fixes: loads build the run list locally and assign once; a double click on Approve is one approval and one audit row (in-flight guard); `list` reads at most 100 run files per project.
- NOT RUN in the app: the panel and button were checked by type-check and tests only. Nothing starts a run yet (piece 3), so the panel is empty until a run file exists. `resumeAll` is not called at startup yet.

## Workflow executor (wiring piece 3)
- Files: `src/workflowexec.ts` (new: `startWorkflow`, `drive`), `tests/workflowexec.test.ts` (new, 6 tests), feature map entry.
- `startWorkflow` reads the saved spec, checks it and its skills against the registry, and writes the first run file. `drive` runs ready steps one at a time through an injected `StepRunner`, saving before and after each step. A throwing runner counts as a failed attempt. It stops at done, failed or waiting; after the user approves, call `drive` again. A second `drive` on the same run returns `busy`.
- Crash: a step saved as `running` goes back to pending through `resumeAll`; done steps do not run again (tested).
- NOT DONE: no real runner is connected (the orchestrator's skill call), no Start button, and `resumeAll` is not called at startup. Nothing in the app starts a run yet. Scheduling and templates are also open.
- Review fixes (5): `store.update(repo, id, fn)` loads, changes and saves in one queued job; `drive` and the Approve click use it, so a click made while a step runs is no longer overwritten by a stale copy. `drive` starts any ready step even when the run reads `waiting` (another branch needs approval). A step stuck as `running` returns `interrupted`. A failed save after a step returns `unreadable` (steps are at-least-once). `startWorkflow` refuses an existing run id.
