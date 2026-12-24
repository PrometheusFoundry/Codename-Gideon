# Integration architecture

Principle: pure TypeScript modules over existing files; no new runtime, database or service. Obsidian vault stays the only knowledge store.

```
SKILL.md (frontmatter contract) -> skillcontract.ts -> Registry {enabled|draft|disabled}
                                        |                    |
                      lint report (check) |          runOrder + checkInputs (orchestrator)
                                        v
                       approval gate when permissions are sensitive
```

## Unit 1: skill contract (built)
- Problem: skills are prose; nothing says what they take, give, need or may touch.
- FounderOS gives: draft-until-reviewed skills (concept). No code reused.
- New module `src/skillcontract.ts`; no existing module changes yet. Extra frontmatter keys are ignored by `agents.ts`, so legacy skills keep working.
- Fields: `version`, `status`, `inputs`, `outputs` (`name:type`), `requires`, `depends`, `permissions`, `approval`.
- Rules: contract skills default to `draft`; shell/network/git-push/secrets/spend need `approval: required`; dependencies must exist, be enabled if the dependent is, and be acyclic.
- Cost: pure functions; no runtime impact. Tests: `tests/skillcontract.test.ts`.

## Later units (designs only)
- **Skill drafts from traces**: extend `learning.ts` signals; draft file goes to `skill-proposals/`, never `.claude/skills/` (user rule).
- **Agent ledger**: append-only JSONL beside `outcomes.jsonl`, same hash chain; fields agent, model, capability, status, start/end, verdict.
- **Workflow runner**: JSON spec (steps, `when`, `approve`, `retry`), state file per run for resume; orchestrator executes, never a second planner.
- **Timeline**: read-only view over outcomes, ledger and workflow state.
- **Context packages v2**: add vault-document source to `recall.rs` with the same budget and citation format.
