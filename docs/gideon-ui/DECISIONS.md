# GIDEON command center — decisions (2026-10-24)

Status: PARTIALLY VERIFIED. `npx tsc --noEmit` PASS and `npx vite build` PASS in the cloud copy; headless render with mocked Tauri checked at 1536px and 900px. NOT RUN: `npx tauri build`, install, real-app check.

- Landing view is the new `#gideon` section (`src/command.ts`, `mountCommand(ctx)`); canvas boards untouched; nav "Boards" returns to Home. Top-bar GIDEON button + palette command "Open GIDEON command center" (palette needs a board open).
- All panels bind to real state per docs/ui-redesign-plan.md; unknowns render as plain labels (Not checked, Unknown, No tasks yet, Cost unknown). No mockup numbers.
- New persisted fields: `ui.sessionStart` (Start session button; amber at 3:00, handoff block at 3:45) and setting `langflowLinks` (Name: url per line).
- Workflow links open via `explorer.exe <url>` (not `cmd /c start`, which breaks on `&`). Only http(s) URLs.
- Approval card has Open only; no generic approve hook exists, so approving stays in the node.
- 3D humanoid skipped; 2D SVG status ring instead.
- Backups of the four edited files: `.paddock/backup-ui-2026-10-24/`. Full diff: `docs/gideon-ui/command-center.patch`.
- Known pre-existing: `updatePorts()` throws if `console_ports` returns null (mock only).
