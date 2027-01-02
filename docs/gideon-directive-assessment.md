# GIDEON master directive: initial assessment (Section 15)

2026-10-24. Status: AWAITING USER APPROVAL. Nothing in `src/`, `AGENTS.md`, the vault or git was changed for this assessment. The only new files are this one and its test script `docs/nvmatrix.mjs`.

Builds on: `HANDOFF.md`, `AGENTS.md`, `docs/foundation-bootstrap.md`, `docs/integrations/safo-doia-status.md` (SAFO/DoIA thread, Stages A/B), `docs/gideon-ui/DECISIONS.md` (command center thread).

## 1. Current architecture (VERIFIED by reading the files)

- Tauri 2 desktop app, Rust core (`src-tauri/src/lib.rs`, `extras.rs`: PTY, `http_post_json`, `nvidia_key`, `nvidia_post`), vanilla TypeScript + Vite front end (`src/main.ts` 3353 lines). Version 0.7.0 in `package.json`, 0.9.7 installed per `HANDOFF.md`.
- Orchestration: Mission node (`src/mission.ts`) runs Claude Code on `claude-opus-5-5` with a `ROSTER` of 6 sub-agents passed via `--agents`; `contract()` is GIDEON's prompt; `checkDispatch` (warn-only) and the outcomes log (`src/outcomes.ts`) came from the SAFO/DoIA thread.
- Other orchestration: `src/orchestrator.ts` (visible workers, `paddock worker/check/reply`), `src/pipeline.ts` (spec, builder, four reviews, approver, local merge).
- Model router: `src/router.ts` (light/general/strong tiers, free fallback `local:qwen3.5:2b`, never a paid fallback), defaults in `src/types.ts`; `~/.claude/bin/nv.mjs` is the same router for Claude Code agents.
- Knowledge: vault node and Graphify node in the app; run logs to `<repo>/.paddock/runs` and `<vault>/Gideon/Runs`.
- Command center UI: `src/command.ts` (other thread), 2D status ring, Langflow links only.
- Tests: `npm test` (16 tests, `tests/outcomes.test.ts`), `npx tsc --noEmit`. No CI.
- Database: none; state is `%APPDATA%\com.paddock.app\boards.json` plus 14 daily copies in `%USERPROFILE%\.paddock`.

## 2. Existing agents and capabilities

| Directive agent | Exists today as | Real invocation |
|---|---|---|
| GIDEON | Mission node | Claude Code, claude-opus-5-5 (VERIFIED) |
| ATLAS | `architect` sub-agent + `~/.claude/agents/atlas.md` | opus (directive prefers Sonnet) |
| SAFO | no agent; ideas ported into outcomes log and dispatch check | none |
| FORGE | `coder` sub-agent | sonnet |
| SHERLOCK | `coder`/`architect` | sonnet/opus |
| SENTINEL | `tester` (haiku), `reviewer` (sonnet) | Claude |
| CRITIC | `paddock llm strong` + pipeline security review | NVIDIA super-vl (text only) |
| SCRIBE | `quick-edit` + `paddock llm light` | haiku + NVIDIA |
| AEGIS | `architect` / `aegis.md` | opus |
| DISPATCH | today means *operations* (workers, installs) | GIDEON / tester |
| PHOENIX | `phoenix.md` | Claude |
| TRANSCRIBER | `quick-edit` "transcriber mode" | haiku |
| SCOUT | none (ORACLE does code research only) | none |
| MNEMOSYNE | none | none |
| KEEPER | none | none |
| ORACLE, VECTOR | exist, not in the directive | Claude |

Skills: `~/.claude/skill-proposals/` quarantine exists, inventory empty; `skill-guard.mjs` hook blocks Write/Edit into `.claude/skills/` (Bash copies not blocked).

## 3. Gap analysis

| Directive item | State | Gap |
|---|---|---|
| 5 new agents (SAFO, TRANSCRIBER, SCOUT, MNEMOSYNE, KEEPER) | missing or folded into other roles | registry entries + invocation |
| DISPATCH = model/task router | name used for operations | rename: operations moves to SAFO, DISPATCH becomes the router (`router.ts` + `checkDispatch`) |
| Specialists on free NVIDIA models | NVIDIA models are text-only in Paddock; file-editing agents are Claude | see Decision D1 |
| Verified model IDs and test matrix | 3 models verified earlier; candidates not tested | done in §5 |
| Free-access status | assumed | UNVERIFIED officially; see §5 |
| Lightweight deterministic checks | tsc and `npm test` only | `scripts/check.mjs` (§7) |
| Master + per-project graphs | 7 Gideon notes with links; one project folder (`Waypoint - CablePath AV`) not linked to Gideon; empty `Gideon/Gideon/` folder | §8 |
| Private GitHub, KEEPER checks | no commits, no remote, `gh` not installed, git identity is the placeholder `Your Name <you@example.com>` | §9 |
| Final independent QA | reviewer sub-agent exists | keep, plus CRITIC on a different family |
| Session limit / PHOENIX | 4 h clock and handoff exist | none |

## 4. Proposed final registry (to go into `AGENTS.md` after approval)

| Agent | Proposed route | Fallback | Why |
|---|---|---|---|
| GIDEON | claude-opus-5-5 | none (ask the user) | user decision |
| ATLAS | claude-sonnet-5-5 (`architect` moved to sonnet), opus only on escalation | opus | directive prefers Sonnet |
| SAFO | deterministic (outcomes log, task queue) + nv bolt-e4b for summaries | minimax-m3.1-flash | routine ops |
| FORGE | `coder` sonnet for file edits; NVIDIA minimax-m3.1-flash for drafts pasted into a brief | haiku | see D1 |
| SHERLOCK | nv super-vl for hypothesis ranking from pasted logs; `coder` for repro | sonnet | |
| SENTINEL | deterministic gates (`tester` haiku runs them); `reviewer` sonnet | none | independent of builder |
| CRITIC | nv super-vl (different family from Claude authors); opus when author is NVIDIA | lightning | cross-family |
| SCRIBE | nv bolt-e4b drafts; Claude only to write files | minimax | cheap prose |
| AEGIS | deterministic secret scan + nv super-vl review of the diff; opus for risky changes | sonnet | |
| DISPATCH | deterministic rules in `router.ts`; nv bolt-e4b classifier when rules miss | local qwen3.5:2b | 0.2-0.5 s |
| PHOENIX | deterministic (backups, `claude --resume`) | sonnet | |
| TRANSCRIBER | `quick-edit` haiku | coder | literal edits need file tools |
| SCOUT | built-in browser / WebFetch driven by haiku; nv minimax summarises | sonnet | |
| MNEMOSYNE | `scripts/check.mjs vault` + nv bolt-e4b for link suggestions | minimax | mostly deterministic |
| KEEPER | deterministic git + secret checks; haiku to run them | none | never pushes without approval |
| ORACLE, VECTOR | unchanged | | kept, they are in use |

## 5. NVIDIA model-test matrix (VERIFIED, run on this local machine 2026-10-24)

Method: `GET /v1/models` (85 models listed), then four minimal calls per model at temperature 0, 60 s timeout: exact-reply text, one-word classification, JSON-only output (parsed), tool calling (`get_weather`). Script: `docs/nvmatrix.mjs` (rerun: `node docs/nvmatrix.mjs <model ids>`). Key read from `NVIDIA_API_KEY`, never printed. The served model id matched the requested id on every successful call except super-vl (below).

| Model (exact id) | Text | Classify | JSON | Tools | Latency | Verdict |
|---|---|---|---|---|---|---|
| `nvidia/nemotron-3.5-bolt-e4b` | OK | OK | valid | tool_call | 0.24-0.55 s | PASS |
| `minimaxai/minimax-m3.1-flash` | OK | OK | valid | tool_call | 0.18-0.71 s | PASS |
| `nvidia/nemotron-3.5-lightning-30b-a3b` | OK | OK | valid | tool_call | 1.8-4.7 s | PASS (spends ~350 reasoning tokens per call) |
| `deepseek-ai/deepseek-v4.1-flash` | timeout | timeout | timeout | timeout | >60 s | FAIL (listed in the catalog, never answered; same as earlier tests) |
| `nvidia/nemotron-3.5-super-vl-120b-a12b` | OK | OK | valid | tool_call | 0.6-2.8 s | LIMITED: the API reported `served=private/nvidia/nemotron-3.5-super-120b-a12b`, a non-VL id, so the requested model is not what answers |
| `openai/gpt-oss-20b` | OK | OK | valid | tool_call | 6.7-13 s | LIMITED: passes, but 20-50x slower than minimax |

Free-access status: UNVERIFIED. The calls succeeded with no billing prompt, and the router already budgets 35 calls/min, but I found no official NVIDIA page stating the current free-tier terms; forum posts mention about 40 requests/min and a credit allowance. Check the usage or credits page on build.nvidia.com before routine production use.

Real-task test (CRITIC review of `scripts/check.mjs`, 2026-10-24): lightning, minimax and super-vl all spent the whole token budget (4096, 16384 for minimax, 8192 for super-vl) on reasoning and returned no answer. With `chat_template_kwargs: {"enable_thinking": false}`, lightning answered in 23 s with 0 reasoning tokens and gave usable findings. `/no_think` and `reasoning_effort: "low"` did not help. So the micro-tests above do not prove fitness for longer tasks: use `NV_THINK=0 node ~/.claude/bin/nv.mjs strong ...` for reviews. Paddock's `src/router.ts` does not send this flag yet (PROPOSED).

Not tested: rate-limit headers (none were returned), behaviour under load, long-context quality, and quality on real project tasks (one representative task per role is part of Phase 1).

## 6. Recommended routing

- light: `nv:nvidia/nemotron-3.5-bolt-e4b` (new; fastest, passed all four).
- general: `nv:minimaxai/minimax-m3.1-flash` (replaces gpt-oss-20b, which took ~40 s earlier).
- strong: `nv:nvidia/nemotron-3.5-lightning-30b-a3b` (PASS, served id matches), until the super-vl id question is settled (D6). super-vl stays enabled as an option only.
- fallback: `local:qwen3.5:2b` (unchanged, free).
- Disabled: `deepseek-ai/deepseek-v4.1-flash`.
- Claude: opus only for GIDEON and escalations, sonnet for file-editing code work, haiku to drive tools.

## 7. Lightweight-checking strategy

One dependency-free Node script, `scripts/check.mjs`, with `npm run check`, exit code 0/1, one line per finding:
- `repo`: required docs exist (`AGENTS.md`, `HANDOFF.md`, `CLAUDE.md`), JSON files parse, `git status` summary, key-shaped strings in files git would commit (ignoring the known redaction fixtures).
- `vault`: broken `[[links]]`, orphan notes, missing frontmatter, project overviews that do not link to `Gideon/Home`.
- `results`: classify `npm test`/`tsc` output into pass/fail/not-run.
Only when a check needs language (for example "does this note match the code?") does it call `nv.mjs light`. Escalate to strong, then Claude, only on a failed or unparseable answer. Tests: seeded broken link, invalid JSON and fake key each produce a finding.

## 8. Obsidian graph design

- Master graph: the existing `Gideon/` notes stay where they are. `Gideon/Home.md` becomes the hub and gains `Agents`, `Model Registry` (extends `Model Routing.md`, no duplicate), `Security and Approvals`, `Skills Registry`, `Projects`.
- Project graphs: `Gideon/Projects/<Project>/Overview.md` plus Decisions, Tasks, Tests, Risks, Handoff as each project needs them. Every Overview links `[[Gideon/Home]]` and its agents and models; Home lists every project.
- Paddock is the first project graph. `Waypoint - CablePath AV` stays where it is (no move without your approval) and gets one link from `Projects`.
- SCRIBE writes run and decision records; MNEMOSYNE runs `check.mjs vault` and proposes fixes, never deletes or merges notes on its own.
- Found: an empty folder `Gideon/Gideon/` (left alone).

## 9. GitHub and version control (VERIFIED state)

- `git init` done, branch `master`, no commits, no remote. `gh` is not installed.
- Git identity is the placeholder `Your Name <you@example.com>`; fix before the first commit.
- 73 files would be committed (1.3 MB). `node_modules`, `dist`, `src-tauri/target` (9.7 GB) and `.paddock/` (own `*` ignore) are excluded.
- Secret scan of those 73 files: no real keys. Fake key fixtures and a redaction regex in `src/outcomes.ts`, `tests/outcomes.test.ts` and `docs/integrations/stage-ab.diff` match key patterns and may trip GitHub push protection; plan is to keep the regex and drop the `.diff` from the commit.
- A private repo is not a backup. Proposed backup: a weekly `git bundle` plus the existing boards copies, written to a folder you choose outside `%APPDATA%` (OneDrive or an external drive).

## 10. Prioritized implementation plan

| Phase | Work | Acceptance criteria |
|---|---|---|
| 1 Models | update `DEFAULT_SETTINGS` in `src/types.ts` and `TIERS` in `nv.mjs`; one real task per role on its model | `tsc` exit 0, `npm test` pass, router test shows every tier PASS, `served=` equals requested |
| 2 Registry | `AGENTS.md`: 5 new agents, DISPATCH/SAFO split, fallback, permissions, status per agent; `~/.claude/agents/` for SCOUT, MNEMOSYNE, KEEPER, SAFO | every ROSTER entry and agent file appears in `AGENTS.md`; no model listed without a test |
| 3 Checks | `scripts/check.mjs` + `npm run check` + tests | seeded faults found, clean repo exits 0, no new dependencies |
| 4 Vault | Home hub, Projects, Paddock project graph, links | `check.mjs vault`: 0 broken links, 0 orphans, every project links Home |
| 5 Git | identity, `.gitignore` review, first local commit, then remote | secret scan clean; after you create the repo: visibility shown as private, you the only collaborator, push only on your word |
| 6 QA + docs | `reviewer` (sonnet) and CRITIC (super-vl) on the diff; SCRIBE updates `HANDOFF.md` and the vault | no blocking findings open; handoff lists branch, commit, tests |

Phases 1 to 4 fit one session. Phase 5 waits on you. `src/mission.ts` and `src/pipeline.ts` belong to the SAFO/DoIA thread (Stage C pending), and `src/command.ts` to the command-center thread; this plan does not edit them.

## 11. Decisions needed

- D1: NVIDIA models cannot edit files inside Paddock today. Keep Claude (sonnet/haiku) for file-editing roles and use NVIDIA for text work (recommended), or build a tool-calling agent loop for NVIDIA models (bolt, minimax and lightning passed the tool test; larger job, separate session).
- D2: approve the routing in §6.
- D3: git name and email for commits, and approval for the first local commit.
- D4: create the private repo on GitHub yourself (or install `gh` and sign in), then tell me its name.
- D5: backup folder for the weekly bundle.
- D6: super-vl answers as `private/nvidia/nemotron-3.5-super-120b-a12b`. Keep using it as strong anyway (it was VERIFIED in the pipe-test run), or route strong to lightning until NVIDIA's catalog page confirms the alias. I recommend lightning.

## 12. Acceptance criteria

Per phase, in §10. Overall: the directive's Section 16 list, with every item reported VERIFIED or marked incomplete.

## 13. Session report (Section 17 format, 2026-10-24 22:40)

**A. Summary.** Phases 1-5 done on the recommended defaults; the user approved the GitHub push and the local model server pulls. Status: PARTIALLY VERIFIED (code paths tested; live app not rebuilt).

**B. Existing functionality preserved.** `npx tsc --noEmit` exit 0, `npm test` 41/41 (includes the other threads' tests). Only defaults, the router body and one planner preset changed in app code. Installer build and install: NOT RUN.

**C. Changes.** `src/types.ts` (tiers, fallback), `src/router.ts` (reasoning off for NVIDIA and local model server), `src/main.ts` (local model server planner preset model), `scripts/check.mjs`, `scripts/backup.mjs`, `tests/check.test.ts`, `docs/nvmatrix.mjs`, `docs/olmatrix.mjs`, `AGENTS.md`, `HANDOFF.md`, `README.md`, `.gitignore`, `~/.claude/bin/nv.mjs`, vault notes (Home, Projects, Paddock Overview, Agent Registry, Model Routing, Decisions; Welcome moved to `.trash`).

**D. Roster and models.** `AGENTS.md` (16 agents incl. SAFO, DISPATCH router, TRANSCRIBER, SCOUT, MNEMOSYNE, KEEPER). Tiers: light `nvidia/nemotron-3.5-bolt-e4b`, general `minimaxai/minimax-m3.1-flash`, strong `nvidia/nemotron-3.5-lightning-30b-a3b`, fallback `local:qwen3.5:0.8b`.

**E. NVIDIA results.** §5. Bolt, MiniMax, Lightning PASS; super-vl and gpt-oss-20b LIMITED; DeepSeek V4.1 Flash FAIL. Real review task returns an answer only with reasoning off.

**Local results.** Machine-specific measurements are not recorded in the repository. Small local models handle the four test cases (text, classify, JSON, tool call) unevenly, and tool calling is not universal. Claude Code over a local model is not used (its prompt is too large).

**F. Cost.** No paid call made. NVIDIA free-tier terms UNVERIFIED. Local models are free.

**G. Lightweight checks.** `npm run check` (repo + vault), deterministic, 0 fail / 0 warn at close. Reviewed by CRITIC (NVIDIA Lightning) and SENTINEL (Sonnet); all findings fixed with tests.

**H. Obsidian.** Master hub `Gideon/Home`, `Gideon/Projects` lists Paddock, Waypoint, client OS; vault check clean. Known stale note: Waypoint Home says its repo is in `paddock\Waypoint\CablePath-AV`, but that folder holds only `.gitkeep` (not fixed: other project).

**I. GitHub and backup.** `PrometheusFoundry/Codename-Gideon`, public (anonymous API 404, authenticated access works), branch `main`, pushed. Collaborators UNVERIFIED (no `gh`). Backup: `npm run backup` to OneDrive, restore tested; weekly schedule BLOCKED by the auto-mode guard (user command in HANDOFF).

**J. Security and QA.** Secret scan clean on every commit; fake fixtures allow-listed or git-ignored. Repo-local git identity only.

**K. Outstanding.** Paddock's saved Settings still use the old router models (Paddock was running; change in Settings → Model router). Weekly schedule. Collaborator check. ATLAS → Sonnet (needs `src/mission.ts`, owned by the SAFO/DoIA thread). NVIDIA tool-calling agent loop (D1, not started). Live mission routing test (Stage C, other thread).

**L. Decisions for the user.** Schedule the backup; ATLAS on Sonnet; whether to build the NVIDIA agent loop.

**M. Recovery.** `HANDOFF.md` top section; restore the repo with `git clone <bundle>` from `OneDrive\Backups\Codename-Gideon`; rerun model tests with `node docs/nvmatrix.mjs <ids>` and `node docs/olmatrix.mjs <models>`.
