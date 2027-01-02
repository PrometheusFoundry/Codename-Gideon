# Internal review room

Status: the challenge step already exists from the earlier ChiefGyk3D work (`src/internalreview.ts`, design in `INTERNAL_REVIEW_DESIGN.md`); NOT wired into missions. This note adds what agent-roundtable (Apache-2.0, studied as reference, nothing copied) teaches and says what Gideon takes.

## What roundtable does
Personas on different models meet at a table (debate, "defend and attack" rounds, ultraplan, duel). The agreed plan becomes a frozen contract with consent from each participant and a human's recorded "execute". A separate runner then schedules parallel workers with budgets, leases and a dashboard. Concerns are kept as "dissents" with a predicted failure and a tripwire that fires when later evidence matches.

## What Gideon takes
| Idea | In Gideon |
|---|---|
| Independent challenge with evidence | Already built: `challengeBrief`, `parseChallenge` (fails closed), `suggest` |
| Bounded rounds | One challenge, one rebuttal (`MAX_CHALLENGE_ROUNDS`, `MAX_REBUTTAL_ROUNDS`), then escalate to the user |
| Decision record with rationale and dissent | Already built: `decisionRecord` keeps findings and a "Dissent kept" section |
| Human approval for risky changes | GIDEON asks; `checkAction` in the governance layer needs the user's approval for push, destructive and settings |
| Majority is not correctness | The challenger's REPRODUCED findings outrank any count of agreeing voices; no voting exists |
| Roles on different model families | `independence.ts` already asks for a reviewer from another family |

## What Gideon does not take (and why)
- Parallel workers, leases, a runner and a dashboard: a second orchestrator and task manager.
- Free-form debate and duels: more conversation, not better decisions.
- Consent from every participant: agents are not parties; the user decides.
- New permanent agents: the roles are ATLAS (proposes), CRITIC or AEGIS (challenges), GIDEON (decides).

## Idea worth keeping for later: tripwire
A dissent may carry "if X happens later, reopen this decision". A small extension of `decisionRecord` (a `tripwire` line) would let SCRIBE reopen a decision when a later task's evidence matches. Not built: no evidence yet that it pays for its complexity.

## Where it applies
Architecture decisions, security-sensitive changes, dependency replacement, major refactors, model-provider changes, and any task whose brief holds an irreversible or saved-format decision AND scores 4 or more of 10 on `complexity()`. Routine tasks never trigger it. Wiring steps are in `INTERNAL_REVIEW_DESIGN.md`.
