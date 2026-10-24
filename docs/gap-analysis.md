# Paddock gap analysis (2026-10-19)

Sources: Symvibe's public product videos (tour, teams, board; frames viewed in the browser, public site only) and the open-source repo stablyai/orca (commit 53191250, read locally). Observations are what those show; the "Paddock" column is what Paddock 0.7.4 has. Nothing below copies their branding, text or assets.

## Symvibe (board UX)

| What they show | Paddock today | Gap |
|---|---|---|
| **Compose group** popover: pick a role (frontend, backend, tests, review, docs…), pick agents from an avatar grid, set a count, "Spawn N" | Spawn menu + "Spawn 4" chip + "Group" command | Visual group composer |
| Spawned group lands as a **framed group** (label, "N running") with consoles tidied in a grid; camera glides to fit it | Team colour on headers, no frame; camera jumps | Group frames; animated camera |
| One composer message to the whole group (`@team …`) | `tell team x: …` command | Fine; surface it in the composer hint |
| **Mission Map** modal: orchestrator → teams → consoles tree, filters (working / needs you / idle / done), search, side panel with counts and per-console actions (go to, pause, kill, status, uptime) | Mini-map overlay | Mission Map modal |
| Status badge in each console header (WORKING / NEEDS YOU) | Dot + glow | Text badge in header |
| Close confirmation listing running agents | Per-console confirm | OK |
| Hint chip above the dock | None | Contextual hint |

## Orca (orchestration tools)

| What Orca has | Paddock today | Gap |
|---|---|---|
| **Coordinator drives CLI workers**: `orchestration run-create`, `worker-start --spec … --agent codex|claude`, `check --wait` inbox (worker_done / question / escalation), `reply`, `worker-release` | Mission uses Claude's own sub-agents (cards, not terminals); Team run plans once with `claude -p` | `paddock worker/check/reply/done/ask` so the orchestrator can run **visible workers of any agent** (Codex, Gemini, Claude) and get their questions |
| Task-spec contract: Target, Change, Constraints, Ownership, Observable acceptance | Brief: Goal, Files, Do, Done when, Skill, Return | Add Constraints + Ownership |
| **Fan-out compare**: one prompt to N agents in isolated worktrees, compare, merge the winner | Team run splits one task into different workers | Compare mode |
| **Annotate diffs**: comment on diff lines and send them back to the agent | Diff view per worker, no comments | Diff comments → agent |
| GitHub & Linear in-app (PRs, issues, boards), open a worktree from an issue | Git panel only (`gh` not installed here) | Issues/PR panel |
| Quick open across files, agents, commands | Command bar | Fuzzy quick open (Ctrl+P) |
| Drag files/images into an agent prompt | Images onto the board | Drop a file on a console → its path is typed |
| Design mode: click an element in a real browser, send HTML/CSS/screenshot to the agent | Web preview + inspector | Send element to agent |
| Usage + rate-limit resets, account hot-swap | Usage pill, profiles | Show reset times |
| Mobile companion, SSH worktrees, computer use, emulators | SSH consoles | Out of scope for now |
