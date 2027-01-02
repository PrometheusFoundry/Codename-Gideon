---
id: agent-governance
name: Agent governance checks
files: src/governance.ts
tests: tests/governance.test.ts
verify: node scripts/gea.mjs verify --profile quick --task agent-governance
nav:
---

# Agent governance checks

## Purpose
Deterministic limits and checks above each agent's contract: action permission, run budgets, work orders, structured blockers and resume records.

## Where it lives
- `src/governance.ts`
- Not wired into the mission flow yet; see `docs/research/chiefgyk3d/AGENT_GOVERNANCE_DESIGN.md`.

## How it works
checkAction treats the contract tier as a ceiling and needs the user's approval for push, destructive and settings. checkBudget returns ok, warn or stop. parseBlocker reads @@BLOCKED CODE: reason | evidence: ...; nextStep only advises. resumeRecord and parseResume round-trip a stopped task.

## How to access
Not reachable from the UI yet.

## Dependencies
src/agentcontracts.ts, src/scope.ts.

## How to reproduce
`node --test --experimental-strip-types tests/governance.test.ts`

## How to verify
`node scripts/gea.mjs verify --profile quick --task agent-governance`. Covered by: tests/governance.test.ts.

## Gotchas
- Idea from a studied Apache-2.0 reference (see `docs/research/ylove/LICENSING_REVIEW.md`); no code or text copied.
- Pure module: it decides and reports, it starts nothing. GIDEON stays the only orchestrator.
