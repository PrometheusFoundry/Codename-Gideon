---
id: boards-agile
name: Boards, Agile board and home
files: src/agile.ts, src/home.ts, src/attention.ts, src/procs.ts, src/repoint.ts, src/mapview.ts, src/pendingsave.ts
tests: tests/agile.test.ts, tests/home.test.ts, tests/attention.test.ts, tests/repoint.test.ts, tests/ui-pendingsave.test.ts
verify: node scripts/gea.mjs verify --profile quick --task boards-agile
nav: boards, agile, processes
---

# Boards, Agile board and home

## Purpose

The project canvas, the Agile board derived from live state, the control-centre home cards, attention order and the process list.

## Where it lives

- `src/agile.ts`
- `src/home.ts`
- `src/attention.ts`
- `src/procs.ts`
- `src/repoint.ts`
- `src/mapview.ts`
- `src/pendingsave.ts`

## How it works

src/agile.ts derives columns and metrics from consoles, pipeline and missions; src/home.ts sorts project cards so what needs you comes first; src/repoint.ts moves a project to another folder.

## How to access

Boards (key 2) is the canvas of consoles and agents; Agile (key 3) shows every card by stage.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/agile.test.ts tests/home.test.ts tests/attention.test.ts`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task boards-agile` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/agile.test.ts`, `tests/home.test.ts`, `tests/attention.test.ts`, `tests/repoint.test.ts`, `tests/ui-pendingsave.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
