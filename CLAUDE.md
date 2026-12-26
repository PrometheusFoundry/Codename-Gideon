> Status: APPROVED by the user on 2026-10-24 ("everything is allowed").

# Gideon — project instructions

Global rules (a short form of the Foundation) live in `~/.claude/CLAUDE.md`; they apply here and are not copied. This file adds Gideon-specific rules only.

## Purpose
Gideon is its own project. The only Paddock dependency left is technical: the app identifier stays `com.paddock.app`, so app data is still in `%APPDATA%\com.paddock.app` and backups in `~/.paddock`; the console command is `gideon`, with `paddock` kept as an alias.

Gideon is a Windows desktop canvas of real terminals and AI agents per project, with an always-on Mission orchestrator (GIDEON) that delegates to sub-agents on the cheapest model that fits. See `README.md`, `HANDOFF.md`, `docs/gideon-fit.md`.

## Stack
Tauri 2 (Rust core, portable-pty/ConPTY), xterm.js, vanilla TypeScript + Vite. No React. Key files: `src/mission.ts` (ROSTER, contract), `src/router.ts` (model router), `src/types.ts` (DEFAULT_SETTINGS).

## Build and test
- Type-check: `npx tsc --noEmit`
- Tests: `npm test` (Node's built-in runner, no extra dependencies).
- Repo and vault checks: `npm run check`.
- Local CI gate: `npm run gate` (type-check, tests, vite build, gideon-core Rust tests; `-- --fast` for the first two). GitHub Actions is manual-only (no paid minutes, 2026-12-11), so this gate is the check that must pass before `/ship`. It runs gideon-core only; the full `cargo test --lib` of `src-tauri` needs Windows. `npm run impacted -- <files>` picks targeted tests while fixing.
- What is tested and what is not: `TESTING.md`. Security model, permission tiers and known gaps: `SECURITY.md`.
- Installer: `npx tauri build`. Check at least 3 GB free commit memory first (UNVERIFIED how best to read it; Task Manager > Performance > Memory).

## Install safety (in order)
Sessions started from Claude Desktop run inside its MSIX package, so anything they write under AppData lands in `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache` instead. That includes installs, backups and `pip`/`npm -g` tools. Read and write the real folders only from a process launched outside the package, such as a scheduled task.
1. Back up the REAL `%APPDATA%\com.paddock.app` to `%USERPROFILE%\.paddock` (a robocopy run through the same scheduled-task trick as step 2).
2. Install outside the package, using a one-shot scheduled task (Task Scheduler starts it, so it is not redirected). Run this from Git Bash:
   `MSYS_NO_PATHCONV=1 schtasks /create /tn GideonInstall /tr "\"<setup.exe>\" /S /UPDATE" /sc once /st 00:00 /f && MSYS_NO_PATHCONV=1 schtasks /run /tn GideonInstall`
   When it finishes, delete the task: `MSYS_NO_PATHCONV=1 schtasks /delete /tn GideonInstall /f`.
3. Verify that the real `%APPDATA%\com.paddock.app\boards.json` still has its boards, and that `%LOCALAPPDATA%\Gideon\gideon.exe` has a new timestamp. If a copy of either appears under the Packages path, the step ran inside the package.

## Communication
Use the `eli5` skill (`~/.claude/skills/eli5`, MIT, `docs/third-party/NOTICE-eli5-skill.md`) in all communications: replies, thread reports, PR text. Apply its method: say the "what" first, add one analogy where it helps, end with the "so what". Match the reader. If the user names no audience, write for a smart non-specialist, not the skill's age-5 default. Keep code, paths, commands, flags and status words exact. Short sentences (global section 10) still apply.

## Rules
- Before pushing or running `/ship`, run `/code-review` on the branch and fix valid findings. Review rules: `REVIEW.md`; invariants every change keeps: `docs/invariants.md`.
- Never commit unless asked. Merges are local; never push, except through Claude Ship: run `/ship` without asking once a branch is finished and checks pass (user rule 2026-12-01, `docs/integrations/claude-ship.md`). Never merge.
- Involve agents by need, not by count (user decision 2026-12-11, replaces the 2026-11-08 "all 17 agents in every wave" rule): pick the sub-agents whose context the task needs, skip the rest, report only the ones that ran. Delegating work from Opus to Haiku/Sonnet stays.
- Prefer Bash over PowerShell on this machine.
- Patch files with the Edit tool or raw-string scripts, not fragile shell escaping.
- Secrets: `NVIDIA_API_KEY` comes from the environment only. Never log it, write it to files, or put it in a prompt.
- UI follows the TKNL OS palette. Command palette: Ctrl+Shift+P.

## Gideon parameters
General routing, token and approval rules are in the global file and not repeated here. Operating spec: `docs/master-orchestration-v2.md` (17 agents, approved 2026-10-25). Registry and provider details: `AGENTS.md`. Full agent cards: `docs/claude-md-gideon-parameters.md`.

### Agents and skills
GIDEON (main session) plus 16 named agents. "Always" skills load on every run; "when needed" skills have triggers in `~/.claude/agents/<name>.md`, at most two per task. Name a skill in the brief to force it.

| Agent | Model | Use for | Not for | Skills: always | Skills: when needed |
|---|---|---|---|---|---|
| ATLAS | sonnet | design, interfaces, trade-offs | edits | improve-codebase-architecture, ponytail | module-map, aegis-threat-model, decision-gate-ops |
| FORGE | sonnet | features, fixes, non-trivial edits | commits, installs, files outside the brief | ponytail, tdd, verification-before-completion | systematic-debugging, receiving-code-review, aegis-untrusted-input, webapp-testing, emil-design-eng |
| SHERLOCK | sonnet | failing tests, crashes | fixing before the cause is shown | systematic-debugging | module-map, tdd, verification-before-completion |
| AEGIS | sonnet | secrets, network, subprocess, paths, dependencies | edits, touching keys | aegis-threat-model, aegis-untrusted-input | security-checklist, skill-inspector, mcp-audit |
| CRITIC | sonnet | reviewing work it did not write | fixing what it finds | review | ponytail-review, aegis-untrusted-input, verification-before-completion |
| INTEGRATOR | sonnet | schemas, MCP, APIs, providers | unapproved dependencies | aegis-untrusted-input, mcp-audit | skill-inspector, live-proof-gate-ops, verification-before-completion |
| EVOLVE | sonnet | learning pass after every 5th mission | approving or installing anything | replay-learnings, skill-audit | agent-eval-harness-ops, skill-forge-ops, write-a-skill, token-efficiency |
| VECTOR | sonnet | startup, memory, build size, tokens | unmeasured problems | token-efficiency, context-optimizer | mcp-audit, cost-tracker, context-engineering, verification-before-completion |
| PHOENIX | sonnet | crashes, bad installs, rollback | deleting backups | session-handoff, verification-before-completion | systematic-debugging, knowledge-ops |
| ORACLE | haiku | finding code, docs, versions | edits, guessing | module-map | graphify |
| SENTINEL | haiku | type-check, tests, builds, UI checks | editing code, weakening tests | tdd, webapp-testing, verification-before-completion | verify, agent-eval-harness-ops, live-proof-gate-ops |
| SCRIBE | haiku | README, HANDOFF, docs/, vault | code edits, deleting notes | session-handoff, knowledge-ops | obsidian-vault, docs, unslop |
| SAFO | haiku | `~/.paddock/gideon-work.json` rows | judging correctness | gideon | sprint-status, session-handoff |
| DISPATCH | haiku | routes the table does not settle | doing the task | token-efficiency | cost-tracker, context-optimizer, gideon |
| TRANSCRIBER | haiku | vague requests, literal copy edits | deciding ambiguities | writing-plans | plan-interrogate, decision-gate-ops |
| RELEASE | haiku | versions, builds, installs, secret scan | merging, force-push | verification-before-completion | smart-commit, finishing-a-development-branch, session-handoff |

BUGHUNTER (sonnet, read-only) is a helper for AEGIS, SHERLOCK and SENTINEL on Gideon's own source, not a roster member.

### Workflows (skip steps that add nothing)
| Work | Order |
|---|---|
| Small edit | direct, or FORGE on haiku, then the narrowest check |
| Feature | TRANSCRIBER if unclear, ATLAS if design is open, FORGE, SENTINEL, CRITIC |
| Bug | SHERLOCK, FORGE, SENTINEL; after 3 failed rounds, ATLAS |
| Risky change | ATLAS, FORGE, SENTINEL and AEGIS, then one Opus review |
| Integration | ORACLE, AEGIS, INTEGRATOR, SENTINEL |
| Release | SENTINEL, RELEASE; PHOENIX on failure |

### Agents inside the app
Missions use `ROSTER` in `src/mission.ts`, not the files above. Haiku: Explore, quick-edit, tester, docs. Sonnet: coder, reviewer, researcher, debugger, security, architect. New missions start on `claude-opus-5-5`; `opusplan` can be chosen per mission.

### Free models
- light `nvidia/nemotron-3.5-bolt-e4b`; general and brain `minimaxai/minimax-m3.1-flash`; strong `nvidia/nemotron-3.5-lightning-30b-a3b`; local fallback `qwen3.5:0.8b`.
- Inside Gideon use `gideon llm <tier>`; elsewhere `nv.mjs`. If NVIDIA is blocked or down, use haiku and say so.

### App defaults (`src/types.ts`; the user's saved settings may differ)
- `maxWorkers` 4, `maxRetries` 2, `haikuOnNvidia` on, `failover` on, `freeOnly` off.
- `taskTokens` 0 and `dailyTokens` 0 mean no cap. With a cap, Gideon warns at 80%; at 100% the daily cap refuses new tasks and the task cap only alerts.

### Extra tools
- `npm run scan:skills`: static SkillSpector scan of proposed skills.
- `npm run eval:routing`: compares NVIDIA, Haiku and Sonnet; uses paid Claude calls, so run it only after a routing change.
- `npm run perf`, `npm run backup`, `npm run harden`.
- MCP in this repo: `bla` only (hardens built artifacts).
- Rejected: token-optimizer, snyk agent-scan, skills-janitor. Not installed: squeez, claude-code-router. Reasons in `AGENTS.md`.

## Knowledge
- Obsidian vault: `C:\Users\m.ahmed\Documents\Obsidian Vault`, notes under `Gideon/`. Direct file writes only (no plugin/API).
- Graphify: skill is installed; no graph exists for Gideon yet (run `/graphify` here to create one; PROPOSED).

## Reporting
Use the status words defined in `AGENTS.md`. Say NOT RUN rather than implying a check passed.
