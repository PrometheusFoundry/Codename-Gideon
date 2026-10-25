# Codename-Gideon

Gideon is a modular, intelligent, multi-agent AI command center powered by Claude Code. It coordinates specialist agents, optimizes model selection and costs, verifies results, and integrates a visual dashboard, 3D humanoid, voice interaction, Langflow workflows, and Obsidian knowledge management with secure, traceable execution.

Gideon (formerly Paddock) is also the app it runs in: a desktop board for creating and orchestrating coding agents per project, in the TKNL OS look. Every console is a real terminal (PTY) running a CLI you already have on your PATH, under your own logins. No API keys, and your code and voice stay on your machine.

## Orchestrator (the point of Gideon)
Give a project a task and Gideon runs it as a team:
1. **Plan**: the orchestrator (Claude Opus or Sonnet, run headless on your own plan) reads the repo and returns a plan of workers. Each worker has a kind (bugfix, feature, refactor, test, docs…), an agent and the **model chosen for the job, with the reason** (Haiku for mechanical work, Sonnet for normal coding, Opus for the hard parts), an optional project **subagent**, the **tools** it may use, **MCP servers**, dependencies and a **verify** command. You can edit models and task text before running.
2. **Run**: every worker gets its own **git worktree and branch** and a Claude Code console (`--model`, `--agent`, `--allowedTools`, `--mcp-config`, a contract appended to its system prompt). Workers with dependencies start from their dependencies' branches. Workers are laid out under the orchestrator with edges coloured by state.
3. **Supervise**: the orchestrator reads each worker's `@@DONE` / `@@BLOCKED` report, commits leftovers, runs the verify command, sends failures back, then **escalates the model** (Haiku → Sonnet → Opus) before handing over to you. Workers waiting on you ring and show in the bell.
4. **Review**: per worker: diff, **merge** (only when you click), discard, reassign to another model. "Merge all verified" merges in plan order.
Claude Code asks you to trust every new folder; at the first run in a project Gideon asks whether to answer that for its worker worktrees.

## Mission (always-on orchestrator)
Every project has a Mission node whose orchestrator (Claude Code on Sonnet) starts by itself when you open the project. Send it a task from the node (Ctrl+Enter) or type in its console. It delegates to sub-agents on the cheapest model that fits (Haiku, Sonnet, Opus, Fable), names the skill each step should load, and rings you when it's done.
- **Visible workers**: the orchestrator can also start other agent CLIs (Codex, Gemini, Claude…) as real consoles under it with `paddock worker <agent> --model M "<brief>"`, wait with `paddock check --wait 25`, and answer their questions with `paddock reply`. Workers report with `paddock done` / `paddock ask`; an idle orchestrator is nudged when a message arrives.
- **Compare** (Team run): the same task for several contenders in their own worktrees; read each diff and keep the best one.
- **Diff comments**: click a line in a worker's diff, write a comment, and send all comments back to that worker.

## Finding your way
- **Mission map** (Map, or M): orchestrators → teams → consoles, filter by state, search, then go to, interrupt, stop or resume any console.
- **Compose a group** (Group chip): name a team, pick a role and how many of each agent; they spawn as a framed group and the camera glides to them. Talk to all of them with `@team:<name>`.
- **Quick open** (Ctrl+Shift+P): consoles, commands and project files in one search.
- **Drop files on a console**: they're copied into the project's `.paddock/drops/` (git-ignored) and their paths typed at the prompt.

## Agents studio
The project's Claude Code setup laid out as orchestrator → subagents / commands / skills → hooks / MCP servers / plugins, with configuration (settings, CLAUDE.md) on top, for this project and your user profile. Create and edit **subagents** (name, when to use, model, tools, prompt) as `.claude/agents/*.md`; the orchestrator assigns them to workers.

## Board
- A home screen of projects; each project holds several workspaces (tabs; double-click to rename). Scroll (or two fingers) to pan, Ctrl+scroll (or pinch) to zoom at the cursor; drag the background or middle-drag anywhere to pan; click into a node to scroll its content; double-click a title bar to snap to 100%.
- **Left rail**: select, spawn agent, text label, note, pen, eraser, image, web preview, fit. **Right rail**: team panel, kanban, checklist, calendar, git, code, vault, docs, diagrams, graphify, usage, memory. **Bottom dock**: quick chips (new console, spawn 4, group, presets, pause all, resume all, memory) and the composer (`@name` to direct, hold Space to speak).
- Board items: sticky notes, checklists, kanban (drag cards; reorder columns by dragging headers or the ⇤ ◂ ▸ ⇥ buttons), big text labels, a calendar, live web previews (with the web inspector), project memory, and the panels and studios below.
- **✎ Ink**: draw on the board in four colours, erase strokes, clear. Drop images onto the board and mark them up in place.
- **Layout**: tidy everything into a grid, fit to screen, built-in presets (Claude + Codex + Gemini; builder + reviewer; build, test, review), and your own saved presets.
- **Map**: the mission map — every node at a glance, consoles coloured by state; click to jump.

## Agents
- **+ Agent**: Claude Code, Codex, Gemini CLI, OpenCode, Aider, Copilot CLI, Grok, Amp, Goose, Cline, Cursor CLI, Droid, Crush, Codebuff, Continue, Kilo Code, Qwen Code, Kimi CLI, Auggie, a shell, or any custom command. Launch up to 12 at once.
- **Status**: working / idle / needs you. Claude Code reports through its own hooks (a per-console `--settings` file; your `~/.claude` is untouched), Codex through its `notify` hook, others by output activity and the terminal bell.
- **Resume**: boards autosave; on reopen each console offers to resume (Claude resumes the exact session).
- **Profiles**: a second account of Claude Code or Codex, each with its own sign-in folder (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`).
- **Usage**: a pill per console (Claude tokens today; Codex plan usage) and a Usage panel with tokens by day and agent, from local logs.
- **Auto-approve** (Settings, off by default): starts agents with their own skip-permission flag.

## Terminal workflow
- **Sidebar** (☰, Ctrl+Shift+B): every project and workspace with its git branch, consoles working / needing you, unread count, listening ports (click to preview) and the latest notification.
- **Notifications**: programs can ring a console with standard escape sequences (OSC 9, 99, 777) or `paddock notify`; agent hooks ring it too. The console glows, the bell (🔔) lists everything, and Windows shows a desktop notification when you're elsewhere.
- **Split** (◫ ⬓ on a console, Ctrl+Shift+E / Ctrl+Shift+O): a matching console docked beside or below.
- **Ports**: dev servers started in a console show as `:3000` chips; click to open a live preview.
- **SSH**: `+ Agent` → "SSH: user@host [tmux session]" for a remote console, optionally attached to tmux.
- **Scrollback** is saved every 30 s and restored when you reopen.
- **Shortcuts** are editable in Settings; Ctrl+1…9 switches workspaces.
- **The `paddock` command** in every console drives the board over a local, token-protected API:
  `paddock list | status | read <console> | send <console> <text> | notify <text> | spawn <agent> | split [right|down] | focus <console> | workspace [name] | browse <url>`.
  Settings can install a Claude Code skill that teaches agents to use it.

## Orchestration
- **Teams and roles** (`#`), **handoff** (`⇢`: the agent writes a brief, Gideon delivers it to the next one), **loops** (`⟳`: when idle, on a schedule, or when the output matches a regex; stop on a goal string or a max run count). Loops never restart by themselves after a relaunch.
- **Command bar** (`Ctrl+Shift+Space`): `spawn 2 claude`, `tell team api: run the tests`, `next`, `status`, `resume all`, `stop codex`, `tidy`, `kanban`… Anything else goes to the planner.
- **Planner** (Settings): your own CLI headless (`claude -p`, uses your plan) or any OpenAI-compatible endpoint. It gets your command and a board snapshot and returns actions; stopping a console is always confirmed.

## Voice
- **🎙** push-to-talk to the board; **Ctrl+Shift+D** dictates into the focused console (types only; the Enter is yours).
- Speech is transcribed on this computer with Whisper (downloaded from Hugging Face on first use). Replies are spoken with Kokoro, a small neural voice that runs on this computer (downloaded once, ~90 MB); French replies use a French system voice.

## Studios
- **Code studio**: file tree, highlighted preview, pin files to the board.
- **Markdown vault**: notes in the repo, autosaving editor, preview with `[[wiki links]]`, force-directed link graph.
- **Document studio**: README, architecture, onboarding, API reference, changelog or a custom brief, written by your CLI and streamed into a live preview; export to PDF (print dialog) or save as `.md`.
- **Diagram studio**: architecture, data flow, dependencies, data model or sequence diagrams (Mermaid) from your CLI; edit the source; spill onto the board; export PNG or `.excalidraw`.

## Develop

```bash
npm install
npm run tauri dev
```

## Build an installer

```bash
npm run tauri build
```

Windows output: `src-tauri/target/release/bundle/nsis/`. App data (boards, hook settings, profiles) lives in `%APPDATA%\com.paddock.app`.
