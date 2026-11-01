# Master Orchestration v2.0: audit, roster reconciliation and 0.9.17 plan

Date: 2026-10-25. Spec: "GIDEON — Master Orchestration and 17-Agent Workflow, v2.0" (the maintainer, project thread, 2026-10-25 20:23Z). Status: roster option B APPROVED by the maintainer 2026-10-25 23:38Z and applied (section 3 steps 1-4).

Base audit reused, not redone: `gideon-master-audit-2026-10-25.md` (project library, 20 workstreams). This note only adds what v2.0 asks for that the audit did not cover.

## 1. Audit deltas (Part 2), checked in source 2026-10-25

| Capability | Class | Evidence |
|---|---|---|
| One agent registry | F (conflicting) | `AGENTS.md` (17 entries) is canonical. `~/.claude/agents/dispatch.md` still describes DISPATCH as "Operations Coordinator", the role AGENTS.md moved to SAFO on 2026-10-24. Vault `Gideon/Agent Registry.md` is a map, not a copy (good). |
| Executable agents | C | `ROSTER` in `src/mission.ts` has 6 executable sub-agents (Explore, quick-edit, coder, tester, reviewer, architect). The 17 names are personas over those 6 (master audit WS3). Claude agent files exist for 11 names in `~/.claude/agents/`. |
| Task state model | C | `src/taskstate.ts` (shipped 0.9.16) has 12 states incl. `awaiting_approval`, `verifying`, `failed`. v2.0 lifecycle names BACKLOG, TRIAGED, REVIEW, BLOCKED, DEFERRED that have no direct state yet. |
| Task manager | A | Agile board + `~/.paddock/gideon-work.json` for Claude-thread work (tested, `tests/agile.test.ts`). |
| Model registry | A | `AGENTS.md` invocation section + vault `Model Routing.md`; real ids, served-id checked 2026-10-24. |
| Obsidian | C | Vault `C:\Users\user\Documents\Obsidian Vault\Gideon\`, project area `Projects/Paddock` only. No task notes per task, no retrieval into prompts (audit WS11). Empty stray folder `Gideon/Gideon/`. |
| Methodology library (Part 7) | C | DoIA v0.3.1 and SAFO adapted, provenance in `docs/third-party/NOTICE-doia-safo.md`. No per-methodology "when to use / results" record yet. |
| Langflow, PipeVoice (Part 13) | Langflow: adopted per project, the maintainer 2026-11-01 (reverses 2026-10-25). PipeVoice: not adopted. | the maintainer, 2026-10-25 14:04Z (master audit §3); `src/langflow.ts`. |
| Skill quarantine | B | `AGENTS.md` names `~/.claude/skill-proposals/`; the folder does not exist yet. |
| Self-assessment (Part 5) | D | No template or record. |
| "Not an evolution of Paddock" (Part 1) | Note | The repo, app id `com.paddock.app` and data path are a real dependency, so `CLAUDE.md` keeps one factual line about it. Descriptive wording elsewhere can drop "formerly Paddock". |

## 2. Roster reconciliation (Part 3)

14 of the 17 proposed names already exist with approved identities (AGENTS.md, approved 2026-10-24). 3 proposed names are new; 3 existing names are not in the proposal.

| Proposed | Existing | Where | Difference | Recommendation |
|---|---|---|---|---|
| GIDEON | GIDEON | AGENTS.md, mission.ts contract, opus-5-5 | none | Keep |
| SAFO | SAFO | AGENTS.md (doc only) | Existing = operations (workers, builds, installs). v2.0 = task registrar | Keep name; becomes task registrar + worker lifecycle; builds/installs move to RELEASE |
| DISPATCH | DISPATCH | AGENTS.md (router), `~/.claude/agents/dispatch.md` (old ops text) | Agent file is stale | Keep; fix agent file to router |
| ATLAS | ATLAS | `architect` (opus) | none material | Keep |
| FORGE | FORGE | `coder`, `quick-edit` | none material | Keep |
| SENTINEL | SENTINEL | `tester`, `reviewer` | none material | Keep |
| CRITIC | CRITIC | `paddock llm strong`, pipeline security review | none material | Keep |
| AEGIS | AEGIS | doc only | none material | Keep |
| SHERLOCK | SHERLOCK | doc only | v2.0 adds "record failure patterns in Obsidian" | Keep, add duty |
| SCRIBE | SCRIBE | `quick-edit` | none material | Keep |
| PHOENIX | PHOENIX | doc only | none material | Keep |
| TRANSCRIBER | TRANSCRIBER | `quick-edit` transcriber mode | Existing = plan to literal edits. v2.0 = request to requirements and tasks | Keep name; add requirements duty, keep literal-edit mode |
| ORACLE | ORACLE | `Explore` | none material | Keep |
| VECTOR | VECTOR | doc only | none material | Keep |
| INTEGRATOR | — | none | new | Add |
| RELEASE | — | none (release steps live in CLAUDE.md "Install safety") | new | Add; takes builds, installs, versioning from SAFO |
| EVOLVE | — | none | new | Add; drafts skills only into quarantine |
| — | SCOUT | AGENTS.md, PROPOSED, no agent file | web research | Option B: fold into ORACLE |
| — | MNEMOSYNE | AGENTS.md, `npm run check -- vault` | vault structure | Option B: fold into SCRIBE |
| — | KEEPER | AGENTS.md, VERIFIED repo-privacy check | git and privacy | Option B: fold into RELEASE |

Options for the user:
- **A. Keep all 20.** Nothing renamed or removed; three agents added.
- **B. Exactly the v2.0 17 (recommended).** Fold SCOUT into ORACLE, MNEMOSYNE into SCRIBE, KEEPER into RELEASE. Each duty and check moves with it (the `npm run check` scripts are unchanged), so no capability is lost. Matches the spec and the hive sprite crew.
- **C. Custom.**

## 3. 0.9.17 plan (after the roster answer)

All doc/config, no Rust or UI change, so it does not collide with the Ollama, honeycomb, neural map, agile or voice threads.

1. `AGENTS.md`: apply the chosen roster; every agent gets the Part 4 fields (exclusions, inputs/outputs, escalation, model, status). Haiku writes, Sonnet reviews against this note.
2. `~/.claude/agents/`: fix `dispatch.md`; add `safo`, `transcriber`, `integrator`, `release`, `evolve` files (pinned models: haiku for SAFO/TRANSCRIBER/RELEASE, sonnet for INTEGRATOR/EVOLVE).
3. Vault: update `Agent Registry.md`; add `Templates/Task note.md` and `Templates/Self-assessment.md` (Part 5's 10 questions); add `Methodologies.md` with DoIA and SAFO provenance; add a decision entry for v2.0 in `Decisions.md`.
4. Create `~/.claude/skill-proposals/` (empty, not auto-loaded) so the quarantine named in AGENTS.md exists.
5. `CLAUDE.md`: point to this note; keep the factual Paddock dependency line only.

Deferred, needs its own approval (architectural): adding BACKLOG/TRIAGED/REVIEW/BLOCKED/DEFERRED to `src/taskstate.ts` and the board; Obsidian task notes written automatically per task; retrieval into prompts.

## 4. Acceptance tests (Part 17) for this slice

| # | Check | How |
|---|---|---|
| 1-3 | Roster reconciled, identities preserved, one profile each | This table + diff of AGENTS.md; grep every name in AGENTS.md and `~/.claude/agents/` |
| 4 | GIDEON single orchestrator | AGENTS.md "One orchestrator" rule unchanged |
| 14 | Candidate skills inactive | `~/.claude/skill-proposals/` exists and is not under any `skills/` dir |
| 17 | No secrets | `npm run check -- repo` |
| 20 | No regressions | `npx tsc --noEmit`, `npm test` |
| others | NOT RUN in this slice | Dashboard, routing, persistence tests belong to the other 0.9.17 threads |
