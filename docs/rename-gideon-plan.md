# Rename plan: Paddock → Gideon

Status: DONE 2026-10-25. Approved by the user; committed as 7365382, Gideon 0.9.13 installed, 5 boards verified, old Paddock removed by hand (not its uninstaller, which deletes the shared data folder). Backup: `~/.paddock/appdata-20261024-2111-before-paddock-removal`.

## What changes (user-visible)

| Place | Now | After |
|---|---|---|
| `src-tauri/tauri.conf.json` `productName` | Paddock | Gideon |
| Window title (`tauri.conf.json`, `index.html` `<title>`, `<h1>`) | Paddock | Gideon |
| Installer file | `Paddock_0.9.x_x64-setup.exe` | `Gideon_0.9.x_x64-setup.exe` |
| Install folder / Start menu / exe | `%LOCALAPPDATA%\Paddock\paddock.exe` | `%LOCALAPPDATA%\Gideon\Gideon.exe` (follows productName) |
| UI text: quit dialog, settings help, notifications, voice prompt, Paddock skill text (`index.html` 9 hits, `src/*.ts` ~80 hits) | "Paddock" | "Gideon" |
| Git identity for merges (`main.ts`, `orchestrator.ts`, `pipeline.ts`) | `Paddock <paddock@localhost>` | `Gideon <gideon@localhost>` |
| Console command | `paddock …` | `gideon …`, with `paddock` kept as an alias so running agents and old contracts keep working |
| `package.json` / `Cargo.toml` package names | paddock | gideon (Rust lib `gideon_lib`, `main.rs` updated) |
| Docs: README, AGENTS.md, HANDOFF.md, CLAUDE.md, docs/ (24 files) | Paddock | Gideon, with one line noting "formerly Paddock" |
| `docs/gideon-ui/build-install.sh` | kills `paddock.exe`, launches `%LOCALAPPDATA%\Paddock\paddock.exe` | new exe name and folder |

## What deliberately stays the same (data safety)

- **Identifier stays `com.paddock.app`.** Tauri derives the data folders from it: `%APPDATA%\com.paddock.app` (boards.json, missions, pipelines, scrollback, bin, api.json) and `%LOCALAPPDATA%\com.paddock.app` (WebView2 storage). Changing it would start Gideon with an empty board. Nobody sees the identifier, so keeping it costs nothing.
- `~/.paddock` daily backups and per-project `.paddock/` folders (drops, floors, gideon-outcomes.jsonl) stay. Renaming them would orphan existing outcome logs and worktrees for no visible gain.
- Env vars `PADDOCK_API` / `PADDOCK_CONSOLE_ID` stay (internal; changing them breaks consoles that are already open). `GIDEON_*` aliases can be added later if wanted.

## Install switch-over (one time)

Because the install folder changes, the first Gideon install lands beside the old Paddock install instead of updating it.

1. Back up `%APPDATA%\com.paddock.app` to `~/.paddock/appdata-<stamp>` (existing step).
2. Install Gideon silently. It reads the same data folder, so the 5 boards appear.
3. Verify boards.json still has 5 boards (count checked 2026-10-25) and Gideon opens all of them.
4. Uninstall the old Paddock entry **without** ticking "delete application data". UNVERIFIED: whether Tauri's NSIS uninstaller deletes app data in silent mode; I will run it interactively or check the uninstaller first, and the backup from step 1 covers the worst case.

## Order and constraints

- Wait for the 0.9.12 install to finish (the build thread owns builds; one at a time).
- `main.ts`, `mission.ts`, `tauri.conf.json`, AGENTS.md and HANDOFF.md have uncommitted edits from other threads. The rename goes on top of them after they are committed, so nothing is lost.
- Verify: `npx tsc --noEmit`, `npm test`, grep shows no user-facing "Paddock" left, build 0.9.13 as Gideon, install, check title, boards and the `gideon`/`paddock` commands in a console.
- Commit goes through the SAFO integration thread.
