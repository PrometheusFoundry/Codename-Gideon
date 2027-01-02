---
id: weekly-upkeep
name: Weekly upkeep of reference repositories
files: src/upkeep.ts
tests: tests/upkeep.test.ts, tests/refwatch.test.ts
verify: node scripts/gea.mjs verify --profile quick --task weekly-upkeep
nav:
---

# Weekly upkeep

## Purpose
Every Sunday 02:00 local time (or at the next chance), refresh clean reference clones of the registered repositories, write a weekly report and a read-only model analysis, and show the state in Activity and Logs.

## Where it lives
- `src/upkeep.ts` (app side). The work is `scripts/refwatch.mjs` and `scripts/refwatchlib.mjs`; the list is `docs/research/chiefgyk3d/registry.json`. Design: `docs/research/chiefgyk3d/WEEKLY_MAINTENANCE.md`.

## How it works
A ticker asks the runner for its status. Due, missed or retry runs the check; then one read-only analysis on Sonnet (Opus only on a concrete flag). One run per slot; a lock stops two at once.

## How to access
Activity and Logs (Ctrl+Shift+A), Upkeep tab; palette command "Run weekly upkeep now".

## Dependencies
`src/models.ts` (pinModel). Node on PATH and git.

## How to reproduce
`node --test --experimental-strip-types tests/upkeep.test.ts tests/refwatch.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task weekly-upkeep`. Covered by both test files.

## Gotchas
- Clones live outside the source tree and never push. A dirty or diverged clone is left alone.
- The installed app was not exercised (NOT RUN).
