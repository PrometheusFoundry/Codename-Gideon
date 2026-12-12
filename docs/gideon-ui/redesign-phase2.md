# UI redesign phase 2: one shell (2026-12-12)

Status: gate PASS (type-check, 446 tests, vite build, gideon-core Rust tests). Headless Chrome render with a mocked Tauri bridge checked
at 1440x900, dark and light, new and old layout. NOT RUN: `npx tauri build`, install, check in the real app.

Plan: https://claude.ai/artifact/UjH7uwpRcN3YQTXTtNFnDt (phases 2 and 5). Mockups: https://claude.ai/artifact/F7J8KZgQB8Vwv1PCEha6ke.

- Setting `newLayout` (Settings > Agents, on by default) adds `body.nl`. Off brings back the previous layout exactly; every new rule in
  `styles.css` is scoped to `body.nl`, and the new elements are inert (`display: contents` or hidden) without it.
- One list, `src/nav.ts`, drives the sidebar, the command palette ("Go to ..." items, also when no board is open) and the number keys
  1 to 9. Number keys work only when no text field, terminal, editor or dialog has focus (`ownsKeys`).
- One sidebar (`#shell`) on every screen: the nav list, the projects tree (the old workspaces sidebar, moved inside), Archived, Settings.
  In the tree the project name opens its project page; the arrow folds it. Collapse to icons with the button or Ctrl+Shift+B; drag the
  edge to resize (200 to 360 px, a hard drag left snaps to icons); double-click the edge toggles. Saved as `ui.shellW`, `ui.shellRail`.
- One top bar (`#bar`) on every screen: breadcrumb and status pills (usage, GIDEON, health, Claude, NVIDIA, session) on the command
  center; workspace tabs, Map, Activity and Inspector on the canvas; search, control center, inbox and bell everywhere. The command
  center's own nav and top strip are hidden in the new layout.
- Colour: coral (`--accent`) is the main button, selection and focus colour. Teal (`--work`) now only means working.
- Boards: the canvas sits in the shell with rounded corners. The two icon rails became one labelled toolbar at the top (Select, Agent,
  Text, Note, Draw, Erase, Image, Web, Fit); the right rail's panels and studios open from More. Element ids are unchanged, so
  `main.ts` wiring did not move. Labels hide below 1380 px.
- Sidebar Boards item returns to the last canvas (Home when there is none). In the old layout it still goes Home.
