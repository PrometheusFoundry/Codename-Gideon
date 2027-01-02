---
id: repo-trust
name: Repository trust gateway
files: src/repotrust.ts
tests: tests/repotrust.test.ts
verify: node scripts/gea.mjs verify --profile quick --task repo-trust
nav:
---

# Repository trust gateway

## Purpose
Says what is risky in an outside repository and separates reading it as data from executing anything in it.

## Where it lives
- `src/repotrust.ts`
- Not wired into the mission flow yet; see `docs/research/chiefgyk3d/REPOSITORY_TRUST_GATEWAY.md`.

## How it works
assessRepo reads a file snapshot and returns findings, a fail-closed verdict (clean, review, blocked, incomplete), a read permission and an execute permission that is never plain allow. The approval key binds one commit and one set of findings. scripts/repotrust.mjs builds the snapshot from a folder without running anything.

## How to access
npm run repotrust -- <folder>. Not reachable from the UI yet.

## Dependencies
None outside src/ (pure). scripts/repotrust.mjs imports it.

## How to reproduce
`node --test --experimental-strip-types tests/repotrust.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task repo-trust`. Covered by: tests/repotrust.test.ts.

## Gotchas
- Idea from a studied Apache-2.0 reference (see `docs/research/ylove/LICENSING_REVIEW.md`); no code or text copied.
- Pure module: it decides and reports, it starts nothing. GIDEON stays the only orchestrator.
