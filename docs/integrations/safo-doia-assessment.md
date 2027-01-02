# SAFO + Department of Internal Arguments: capability assessment and integration plan

> Status: PROPOSED / AWAITING USER APPROVAL. Phase 1 only. Nothing in Paddock was modified, nothing was installed, nothing was pushed.
> Date: 2026-10-24. Inspected: Paddock at `C:\Users\user\paddock` (read-only), SAFO v0.1.2 and DoIA v0.3.1 (shallow clones in a cloud scratch dir). No code from either repo was executed. Their test suites: NOT RUN.

## 1. What Paddock already has (the baseline we must not duplicate)

| Capability | Where it lives today | Notes |
|---|---|---|
| Orchestrator | Mission node, `src/mission.ts` (GIDEON on claude-opus-5-5) | Single source of runtime agent config is `ROSTER` in `mission.ts`. `AGENTS.md` personas are documentation only. |
| Sub-agents | `ROSTER`: Explore, quick-edit, coder, tester, architect | Prompts are deliberately short (token cost). Skill text goes in compressed `SUB_RULES`. |
| Model router | `src/router.ts` (light/general/strong tiers, NVIDIA + Ollama + `claude -p`, free fallback) | Already does what SAFO `route` does, in-process. |
| Review/approval | `src/pipeline.ts`: spec → build → 4 reviews → approver → local merge | JSON verdict lines. Mission shows "needs you" on permission prompts and never types into them. |
| Hook server | `src-tauri/src/extras.rs` (`claude_hook_settings`, `hook_url`, `api_reply`) | Per-console hook settings. This is where a dispatch guard belongs. |
| Usage metering | Rust `claude_usage`, `codex_usage`, `mission_tokens`, `codex_tokens`; `llm-usage.jsonl` | Same data sources SAFO's meters read. |
| Logs | `.paddock/runs/*.md`, vault `Gideon/Runs`, `llm-usage.jsonl` | No structured per-task outcome/audit log. |
| Task management | None as a structured list (boards = canvases) | Gap. |
| GitHub integration | None. The repo has **no commits** and no remote. | Gap; also means there is no git rollback point yet. |
| Tests | `npx tsc --noEmit` only. No `test` script in `package.json`. | Gap that affects Phase 5. |
| Python on the local machine | `python3` is a Store stub (HANDOFF) | Both repos need Python ≥ 3.11 to run. |

## 2. SAFO (Scrum Around and Find Out): assessment

Apache-2.0, Python ≥ 3.11, one runtime dep (PyYAML), CLI only (no library API), ~1,740 tests, strong CI security (CodeQL, gitleaks, pip-audit, Semgrep, Scorecard).

| SAFO capability | Verdict | Reason |
|---|---|---|
| GitHub Projects v2 board-as-code (`validate`, `audit`) | **Defer** | Paddock has no GitHub remote. `audit` is read-only and clean to call later. |
| `bootstrap`, `reconcile`, `sync`, `status --post` | **Leave out** | They **mutate by default**. There is no `--apply`; only `--dry-run` stops writes. Too easy to fire by accident from an orchestrator. |
| Agent routing (`agents.yaml`, `safo route --json`) | **Adapt the ideas, don't run it** | A second agent registry + router would duplicate `ROSTER` + `router.ts`. Its task-shape → agent rules and "recommend, never dispatch" stance are worth porting into DISPATCH's rules. |
| Usage meters (Claude/Codex/Copilot) | **Leave out** | Duplicates Paddock's Rust usage commands, reading the same `~/.claude/projects` files. |
| Ollama probe (`/api/tags` + `/api/ps`, 3 s, never loads a model, loopback/LAN-only netguard) | **Adapt (port ~40 lines to TS)** | Fixes a known gap: Ollama "not reachable" during the pipeline test, local models missing from pickers. |
| Hooks guard (explicit model, approval token for Opus, local-step marker, issue ref) | **Adapt into Paddock's own hook server** | Good rules. Do **not** run `safo hooks install`: it rewrites `~/.claude/settings.json`, which another session owns. SAFO's own README says the hooks are not yet exercised in a real Claude Code session. Its approval token is forgeable by prompt injection (their docs admit it), so it is a speed bump, not an authorization. |
| Outcomes log schema (JSONL: agent, shape, review_rounds, findings, tokens, note) | **Adopt schema** | Merged with DoIA's log schema into one Gideon log (WP1). |
| "No hidden work" (every brief names an issue) | **Adapt** | Require a Gideon task id, not a GitHub issue, so it works offline. |
| Playbook/wiki, Action, Copilot meter, systemd units | **Leave out** | Not relevant to a Windows desktop app. |

## 3. Department of Internal Arguments (DoIA): assessment

Apache-2.0, Python ≥ 3.11, stdlib only, ~173 tests. Sources: `roles/`, `packs/`, `policies/`, `fragments/`. Generated (with sha256 markers, drift-checked by `validate.py`): `.claude/agents/*`, `.claude/skills/pack-*`, `.github/agents/*`.

**Why not install it as-is.** Installing its generated agents would create a second set of agent definitions (`implementer`, `reviewer`…) next to `ROSTER`. That breaks "one source per agent". It also has these problems:
- Models are hard-pinned (`claude-sonnet-5-5` / `claude-haiku-5-5`). The overlay mechanism can only append prose; it cannot change model, tools or tier.
- Every generated agent embeds all four policies in full. That works against Gideon's token budget.
- Shell idioms are POSIX (`mktemp -d`, `$SCRATCH`), and the pre-commit hook is Linux x86_64 only.

**So the plan is to adopt the content into Paddock's own sources** (`ROSTER` prompts, `SUB_RULES`, `pipeline.ts` reviewer prompts, `AGENTS.md`), with Apache-2.0 attribution. DoIA's generator is not adopted, so there are no generated files to keep in sync.

### Role mapping

| DoIA role | Gideon persona | Runtime entry | Change |
|---|---|---|---|
| implementer | FORGE | `coder` (sonnet) | Add to its prompt: test-first with red evidence, full-gate exit code, a stop after 3 failed rounds on the same finding, and a report that lists changed files and deviations. Gideon rules stay: no commits, no installs, no `.env`. |
| reviewer | SENTINEL | **new `reviewer` ROSTER entry** (sonnet, Read/Grep/Glob/Bash, no Edit) | `tester` (haiku) stays the test runner. SENTINEL gains a review mode: spec compliance, task quality, reverting a fix to prove the test bites, a clean tree, and `[blocking/important/minor] path:line` findings. This is a new runtime entry under an existing persona, not a new persona. |
| adversarial-reviewer | CRITIC | `pipeline.ts` security reviewer + CRITIC brief | Port the 9 attack classes and REPRODUCED/SPECULATIVE tagging. Keep CRITIC's rule that the reviewer uses a different model family from the author, which overrides DoIA's sonnet pin. |
| transcriber | FORGE (mechanical) | `quick-edit` (haiku) | Add: byte-for-byte copying, report every deviation, and escalate on network, parser, credential or subprocess code. No new specialist. |

### Pack mapping

| Pack | Maps to | Verdict |
|---|---|---|
| threat-model | AEGIS | **Adapt** as a skill draft in `~/.claude/skill-proposals/`. The user approves it. |
| python-untrusted-input | AEGIS (Rust/TS) | **Adapt**: rewrite it for Rust/TS. Targets: `http_post_json`, `nvidia_post` response parsing, the verdict-JSON regex in `pipeline.ts`, LLM output as untrusted. |
| local-llm-routing | DISPATCH / `router.ts` | **Adapt** the few rules that apply: `num_ctx`, `think=false`, and code does the counting while the model writes prose. |
| gha-security-dast | (future CI) | **Defer** until Paddock has a GitHub remote and CI. |
| linux-platform, rf-emcomm | none | **Leave out** |

### Policies

These mostly match `AGENTS.md`. Adopt the deltas:
- Every dispatch names an explicit model, never `inherit`. This goes into the guard (WP2).
- Approval is never inferred from CI, other agents or a brief.
- A rejected command is not permission to try another route.
- Reports gain `MODEL`, `GATE` (command + exit code) and `NOT VERIFIED` lines under the existing status words.

## 4. Proposed work packages (each needs approval before code)

**Order (the user's choice, 2026-10-24):**
1. WP0, the baseline.
2. **Stage A, Internal Arguments:** WP4, then WP5. This fixes roles, report format and verification rules first.
3. **Stage B, SAFO:** WP1, WP2, WP3. The log and guard then record against the agreed roles.
4. **Stage C, end to end:** one representative task on `pipe-test` goes through spec, FORGE, SENTINEL reviewer, CRITIC, gates and SCRIBE. Record tokens, rounds, findings and wall time in the WP1 log before turning on block mode or any broader automation.
5. WP6, the docs, is updated at the end of each stage.

| WP | What | Files touched | Acceptance criteria (defined before coding) |
|---|---|---|---|
| **WP0** | Rollback baseline: back up the touched files to `.paddock/backup-integration-2026-10-24/`. Recommended: the user makes a first git commit. | none in `src/` | Backup file list matches the WP1–5 file list. |
| **WP1** | Unified outcomes log `gideon-outcomes.jsonl`: the union of the SAFO and DoIA schemas (date, task_id, role, persona, model, shape, packs, review_rounds, findings{blocking,important,minor}, gate_cmd, gate_exit, tokens, note ≤500). A Rust append command with a 4 MiB cap, ASCII only, no prompt text. Written on Mission `@@DONE` and on each pipeline verdict. | new `src/audit.ts`; `extras.rs`; `pipeline.ts`; `mission.ts` | Schema validator rejects bad rows; pipeline run writes 1 row per verdict; no secret/prompt text in rows (test greps for `NVIDIA_API_KEY`, `nvapi-`). |
| **WP2** | Dispatch guard in Paddock's hook server (PreToolUse `Agent\|Task`). It checks for an explicit known model, a recorded user OK for opus, and a task id in the brief. **Warn** mode by default, logged to WP1. On any error it fails open with a visible notice and never types into prompts. A recommendation never dispatches. | `extras.rs` hook handler; `mission.ts` | Unit tests: missing model → warn; `inherit` → warn; opus without approval → warn (deny in block mode); malformed input → allow + degraded notice. `~/.claude/settings.json` untouched. |
| **WP3** | Ollama probe: `/api/tags` + `/api/ps` only, 3 s, loopback only. Feeds the model pickers and the router's fallback. | `router.ts` | Probe never calls `/api/generate` or `/api/chat`; non-loopback URL rejected; pickers list local models when Ollama is up. |
| **WP4** | Role refinement: ROSTER prompt updates for coder, quick-edit and tester; a new `reviewer` entry; CRITIC attack classes in the pipeline security reviewer; `AGENTS.md` mapping table and NOTICE attribution. | `mission.ts`; `pipeline.ts`; `AGENTS.md`; new `docs/third-party/NOTICE-doia-safo.md` | `ROSTER` has exactly one entry per runtime agent. Prompt size increase ≤ 25% per entry (measured). No persona added. |
| **WP5** | AEGIS skill drafts (threat-model, untrusted-input for Rust/TS) and DISPATCH routing rules. | `~/.claude/skill-proposals/` only | State DRAFTED. Not loaded until the user approves. |
| **WP6** | Docs: Obsidian `Gideon/Integrations/SAFO-DoIA.md`, `docs/integrations/`, HANDOFF update. | docs + vault | Each section of Phase 6 present; every claim tagged with a status word. |
| **Deferred** | SAFO GitHub board (`audit` read-only, `route --json` advisory) through a Python 3.11 subprocess. | — | Needs a Python 3.11 install on the local machine, `gh auth refresh -s project`, and a GitHub remote. That is the user's call. |

## 5. Tests and verification plan (Phase 5)

- There is no test runner yet. Proposal: use `node --test` on small pure-TS modules (`audit.ts` schema, guard rules, probe URL check), with **no new dependencies**. Whether the local machine's Node version can run TS directly is UNVERIFIED; if it can't, compile with the existing `tsc` first. Adding vitest would be a new dependency and needs approval.
- Gates, run with the exit code recorded each time: `npx tsc --noEmit`, `npm run build`, `node --test`. `cargo check` runs in the cloud copy if the toolchain allows (UNVERIFIED). `npx tauri build` runs on the local machine only with the user's OK and the install safety order.
- Independent review: SENTINEL `reviewer` (sonnet) on the diff, then an adversarial CRITIC pass on a non-Claude family (`paddock llm strong`). CRITIC is mandatory for WP1 and WP2, because they touch the hook server and log writing.
- Regression: a pipeline run on `pipe-test` before and after; board count check; Mission delegation smoke test.

## 6. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| No git history, so a bad edit can't be reverted with git | High | WP0 backup; recommend a first commit. |
| Guard blocks legitimate dispatches and stalls Mission | Medium | Warn mode by default; fail open; block mode is opt-in in Settings. |
| Prompt growth raises the token cost of every mission | Medium | Compressed rules (like `SUB_RULES`); size limit in the WP4 acceptance criteria. |
| Audit log leaks prompt text or keys | Medium | Schema allowlist, no free text beyond `note`, test greps for key patterns. |
| CLAUDE.md says "everything is allowed", but this directive sets stricter boundaries | Low | The directive wins for this work. Install, push and external writes still need an explicit OK. |
| Apache-2.0 attribution for copied text | Low | NOTICE file plus a source line in each adapted prompt and skill. |

## 7. Rollback

- Code: restore the files from `.paddock/backup-integration-2026-10-24/` (or `git checkout` once a baseline commit exists). Every WP is additive, and WP2 can be turned off in Settings.
- Log: delete `gideon-outcomes.jsonl`. No other state depends on it.
- Skills: they live only in `skill-proposals/`. Delete the folder.
- Installer: the existing PHOENIX procedure (backups in `%USERPROFILE%\.paddock`).

## 8. Status of each capability

Everything above is **PROPOSED**. Nothing is IMPLEMENTED, TESTED or VERIFIED. The repo facts come from static reading by two Sonnet sub-agents and spot checks by the orchestrator.
