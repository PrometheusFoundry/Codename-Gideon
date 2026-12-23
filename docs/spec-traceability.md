# Windows AI Agent Workspace: spec vs Paddock (2026-10-19)

Spec: "Project: Windows AI Agent Workspace" (sections 1 to 6; the pasted text ends inside Feature 6).
References read (public pages only, nothing copied): Symvibe videos, Orca repo (stablyai/orca), Maestri, OpenHands Agent Canvas, developersdigest AgentCanvas.

Stack decision: Paddock already runs natively on Windows with Tauri 2 (Rust core, WebView2), portable-pty over **ConPTY**, xterm.js, TypeScript + Vite. The spec lists Electron/React/node-pty as recommendations, not requirements; staying on Tauri keeps real ConPTY terminals with a ~9 MB installer and no second runtime. Layouts persist as JSON (boards.json, atomic writes + backup); project memory and docs are Markdown files.

Legend: ✅ in Paddock · ➕ added in 0.9 · ◐ partial (note) · ✗ not planned (reason)

## Feature 1: Infinite canvas
| Requirement | Status |
|---|---|
| Unbounded canvas, smooth pan/zoom | ✅ wheel pans, Ctrl+wheel/pinch zooms, camera glides |
| Draggable, resizable nodes; many terminals | ✅ |
| Node selection and **multi-selection** | ➕ Shift+click, Shift+drag marquee; move, tidy or delete the selection together |
| Node grouping | ✅ teams as framed groups |
| **Connectors** between related agents | ➕ drag from a node's link handle to another node; connected agents can message each other (`paddock peers`, `paddock send`) |
| **Configurable canvas background** | ➕ dots / grid / plain (Settings) |
| Search and navigation | ✅ Quick open (Ctrl+Shift+P), Mission map (M) |
| Workspaces, save/restore layouts, restore terminals | ✅ |
| Add nodes from toolbar, **context menu**, shortcut, palette | ➕ right-click the board for an "Add here" menu |
| Node types: AI terminal, terminal, web preview, git, markdown, memory, kanban, note, checklist, diagram, status monitor, docs | ✅ (status monitor = Mission map) |

## Feature 2: Real terminals
| Requirement | Status |
|---|---|
| ConPTY shells: PowerShell, cmd | ✅ |
| **WSL2 shell** | ➕ Shell setting "WSL" |
| ANSI, resize, copy/paste, Ctrl+C, full-screen TUIs | ✅ xterm.js |
| **Search in terminal output** | ➕ Ctrl+F in a console |
| **Font size** | ➕ Settings |
| Restart, terminate, env vars, working directory | ✅ (env per profile; worktree cwd for workers) |
| Agent registry for Claude Code, Gemini, Codex, OpenCode + 15 more, custom commands | ✅ |
| **Detect missing CLIs + install guidance** | ➕ spawn menu marks agents not on PATH with the install command |
| Multiple accounts per CLI | ✅ profiles (CLAUDE_CONFIG_DIR / CODEX_HOME); auth stays in the CLI |

## Feature 3: Orchestration
| Requirement | Status |
|---|---|
| Named agents, roles, projects, launch groups | ✅ Compose group, presets |
| **Reusable roles with instructions** (Maestri) | ➕ Role library in Settings; a role's instructions are sent to the agent when it is assigned |
| State per agent | ✅ working / needs you / idle / stopped (from hooks where available, else conservative output detection) |
| Task records, results, history | ✅ Mission history, Team run log, worker inbox |
| Dependencies | ✅ Team run `depends_on` |
| **Structured handoffs** (source, destination, task, files, context, expected output, criteria, status) | ➕ handoff form + handoff log |
| Pause / stop / restart one agent | ✅ map actions, console overlay |
| Prevent duplicate task delivery | ✅ single send + ack (0.7.3) |
| Concurrency limit | ✅ Team run "Parallel" |
| User approval for consequential git changes | ✅ merges only on click |

## Feature 4: Mission map
| Requirement | Status |
|---|---|
| Agents, relationships, status, navigation, filters | ✅ |
| **Recent events** | ➕ event feed in the map side panel |
| Event-driven updates | ✅ hook events; map refresh every 2 s only while open |

## Feature 5: Voice
| Requirement | Status |
|---|---|
| Push-to-talk, local Whisper STT, defined command set + planner, confirmation for stopping | ✅ |
| Visible mic indicator | ✅ |
| **Disable voice entirely** | ➕ Settings |
| **Announce completion and errors aloud** | ➕ spoken "mission done" / "needs you" (when spoken replies are on) |
| Natural voice | ✅ Kokoro neural voice, on device (0.8) |

## Feature 6: Project memory (spec text truncated here)
| Requirement | Status |
|---|---|
| AGENTS.md, CLAUDE.md, README.md, custom Markdown | ✅ Markdown vault + project memory node |

## From the reference apps
| Feature | Source | Status |
|---|---|---|
| Visible workers with done/ask inbox | Orca | ✅ 0.8 |
| Compare attempts, diff comments | Orca | ✅ 0.8 |
| **Agents write notes / docs onto the canvas** | Maestri, AgentCanvas | ➕ `paddock note`, `paddock html` |
| **Saved setups ("partituras")** | Maestri | ➕ Save selection as a template, drop it back anywhere |
| **Floors**: workspace on its own git worktree branch, land it back | Maestri | ➕ "New floor" (worktree workspace) + Land / Discard |
| **Scheduled automations** | OpenHands Agent Canvas | ➕ Automations panel: prompt, schedule, model, run history |
| Chat face for terminals, device portals, Slack/Linear triggers, MCP canvas server | Maestri, OpenHands, AgentCanvas | ✗ for now (large; CLI covers agent-driven canvas edits) |

# UI/UX specification (pasted 2026-10-19) vs Paddock

Design decisions where Paddock deliberately differs:
- **Stack**: vanilla TypeScript on Tauri instead of React/Electron (the spec's stack is a recommendation); components are plain modules (`mission.ts`, `mapview.ts`, `compose.ts`, `quickopen.ts`, …).
- **Palette**: custom palette tokens (bg #0a0a0a / panel #131313, coral accent #e8604d, teal working, gold needs-you, red error, blue info) instead of the spec's purple accent, based on the design direction. Geist for UI, JetBrains Mono for terminals.
- **Command palette shortcut**: Ctrl+Shift+P (Ctrl+K is "kill line" in shells and would break terminals). Documented here and in Settings → shortcuts.

| Section | Requirement | Status |
|---|---|---|
| 2 Layout | Top bar, left sidebar, canvas, right inspector, bottom activity panel; all collapsible; canvas-only mode | ◐ → ➕ inspector + activity panel; sidebar exists (Ctrl+Shift+B); canvas-only = hide both |
| 3 Top bar | Project selector, workspace tabs, command/search field, real counters, notifications, settings | ➕ command field opens the palette; counters are live (working / needs you) |
| 4 Sidebar | Projects, workspaces, agents with badges from real data | ✅ (projects, workspaces, consoles, ports, needs-you counts) |
| 5 Canvas | Pan/zoom, fit (Ctrl+0), add-node menu, multi-select, grouping, typed connections, undo/redo, Delete with safeguards | ➕ Ctrl+0, right-click menu, Shift-select + marquee, typed connectors, undo/redo for moves, deletes and links, Delete key |
| 6 Terminal node | Header (name, agent, status, ⋯ menu), footer (cwd, shell), search, font size, context menu (rename, restart, clear, duplicate, copy output, new here, close) | ➕ |
| 7 Agent node | Role, current task, status labels incl. starting / awaiting input / completed / failed / stopped / unknown | ◐ ➕ role + task line in the inspector; badges: starting, working, needs you, idle, stopped |
| 8 Mission map | Filters, relationships, recent activity, jump to agent | ✅ + ➕ recent events |
| 9 Inspector | Per node: name, shell/agent, cwd, font, startup command, status, role, task history; canvas settings when nothing is selected | ➕ |
| 10 Activity panel | Activity + notifications tabs, timestamps, links, actionable errors | ➕ |
| 12 Git | Changes, diff, stage, commit, branch, pull/push with confirmations | ✅ Git node |
| 13 Web preview | URL, reload, open externally, devtools | ✅ + ➕ open externally |
| 14 Kanban | Columns, drag cards, assign agents | ✅ (columns user-defined) |
| 15 Markdown + memory | Two-pane editor, project memory | ✅ vault + memory |
| 16 Voice | Mic states, transcription shown, confirmation for sensitive actions, can be disabled | ✅ + ➕ disable switch, spoken announcements |
| 17 Palette | Commands, consoles, files, fuzzy | ✅ Ctrl+Shift+P |
| 18 First run | Open project / new project / configure agents with real install detection | ✅ Home + ➕ Agent setup (detects CLIs, install hints, open terminal) |
| 19 Persistence | Autosave, restore last workspace, never duplicate agent processes on restore | ✅ consoles reopen with Resume, never auto-relaunch (except the project's orchestrator chat, by request) |
| 20 Design system | Tokens, radii, motion, reduced motion | ✅ CSS custom properties; reduced-motion honoured |
| 22 Accessibility | Focus rings, labels, not colour-only | ✅ 0.8 |
| 27 Modes | Canvas, Focus, Mission Control | ➕ Focus mode (F11-style: one console fills the window, switcher strip, Esc back); Mission Control = Mission map |
