---
id: internal-review
name: Internal review (design challenge)
files: src/internalreview.ts
tests: tests/internalreview.test.ts
verify: node scripts/gea.mjs verify --profile quick --task internal-review
nav:
---

# Internal review

## Purpose
A bounded "proposal, challenge, decision" step for big decisions: when it is worth it, the challenger's brief, a fail-closed reader for its answer, and a decision record.

## Where it lives
- `src/internalreview.ts` (pure). Not wired into the mission flow yet; see `docs/research/chiefgyk3d/INTERNAL_REVIEW_DESIGN.md`.

## How it works
`reviewNeeded` gates on decision wording plus the existing complexity score. `parseChallenge` treats anything unreadable as HELD. `suggest` caps at one challenge and one rebuttal, then escalates. GIDEON decides.

## How to access
Not reachable from the UI yet.

## Dependencies
`src/independence.ts` (`isRisky`), `src/complexity.ts`.

## How to reproduce
`node --test --experimental-strip-types tests/internalreview.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task internal-review`. Covered by `tests/internalreview.test.ts`.

## Gotchas
- Idea from the Department of Internal Arguments (Apache-2.0), reference only; no text copied.
- Agents never message each other; everything goes through GIDEON.
