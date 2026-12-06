# Orca UI/UX patterns for Gideon: findings and proposal

Status: items 1–7 implemented on 2026-11-25 (0.9.57) after the maintainer said "use whats best" and "continue". Item 8 (floating quick terminal) is deferred: a console that lives outside the board would need changes to fit, tidy, the map and dragging. It needs its own design pass.
Date: 2026-11-25. Source: `stablyai/orca` 1.4.214, shallow clone at `C:\Users\user\orca-repo` (outside the Gideon tree).

## License
Orca is MIT (Copyright 2026 Lovecast Inc.). Ideas are free to take. Code may be copied with the MIT notice kept.
In practice little code transfers: Orca is React + Tailwind + Zustand on Electron, Gideon is vanilla TS on Tauri.
The one directly reusable piece is the text-shimmer CSS, which Orca itself took from shadcn/ui (MIT); credit both if used.

## How it was analysed
- Read the source directly (renderer components, attention policy, palette, crew panel, CSS tokens).
- REA (`rea-agents` 6.5.0 MCP) is connected and ran `analyze_javascript_application` on Orca's attention module.
  It works, but its graph output adds nothing over reading TypeScript source; REA's own skill says to skip it for
  plain source repos. It earns its place on shipped binaries, not here.
- Repo content was treated as untrusted data. No Orca code was run or installed.

## What Gideon already has (no work needed)
Working / needs-you / idle / exited dots and badges, unread counts that clear on focus, the bell, OSC 9/777/99 and
Codex desktop notifications, Geist + JetBrains Mono, light/dark/system theme, reduced-motion guard, Quick Open
(Ctrl+Shift+P) with fuzzy scoring, `claude --resume` for consoles, Code tab, Git tab, split view.

## Proposal, ranked by impact per effort

| # | Pattern (Orca source) | What it would look like in Gideon | Effort | Touches |
|---|---|---|---|---|
| 1 | Attention-first switcher (`cmd-j/`, `shared/sidebar-list/sorting/smart-attention.ts`) | Quick Open with an empty query lists consoles in the order needs you, then just finished and unread, then working, then idle. Each row gets its live status dot and an age ("3m"). One keystroke takes you to whatever is waiting. | S | `src/quickopen.ts`, item builder in `src/main.ts` |
| 2 | Coordinator-only news (`attention/agent-attention-policy.ts`) | When a worker that Mission started finishes, the result goes to Mission and the user gets no alert. Only Mission's own questions and final result reach the desktop. Far less notification noise during waves. | S–M | notify path in `src/main.ts` (~line 2135), Mission worker tracking |
| 3 | Calm "working" state (`assets/text-shimmer.css`, `AgentProgressRing`) | Replace the pulsing border with a slow shimmer on the "working" label, and a thin progress ring where a percentage is known. Reduced-motion turns both off. This is the biggest single "feels expensive" change. | S | `src/styles.css` |
| 4 | Crew panel (`components/orchestration-crew/`) | On the Mission node, a strip of its sub-agents grouped Needs you / Working / Idle / Failed. A finished task that failed shows as failed, not done. Click a row to jump to that console. | M | `src/mission.ts`, `src/main.ts`, CSS |
| 5 | Polish tokens (`main.css`, `scrollbar-sleek.css`) | Turn transitions off for the frame a theme swaps (no colour smear); thin, padded scrollbars everywhere; dividers derived with `color-mix` so every theme stays consistent; a "Reduce effects" setting beside the theme. | S | `src/styles.css`, settings |
| 6 | Per-project mute (`attention/worktree-notification-mute.ts`) | A bell toggle on each project: no badge, sound or desktop alert while muted. | S | notify path, project settings |
| 7 | Chat and terminal are one session (native-chat ↔ terminal) | "Open in terminal" on a Code tab session starts `claude --resume <id>` as a console, and "Open as chat" goes back. Gideon already has both halves. Good for Claude-desktop parity. | M | `src/codesession.ts`, `src/main.ts` |
| 8 | Floating quick terminal (`components/floating-terminal/`) | A global hotkey drops a terminal over the current project and hides it again without losing state. | M–L | new overlay, Rust side unchanged |

Not proposed: Orca Bots (Slack/Linear/GitHub), cloud VMs, the mobile app, i18n, and onboarding tours. They are
products of their own, or would need hosted services.

## Recommendation
Approve 1, 2, 3 and 5 as one small wave. They are mostly CSS plus two contained TS files, they are low risk, and
together they change how the app feels most. Then do 4 and 7, and leave 8 for last.

## Verification plan (per item, once approved)
`npx tsc --noEmit`, `npm test`, `npm run check`; unit tests for the attention sort and coordinator-only rule
(pure functions); live check in the installed build with screenshots before and after. One build and install at a
time, following the install safety steps in `CLAUDE.md`.
