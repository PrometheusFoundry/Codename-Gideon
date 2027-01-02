---
id: run-health
name: Run health (Activity and Logs Health tab)
files: src/runhealth.ts
tests: tests/runhealth.test.ts
verify: node scripts/gea.mjs verify --profile quick --task run-health
nav:
---

# Run health

## Purpose
Says what needs a person's attention in Gideon's own outcomes log: failure classes, repeat failures, slow or costly runs, retries, unverified tasks, token pace and bottlenecks by role.

## Where it lives
- `src/runhealth.ts` (pure: no I/O, no DOM, no Tauri). The Health tab of the Activity panel in `src/main.ts` reads the outcomes logs of the open projects and calls it.

## How it works
One pure function over rows already in the outcomes log. A line carries ids, kinds and numbers, never notes or prompt text. Missing data never produces a flag: a role needs five earlier runs before "slow" or "cost" can be judged. It reports only; it never stops, retries or reroutes a task.

## How to access
Activity and Logs panel (Ctrl+Shift+A), Health tab.

## Dependencies
`src/agile.ts` (`isFail`, the outcomes row parser).

## How to reproduce
`node --test --experimental-strip-types tests/runhealth.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task run-health`. Covered by `tests/runhealth.test.ts`.

## Gotchas
- The Health tab reads only the current outcomes log file; rotated archives are not read.
- Idea from FAFO (Apache-2.0), reference only; no code copied.
