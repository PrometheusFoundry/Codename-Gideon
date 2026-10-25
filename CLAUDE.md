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
1. Back up `%APPDATA%\com.paddock.app` to `%USERPROFILE%\.paddock`.
2. From Git Bash: `MSYS_NO_PATHCONV=1 "<setup.exe>" /S /UPDATE`
3. Verify `boards.json` still has 5 boards (as of 2026-10-25).

## Rules
- Never commit unless asked. Merges are local; never push.
- Prefer Bash over PowerShell on this machine.
- Patch files with the Edit tool or raw-string scripts, not fragile shell escaping.
- Secrets: `NVIDIA_API_KEY` comes from the environment only. Never log it, write it to files, or put it in a prompt.
- UI follows the TKNL OS palette. Command palette: Ctrl+Shift+P.

## Models and agents
The orchestrator runs on `claude-opus-5-5`. Team, roster mapping, and NVIDIA/Ollama routing are in `AGENTS.md`. Text-only work goes through `paddock llm light|general|strong`; NVIDIA models have no file or tool access.
The operating spec is Master Orchestration v2.0 (17 agents, approved 2026-10-25): reconciliation, gaps and plan in `docs/master-orchestration-v2.md`. GIDEON is the only orchestrator; agents report to GIDEON; only the user approves new skills.

## Knowledge
- Obsidian vault: `C:\Users\m.ahmed\Documents\Obsidian Vault`, notes under `Gideon/`. Direct file writes only (no plugin/API).
- Graphify: skill is installed; no graph exists for Gideon yet (run `/graphify` here to create one; PROPOSED).

## Reporting
Use the status words defined in `AGENTS.md`. Say NOT RUN rather than implying a check passed.
