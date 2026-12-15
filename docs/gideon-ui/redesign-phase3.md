# UI redesign phase 3: GIDEON dock, Processes, palette controls (2026-12-15)

Status: gate PASS (type-check, 725 tests, vite build, gideon-core Rust tests). Checked in headless Chrome with a mocked Tauri
bridge only. NOT RUN: `npx tauri build`, install, check in the real app.

- **GIDEON dock** (new layout only): right panel on every screen, Boards included. Global GIDEON chat (same thread as Overview)
  and "Waiting for you" with Open buttons. Ctrl+Shift+G or the top-bar message button; drag the left edge (300-560 px); Escape
  closes it. Saved as `ui.dockOpen`, `ui.dockW`. While open, Overview drops its own chat box.
- **Processes** (nav item 5, Work group): every live console, GIDEON mission, worker and sub-agent across projects, with kind,
  model, status, uptime, last activity, Open and Stop. Stop names the process, asks first, and re-checks that it still runs.
  Running/All filter. "N running" pill in the top bar. Row logic: `src/procs.ts` (pure, `tests/procs.test.ts`).
- **Palette** (Ctrl+Shift+P): Go to Processes, Toggle GIDEON panel, Open:/Stop: per process, Ask GIDEON: <typed text>.
- Limits: sub-agents have no Stop (stop their mission). Console uptime is known only for consoles started in this app session.
  The dock's approvals ignore the Overview's per-item dismiss. Overview is cramped at 1440 px with the dock open.
