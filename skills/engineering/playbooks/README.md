# Gideon engineering playbooks

How a coding agent works on Gideon, written once so every agent works the same way. GIDEON picks the playbook when it writes the brief; an agent may name one in its handoff. Each playbook ends in `gideon-verify` evidence, because a playbook says how to work and verification says whether it worked.

| Playbook | Use when | Ends with |
|---|---|---|
| `gideon-debug` | something is broken or a report is vague | a reproduction, the cause, a fix and a regression test |
| `gideon-feature` | new behaviour with a known goal | tests first, smallest change, standard profile |
| `gideon-prototype` | the goal is unclear and a throwaway helps | a decision, not code to merge |
| `gideon-refactor` | structure changes and behaviour must not | the same tests green, fewer lines or fewer exceptions |
| `gideon-review` | judging work someone else wrote | findings with evidence, no edits |

## Rules every playbook shares
1. Read `skills/engineering/verification/feature-map/README.md` and the feature file before touching code.
2. Follow the paved path: one blessed way to do a thing (the helper the map names), never a second copy.
3. A mistake that happens twice becomes a rule in `architecture-rules.json` or a test, not a longer prompt.
4. Do not mark your own work verified. Run `gideon-verify`, report the record id, let GIDEON decide.
5. No new dependency, no write outside the brief, no push, merge or install without approval (`docs/invariants.md`).
6. Delete code you replace. Leaving the old path behind teaches the next agent to copy it.

## Handoff format
Every agent ends with this, in this order. `node skills/engineering/verification/gideon-verify.mjs handoff check <file>` validates it.

```
STATUS: VERIFIED | PARTIALLY VERIFIED | UNVERIFIED | BLOCKED | FAILED | NOT RUN | PROPOSED | AWAITING USER APPROVAL
OBJECTIVE: one sentence
FILES: paths changed
DECISIONS: what you chose and why, one line each
EVIDENCE: gideon-verify record ids
NOT RUN: what you did not check, and why
OPEN ISSUES: what is still wrong or unknown
NEXT: the single next action and who should take it
```
