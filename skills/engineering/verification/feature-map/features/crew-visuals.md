---
id: crew-visuals
name: Agent crew, rooms and Langflow
files: src/personas.ts, src/rooms.ts, src/studios.ts, src/matrix.ts, src/floorplan.ts, src/langflow.ts
tests: tests/langflow.test.ts
verify: node scripts/gea.mjs verify --profile quick --task crew-visuals
nav: workflows
---

# Agent crew, rooms and Langflow

## Purpose

The named personas and sprites, the Command Matrix rooms and studios, floor plan and the per-project Langflow.

## Where it lives

- `src/personas.ts`
- `src/rooms.ts`
- `src/studios.ts`
- `src/matrix.ts`
- `src/floorplan.ts`
- `src/langflow.ts`

## How it works

src/personas.ts lists the eighteen personas; src/rooms.ts and src/sprites.ts draw pixel-art workspaces; src/langflow.ts manages the local Langflow process.

## How to access

Workflows (key 5): agent hive, flow and Langflow. Langflow runs one local instance per project on its own port.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/langflow.test.ts`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task crew-visuals` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/langflow.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
