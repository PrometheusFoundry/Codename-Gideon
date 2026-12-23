---
id: code-sessions
name: Code tab, files and quick open
files: src/codesession.ts, src/codeparse.ts, src/claudeapp.ts, src/fileedit.ts, src/quickopen.ts, src/command.ts
tests: tests/codesession.test.ts, tests/claudeapp.test.ts, tests/chatorder.test.ts
verify: node scripts/gea.mjs verify --profile quick --task code-sessions
nav: 
---

# Code tab, files and quick open

## Purpose

Past Claude Code sessions with a live chat, the Claude command line and stream parsing, file editing and Ctrl+Shift+P quick open.

## Where it lives

- `src/codesession.ts`
- `src/codeparse.ts`
- `src/claudeapp.ts`
- `src/fileedit.ts`
- `src/quickopen.ts`
- `src/command.ts`

## How it works

src/codeparse.ts builds the `claude` command line and parses stream-json; src/codesession.ts lists past sessions and drives `claude -p`; src/command.ts is the command palette entry list.

## How to access

Open a project, then its Code and Files tabs. Ctrl+Shift+P opens quick open.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/codesession.test.ts tests/claudeapp.test.ts`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task code-sessions` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/codesession.test.ts`, `tests/claudeapp.test.ts`, `tests/chatorder.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
