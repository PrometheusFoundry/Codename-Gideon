# Gideon feature map

Where each feature lives, how to reach it, and how to check a change to it. Written for an agent that has not seen the app. Validated by `node skills/engineering/verification/gideon-verify.mjs map check`, which runs inside `gea verify --profile standard`.

## Baseline

- The app is a Tauri 2 desktop app (Rust core, vanilla TypeScript, no React). Logic worth testing is in pure modules under `src/` that need no DOM and no Tauri.
- App data is in `%APPDATA%\com.paddock.app`. Verification never reads or writes it.
- Navigation: number keys 1 to 9 open the first nine sidebar items; Ctrl+Shift+P is quick open (see `navigation-shell`).

## Features

| Id | What it covers | Nav |
|---|---|---|
| `orchestrator` | GIDEON, Missions, worker graph, router, classifier, session clock | overview, workflows, agents |
| `task-state` | task states, evidence verdict, task records, outcomes, checkpoints | tasks |
| `review-pipeline` | spec to merge pipeline, merge gate, PR state | tasks |
| `command-security` | command and input guards, settings validation | settings |
| `boards-agile` | boards canvas, Agile board, home, process list | boards, agile, processes |
| `models-usage` | model registry, usage, token budget | models, usage, settings |
| `memory-knowledge` | memory gate, Memory tab, neural graph, learning | knowledge, activity |
| `voice` | voice state, chat limits, sounds | none |
| `code-sessions` | Code tab, files, quick open | none |
| `navigation-shell` | sidebar, palette, shell, app entry | overview |
| `crew-visuals` | personas, rooms, Langflow | workflows |

## File format

A header block (`id`, `name`, `files`, `tests`, `verify`, `nav`) and eight sections: Purpose, Where it lives, How it works, How to access, Dependencies, How to reproduce, How to verify, Gotchas. Rules: `lib/mapcheck.mjs`. `unmapped.json` lists a source file that belongs to no feature, with a reason; keep it empty if you can.

## Keeping it true

- `map check` blocks a new `src/` module with no feature, a bad file reference and a nav item with no feature.
- `map.lock.json` holds a hash of each mapped file at the last review. A changed hash is a warning until someone reads the feature text against the source and runs `map update`.
- The map covers `src/` and the nav list. Rust files under `src-tauri/` are named in feature text, but not yet checked (known gap).
