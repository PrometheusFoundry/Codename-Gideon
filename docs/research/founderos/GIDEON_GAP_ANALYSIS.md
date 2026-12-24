# Gideon gap analysis (vs FounderOS)

Gideon checked at `main` 1e926fc. Correction to the first assessment: bounded cited recall already exists, so it is not the first gap.

| Capability | FounderOS | Gideon today | Gap | Complexity | Call |
|---|---|---|---|---|---|
| Claims with status, provenance, supersession | Claims/Facts | `memory.ts` + Rust gate, hash-chained events | Valid-time | Low | Adapt (later) |
| Bounded cited context | Context Package | `recall.rs`: 8 items, 1500 tokens, source tags, untrusted wrapper | Vault docs, cross-project | Medium | Investigate |
| Skill contract (inputs, outputs, perms, version) | Skill Package (draft until reviewed) | `SKILL.md` name+description only (`agents.ts`) | Whole contract | Low | **Adopt (done: `skillcontract.ts`)** |
| Skill promotion from repeated work | WorkflowSkill | `learning.ts` promotes rules only | Skill drafts from traces | Medium | Adapt |
| Agent registry and lifecycle | Go agents + approvals | `ROSTER`, `hive.ts`, `liveness.ts`, `outcomes.ts` | Per-agent capability, health and run ledger | Medium | Adapt |
| Workflow engine | traces and rhythm loops | `pipeline.ts`, `orchestrator.ts`, Langflow tab | Durable steps, conditions, approvals, resume | High | Adapt |
| Observability | audit, jobs | `outcomes.jsonl` (hash chain), usage, activity page | One execution timeline | Medium | Adapt |
| Desktop workspace | Glass | Tauri canvas, honeycomb hive | Study only | Medium | Investigate |
| Module contracts | many | `src/*.ts` pure modules | None needed now | - | Reject |

Gideon is ahead on: hash-chained evidence, local-first single binary, verified-completion rules.
Neither does well: executing a skill with enforced permissions at runtime.
