# ChiefGyk3D suite (12 repos): assessment and integration

> Status: PARTIALLY VERIFIED. Date: 2026-12-11. Asked by the maintainer ("include and update these repos as well", 2026-12-10).
> Shallow clones in a cloud scratch folder, outside the Gideon tree. No third-party code was executed, installed or copied; only
> ideas and rules were re-implemented in Gideon's own code. Their test suites: NOT RUN.

## Repos, licences and verdicts

| Repo (commit) | Licence | What it is | Verdict |
|---|---|---|---|
| scrum-around-and-find-out, SAFO (`27ecc0255af9`, v0.2.0+) | Apache-2.0 | GitHub board as code, agent routing, playbook and lessons | **UPDATE (ideas only).** Still POSIX-only (`fcntl`, `O_DIRECTORY` in 10+ modules), so the 2026-10-25 "ideas only" decision stands. Adopted: *Done means verified*, the `rmguard` idea (command guard), `impacted-tests` (targeted tests). |
| department-of-internal-arguments, DoIA (`7314d04f614a`, v0.4.0+) | Apache-2.0 | Roles and packs for AI coding agents | **UPDATE (mapping only).** Role map extended to the 13 roles (below). Generated agents and skills still NOT installed (pinned models, second roster). |
| git-your-ship-together, GYST (`b277b4832b81`) | Apache-2.0 | Shared, hardened GitHub Actions | **ADOPT RULES, not the workflows.** `rust.yml` now has `permissions: contents: read`, actions pinned to full commit SHAs with version comments, `persist-credentials: false`. Calling GYST's reusable workflows is rejected: they are Python/Ubuntu-shaped and fetch secrets from Doppler, and Gideon builds on Windows. |
| Strategic-Herding-of-IT-Tasks, SHIT (`2c16c3c1f8f5`) | Apache-2.0 | Portable, provider-neutral edition of the SAFO harness | **REFERENCE.** Same base as SAFO; also POSIX-only (`fcntl` in `project.py`, `approval.py`). Its model-output validator rules (byte cap before parse, refuse duplicate keys, closed labels, no repair) are a PROPOSED follow-up for `pipeline.ts` verdict parsing. |
| FAFO (`399cbda1094d`) | Apache-2.0 | Read-only observer of Claude/Codex/Ollama sessions and runners | **REFERENCE.** Gideon already has usage, stall and attention views. Idea kept: every source polled with its own hard timeout so one hung source never blanks the rest. Linux-oriented (procfs, ssh). |
| AI-security-crash-course (`4a6b6ce0d5b0`) | GPL-3.0 | Talk deck + docs on agent security | **REFERENCE (link only).** GPL text is not copied into Gideon. Its three rules already match Gideon's security model. Good reading for AEGIS and for the client leadership brief. |
| LLMFAO (`bbf76c7955be`) | GPL-3.0 | Livestream AI bot, design stage ("nothing runs yet") | **REJECT.** No code to use; GPL; out of scope. Revisit only if Gideon ever gets a streaming persona. |
| typo-sniper (`3a550dcac0d5`) | AGPL-3.0 | Domain typosquatting detector | **REJECT.** Unrelated to Gideon; AGPL. |
| github-readme-stats (`fccbea466ac0`) | MIT | Fork of anuraghazra/github-readme-stats (README stat cards) | **REJECT.** Unrelated; a public Vercel service, not something a private desktop app needs. |
| Clouds-Against-Humanity (`aa7dbc84a8b1`) | Apache-2.0 | DigitalOcean + OpenTofu + Twingate teaching environment | **REJECT.** Unrelated to Gideon. |
| Reach-Around (`0714e80146eb`) | Apache-2.0 | Creator analytics / link page (alpha) | **REJECT.** Unrelated. |
| ProjectPlus-Without-The-Bullshit (`4db3821faede`) | MIT | CompTIA Project+ study guide | **REJECT for Gideon.** Not software for Gideon; may be useful to the maintainer personally. |

## Safety scan

Tool: NVIDIA SkillSpector 2.13.8 (`pip install skillspector` into a throwaway venv), `scan --no-llm` (static analyzers only; OSV lookups were blocked by the sandbox proxy, so it used its static data).

| Target | Score | Recommendation | Issues | Triage |
|---|---|---|---|---|
| AI-security-crash-course | 84 | DO_NOT_INSTALL | 12 | False positives: the HIGHs are the `printerSettings1.bin` blob inside the .pptx; the rest are attack words in the talk text. |
| FAFO | 100 | DO_NOT_INSTALL | 161 | False positives on inspection: `os.environ` copies in test fixtures, `/etc/passwd` in path-traversal *refusal* tests, redaction tests. |
| LLMFAO | 84 | DO_NOT_INSTALL | 7 | False positives: regexes in `gen_wiki.py`, a config test; `.githooks/pre-commit` runs a hash-pinned gitleaks (not enabled unless you opt in). |
| DoIA generated skills (`.claude/`) | 100 | DO_NOT_INSTALL | 42 | Security guidance text matched as keywords (tokens, kubeconfig, `rm -f` of its own temp file). One real note: `pack-cyber-tier-review` drives `codex exec` itself, a second dispatcher. Not installed. |
| SHIT generated skills (`.claude/`) | 11 | SAFE | 2 | Medium/low only. Not installed. |
| SAFO `mods/ai-activity` | 0 | CAUTION | 0 | Clean. Not installed. |
| SAFO hooks modules | 23 | CAUTION | 3 | Medium only. Not installed. |
| Clouds-Against-Humanity, ProjectPlus, and the rest | NOT RUN | | | Whole-repo scans of the large repos ran past 10 minutes and were stopped; these repos are rejected on scope, so nothing from them is used. |

Manual sweep across all 12: no `curl | sh` or base64-eval install steps in code that would run (hits are docs, tests and negative fixtures; typo-sniper's Dockerfile installs the Doppler CLI that way). No npm install hooks except github-readme-stats `prepare: husky`.

**Bottom line:** none of these repos is installed or executed by Gideon. Everything adopted is original code or prose in Gideon, so their scan results do not reach Gideon's runtime.

## What changed in Gideon

1. **Command guard** (`src/cmdguard.ts`, `tests/cmdguard.test.ts`, wired in `src/mission.ts`). Warn-only check of each Bash command an orchestrator or sub-agent runs, from Claude Code's hook events. Rules: `shared-tree-git` (stash, checkout --, restore, clean -f, reset --hard, add -A/.), `force-push`, `recursive-delete` (of `/`, `~`, `C:\`, `*`, app data, `~/.paddock`, `~/.claude`, the Obsidian vault), `protected-write` (redirects, mv, truncate into those). A notice per rule per mission and a "Command guard warnings: N" line in the run log. It never blocks. It reads command text only, so it is a speed bump, not a sandbox. The repo-local `.paddock/` is deliberately not protected (agents append `patterns.md`).
2. **Targeted tests** (`scripts/impacted-tests.mjs`, `npm run impacted -- <files>`, `tests/impacted.test.ts`). Prints the test files a change needs, following imports through other `src/` modules; prints `ALL` and exits 3 when the change can affect everything (package files, configs, scripts, fixtures, `src-tauri/`, `.github/`, unknown paths). CI still runs the full suite.
3. **Contract rules** (`src/mission.ts`): Done means verified (SAFO), shared working tree git habits, targeted tests while fixing.
4. **CI hardening** (`.github/workflows/rust.yml`): GYST's least-privilege and pinning rules.
5. **AGENTS.md**: DoIA v0.4.0 role map, decisions for all 12 repos. **NOTICE** updated.

### DoIA v0.4.0 role map (documentation; `ROSTER` unchanged at 17)

| DoIA role | Gideon |
|---|---|
| implementer, transcriber | FORGE (`coder`, `quick-edit`) |
| reviewer | SENTINEL (`reviewer`) |
| adversarial-reviewer | CRITIC |
| researcher | ORACLE (`researcher`) |
| planner | ATLAS (`architect`) |
| analyst | SHERLOCK (`debugger`) |
| assessor, cybersecurity-blue | AEGIS (`security`) |
| devops-engineer | RELEASE |
| cloud-engineer, linux-sysadmin, grc-analyst | none (out of scope for a Windows desktop app) |

## Verification

- `npx tsc --noEmit`: exit 0.
- `node --test --experimental-strip-types tests/*.test.ts`: 413 pass, 0 fail (includes the new cmdguard, impacted and contract tests).
- `npm run test:rust`: NOT RUN (no Rust changed).
- `node scripts/check.mjs`: exit 1 with 3 fails that are already on `main` (two secret-pattern hits in existing test fixtures, and the Windows vault path missing in the cloud). No new findings.
- Command guard in the live app: NOT VERIFIED (needs a build and a mission that runs a flagged command).
- CI with pinned actions: NOT VERIFIED until the PR runs.

## Follow-ups (built 2026-12-11, second PR)

the maintainer: "continue integration - will not buy for more actions".
- **Local CI gate** (`scripts/gate.mjs`, `npm run gate`, GYST's single "CI green" gate idea): type-check, tests, vite build, gideon-core Rust tests, argument lists only, one summary line per step. `rust.yml` and `datadog-synthetics.yml` are now `workflow_dispatch` only, since push/PR runs could not start without paid minutes. Verified: gate PASS in the cloud (all four steps).
- **Strict verdict parsing** (`src/modelout.ts`, SHIT model-output rules): replaces `lastJson` in `src/pipeline.ts`. Refuses duplicate keys (JSON.parse kept the last, so `{"verdict":"changes","verdict":"pass"}` passed), unknown keys, labels outside the closed set, non-string issues; strips control, bidi and zero-width characters from issues and caps them; fails closed when a permissive verdict follows a stricter one (a planted line quoted from the diff). A refused reply becomes "changes" for a reviewer and "human" for the approver, with the reason.
- **Per-source timeouts on the Usage panel** (`settle()` in `src/usage.ts`, used in `src/panels.ts`, FAFO idea): Claude and each Codex home get 15 s each; one hung or failing source no longer blanks the panel, and the totals line names the missing source.

Still PROPOSED: none from this suite. Live checks of the command guard, the verdict parser on a real pipeline run and the Usage panel need a build on the local machine.
