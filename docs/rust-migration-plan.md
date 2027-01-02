# Gideon core to Rust: migration plan

Status: PROPOSED, AWAITING USER APPROVAL (2026-12-06). Reviewed once by CRITIC (static review, nothing built or run); its findings are folded in.

## Outcome

Gideon's core logic and file formats run in Rust behind Tauri commands. The web UI (xterm.js, canvas, panels) stays in TypeScript. The move happens one vertical slice at a time. Each slice ships only when the Rust code gives the same output as the TypeScript code on shared test fixtures.

## Where things stand (VERIFIED by reading the repo at origin/main b9396df)

- Rust today: 2,991 lines in `src-tauri/src` (`lib.rs`, `extras.rs`, `freeproxy.rs`, `scope.rs`). It owns PTYs, `boards.json`, file access with scope checks, process running, the NVIDIA key, the local API and the `gideon` CLI transport, usage scans and the free-mode proxy. It has about 40 Tauri commands and 31 `#[test]`s. CI runs `cargo test --lib`; no local script does.
- TypeScript today: about 14,200 lines in `src/`, with 43 test files (about 420 tests, run by `node --test`).
  - UI, keep in TS (about 8,000 lines): `main`, `command`, `studios`, `codesession`, `nodes`, `panels`, `matrix`, `rooms`, `sprites`, `neuralview`, `mapview`, `compose`, `chirp`, `ink`, `quickopen`, `icons`, `floorplan`, `fileedit`, `memorytab`.
  - Core, candidates to move (about 6,000 lines): memory, task records, outcomes, usage and budget, router, orchestrator and pipeline.
- The `gideon` console command is already a Rust transport, but the commands behind it (memory, llm and others) run in the webview TS. So the CLI only works while the window is up. Moving the core fixes that.

## Design

1. **New crate `gideon-core`** in a Cargo workspace next to `src-tauri`. It has no Tauri dependency. Reasons: `cargo test -p gideon-core` compiles in seconds and uses little memory (this local machine has hit linker out-of-memory LNK1102 before), and the logic can later serve the CLI without the window.
2. **Thin Tauri commands** in `src-tauri` call `gideon-core`. Every file operation goes through the existing `scope::check`. No new capabilities or plugins.
3. **One command per slice, not per function. Sync helpers stay in TS.** Only the async IO and command surface moves (for example `memory_command(args) -> String` for `memoryCommand`). A pure function that TS calls synchronously stays in TS, because `invoke` is async and would break those call sites. Examples: `projectFolder` and `vaultProjectDir` (18 sync call sites, such as `orchestrator.ts:253` and `mission.ts:554`), `cleanPatterns` (`mission.ts:588`), `checkDispatch` (inside the sync `onHook` callback at `mission.ts:601`), the price table, personas and `DEFAULT_SETTINGS`. Where Rust needs the same logic, both sides check it against the same frozen fixtures.
4. **Test parity through golden fixtures.** For each slice, SENTINEL runs the existing TS code once to record JSON input/output cases under `tests/fixtures/parity/<slice>/`. The fixtures are then frozen, and the new Rust tests must pass them. In the slice PR, the TS caller switches to `invoke` and the TS module stays. After the installed app passes the smoke test, a follow-up PR deletes the moved TS module and its TS test. The fixtures remain as the Rust test.
5. **`npm test` runs both.** Add `test:rust` (`cargo test -p gideon-core`) and call it from `npm test`, so local runs match CI.

## Slices, in order

| # | Slice | TS modules | Tests today | Why this order |
|---|---|---|---|---|
| 0 | Setup | none | none | Workspace, `gideon-core` crate, fixture runner, `test:rust`, fix stale counts in `TESTING.md`. No behavior change. |
| 1 | Memory (pilot) | Only the IO entry points `memoryio` and `learningio`, with the logic behind them from `memory`, `recall`, `memorycli`, `learning` and the redaction in `outcomes`. The sync helpers in `patterns` and `outcomes` stay in TS. `mission.ts` does not change. | about 120 (UNVERIFIED) | Best seam: IO is already injected (`MemoryIo`), the API is already command-shaped, and it has the most tests. Running `gideon memory` without the window is out of scope for this slice, because the vault path is webview state today. |
| 2 | Task records | `taskstate`, `taskrecord`, `taskio`, `outlog`, `evidence`, `stall`, `sessionclock` | about 70 | Owns `.paddock/tasks/*.json`, `CURRENT.md` and `gideon-outcomes.jsonl`. Needs slice 1's redaction. |
| 3 | Usage and budget | `usage`, `budget`, `models` | about 40 | Rust already scans usage; aggregate there and return a summary. |
| 4 | Router | `router`, `classify`, `liveness` | about 50 | Rust already has `free_mode` and `nvidia_post`. One route decision shared by the UI, the CLI and `freeproxy`. |
| 5 | Orchestrator and pipeline | `orchestrator`, `pipeline`, `approval`, the control part of `mission` | about 25, weak | Least covered. Write characterization tests first, then move the state machine. The UI listens to events. |
| 6 | Scanners | `agents`, `graphify`, `voice` IO | none | Small IO wrappers. Add tests while moving. |

After slice 1, stop and review. Speed, effort and bugs found decide whether slices 2 to 6 go ahead as written.

## Risks and how each is handled

| Risk | Handling |
|---|---|
| Regex dialect. TS uses lookbehind and lookahead (`memory.ts:34`, `learning.ts:25`, `evidence.ts:17`, `classify.ts:20`, `memorycli.ts:35`). The standard Rust `regex` crate has neither, and its `\b` and `\w` are Unicode by default while JS is ASCII. | Where it is easy, replace a lookaround with a check in code and keep the linear-time `regex` crate in ASCII mode `(?-u)`. Use `fancy-regex` (a new dependency that backtracks) only for the rest, with a match limit. Add a fixture for every redaction and directive pattern, plus adversarial inputs. AEGIS reviews the redaction port. |
| Byte-identical files. The memory event chain is FNV-1a over the UTF-16 code units of the event's JSON (`memory.ts:129-137`). Key order, number format and escaping (lone surrogates, U+2028, U+007F) must match `JSON.stringify` exactly, or old chains stop verifying. `serde_json` escapes some of these differently. | A small hand-written serializer for hashed events that copies `JSON.stringify`. The first Rust test verifies a copy of the real vault chain. |
| Strings. JS lengths and slices count UTF-16 units; Rust counts bytes. | Port truncation helpers with `encode_utf16` where the TS used `.length`. Add emoji and Urdu fixtures. |
| Dates. `toISOString()` format. | Use `chrono` with millisecond `Z` format and a fixture. |
| Build memory. A full Tauri build needs about 3 GB free commit memory. | Core tests do not need the Tauri build. Run one build at a time with a backup first, as in `CLAUDE.md`. |
| Other threads edit the same files. | Work only in this worktree on branch `claude/project-thread-1dxdsi`. Rebase before each slice. |
| Security. Moving file IO must not widen access. | All IO through `scope::check`. AEGIS reviews slices 1, 2 and 6. No new capabilities. |
| Rollback. | Each slice is one PR. Revert the PR to go back. The TS module stays until its slice has been installed and used. |

## Acceptance per slice

- The Rust tests pass the frozen parity fixtures.
- `npx tsc --noEmit`, `npm test` (including `test:rust`) and `npm run check` pass.
- The app installed with the safe-install steps works for that slice's features (manual smoke test written in the PR).
- No change to `capabilities/default.json`. File access only through `scope::check`.
- CRITIC reviews the diff. AEGIS reviews slices that touch files or network.

## Not in this plan

- A Rust UI (Slint, egui, Dioxus or Leptos). It would mean rewriting about 8,000 lines of UI and replacing xterm.js, for no user-visible gain. Ask for it separately if wanted.
- Rewriting what is already in Rust.

## Effort (rough, UNVERIFIED)

Slice 0: half a day. Slice 1: 2 to 3 days. Slices 2 to 4: 1 to 2 days each. Slice 5: 3 to 4 days with the new tests. Slice 6: 1 day.
