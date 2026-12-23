---
id: navigation-shell
name: Navigation, shell and panels
files: src/nav.ts, src/shell.ts, src/panels.ts, src/main.ts, src/types.ts, src/icons.ts, src/ink.ts, src/compose.ts, src/sprites.ts
tests: tests/nav.test.ts
verify: node scripts/gea.mjs verify --profile quick --task navigation-shell
nav: overview
---

# Navigation, shell and panels

## Purpose

The sidebar, command palette and number keys driven by one list, the layout shell and the panel plumbing.

## Where it lives

- `src/nav.ts`
- `src/shell.ts`
- `src/panels.ts`
- `src/main.ts`
- `src/types.ts`
- `src/icons.ts`
- `src/ink.ts`
- `src/compose.ts`
- `src/sprites.ts`

## How it works

src/nav.ts is the single list behind the sidebar, palette and digit keys; src/shell.ts handles collapse and resize; src/main.ts is the app entry (about 4000 lines) and src/types.ts holds DEFAULT_SETTINGS.

## How to access

Number keys 1 to 9 open the first nine sidebar items when focus is not in a text field, terminal or dialog; Settings sits at the foot of the sidebar.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/nav.test.ts`. A visual check needs the runtime check (`gideon-verify runtime`).

## How to verify

`node scripts/gea.mjs verify --profile quick --task navigation-shell` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/nav.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
