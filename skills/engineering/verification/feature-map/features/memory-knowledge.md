---
id: memory-knowledge
name: Memory and knowledge
files: src/memory.ts, src/memoryadmin.ts, src/memorycli.ts, src/memoryio.ts, src/memorytab.ts, src/neural.ts, src/neuralview.ts, src/patterns.ts, src/learning.ts, src/graphify.ts
tests: tests/memory.test.ts, tests/memoryadmin.test.ts, tests/memorytab.test.ts, tests/neural.test.ts, tests/patterns.test.ts, tests/learning.test.ts, tests/check-vault.test.ts
verify: node scripts/gea.mjs verify --profile quick --task memory-knowledge
nav: knowledge, activity
---

# Memory and knowledge

## Purpose

The memory gate (propose, decide, approve, recall), the Memory tab, the neural graph and the learning and pattern notes.

## Where it lives

- `src/memory.ts`
- `src/memoryadmin.ts`
- `src/memorycli.ts`
- `src/memoryio.ts`
- `src/memorytab.ts`
- `src/neural.ts`
- `src/neuralview.ts`
- `src/patterns.ts`
- `src/learning.ts`
- `src/graphify.ts`

## How it works

The memory gate runs in Rust (gideon-core `memory`); src/memory.ts holds shapes and the event-chain hash; src/memoryadmin.ts is the user's own decisions and is imported only from command.ts, so no agent-facing code can approve memory.

## How to access

Knowledge (key 9) holds memory, notes and the neural map; Activity and Logs (key 10) shows audit events.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/memory.test.ts tests/memorytab.test.ts tests/neural.test.ts` and `npm run test:rust`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task memory-knowledge` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/memory.test.ts`, `tests/memoryadmin.test.ts`, `tests/memorytab.test.ts`, `tests/neural.test.ts`, `tests/patterns.test.ts`, `tests/learning.test.ts`, `tests/check-vault.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
