---
id: command-security
name: Command and input guards
files: src/cmdguard.ts, src/guard.ts, src/scope.ts, src/settingscheck.ts
tests: tests/cmdguard.test.ts, tests/guard.test.ts, tests/scope.test.ts, tests/settingscheck.test.ts, tests/csp.test.ts
verify: node scripts/gea.mjs verify --profile quick --task command-security
nav: settings
---

# Command and input guards

## Purpose

Checks on text that reaches a shell or the filesystem, protected folders, and validation of saved settings.

## Where it lives

- `src/cmdguard.ts`
- `src/guard.ts`
- `src/scope.ts`
- `src/settingscheck.ts`

## How it works

src/cmdguard.ts checkCommand returns findings for commands that touch protected roots (app data, ~/.paddock, the vault, ~/.claude); src/guard.ts has safeToken, safeUrl and insideRoot; src/scope.ts holds the permission tiers (read, write, full): allows(), narrow() that never widens, and approval of a project-supplied command by its exact text; src/settingscheck.ts validates saved settings without logging secret values.

## How to access

No screen: the guards run on every command Gideon starts. Settings validation runs at startup.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/cmdguard.test.ts tests/guard.test.ts tests/scope.test.ts tests/settingscheck.test.ts`. Security model: SECURITY.md.

## How to verify

`node scripts/gea.mjs verify --profile quick --task command-security` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/cmdguard.test.ts`, `tests/guard.test.ts`, `tests/scope.test.ts`, `tests/settingscheck.test.ts`, `tests/csp.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
