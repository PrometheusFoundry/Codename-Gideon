# SAFO + Internal Arguments integration: status (2026-10-24)

Plan and assessment: `docs/integrations/safo-doia-assessment.md`. The first status word on each line is the AGENTS.md status vocabulary.

## What is in the code now

| Capability | Source | Status | Where |
|---|---|---|---|
| Implementer rules for FORGE: test first, gate exit code, stop after 3 rounds, report deviations | DoIA implementer | IMPLEMENTED, PARTIALLY VERIFIED (builds; not exercised in a live mission) | `ROSTER.coder` in `src/mission.ts` |
| Transcriber rules for quick-edit | DoIA transcriber | IMPLEMENTED, PARTIALLY VERIFIED | `ROSTER["quick-edit"]` |
| Exact command and exit code for SENTINEL's tester | DoIA quality-gates | IMPLEMENTED, PARTIALLY VERIFIED | `ROSTER.tester` |
| SENTINEL review mode: new `reviewer` sub-agent (sonnet, read-only) | DoIA reviewer | IMPLEMENTED, PARTIALLY VERIFIED | `ROSTER.reviewer` |
| GIDEON contract: reviewer before finishing; CRITIC cross-family pass for risky code; approval only from the user | DoIA policies | IMPLEMENTED, PARTIALLY VERIFIED | `contract()` in `src/mission.ts` |
| CRITIC attack classes plus a REPRODUCED/SPECULATIVE tag in the pipeline security review | DoIA adversarial-reviewer | IMPLEMENTED, PARTIALLY VERIFIED | `FOCUS.security` in `src/pipeline.ts` |
| Outcomes log `<repo>/.paddock/gideon-outcomes.jsonl` (rows: dispatch, mission, review, approver) | SAFO outcomes + DoIA log schema (ideas only) | IMPLEMENTED, VERIFIED by unit tests; the live Tauri write path is NOT RUN | `src/outcomes.ts`, `src/outlog.ts` |
| Dispatch check, warn only: explicit model, `inherit`, opus/fable flagged | SAFO hooks guard (ideas only) | IMPLEMENTED, VERIFIED by unit tests; live hook NOT RUN | `checkDispatch` called from the `onHook` handler in `src/mission.ts` |
| Test runner `npm test` (node --test, no new deps) | — | IMPLEMENTED, VERIFIED in the cloud copy (Node 22.22) | `package.json`, `tests/` |

## Left out or deferred, and why

- **Generated agents and installer:** DoIA's generated agents, `install.py` and its generator are not installed. They would be a second agent registry, with pinned models and all four policies in every prompt. `ROSTER` is the single runtime source.
- **Ollama probe:** SAFO's probe is not needed. Paddock already has a non-loading probe (`loadLocalModels` in `src/pipeline.ts`, `/api/tags`, 3 s), and it re-runs on every pipeline mount and spawn menu.
- **Usage meters:** SAFO's meters are left out. They duplicate the Rust `claude_usage`/`codex_usage` commands.
- **Board modes:** SAFO's `bootstrap`, `reconcile` and `sync` are left out. They mutate GitHub by default (only `--dry-run` stops them).
- **Hook installer:** `safo hooks install` is left out because it rewrites `~/.claude/settings.json`. The guard rules were ported into Paddock's own hook path, which touches only per-console settings.
- **Board audit (DROPPED 2026-10-25):** SAFO does not run on native Windows. See "2026-10-25: SAFO audit dropped" below.
- **Block mode (DEFERRED):** Block mode for the dispatch check needs a synchronous Rust hook reply, because the hook server answers 204 at once today. It stays off until Stage C data shows warn mode is accurate.
- **AEGIS skills (INSTALLED 2026-10-25):** `aegis-threat-model` and `aegis-untrusted-input`, approved by the user ("APPROVE AEGIS") and moved from `~/.claude/skill-proposals/` to `~/.claude/skills/`.
- **Packs:** DoIA packs `linux-platform`, `rf-emcomm` and `gha-security-dast` are left out. The last one returns once CI exists.

## Verification record (cloud copy of Paddock, Linux, Node 22.22.0)

| Check | Command | Result |
|---|---|---|
| Baseline type-check | `npx tsc --noEmit` | exit 0 |
| Baseline build | `npm run build` | exit 0 |
| After Stage A | tsc / build | exit 0 / exit 0 |
| After Stage B + fixes | `npm test` | exit 0, 16 pass, 0 fail |
| After Stage B + fixes | `npx tsc --noEmit` | exit 0 |
| After Stage B + fixes | `npm run build` | exit 0 |
| Mutation: rotation uniqueness removed | `npm test` | exit 1 (1 fail): the test bites |
| Mutation by the reviewer: redaction removed / cap raised | `npm test` | 1 fail each: the tests bite |
| cmd.exe hazard scan of ROSTER strings | node script | clean |
| Files written to the local machine match the cloud copy | `cmp` after read-back | identical (mission.ts, outcomes.ts, package.json) |
| `cargo check` / `npx tauri build` | — | NOT RUN. No Rust was changed. Tauri needs webkit in the cloud copy and the local machine for an installer. |
| `npm test` on the local machine (Windows cmd.exe glob, PC Node version) | — | NOT RUN |

Notes:
- `npm ci` in the cloud ran with `--ignore-scripts`, because the onnxruntime download hit a network reset. This does not affect the TS gates.
- The cloud copy was built from files staged off the local machine. The local machine repo has no git history, so the cloud repo's commits are local scaffolding only.

## Independent review

- Reviewer: a fresh-context Sonnet sub-agent that did not write the code. It used a read-only scratch copy, and the main tree was left unchanged.
  - A1, A2, A3 and B4 passed. B1 and B3 failed, and B2 passed with a caveat.
- Findings fixed, each with a test written first and shown red:
  - [blocking] rotation overwrote the single archive. Archives now get unique timestamped names.
  - [important] a secret split by a control character leaked. Characters are now stripped before redaction, and more patterns are covered (sk-, Bearer, AKIA, `NVIDIA_API_KEY =`).
  - [important] the IO path was untested. `makeAppender` is now injectable and has 4 tests.
  - [minor] pass verdicts counted their notes as blocking. They now count as minor.
- An earlier defect was found by orchestrator review before the reviewer ran. `read_text` refuses files over 2 MB, and a failed read would have wiped the log. The log now rotates at 1.5 MiB, and any non-missing read error skips the row.
- The fixes were re-reviewed by the orchestrator (claude-opus-5-5) with a mutation check. They were not re-reviewed by a fresh reviewer.
- **Cross-family CRITIC: NOT RUN.** NVIDIA is not reachable from cloud containers. To run it on the local machine, open a Paddock Git Bash console in the repo and run:
  `paddock llm strong "$(printf 'Adversarial review. Attack: fail-open paths, tests that only check the correct form, two parsers of one input, trust across a boundary, replay, weakened checks, secrets in outputs, sibling call forms, fix-introduced defects. Findings as [blocking|important|minor] path:line, tagged REPRODUCED or SPECULATIVE.\n\n'; cat docs/integrations/stage-ab.diff)"`

## Known limitations

- **Overwrite on every append:** each row rewrites the whole file through `write_file`. A crash mid-write can truncate the log. `tauri-plugin-single-instance` prevents a second Paddock process, so the in-process chain covers concurrency. A Rust append-mode command is the proper fix; it was not done because no Rust can be compiled here.
- **Logging can stop silently:** if the log grows past 2 MB through hand edits, rows are skipped, with only a `console.warn` as notice.
- **Severity is approximate:** review severity comes from the verdict, not from per-issue tags.
- **Opus warnings are noisy:** `expensive-model` warns on every architect call, which is by design. If that is too noisy, relax it.

## Rollback

1. Restore `src/mission.ts`, `src/pipeline.ts`, `AGENTS.md` and `package.json` from `.paddock/backup-integration-2026-10-24/`.
2. Delete `src/outcomes.ts`, `src/outlog.ts`, `tests/` and `docs/third-party/NOTICE-doia-safo.md`.
3. Delete `.paddock/gideon-outcomes*.jsonl`.

No Rust, settings, user data or `~/.claude` files were changed.

## Stage C result (2026-10-24)

Full record: `docs/integrations/stage-c-2026-10-24.md`. Runs 1 and 2 were blocked; run 3 (Paddock 0.9.10) completed.
- Task: add a pure `slugify(s)` in a new `text.js`, with `text.test.js`, run by `npm test`. Mission `mvmznutg`, @@DONE 23:00:32Z, outcome done.
- Outcomes log: 3 `dispatch` rows (coder sonnet, tester haiku, reviewer sonnet) and 1 `mission` row (claude-opus-5-5, 219,045 tokens). 0 warnings, no secrets. VERIFIED.
- Run log: `pipe-test/.paddock/runs/mission-mvmznutg-mvmzooee.md`. The vault copy `Gideon/Runs/` is byte-identical. VERIFIED.
- tester: EXIT=0, pass. reviewer: SPEC pass, QUALITY pass, no blocking issues.
- Tokens: opus 89.8k, sonnet 84.9k, haiku 44.3k. Wall time 12 min, mostly waiting on 2 permission prompts that the user approved.
- The mission row's `note` is cut mid-sentence and keeps raw terminal spacing (minor).
- Cross-family CRITIC (NVIDIA super-vl, served as `private/nvidia/nemotron-3.5-super-120b-a12b`): APPROVE with no findings from a 311-token non-reasoning pass. That is weak evidence. With reasoning on, it returned an empty answer. Record: `docs/integrations/critic-nvidia-2026-10-24.md`.

### Prompt fixes from Stage C (in source `src/mission.ts` ROSTER, not yet built)
1. tester, coder and reviewer: run checks from the working directory, with no `cd` prefix and no chained commands.
2. Run the plain command, with no `bash -c` and no `echo`, and report the exit status Claude Code shows: an error with the exit code on failure, and no error means exit 0.
3. reviewer: extra edge-case checks go in a test file run by the project test command, never `node -e`, or else they are marked NOT VERIFIED.
`npx tsc --noEmit` exit 0, `npm test` exit 0 (41 pass).

### Paddock defects found (not fixed)
- After an app restart, an orchestrator console shows its restored screen, but no Claude is running in it. The Mission then types the task into cmd.exe (run 1: "Le fichier spécifié est introuvable.").
- A Mission whose orchestrator died (app restart or reinstall) stays "working" forever. Only Stop plus a native confirmation clears it, and CDP can't click that confirmation.
- The client OS stray mission (started by a CDP mis-click in run 1) still shows "starting". Clear it with Stop plus OK.

### Mission restart fixes (2026-10-24, source only: not built, not installed, not committed)
- Files: `src/liveness.ts` (new, pure `orphanCheck`, 90 s grace), `tests/liveness.test.ts` (new, 6 tests), `src/mission.ts` (orphan check at the top of the tick loop, `hooked()` in MissionHost, "Restart orchestrator" on stopped missions), `src/main.ts` (`hooked` exposed; cleared on pty-exit and on the new `end` hook; mission reads see only output since this app session started the console, via an xterm marker), `src-tauri/src/extras.rs` (SessionEnd hook → `end`).
- Behaviour: text goes to the master console only once a Claude hook from it has arrived in this app session (task and clock sends already went through `ready()`; the trust-prompt keys now can't match restored scrollback). A starting, working or needs-you mission whose console isn't running, or hasn't hooked within 90 s, goes to "stopped" with "The orchestrator is not running; use Restart orchestrator." A visible trust prompt pauses the timer. The Stop confirmation is unchanged.
- Tests: written first; failed (module missing), then pass. `npx tsc --noEmit` exit 0; `npm test` exit 0 (47 pass, 0 fail); `npm run check -- repo` exit 0.
- Reviewer (sonnet, read-only): SPEC pass, QUALITY pass. Fixed two important findings: the trust regex matched stale scrollback, and missions without a masterId were skipped. One minor finding fixed: the grace timer now resets on each chat resume. Left open (minor): a chat orchestrator in "ready" whose 3 auto-resumes all failed has no Restart button; SessionEnd timing is UNVERIFIED. Re-review of the fixes: NOT RUN.
- client OS stray mission: it should go to "stopped" about 90 s after its board is opened in the rebuilt app. NOT VERIFIED until the build.

## Next steps

1. **PC:** build and install the prompt fixes (`npx tauri build`, then the install safety order in CLAUDE.md), then rerun a Stage C task and confirm there are no permission prompts.
2. **Paddock defects:** relaunch Claude, or refuse delivery, when a restored console has no live process. Auto-stop a mission whose orchestrator is gone. Stop the client OS stray mission.
3. **Cross-family CRITIC:** rerun with a larger token budget, or keep reasoning off and give it a narrower prompt.
4. **Once the private GitHub repo exists:** make the first commit and attach the repo. SAFO's read-only `audit`: DROPPED (2026-10-25, see below).
5. **AEGIS skills:** INSTALLED 2026-10-25 (see above).

## 2026-10-25: SAFO audit dropped

- safo 0.1.2 and PyYAML 6.0.3 install into `~/.venvs/safo` (pinned commit `5ae9943199a3b13cf250a90ffcfba8dd34743ace`, `--require-hashes`; PyYAML built from source on Python 3.15). SAFO then crashes on import on native Windows: `fcntl` is missing (`safo/guardlog.py`). With a temporary `fcntl` stub it fails next on `os.O_DIRECTORY` in `safo/trust.py`, its POSIX-only secure file read.
- Not patched: patching security code would void the review.
- The user decided not to use WSL. SAFO stays a source of ideas only; the outcomes log and the dispatch check already cover what Gideon took from it.
- The board YAML draft (`~/.config/safo/gideon-board.yaml`) was never validated, and `safo audit` was NOT RUN. `~/.venvs/safo` and `~/src/safo` are left in place for the user to remove.
