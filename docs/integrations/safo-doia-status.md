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
- **Board audit (DEFERRED):** SAFO's GitHub Projects audit (`safo audit`, read-only) and `route --json` need a GitHub remote, a Python 3.11 install on the PC (`python3` is a Store stub today) and `gh auth refresh -s project`. The user plans a private GitHub repo.
- **Block mode (DEFERRED):** Block mode for the dispatch check needs a synchronous Rust hook reply, because the hook server answers 204 at once today. It stays off until Stage C data shows warn mode is accurate.
- **AEGIS skill drafts (NOT DONE):** the threat-model and untrusted-input skill drafts would live in `~/.claude/skill-proposals/`, which is outside the folder this session can reach.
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
| Files written to the PC match the cloud copy | `cmp` after read-back | identical (mission.ts, outcomes.ts, package.json) |
| `cargo check` / `npx tauri build` | — | NOT RUN. No Rust was changed. Tauri needs webkit in the cloud copy and the PC for an installer. |
| `npm test` on the PC (Windows cmd.exe glob, PC Node version) | — | NOT RUN |

Notes:
- `npm ci` in the cloud ran with `--ignore-scripts`, because the onnxruntime download hit a network reset. This does not affect the TS gates.
- The cloud copy was built from files staged off the PC. The PC repo has no git history, so the cloud repo's commits are local scaffolding only.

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
- **Cross-family CRITIC: NOT RUN.** NVIDIA is not reachable from cloud containers. To run it on the PC, open a Paddock Git Bash console in the repo and run:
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

## Next steps

1. **PC:** run `npm test`, `npx tsc --noEmit` and `npm run build`. Then follow the install safety order in CLAUDE.md for `npx tauri build` and the install.
2. **Stage C:** run one representative task on `pipe-test` through Mission: spec, coder, reviewer, CRITIC, tester, report. Then check `pipe-test/.paddock/gideon-outcomes.jsonl` for dispatch, review and mission rows, and compare tokens and rounds against earlier runs.
3. **Cross-family CRITIC:** run the one-liner above.
4. **Once the private GitHub repo exists:** make the first commit, attach the repo, then decide on SAFO's read-only `audit` and a Python 3.11 install.
5. **AEGIS skills:** draft them in `~/.claude/skill-proposals/`. This needs that folder to be reachable.
