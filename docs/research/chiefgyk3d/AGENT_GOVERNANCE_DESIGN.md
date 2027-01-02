# Agent governance layer

Status: module built and tested (`src/governance.ts`, `tests/governance.test.ts`); NOT wired into missions. Idea source: Agent Union (Apache-2.0), studied as reference, nothing copied. Also compare roundtable's contract idea, which Gideon does not take (it is a second planner).

## The problem
Gideon's agents already have written contracts (`src/agentcontracts.ts`: mission, may, never, tier ceiling, escalation, handoff). What was missing is enforcement by code rather than by prompt: limits that stop a run, a check that a brief is well formed, a structured way for an agent to say "I cannot safely continue", and a record that lets a stopped task resume.

## What it does (all pure functions, no I/O)
| Need | Function | Rule |
|---|---|---|
| Responsibilities, permitted tools, restricted operations, handoff | `agentcontracts.ts` (existing) | Single source, drift-tested against ROSTER, tiers and AGENTS.md |
| Permission check | `checkAction(agent, grantedTier, action, userApprovals)` | The contract tier is a ceiling over whatever was granted. `push`, `destructive` and `settings` also need the USER's approval, which an agent cannot supply. Unknown agent, tier or action is refused (unknown tier counts as read) |
| Nobody changes their own rules | `mayChangeGovernance(actor)` | True only for `"user"` |
| Context, time and turn budgets | `checkBudget(usage, limits)` | ok / warn / stop. Invalid numbers stop. A missing number never hides a breach of another one |
| Per-agent limits | `limitsFor(agent)` | Overrides may only tighten the defaults |
| Task acceptance criteria | `checkWorkOrder(agent, brief)` | Write agents' briefs need a Goal and a "Done when". Read-only helpers are exempt |
| Failure handling and escalation | `parseBlocker`, `nextStep` | `@@BLOCKED CODE: reason \| evidence: a; b`. Codes: CONTRADICTION, NO_CRITERIA, UNSAFE, MISSING_CONTEXT, LOOP, OVER_BUDGET, NEEDS_APPROVAL, STALE_STATE, OTHER. No evidence means "weak": GIDEON asks for evidence, it does not ignore the block. The step is advice; GIDEON decides |
| Resumable work | `resumeRecord`, `parseResume` | Task, agent, step, done, next, files, reason. Round-trips; a record missing task, agent or step is rejected |

Defaults (from `DEFAULT_LIMITS`): context warn 70 percent, stop 85 percent; 240 minutes; 200 turns; 3 failures in a row; 3 self-review passes; delegation depth 2; 2 retries. These mirror the values Gideon already uses for retries and its 4 hour session cap; the user can change them.

## Rules kept
- GIDEON is the only orchestrator and the only decider. A blocker is a report, not a command.
- One task at a time is unchanged. Nothing here starts, schedules or messages an agent.
- Agents cannot raise tiers, skip approvals or reset budgets: the functions have no "agent approves" path, and a test asserts no contract id is allowed to change governance.
- Avoid chatter: the blocker is one line; the resume record is one file.

## Not built
- Harness hooks that call these checks on every tool call (`.claude` files are copied by the user).
- Grievance taxonomy as a whole (16 codes): Gideon uses 9 blocker codes that map to actions it already has.
- A "strike" state that halts everything: stop reasons go to GIDEON, which decides.

## To wire it (proposed, needs OK)
1. `mission.ts`: call `checkWorkOrder` when building a sub-agent brief and `checkBudget` with the numbers Gideon already tracks; log a "governance" row in the outcomes log when a limit stops work.
2. Accept the structured blocker next to the existing `@@BLOCKED` detection in `evidence.ts`.
3. Write the resume record beside the checkpoint when a run stops for budget.
