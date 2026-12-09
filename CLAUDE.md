> Status: APPROVED by the user on 2026-10-24 ("everything is allowed").

# Gideon — project instructions

Global rules (the Foundation) live in `~/.claude/CLAUDE.md`; they apply here and are not copied. This file adds Gideon-specific rules only.

## Purpose
Gideon is its own project. The only Paddock dependency left is technical: the app identifier stays `com.paddock.app`, so app data is still in `%APPDATA%\com.paddock.app` and backups in `~/.paddock`; the console command is `gideon`, with `paddock` kept as an alias.

Gideon is a Windows desktop canvas of real terminals and AI agents per project, with an always-on Mission orchestrator (GIDEON) that delegates to sub-agents on the cheapest model that fits. See `README.md`, `HANDOFF.md`, `docs/gideon-fit.md`.

## Stack
Tauri 2 (Rust core, portable-pty/ConPTY), xterm.js, vanilla TypeScript + Vite. No React. Key files: `src/mission.ts` (ROSTER, contract), `src/router.ts` (model router), `src/types.ts` (DEFAULT_SETTINGS).

## Build and test
- Type-check: `npx tsc --noEmit`
- Tests: `npm test` (Node's built-in runner, no extra dependencies).
- Repo and vault checks: `npm run check`.
- What is tested and what is not: `TESTING.md`. Security model, permission tiers and known gaps: `SECURITY.md`.
- Installer: `npx tauri build`. Check at least 3 GB free commit memory first (UNVERIFIED how best to read it; Task Manager > Performance > Memory).

## Install safety (in order)
Sessions started from Claude Desktop run inside its MSIX package, so anything they write under AppData lands in `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache` instead. That includes installs, backups and `pip`/`npm -g` tools. Read and write the real folders only from a process launched outside the package, such as a scheduled task.
1. Back up the REAL `%APPDATA%\com.paddock.app` to `%USERPROFILE%\.paddock` (a robocopy run through the same scheduled-task trick as step 2).
2. Install outside the package, using a one-shot scheduled task (Task Scheduler starts it, so it is not redirected). Run this from Git Bash:
   `MSYS_NO_PATHCONV=1 schtasks /create /tn GideonInstall /tr "\"<setup.exe>\" /S /UPDATE" /sc once /st 00:00 /f && MSYS_NO_PATHCONV=1 schtasks /run /tn GideonInstall`
   When it finishes, delete the task: `MSYS_NO_PATHCONV=1 schtasks /delete /tn GideonInstall /f`.
3. Verify that the real `%APPDATA%\com.paddock.app\boards.json` still has its boards, and that `%LOCALAPPDATA%\Gideon\gideon.exe` has a new timestamp. If a copy of either appears under the Packages path, the step ran inside the package.

## Rules
- Never commit unless asked. Merges are local; never push, except through Claude Ship: run `/ship` without asking once a branch is finished and checks pass (user rule 2026-12-01, `docs/integrations/claude-ship.md`). Never merge.
- Prefer Bash over PowerShell on this machine.
- Patch files with the Edit tool or raw-string scripts, not fragile shell escaping.
- Secrets: `NVIDIA_API_KEY` comes from the environment only. Never log it, write it to files, or put it in a prompt.
- UI follows the TKNL OS palette. Command palette: Ctrl+Shift+P.

## Models and agents
The operating spec is Master Orchestration v2.0 (17 agents, approved 2026-10-25): reconciliation, gaps and plan in `docs/master-orchestration-v2.md`. GIDEON is the only orchestrator; agents report to GIDEON; only the user approves new skills. Team, roster mapping, and NVIDIA/Ollama routing details are in `AGENTS.md`.

### Orchestration order (mandatory, user rule 2026-12-07: protect the token budget)
1. The orchestrator (main session, `claude-opus-5-5`) only plans, routes, and reviews. It does not write code, run broad searches, or read large files itself.
2. Sub-agents do the work, each in its roster role, with a tight brief (goal, files, acceptance criteria, agent and model).
3. Verify with the cheapest capable reviewer first; escalate only on doubt.
4. Report who did what and on which model.

### Model routing (cheapest model that can do the job)
| Job | Route |
|---|---|
| Deterministic step (rename, format, version bump, existing command) | Tier 0: no LLM, script or command |
| Text-only: drafts, summaries, classification, first reviews | Free NVIDIA: `gideon llm light\|general\|strong` in Gideon, `node ~/.claude/bin/nv.mjs light\|general\|strong <file>` from Claude Code; fallback local Qwen (Ollama, model per `AGENTS.md`) |
| Read-only exploration and search | Haiku (`Explore`); may go to NVIDIA via the local proxy |
| File edits, simple or mechanical | Haiku (`quick-edit`) |
| File edits, multi-file or non-trivial logic | Sonnet (`coder`, `architect`, `reviewer`) |
| Second review of a risky change (security, data loss, installer, migration) | Opus, only here |

- Every Agent call sets `model: haiku` or `model: sonnet`. Never spawn an Opus, Fable, or `inherit` sub-agent.
- File editing stays on Claude (Haiku or Sonnet). NVIDIA and Qwen never write files and have no tool access.
- Where a free NVIDIA model beats Haiku on a text-only job, use NVIDIA.
- Never fall back silently: say which model actually ran. If NVIDIA is blocked (no allow rule for `nv.mjs`) or down, use Haiku.

### Token hygiene
- Read excerpts (grep, offset/limit), not whole files; never re-read a file just edited.
- Run independent sub-agents in parallel; don't re-derive what a sub-agent already reported.
- Re-run only failing tests while fixing; run the full suite once at the end.
- Short replies; no replay of work the user cannot see.

## Knowledge
- Obsidian vault: `C:\Users\m.ahmed\Documents\Obsidian Vault`, notes under `Gideon/`. Direct file writes only (no plugin/API).
- Graphify: skill is installed; no graph exists for Gideon yet (run `/graphify` here to create one; PROPOSED).

## Reporting
Use the status words defined in `AGENTS.md`. Say NOT RUN rather than implying a check passed.
