# FounderOS audit

Source: https://github.com/Bennettxai/FounderOS at `485a5e4` (2026-12-21), read locally. Licence: Apache-2.0 (BusinessOS fork, NOTICE lists Optimal Engine, also Apache-2.0, and a CINTEL fork). Concepts and code may be reused with attribution; this audit recommends concepts only.

## Shape
About 10k files: `optimal-engine/` (Elixir, 1.7k files), `desktop/backend-go/` (Go + Postgres + Redis), `desktop/` (Electron), `frontend/` and `web/` (React), `services/` (content-lab, canopy), `workers/studio`. The React app talks only to the Go API; Go is the only way into Optimal Engine.

## Maturity (from its own BUILD-REPORT-2.1.md and BLOCKERS.md; not re-run by us)
| Area | Status |
|---|---|
| 543 in-scope items | 528 reported done with a named test, 8 blocked, 4 partial |
| Live integrations | Run on fakes: no Docker, no keys, unsigned builds (BLOCKERS.md) |
| Optimal Engine retrieval | Benchmarked in its README (LoCoMo 96.1% gold-in-top-100); the answer accuracy of the newest retrieval path is stated as not yet run |
| Skill promotion | `memory_core/workflow_skill.ex`: trace -> generalized workflow -> procedural memory -> draft skill package, disabled until review. Implemented, with tests |
| Topology skills | `topology/skill.ex`: named skill with kind and holders (human or agent). A label, not an execution contract |
| Agent approvals | Go `internal/founderos/agents` with approvals and broadcast tests |
| Postgres, Qdrant, NATS, Valkey | Adapters health-checked; Qdrant "no feature uses it yet" |

## What is worth learning
1. **Evidence -> Claim -> reviewed Fact with valid time** (Optimal Engine). Gideon's `memory.ts` already has the claim lifecycle and hash chain. Missing: valid-time on facts.
2. **Context Package**: one cited, permission-checked bundle per request with a token budget. Gideon's `recall.rs` already does bounded, cited recall of memory notes. Missing: vault documents and cross-project scope.
3. **Governed skill promotion**: repeated traces become a draft skill, disabled until a person enables it. Gideon's `learning.ts` promotes rules, not skills.
4. **State vs knowledge separation** (BusinessOS state in Postgres, memory in the engine). Gideon already keeps task state (`taskrecord`, agile board) apart from vault memory.
5. **Operating rhythm** (`operating/boot, brief, loops, rhythm`): scheduled review loops. Not studied further.

## Not suitable
Elixir runtime, Postgres/Redis, multi-tenancy, CRM, funnel, social, finance, Electron/React shell.
