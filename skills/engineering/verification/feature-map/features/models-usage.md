---
id: models-usage
name: Models, usage and token budget
files: src/models.ts, src/modelpolicy.ts, src/usage.ts, src/budget.ts, src/engineering.ts
tests: tests/models.test.ts, tests/modelpolicy.test.ts, tests/usage.test.ts, tests/budget.test.ts, tests/taskcap.test.ts
verify: node scripts/gea.mjs verify --profile quick --task models-usage
nav: models, usage, settings
---

# Models, usage and token budget

## Purpose

The model registry, Claude usage maths and the token budget with warn and refuse levels.

## Where it lives

- `src/models.ts`
- `src/modelpolicy.ts`
- `src/usage.ts`
- `src/budget.ts`
- `src/engineering.ts`

## How it works

src/models.ts records model facts from the repo and the pinned Claude defaults (Opus 5.5, Sonnet 5.5); src/modelpolicy.ts decides when a task may move up a model (5.6 only as a switched-on, evidence-based escalation), spots provider safeguard replies without retrying them elsewhere, and builds the routing records and statistics; src/usage.ts does the page maths over Claude Code transcript rows and llm-usage.jsonl (the totals also run in Rust); src/budget.ts grades usage against a limit.

## How to access

Models (key 7) shows tiers, routing and fallbacks; Usage (key 8) shows tokens and limits.

## Dependencies

Pure TypeScript modules under src/ (no DOM, no Tauri) unless noted; the app entry src/main.ts wires them to the UI. Rust twins live in src-tauri/gideon-core where a module says so.

## How to reproduce

Run `node --test --experimental-strip-types tests/models.test.ts tests/usage.test.ts tests/budget.test.ts`.

## How to verify

`node scripts/gea.mjs verify --profile quick --task models-usage` runs type-check, lint and the tests this change impacts. Add `--profile standard` before a push. Covered by: `tests/models.test.ts`, `tests/usage.test.ts`, `tests/budget.test.ts`, `tests/taskcap.test.ts`.

## Gotchas

- A passing unit test does not prove the screen works; the runtime check is separate.
- Do not mark this feature verified from an agent's own report; read the evidence record in `.gea/evidence/`.
