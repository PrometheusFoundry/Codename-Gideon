---
id: evidence-claims
name: Evidence and claims checker
files: src/claims.ts
tests: tests/claims.test.ts
verify: node scripts/gea.mjs verify --profile quick --task evidence-claims
nav:
---

# Evidence and claims checker

## Purpose
Checks that each important claim in a research report is backed by a quote that really appears in a named source, and classes the claim.

## Where it lives
- `src/claims.ts`
- Not wired into the mission flow yet; see `docs/research/chiefgyk3d/EVIDENCE_KNOWLEDGE_ENGINE.md`.

## How it works
checkCitation verifies a quote against source text and returns its line; judge classes a claim as verified, inference, recommendation or unverified with a confidence; findConflicts keeps disagreeing verified claims side by side; freshness treats undated sources as unknown; checkReport and renderReport summarise a report.

## How to access
Not reachable from the UI yet.

## Dependencies
None (pure).

## How to reproduce
`node --test --experimental-strip-types tests/claims.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task evidence-claims`. Covered by: tests/claims.test.ts.

## Gotchas
- Idea from a studied Apache-2.0 reference (see `docs/research/ylove/LICENSING_REVIEW.md`); no code or text copied.
- Pure module: it decides and reports, it starts nothing. GIDEON stays the only orchestrator.
