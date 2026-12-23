---
id: review-pipeline
name: Review pipeline and merge gate
files: src/pipeline.ts, src/approval.ts, src/gatecmd.ts, src/prstate.ts, src/github.ts
tests: tests/pipeline.test.ts, tests/github.test.ts
verify: node scripts/gea.mjs verify --profile quick --task review-pipeline
nav: tasks
---

# Review pipeline and merge gate

## Purpose

The spec, build, review, fix, approve, merge flow, the merge decision that sends risky changes to a human, the local gate command and live PR state.

## Where it lives

- `src/pipeline.ts`
- `src/approval.ts`
- `src/gatecmd.ts`
- `src/prstate.ts`
- `src/github.ts`

## How it works

src/pipeline.ts steps a run through stages; src/approval.ts mergeDecision returns merge or human with reasons (sensitive paths and low confidence go to a human); src/prstate.ts compares live PR state with the board.

## How to access

Runs appear on the Tasks page. The pipeline runs the gate command in src/gatecmd.ts (for example `npm run gate -- --fast`).

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/pipeline.test.ts tests/github.test.ts`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task review-pipeline` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/pipeline.test.ts`, `tests/github.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
