# Rust migration: feature-parity checklist

Written by SENTINEL, 2026-12-06. Branch `claude/project-thread-1dxdsi`, worktree `.claude/worktrees/rust`, working tree at HEAD `12b4fe1` plus uncommitted changes (slice-1 TS clean-up, and FORGE's slice-2 work in progress).
Rule from the maintainer: the TypeScript-to-Rust migration drops no feature. This file lists every user-visible feature or behaviour of each slice, where it lives, what guards it, and where it stands in Rust.

## How to read this

Result column words:

- VERIFIED: the code path exists in the working tree (I read it) and at least one test I ran covers it. For slice 1 the evidence is a Rust parity test (35 `gideon-core` tests passed) or a Node test (348 of 349 passed). For slices 2 to 6 it means the TypeScript behaviour is covered today, so it can be used as the baseline.
- UNVERIFIED: the code path exists, but no test I ran exercises it (no test, or only a source-text check, or a test that exists but I could not run).
- MISSING: no code path today (removed, never ported, or left without a caller or entry point).
- NOT RUN: the guarding test exists but needs a check I did not run (`cargo test --lib` in `src-tauri`, or the installed app).

Rust status column words: `ported+fixture` (Rust code and a frozen parity fixture), `ported untested` (Rust code, no fixture or test), `TS by design` (a sync helper that stays in TypeScript under rule 3 of `docs/rust-migration-plan.md`; proposed by me where the plan is silent, GIDEON decides), `not ported`, `MISSING`.

Slice 2 is a snapshot. FORGE was editing `src-tauri/gideon-core/src/taskrecord.rs`, `outcomes.rs`, `src-tauri/src/task_cmd.rs` and `lib.rs` while I read them. Re-run the greps in the "Re-check" section before relying on a slice-2 row.

## Run log (what I actually ran)

| Check | Result |
|---|---|
| `node --test --experimental-strip-types tests/*.test.ts` in this worktree | 349 tests, 348 pass, 1 fail. The one failure is `tests/csp.test.ts:6` (ENOENT `node_modules/onnxruntime-web/package.json`): this worktree has no `node_modules`. Environmental, not a regression. |
| `tsc --noEmit` (using `C:\Users\user\gideon\node_modules\.bin\tsc`, found by parent-folder resolution) | exit 0, no output. |
| `cargo test -p gideon-core --offline` (separate target dir in the scratchpad, so FORGE's build was not disturbed) | 35 passed, 0 failed: unit 1, `parity` 3, `parity_core` 12, `parity_learning` 8, `parity_memorycli` 5, `parity_recall` 3, `scan_linear` 3. FORGE's untracked `taskrecord.rs` compiled in that run, but it has no tests yet. |
| `cargo test --lib` in `src-tauri` (37 `#[test]`s: `memory_cmd.rs` 6, `extras.rs` 10, `scope.rs` 8, `freeproxy.rs` 13) | NOT RUN. It needs the full Tauri build (about 3 GB commit memory) and would collide with FORGE's edits. `npm test` does not run it either (`test:rust` is `-p gideon-core` only); only CI's `cargo test --lib` does. |
| `npm run check`, installed-app smoke test | NOT RUN. |

## Slice 0: setup

| Feature | Today | Tests | Rust status | Evidence | Result |
|---|---|---|---|---|---|
| Cargo workspace with `gideon-core` (no Tauri dependency) | `src-tauri/Cargo.toml`, `src-tauri/gideon-core/Cargo.toml` | the 35 tests above | done | `cargo test -p gideon-core` ran in this session | VERIFIED |
| `test:rust` runs from `npm test` | `package.json` scripts | none | done | `package.json`: `"test": "... && npm run test:rust"` | VERIFIED |
| `npm run parity:gen` regenerates the frozen fixtures | `package.json` `parity:gen` | none | ported+fixture | `package.json` `parity:gen` now runs `gen-memory-chain.ts` and `parity:gen:task`; the other slice-1 generators went with the TS, so those fixtures are frozen. Hints in `tests/common/mod.rs:8`, `parity_core.rs:7`, `parity_recall.rs:8` now say so. FORGE 2026-12-06. | VERIFIED |

## Slice 1: memory (DONE, installed as 0.9.60; TS clean-up in the working tree)

State of the TS side: `src/memory.ts` (80 lines), `memorycli.ts` (19), `learning.ts` (12) are shrunk to types, `mdSafe`, `redactMore`, `clean`, the chain helpers that `scripts/check.mjs` is tested against, and `MEMORY_HELP`. `src/learningio.ts` and `src/recall.ts` are deleted, as are `tests/recall.test.ts`, `learningio.test.ts`, `memorycli.test.ts` and four generators. Every call goes `memoryio.ts:9` -> `invoke("memory")` -> `src-tauri/src/memory_cmd.rs:110` -> `gideon-core`.

Caller grep for the deleted exports (`recall`, `packText`, `learningio`, `memoryApprovedWrite`, `patternProposals`, `steAdvice`, `memoryYaml`, `memoryIndex`, `userApproveProposal` and the rest): no importer of a deleted module is left in `src/`, `tests/` or `scripts/`, and `tsc --noEmit` is clean. The only dangling reference is the deleted script `scripts/migrate-patterns.mjs` (row S1-29).

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S1-01 | Proposal validation: type, scope, claim, source, refuses `--kind user` from an agent, refuses secrets | `gideon-core/src/memory.rs:339` `validate_proposal` | `tests/parity_core.rs:37` `validate_matches_ts` (fixture `memory/core.json`); scenario "an agent cannot claim the user's word" | ported+fixture | test run, passed | VERIFIED |
| S1-02 | Gate decisions: create, merge, supersede, conflict; a user-approved rule is never superseded by an agent | `memory.rs:438` `decide`, `:384` `status_for` | `parity_core.rs` `decide_matches_ts`; `parity_memorycli.rs:13` scenarios ("two sessions with the same claim merge", "a conflicting claim leaves both notes") | ported+fixture | passed | VERIFIED |
| S1-03 | Initial status, strength, ids, claim normalising | `memory.rs:392,397,401,407` | `parity_core.rs:47` `initial_status_and_strength_match_ts`, `:57` `new_id_matches_ts` | ported+fixture | passed | VERIFIED |
| S1-04 | User actions: approve, retract, keep one, keep both, undo; never revive a retracted note | `memory.rs:502-551`, `memorycli.rs:338` `memory_user_action`, UI `command.ts:363-381`, `memoryadmin.ts:5` | `parity_core.rs` `retract_resolve_approve_match_ts`; scenarios "user actions: approve, keep one, keep both, undo, retract", "resolving a conflict never revives a retracted partner", "retracting one side of a two-way conflict settles the other" | ported+fixture | passed. The DOM wiring in `command.ts` has no test. | VERIFIED |
| S1-05 | Event chain hash: FNV-1a over UTF-16 units of `JSON.stringify` output, byte for byte | `memory.rs:10` `hash_of`, `:99` `js_stringify`, `:419` `event_line` | `parity.rs:10,20,36` (fixture `memory/chain.json`) | ported+fixture | passed | VERIFIED |
| S1-06 | Event chain verify (tamper and truncation check) | Rust `memory.rs:106` `verify_chain`; TS `memory.ts:42` (kept for tests); JS `scripts/check.mjs:95` `chainBreak`, used by `npm run check` (`check.mjs:162`) | `parity.rs:36` `verify_matches_ts`; `tests/check-vault.test.ts` (11); `tests/memory.test.ts:36` | ported+fixture; JS check TS-side by design | passed. No in-app caller of Rust `verify_chain`; same as before the port (HEAD had none either). | VERIFIED |
| S1-07 | Note layout: serialize, parse, note path | `memory.rs:557,593,638` | `parity_core.rs` `serialize_parse_note_path_match_ts`; `tests/memory.test.ts:18` | ported+fixture | passed | VERIFIED |
| S1-08 | Redaction: `redact` (SECRETS list), `redact_more`, `has_secret`; linear time on hostile input | `memory.rs:312,323`, `outcomes.rs:13,29`; TS sync copies `memory.ts:25`, `outcomes.ts:28` | `parity_core.rs` `redact_matches_ts`, `redact_more_matches_ts`, `has_secret_matches_ts`; `scan_linear.rs` (3); `tests/memory.test.ts:29` | ported+fixture; the TS copies stay because `taskrecord.ts:6`, `patterns.ts:4`, `learning.ts:3` call them synchronously | Rust passed. The live TS copies are checked only by a few hand-written cases, not by the fixture (the generators that replayed it are gone). | VERIFIED (Rust) / UNVERIFIED (TS-vs-Rust drift guard) |
| S1-09 | `mdSafe` escaping of hostile Markdown | `memory.rs:275`; TS `memory.ts:19` | `parity_core.rs` `md_safe_matches_ts`; `memory.test.ts:29` | ported+fixture | passed | VERIFIED |
| S1-10 | Memory tab: list, status chips with counts, project filter, search, "Waiting for you", conflict groups, per-state buttons, Refresh | `command.ts:355-407,1127-1130`, `memorytab.ts:10-67` | `tests/memorytab.test.ts` (6, pure helpers) | TS UI by design | helpers passed; DOM rendering and clicks have no test | VERIFIED (helpers) / UNVERIFIED (DOM) |
| S1-11 | Memory tab warns about notes edited outside Gideon ("cannot be read") | `command.ts:401`; Rust `memorycli.rs:93` `load_all`, `memory_cmd.rs:76` | scenario "a hand-edited, planted duplicate or misplaced note is counted unreadable"; `memory_cmd.rs` test `all_uses_the_field_names_of_the_ts_memory_type` | ported+fixture | scenario passed; `memory_cmd.rs` test NOT RUN | VERIFIED |
| S1-12 | Proposals section: new-rule and retire cards, Approve, Edit then approve, Reject | `command.ts:359,383-386`, `memorytab.ts:70` `proposalView`; Rust `learningio.rs:173,210` | `memoryadmin.test.ts:28`; learning scenarios "approve writes a verified instruction...", "edit before approving is validated", "reject suppresses...", "a retire proposal approves through retract" | ported+fixture | passed | VERIFIED |
| S1-13 | Mission memory pack (recall) reaches GIDEON, Team run and the pipeline | `memoryio.ts:20` `memoryPackFor`, `main.ts:3104,3162,3194`, `mission.ts:349`, `orchestrator.ts:172`, `pipeline.ts:133`; Rust `memory_cmd.rs:78` op `pack`, `recall.rs:56,111` | `parity_recall.rs` (3, over 60 cases); `memory_cmd.rs` test `pack_finds_a_memory_and_never_fails` | ported+fixture | Rust passed. The 3 s timeout that sends a task without memory (`memoryio.ts:23`) has no test. | VERIFIED (pack) / UNVERIFIED (timeout) |
| S1-14 | Recall quality gate: 41-note fixture vault, 10 queries, hit@5 at least 8 of 10 | was `tests/recall.test.ts:156` (deleted). `tests/fixtures/recall-vault/` still exists. | none: `grep -rn recall-vault tests src-tauri` finds no reference | ported+gate | `src-tauri/gideon-core/tests/recall_quality.rs` over `tests/fixtures/recall-vault/`: `cargo test -p gideon-core --test recall_quality` printed `hit@5 = 10/10`, passed (gate: at least 8 of 10). FORGE 2026-12-06. | VERIFIED |
| S1-15 | Recall rules: never serves superseded, retracted, proposed or unapproved notes; this project plus global only; at most 8 items and 1,500 tokens; conflicts flagged | `recall.rs:56-100`, constants `:7-10` | `parity_recall.rs:14` `recall_matches_ts` (groups of cases frozen from the deleted `recall.test.ts` scenarios) | ported+fixture | passed (output equality with the old TS) | VERIFIED |
| S1-16 | `gideon memory propose / correct / get / list / conflicts / search` | `main.ts:2811-2813` -> `memoryio.ts:12` -> `memory_cmd.rs:68` -> `memorycli.rs:255` `memory_command` | `parity_memorycli.rs:13` (26 scenarios) | ported+fixture | passed | VERIFIED |
| S1-17 | `gideon memory compact`: memory.yaml compaction (0.9.58) | `memorycli.rs:142` `memory_yaml`, `:306` verb, `:191` `refresh_index` rewrites per-scope `memory.yaml` on every change | `parity_memorycli.rs:16` `index_and_yaml_match_ts`; scenarios "compact: YAML with a conflict, a proposed rule and a stale entry", "index.md and memory.yaml are refreshed for every scope" | ported+fixture | passed | VERIFIED |
| S1-18 | memory.yaml validator (0.9.58) | `scripts/check.mjs:123` `validateMemoryYaml`, called `:166` | `tests/check-vault.test.ts:95-` (11 tests; YAML cases are frozen outputs of the old TS `memoryYaml`) | JS by design (read-only vault check) | passed. Nothing validates the Rust output live; equality to the frozen output is the proof. | VERIFIED |
| S1-19 | STE advisory on propose (0.9.58): appended to the reply, never blocks | `memorycli.rs:56` `ste_advice`, `:80` `ste_note`, applied `:81` | `parity_memorycli.rs:24` `ste_advice_matches_ts`; scenario "STE advice is appended and never blocks" | ported+fixture | passed | VERIFIED |
| S1-20 | `gideon memory` help text | live TS copy `memorycli.ts:6` (printed by `main.ts:2702`); Rust copy `memorycli.rs:25` | `parity_memorycli.rs:18` checks Rust only, against the frozen text | two copies | One-off check by me: the TS copy equals the frozen text today. No test ties the TS copy to anything, so an edit to either copy can drift. | UNVERIFIED |
| S1-21 | `Gideon/Memory/README.md` written once; `index.md` regenerated | `memorycli.rs:38,121,191` | `parity_memorycli.rs:19`; scenario "correct keeps type, scope and subject; README once" | ported+fixture | passed | VERIFIED |
| S1-22 | Learning intake: a correction typed in the user's chat becomes a signal; chatter and agent text do not | `mission.ts:347` `recordCorrection`, `memoryio.ts:15`; Rust `learningio.rs:119,126`, `learning.rs:105` | scenario "intake records a high correction, ignores chatter"; `memoryadmin.test.ts:22` (source-text: only the chat send passes `fromUser`) | ported+fixture | passed | VERIFIED |
| S1-23 | Learning pass on every 5th finished mission, reads the outcomes log only when due | `mission.ts:706` `missionFinished`, `memoryio.ts:17`; Rust `learningio.rs:152`, `learning.rs:202`, `LEARN_EVERY` | scenarios "the 5th mission runs the pass", "...no outcomes, a broken state file and odd rows"; `memory_cmd.rs` test `mission_finished_reads_the_log_only_when_due_and_vault_checks` | ported+fixture | scenarios passed; the `memory_cmd.rs` test NOT RUN | VERIFIED |
| S1-24 | Failure outcomes become proposals; a correction that contradicts an approved rule records a violation; two violating tasks raise a retire proposal | `learning.rs:140,171-188,263`, `learningio.rs:133,141` | scenarios "failure outcomes become proposals through runPass", "a correction that contradicts an approved rule records a violation..." | ported+fixture | passed | VERIFIED |
| S1-25 | Learning state is capped and sanitized; every write stays under `<vault>/Gideon/` | `learningio.rs:21,64,89` | `parity_learning.rs:92` `sanitize_and_guard_match_ts`; scenario "every write stays under Gideon" | ported+fixture | passed | VERIFIED |
| S1-26 | `clean` text filter (zero-width, bidi, control chars, secrets), run synchronously by the Memory tab | TS `learning.ts:12`; Rust `learning.rs:74` | `tests/learning.test.ts:7`; `parity_learning.rs:18` | dual copy (sync) | both passed | VERIFIED |
| S1-27 | Only the user can approve: no agent-facing path reaches the approve ops | `memoryadmin.ts:1`; `memoryio.ts` has none | `memoryadmin.test.ts:9` (source-text); scenario "the CLI cannot approve" | ported+fixture | passed. This is a source-text check; the Rust `memory` command accepts every op from any webview code. Same trust level as before the port. | VERIFIED |
| S1-28 | Pattern notes mirrored to the vault: `cleanPatterns`, `projectFolder`, `vaultProjectDir` | TS `patterns.ts:17,33` (sync, `mission.ts:588`); Rust `patterns.rs:28`, `memory.rs:625` | `tests/patterns.test.ts` (8); `parity_memorycli.rs:28` `patterns_match_ts` | dual copy (sync, by design) | passed | VERIFIED |
| S1-29 | patterns.md to pattern memories migration (`migrate-patterns`) | `scripts/migrate-patterns.mjs` deleted (staged `D`). Rust `memorycli.rs:316` `pattern_proposals` has no caller: no op in `memory_cmd.rs:67-93`, no CLI verb, only `parity_memorycli.rs:34` calls it. | none | ported+test | User-only command palette item "Migrate patterns" (`command.ts` `migratePatterns`, `memoryadmin.ts`) over the `memory` op `migrate` (`memorycli.rs` `migrate_patterns`, dry run first, then asks before writing; `by` = `user`). Deliberately not a `gideon memory` verb (AEGIS F1). Test `tests/migrate_patterns.rs` (3 passed): dry run writes nothing, write makes one `pattern` note, and an agent's `migrate-patterns` or `migrate` verb gets the help text and writes nothing. README.md:629, README.fr.md:629 no longer name the script; TESTING.md:49 and the second-brain plan:38 name the palette command. FORGE 2026-12-06. | VERIFIED |
| S1-30 | Vault must sit inside the allowed folders; empty vault answers per op | `memory_cmd.rs:101` `check_vault`, `ScopedIo` `:22` | `memory_cmd.rs` test `mission_finished_reads_the_log_only_when_due_and_vault_checks` | ported untested at core level | NOT RUN (needs `cargo test --lib`) | NOT RUN |
| S1-31 | One memory operation at a time (replaces the TS `serial()` lock) | `memory_cmd.rs:13,116` | none. The TS test that proved concurrent writes serialize was deleted with `memorycli.test.ts`. | ported untested | Nothing exercises two overlapping `memory` calls. | UNVERIFIED |
| S1-32 | A panic inside a memory op becomes an error, not a crash | `memory_cmd.rs:121` `catch_unwind` | none | ported untested | no test | UNVERIFIED |
| S1-33 | Stale references to deleted files (docs and comments only) | `memoryadmin.ts:1`, `main.ts` comment at the control-center composer ("see learningio.test"), `TESTING.md` lists `memorycli.test.ts`, `recall.test.ts`, `learningio.test.ts` | n/a | n/a | `memoryadmin.ts:1`, the `main.ts` comment and TESTING.md now name the Rust tests that replaced the deleted files. FORGE 2026-12-06. | VERIFIED |

Slice 1 verdict: every memory feature still has a code path. Two items are missing (S1-14 quality gate, S1-29 migration entry point), plus the stale `parity:gen` script in slice 0. Four items have no guard (S1-20, S1-31, S1-32, and the TS half of S1-08).

## Slice 2: task records (IN PROGRESS, FORGE editing; snapshot)

Rust today in the snapshot: `gideon-core/src/taskrecord.rs` (untracked) has `next_action`, `task_note_path`, `outcome_label`, `render_task_note`, `current_state_block`, `merge_handoff`, `serialize_record`, `task_file_name`, `write_task_files`. `outcomes.rs` (modified) has `build_row`, `line_hash`, `append_row`, `FileIo`. `src-tauri/src/task_cmd.rs` (untracked) is registered in `lib.rs:334` as `task_cmd::task_files` and `task_cmd::outcome_append`. No fixtures directory exists yet for slice 2 (`tests/fixtures/parity/` has only `learning`, `memory`, `memorycli`, `recall`), and `gideon-core/tests/` has no slice-2 test.

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S2-01 | Task state table: legal and illegal transitions, terminal states | `taskstate.ts:3-26` | `taskstate.test.ts` (5) | not ported | passed | VERIFIED |
| S2-02 | Mappings from old enums (worker, mission, pipeline) and phases | `taskstate.ts:29-50` | `taskstate.test.ts:19,32` | not ported | passed | VERIFIED |
| S2-03 | Dependency cycle find, graph fix, dependency gate, never-downgrade rung, diff clip, human-needed rule | `taskstate.ts:53-104`; callers in `orchestrator.ts` run synchronously | `orchestrator-graph.test.ts` (6), `taskstate.test.ts:25` | TS by design (scheduler helpers, belong with slice 5) | passed | VERIFIED |
| S2-04 | New record and legal state advance | `taskrecord.ts:37,48` | `taskrecord.test.ts:57` | not ported | passed | VERIFIED |
| S2-05 | Record from a GIDEON mission (verified, unverified, failed, capped, stopped) | `taskrecord.ts:71`, caller `mission.ts:554` | `taskrecord.test.ts:12,19,25,30` | not ported | passed | VERIFIED |
| S2-06 | Record from a Team run | `taskrecord.ts:98`, `orchestrator.ts:253` | `taskrecord.test.ts:39` | not ported | passed | VERIFIED |
| S2-07 | Record from a pipeline run | `taskrecord.ts:120`, `pipeline.ts:109` | `taskrecord.test.ts:47` | not ported | passed | VERIFIED |
| S2-08 | Git numstat and log folded into the record | `taskrecord.ts:140`, `mission.ts:557` | `taskrecord.test.ts:77` | not ported | passed | VERIFIED |
| S2-09 | "Next action (resume cold)" for every unfinished state | `taskrecord.ts:158` | `taskrecord.test.ts:68` | ported+fixture | `parity_taskrecord.rs` `render_matches_ts` (73 records, every state) compares `next_action` byte for byte. Mutation check: one character changed in `next_action`, test failed, restored, passed. | VERIFIED |
| S2-10 | Task note path: safe, unique per task | `taskrecord.ts:185` | `taskrecord.test.ts:85` | ported+fixture | `parity_taskrecord.rs` against `tests/fixtures/parity/taskrecord/render.json` (records, 17 file names, 128 HANDOFF merges); passed. | VERIFIED |
| S2-11 | Outcome label (VERIFIED, PARTIALLY VERIFIED, ...) | `taskrecord.ts:199` | `taskrecord.test.ts:12,19` | ported+fixture | `parity_taskrecord.rs` against `tests/fixtures/parity/taskrecord/render.json` (records, 17 file names, 128 HANDOFF merges); passed. | VERIFIED |
| S2-12 | Task note rendering (section order, redaction, one-line escaping) | `taskrecord.ts:207` | `taskrecord.test.ts:85,119,126` | ported+fixture | `parity_taskrecord.rs` against `tests/fixtures/parity/taskrecord/render.json` (records, 17 file names, 128 HANDOFF merges); passed. | VERIFIED |
| S2-13 | HANDOFF.md generated block, rest of the file kept (fences, front matter, CRLF) | `taskrecord.ts:242,268` | `taskrecord.test.ts:97` | ported+fixture | `parity_taskrecord.rs` against `tests/fixtures/parity/taskrecord/render.json` (records, 17 file names, 128 HANDOFF merges); passed. | VERIFIED |
| S2-14 | Record JSON serialize and parse | `taskrecord.ts:281,287` | `taskrecord.test.ts:111` | ported+fixture | `parity_taskrecord.rs` against `tests/fixtures/parity/taskrecord/render.json` (records, 17 file names, 128 HANDOFF merges); passed. | VERIFIED |
| S2-15 | Write task files: `.paddock/tasks/<id>.json`, vault task note, `CURRENT.md` and HANDOFF.md refresh for GIDEON tasks, best effort | `taskio.ts:19` | `taskcontinuity.test.ts:8-37` are source-text checks only | ported+fixture | `write_task_files` (`taskrecord.rs`), commands in `task_cmd.rs`, registered in `lib.rs`. `parity_taskrecord::write_task_files_matches_the_old_taskio_sequence` replays 13 write sequences of the old `writeTaskFiles` (with and without vault, HANDOFF.md, each write failing); passed. Runtime of the Tauri command in the app: NOT RUN. | VERIFIED (core) / NOT RUN (app) |
| S2-16 | Continue from handoff reads `.paddock/tasks/CURRENT.md` first | `mission.ts:216` `CONTINUE_TASK` | `taskcontinuity.test.ts:19` (source-text) | TS UI by design | source-text only | UNVERIFIED |
| S2-17 | Outcome row validation: kinds, keys, ranges, approval verdicts, `who` | `outcomes.ts:56` `buildRow` | `outcomes.test.ts:42-85` | ported+fixture | `parity_outcomes::build_row_matches_ts`: 200 row cases, valid and rejected with the same error text; passed. | VERIFIED |
| S2-18 | Row redaction (SECRETS list, control chars, non-ASCII spliced in) | `outcomes.ts:28-33` | `outcomes.test.ts:58,69,85` | ported+fixture (`outcomes.rs:13,29`, `parity_core` redact cases) | passed | VERIFIED |
| S2-19 | Appender: serialized writes, rotation at 1.5 MB to unique archives, read error leaves the log alone, `.paddock/.gitignore` | `outcomes.ts:93-123`, `outlog.ts:5` | `outcomes.test.ts:124,138,146,153,180` | ported+fixture | `parity_outcomes::append_matches_ts`: 24 scenarios (chain, rotation, unique archives, read errors, failing writes, clock reads, write order); passed. `outcome_append` command in `task_cmd.rs`; app runtime NOT RUN. | VERIFIED (core) / NOT RUN (app) |
| S2-20 | Tamper-evident run log: `prev` = SHA-256 of the previous line; legacy prefix accepted; chain continues across rotation (0.9.59) | `outcomes.ts:39,43,107`; command "Verify run log" `main.ts:854` | `outcomes.test.ts:164,180`; the command wiring has no test | `line_hash` ported+fixture; `verify_chain` TS by design | `parity_outcomes::line_hash_matches_ts` and the chain in the append scenarios match the TS byte for byte, so the TS `verifyChain` reads Rust output. `verifyChain` stays in TS (async UI command). | VERIFIED |
| S2-21 | Dispatch warnings (`model-not-passed`, `inherit-model`, `expensive-model`), warn only | `outcomes.ts:9`, caller `mission.ts:601` inside a sync hook | `outcomes.test.ts:9-35` | TS by design (plan rule 3) | passed | VERIFIED |
| S2-22 | Completion evidence: tester and reviewer verdicts, `AC-n` criteria, evidence rows, git snapshot, stale report, labels | `evidence.ts:29-124`; sync callers `mission.ts:561-704` | `evidence.test.ts` (21), `taskcontinuity.test.ts:49` | TS by design (sync callers, plan rule 3); confirmed by GIDEON | passed | VERIFIED |
| S2-23 | Permission prompt detection `isAsking` (edit, create, overwrite prompts added in 0.9.59) | `stall.ts:35`; sync callers `mission.ts:359,435,441,446,474,512`, `orchestrator.ts:407`, `pipeline.ts:189` | `stall.test.ts:6,46` | TS by design (sync callers, plan rule 3); confirmed by GIDEON | passed | VERIFIED |
| S2-24 | Worker stopped without a report: ignore, retry, alert | `stall.ts:41`, `orchestrator.ts:443` | `stall.test.ts:12,17` | TS by design (sync callers, plan rule 3); confirmed by GIDEON | passed | VERIFIED |
| S2-25 | Loop guard: repeated or ping-pong tool calls, one nudge then one alert (0.9.59) | `stall.ts:47-69`, wiring `orchestrator.ts:398-415` | verdict logic `stall.test.ts:25,33,40,46`; the wiring (one nudge per episode, only into an idle console with no prompt, one alert) has none | TS by design (sync callers, plan rule 3); confirmed by GIDEON | logic passed; wiring UNVERIFIED | VERIFIED (logic) / UNVERIFIED (wiring) |
| S2-26 | Session clock: assess at 3 h, handoff 3 h 15, missed 3 h 30, stop 3 h 45; messages only when quiet | `sessionclock.ts:75`, caller `mission.ts:513` | `sessionclock.test.ts` (14), `recovery.test.ts` D6.3 | TS by design (sync callers, plan rule 3); confirmed by GIDEON | passed | VERIFIED |
| S2-27 | 4-hour cap helpers: `pastLimit`, `overLimit`, `startOrNow`, `migrateClock` | `sessionclock.ts:84-93`; callers `mission.ts:262,273,352,375`, `main.ts:2495`, `orchestrator.ts:348`, `pipeline.ts:84,179` | `sessionclock.test.ts`, `recovery.test.ts` D6.2 | TS by design (sync callers, plan rule 3); confirmed by GIDEON | passed | VERIFIED |

## Slice 3: usage and budget (done in the worktree, 2026-12-07; not installed)

Decision (plan rule 3). **Moves to Rust** (`gideon-core/src/usage.rs`, command `usage_summary` in `src-tauri/src/usage_cmd.rs`): everything the Usage page computes asynchronously once a minute: the Claude transcript scan result, the LLM log read and parse (`parseUsageLog`), the limits-file read and view, the price lookup and cost, per-model totals, the 5 h and 7 d windows, per-day buckets and per-model last-used and failure facts. `command.ts` makes one call and renders the summary. **Stays TS** (sync callers, or no caller that needs Rust): `budgetLevel`, `taskBudgetVerdict`, `budgetMessage`, `startOfLocalDay`, `claudeSpend`, `isFreeModelId` (`mission.ts` sync paths, `home.ts`, `command.ts` todaySpent), `tally` (no production caller; unchanged, still tested), `models.ts` (MODELS, `isFree`, `modelInfo`, PRICES: `router.ts` sync, the model table), `dayBounds` (new, local time and DST stay in one place), `liveLimits`, `checkTaskCap` and the daily gate in `give()`. The price table exists twice; `parity_usage::price_table_and_lookups_match_ts` fails if they differ. `claudeRows`, `priceFor`, `costOf`, `totals`, `byDay`, `window5h`, `window7d`, `limitsView` and `parseUsageLog` stay exported in TS (tests and parity reference; delete in the follow-up PR after the install check).

Fixture: `tests/fixtures/parity/usage/summary.json` (about 500 KB; 61 summary cases and 96 price lookups), made by `npm run parity:gen:usage` (`tests/parity/gen-usage.ts`, whose `summarize` is the contract of the command). Rust test: `src-tauri/gideon-core/tests/parity_usage.rs`. Numbers compare as f64 (JS writes 10, Rust 10.0); key order is ignored.

Accepted divergences (5 and 6 were fixed after review):
1. A model or provider name that is a number prints in Rust's format outside 1e-6..1e21 (JS uses exponent form). Real ids are strings.
2. Model ids that are canonical array indexes ("42") sort first in a JS object, so TS adds their costs first; Rust adds in first-seen order. Costs of such ids are 0 in practice.
3. A log line with a lone surrogate escape or a number out of f64 range fails serde_json and is skipped; JS keeps the first and zeroes the second. Skipped lines only.
4. A sum that overflows to Infinity is null in JSON on both sides; not in the fixture.
5. FIXED (CRITIC review): a failed Claude scan reuses the last good rows (`usage_cmd.rs` `rows_or_last`, unit-tested: Ok stores, Err reuses, first Err is empty), as at HEAD; `scanFailed` stays true. The LLM log is always fresh.
6. FIXED (CRITIC review): the page ages the limits view and the 5 h `live` flag (`liveLimits`) and rescans at local midnight (`command.ts` timer); only a window edge can still be up to 60 s old. `usage_summary` takes at most 31 day windows (the page sends 7).
7. TS quirk kept out of scope: a model id such as "constructor" or "__proto__" corrupts the TS `totals` object (it indexes a plain object). Rust has no such issue. Real ids never do this.

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S3-01 | Read the LLM usage log (seconds in file, ms in rows, garbled lines skipped) | `budget.ts:88`; Rust `usage.rs` `parse_usage_log` | `budget.test.ts:13,52`, fixture cases (garbled, CRLF, odd shapes, unicode, duplicate keys) | ported+fixture | `parity_usage::summary_matches_ts` passed | VERIFIED (core) / NOT RUN (app) |
| S3-02 | Token tally per provider since a cutoff; Claude from mission history | `budget.ts:103` | `budget.test.ts:21` | TS by design (no production caller) | passed | VERIFIED |
| S3-03 | Daily budget level: off, ok, warn at 80%, stop at 100% | `budget.ts:116`; callers `command.ts:332`, `mission.ts:340`, `home.ts:73` (sync) | `budget.test.ts:31` | TS by design (sync) | passed | VERIFIED |
| S3-04 | Budget messages and the Home header strip | `budget.ts:123`, `home.ts:73` | `budget.test.ts:41,56`, `home.test.ts:22` | TS by design | passed | VERIFIED |
| S3-05 | Daily gate in `give()` (refuse or warn when the day's tokens are over) | `mission.ts:337-340` | NEW `taskcap.test.ts` (3 tests; runs the real lines cut from `mission.ts`) | TS by design | passed | VERIFIED |
| S3-06 | Claude-only spend: free family excluded, empty map counts everything (fails closed) | `budget.ts:130` `claudeSpend` | `budget.test.ts:61`, `taskcap.test.ts` | TS by design | passed | VERIFIED |
| S3-07 | Free model id test | `budget.ts:136` | `budget.test.ts:62-68` | TS by design | passed | VERIFIED |
| S3-08 | Per-task Claude token cap, alerts at 80% and 100%, never stops the task (0.9.59) | `budget.ts:120`, `mission.ts:727` `checkTaskCap` | `budget.test.ts:71`; NEW `taskcap.test.ts` (7 tests: off cases, silent under 80%, one warn then one ring at 100%, no repeat, jump to stop, free and cached tokens and pre-base tokens excluded, unknown family counts, reset allows a new warn) | TS by design | passed; the tests run the real function source, so a code change changes them | VERIFIED |
| S3-09 | Claude usage rows, cost estimate, totals, per-day buckets, 5 h and 7 d windows, limits file view | `usage.ts`; UI `command.ts` | `usage.test.ts` (28), fixture | ported+fixture (`usage.rs`, `usage_summary`) | `parity_usage` passed; mutation check below | VERIFIED (core) / NOT RUN (app) |
| S3-10 | Price table and model registry (`isFree`, `modelInfo`, `PRICES`) | `models.ts` | `models.test.ts` (5), `usage.test.ts`, price drift test | TS by design; Rust copy checked against the TS table | passed | VERIFIED |
| S3-11 | Rust usage scan, LLM log read and write | `extras.rs` `usage_scan`, `usage_llm_log`, `usage_log_write` | `extras.rs` `usage_tests` | already Rust; `usage_summary` calls scan and log read; `ClaudeRow` fields made `pub(crate)` | app-crate `cargo check` exit 0; `cargo test --lib` NOT RUN | PARTIALLY VERIFIED |
| S3-12 | Usage page reads one summary; limits read through the scope-checked `read_text_in` | `command.ts` `usageScan` | `usage.test.ts` source-text test; `dayBounds`, `liveLimits` tests | wired | page in the running app NOT RUN | UNVERIFIED (app) |

Mutation check (core): changing `>=` to `>` at the 5 h block restart, `>` to `>=` at the limits reset, an Opus 5 price, and the `ok` rule of the log each made `parity_usage` fail; all restored. The first mutation survived until the case "a row exactly 5 h after the block start" was added.

## Slice 4: router (planned)

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S4-01 | Tier routing light, general, strong, brain; one free fallback; no paid fallback | `router.ts:135` `askTier` | `router.test.ts:32-67`, `recovery.test.ts` D6.1 | not ported | passed | VERIFIED |
| S4-02 | Error classes: auth, bad model, rate limit, transient | `router.ts:89` `classifyError` | `router.test.ts:20`, `recovery.test.ts:42` | not ported | passed | VERIFIED |
| S4-03 | Chat order (Opus, local, NVIDIA; free mode skips Opus) and a 120 s cap per external model | `router.ts:155,163` | `router.test.ts:83`, `recovery.test.ts:25,30,38` | not ported | passed | VERIFIED |
| S4-04 | Provider cooldown: per-model circuit breaker, half-open probe, expiring probe, config errors do not trip it (0.9.59) | `router.ts:102-120,126` | `router.test.ts:91,103` | not ported | passed. A timeout counted as a failure (`router.ts:171`) is not asserted by `router.test.ts:83`, which only checks the cut-off. | VERIFIED (breaker) / UNVERIFIED (timeout counts) |
| S4-05 | Claude Code "down" detection from screen lines | `router.ts:187` `claudeDown` | `router.test.ts:9`, `recovery.test.ts:16` | not ported | passed | VERIFIED |
| S4-06 | Free-mode failover, probe at 5, 10, 20, 30 min, back to Claude | `router.ts:195-221` | none | Rust side exists: `freeproxy.rs:27` `free_mode`, `:65` `claude_probe` | `freeproxy.rs` tests NOT RUN; the TS timer logic has none | UNVERIFIED |
| S4-07 | Transports: NVIDIA, local model server (retry at 4096 context), Antigravity | `router.ts:29,44,57` | `router.test.ts:67,79` (Antigravity ids and fallback refusal only) | Rust `extras.rs:1091` `nvidia_post` | NVIDIA and local model server paths have no test | UNVERIFIED |
| S4-08 | `gideon llm light|general|strong|<model>` | `main.ts:2808` | none | not ported | no test | UNVERIFIED |
| S4-09 | Model test page (`testModels`) | `router.ts:224` | none | not ported | no test | UNVERIFIED |
| S4-10 | Task classifier and routing hint | `classify.ts:30,45`, `mission.ts:462` | `classify.test.ts` (6) | not ported | passed | VERIFIED |
| S4-11 | Liveness: orphaned console, trust prompt, unused session, mission view, restart, stale sub-agents | `liveness.ts:7-60` | `liveness.test.ts` (13), `recovery.test.ts` D6.2 | TS by design (sync, used in mission loops) | passed | VERIFIED |

## Slice 5: orchestrator and pipeline (planned, weakly covered)

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S5-01 | GIDEON mission: start, give, relaunch, session cap, report check, run log, verdict | `mission.ts:272-740` | `mission-contract.test.ts` (9, source-text), `liveness.test.ts`, `sessionclock.test.ts` | not ported | no behavioural test of `give`, `relaunch` or `checkReport` | UNVERIFIED |
| S5-02 | Roster and contract prompts | `mission.ts:26` `ROSTER` | `mission-contract.test.ts` | TS by design (data) | source-text passed | VERIFIED |
| S5-03 | Team run: plan parse, scheduler, retries, escalation, merge, 4 h cap per worker | `orchestrator.ts:121,138,348` | `orchestrator-graph.test.ts` (graph helpers only) | not ported | scheduler has no test | UNVERIFIED |
| S5-04 | Merge gate: approve or send to a human | `approval.ts:20`, `pipeline.ts:303` | `pipeline.test.ts:8-35` | TS by design (sync) | passed | VERIFIED |
| S5-05 | Pipeline: spec, build, review rounds, approver, approval rows | `pipeline.ts:81-330` | `pipeline.test.ts:41-58` (rows only) | not ported | stage machine has no test | UNVERIFIED |
| S5-06 | Worker to orchestrator message inbox | `main.ts:2707` | none | not ported | no test | UNVERIFIED |
| S5-07 | Local API commands (`gideon spawn`, `send`, `notify`, `worker`, ...) | `main.ts:~2700-2900` | none | transport already Rust | no test | UNVERIFIED |

## Slice 6: scanners (planned, no tests)

| ID | Feature | Where it lives today | Tests today | Rust status | Evidence | Result |
|---|---|---|---|---|---|---|
| S6-01 | Agent and skill inventory, frontmatter, agent file writer | `agents.ts:26,49,93` | none | not ported | NONE | UNVERIFIED |
| S6-02 | Graphify panel | `graphify.ts:10` | none | not ported | NONE | UNVERIFIED |
| S6-03 | Voice: planner JSON parse, chat, brain dump | `voice.ts:183-262` | `voicechat.test.ts`, `voicestate.test.ts` (state only) | not ported | parse at `voice.ts:242` has no test | UNVERIFIED |
| S6-04 | Voice IO: recorder, transcription, speech | `voice.ts:15-147` | none | not ported | NONE | UNVERIFIED |

## 0.9.59 revamp features

Commit `b8269ea`. Each feature, the slice that will move it, and what guards it today.

| Feature | Code | Slice | Guard today | Gap | Result |
|---|---|---|---|---|---|
| Needs-you Inbox: model | `attention.ts:27-49` (`buildInbox`, `inboxKind`) | none: UI model stays TS | `attention.test.ts:28` | none | VERIFIED |
| Needs-you Inbox: drawer, badge, dismiss, "Open console only focuses, never types", Esc | `main.ts:2286-2342`, command "Open inbox" `main.ts:852` | stays TS (UI) | none | No test that the Open action never types into a console. Characterize before touching `main.ts`. | UNVERIFIED |
| Home control center: cards, sort | `home.ts:60-70` | stays TS (UI model) | `home.test.ts:8,14` | none | VERIFIED |
| Home: budget strip | `home.ts:73` | slice 3 (sync, stays TS by design) | `home.test.ts:22` | none | VERIFIED |
| Home: composer through GIDEON's `give()`, refuses while GIDEON is busy or waiting, no fromUser | `main.ts:2343-2420` | slice 5 (`give`) | none | The refusal rule is untested. Needs a characterization test of the gate before slice 5. | UNVERIFIED |
| Loop guard | logic `stall.ts:47-69`; wiring `orchestrator.ts:398-415` | slice 2 listing, slice 5 wiring; helper TS by design | `stall.test.ts:25,33,40,46` | wiring untested (see S2-25) | VERIFIED (logic) / UNVERIFIED (wiring) |
| Provider cooldown (circuit breaker, half-open probe, expiring probe) | `router.ts:102-133` | slice 4 | `router.test.ts:91,103` | timeouts counting as failures untested | VERIFIED |
| Tamper-evident run log (`prev` hash) and "Verify run log" | `outcomes.ts:39-54,107`; `main.ts:854` | slice 2 | `outcomes.test.ts:164,180` | `verify_chain` not yet in Rust; command wiring untested | VERIFIED (TS) / not ported |
| Per-task token cap (`taskTokens`) | `budget.ts:120`, `mission.ts:727`, `types.ts:51`, `settingscheck.ts:11`, `main.ts:3153` | slice 3 (verdict) and slice 5 (`checkTaskCap`) | `budget.test.ts:71`, `settingscheck.test.ts:15`, `taskcap.test.ts` | none (S3-08, characterized 2026-12-07) | VERIFIED |
| Safer routing: no paid fallback, timeouts as failures, open model skipped for the free fallback, `isAsking` widened | `router.ts:126-153`, `stall.ts:35` | slices 4 and 2 | `router.test.ts:57,103`, `stall.test.ts:46` | timeout-as-failure untested | VERIFIED |

## 0.9.58 YAML memory work

| Feature | Rust code | Guard | Result |
|---|---|---|---|
| memory.yaml compaction and `gideon memory compact` | `memorycli.rs:142,191,306` | S1-17 | VERIFIED |
| memory.yaml validator (`npm run check`) | stays JS, `scripts/check.mjs:123` | S1-18 | VERIFIED |
| STE advisory | `memorycli.rs:56,80` | S1-19 | VERIFIED |
| Hash-chain check in `npm run check` | stays JS, `scripts/check.mjs:95` | S1-06 | VERIFIED |

## Features with no test: characterization tests needed before their slice

Write these against the TypeScript first (fake IO, injected clock), freeze them as fixtures, then port.

Before slice 2 (move into the PR, ahead of the switch):
1. `writeTaskFiles` (S2-15): fake `invoke`; assert the four files, the gitignore, `CURRENT.md` only for `gideon: true`, a failed vault write not stopping the record write, a missing HANDOFF.md left alone.
2. Rust `append_row` vs TS `makeAppender` (S2-19, S2-20): one fixture that makes TS write rows (with rotation) and Rust must read the chain back with TS `verifyChain`, and the reverse.
3. Loop guard wiring (S2-25): one nudge per episode, idle console only, no nudge into a prompt, one alert.

Before slice 3:
4. `checkTaskCap` (S3-08) and 5. the daily gate (S3-05): DONE 2026-12-07 in `tests/taskcap.test.ts`.

Before slice 4:
6. A timeout counts as a circuit failure in `askChat` (S4-04).
7. Free-mode failover and probe timer (S4-06), NVIDIA and local model server transports (S4-07), `gideon llm` (S4-08).

Before slice 5:
8. `give`, `relaunch`, `checkReport` of the mission (S5-01); Team run scheduler, retries, escalation (S5-03); pipeline stage machine (S5-05); Home composer gate and Inbox Open-never-types (0.9.59 section); worker inbox and local API commands (S5-06, S5-07).

Before slice 6: everything in S6 has no test.

Slice 1 follow-ups (small):
9. Replay the frozen fixtures against the live TS sync helpers (`redactMore`, `SECRETS`, `clean`, `mdSafe`, `projectFolder`, `cleanPatterns`, `MEMORY_HELP`) in a Node test, so the TS copies cannot drift from Rust (S1-08, S1-20).
10. Re-create the recall quality gate: a Rust test over `tests/fixtures/recall-vault` asserting hit@5 at least 8 of 10 (S1-14).
11. A Rust test that two overlapping `memory` calls serialize and a panic returns an error (S1-31, S1-32).
12. Decide on the patterns migration: restore it as a Rust op or CLI verb, or drop it and fix the four documents (S1-29).
13. Remove the dead `parity:gen` entries and the "run `npm run parity:gen`" hints (slice 0 row), and fix the stale file references (S1-33).
14. `npm run test:rust` should also run `src-tauri` lib tests, or `TESTING.md` must say that `memory_cmd.rs` tests run only in CI (S1-30).

## Re-check after FORGE finishes slice 2

Run by FORGE on 2026-12-06 after slice 2 (results below the list):

- `grep -nE "^\s*(pub )?fn " src-tauri/gideon-core/src/taskrecord.rs src-tauri/gideon-core/src/outcomes.rs`
- `ls tests/fixtures/parity src-tauri/gideon-core/tests`
- `grep -n "task_cmd\|outcome_append" src-tauri/src/lib.rs`
- `cargo test -p gideon-core` and `cargo test --lib` in `src-tauri`

Results (2026-12-06, worktree `.claude/worktrees/rust`):

- `grep -nE "^\s*(pub )?fn "` on `taskrecord.rs` and `outcomes.rs`: `taskrecord.rs` has `flat`, `next_action`, `task_note_path`, `outcome_label`, `render_task_note`, `current_state_block`, `merge_handoff`, `serialize_record`, `task_file_name`, `write_task_files`; `outcomes.rs` has `secret_patterns`, `redact`, `line_hash`, `build_row`, `append_row` and the `FileIo` trait.
- `ls tests/fixtures/parity src-tauri/gideon-core/tests`: fixtures `learning memory memorycli outcomes recall taskrecord`; tests `parity parity_core parity_learning parity_memorycli parity_outcomes parity_recall parity_taskrecord recall_quality migrate_patterns scan_linear` plus `common`.
- `grep -n "task_cmd\|outcome_append" src-tauri/src/lib.rs`: `mod task_cmd;` and `task_cmd::task_files, task_cmd::outcome_append` registered.
- `cargo test -p gideon-core`: exit 0, 47 passed. `cargo test --lib` in `src-tauri` (app crate unit tests): NOT RUN.

Accepted divergences of slice 2 (AEGIS review, 2026-12-06):

- F2: the TS `writeTaskFiles` coerced odd field types (`String(x ?? "")`, so a `null` or number field rendered as text). Rust `write_task_files` rejects a record with a null or non-string field whole (logged, nothing written). The record builders in `taskrecord.ts` only produce strings, so no caller is affected.
- F3: Rust also rejects a record whose `state` is not in `TASK_STATES` (`taskstate.ts`) or whose `engine` is not mission, team or pipeline (unit tests `an_unknown_state_or_engine_writes_nothing` and `the_state_list_matches_taskstate_ts`).
- Lone surrogate cut at a length limit: Rust drops the half pair (see TESTING.md).
