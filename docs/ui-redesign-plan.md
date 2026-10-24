# GIDEON command center UI — plan (PROPOSED, not implemented)

Status: PROPOSED. No code changed yet. Written 2026-10-24 by the "New GIDEON UI" thread before a usage limit.

## Facts checked in the repo (VERIFIED by reading source)
- Paddock is Tauri 2 + vanilla TS (not Electron). Version 0.9.7 in `src-tauri/tauri.conf.json`.
- Existing palette is in `src/styles.css :root` (charcoal `--bg/--panel*`, teal `--work`, gold `--needs`, red `--bad`). Reuse it; no new colors.
- No mockup image reached the thread; the written description is the spec.

## Shape
New module `src/command.ts` (keeps `main.ts` edits small), mounted as a full-screen `<section id="gideon">` like `#home`, becoming the landing view. Canvas boards stay untouched; a "Boards" nav item returns to them (preserves the 4 boards and every existing panel).

## Panel → real data source
| Panel | Source in code | Shown when unknown |
|---|---|---|
| Status bar: health | `live` statuses (`main.ts:32`): exited → amber, errors → red | — |
| Status bar: Claude | `detectAgents()` (`main.ts:3182`) → "Claude CLI found, sign-in not checked" | "Claude CLI not found" |
| Status bar: NVIDIA | `nvidiaReady()` (`router.ts`) → "key set, not tested" until Test models runs | "No NVIDIA key" |
| 4-hour session | new `state.ui.sessionStart`, set by a Start session button; amber at 3:00, handoff card at 3:45 with current task + link to the project's `HANDOFF.md` (`read_text` + `showText`) | "No session started" |
| Command box | mic → `toggleVoice("board")`; `@` → `submitComposer` routing; Run task → `submitComposer(text)`; Plan first → same with "Plan only, don't implement:" prefix to the board's Mission node | — |
| Task queue | console/mission/pipeline nodes: working = Running, needs = Waiting for approval, idle after a turn = Completed, exited = Stopped | "No tasks yet" |
| Agent roster | GIDEON on `claude-opus-5-5`, then `ROSTER` in `mission.ts` with each model; current task from live subagent nodes | "Idle" |
| Models | router tiers `routeLight/General/Strong`, `routeFallback` (`types.ts`); cost: "free endpoint, limits not published" for nv, "your Claude plan" for Claude | "Cost unknown" |
| Workflows | new setting `langflowLinks` (one `Name: url` per line) | "No Langflow workflows configured" |
| Audit events | `events` (`logEvent`, `main.ts:2949`) + `notifs` + `board.handoffLog` | — |
| Approval card | any node with status `needs`: who, what it wants, Open button | hidden |
| Emblem | 2D SVG status ring; 3D humanoid skipped (optional per spec) | — |

Sidebar pages Tasks / Agents / Models / Workflows / Knowledge (Obsidian `Gideon/` notes via `list_files`) / Activity & Logs reuse the same renderers at full width; Settings opens the existing dialog.

## Next steps
1. FORGE (sonnet) implements `src/command.ts` + CSS from this table; GIDEON reviews.
2. `npx tsc --noEmit` (tester, haiku). CRITIC review.
3. Ask the user before build/install; back up `%APPDATA%\com.paddock.app` first.
4. Record the decision in Obsidian `Gideon/`.
