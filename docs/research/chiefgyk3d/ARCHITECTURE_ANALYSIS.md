# Architecture analysis

## Gideon today (what the repos were compared against)
One orchestrator (GIDEON) and 16 named agents, one task at a time, a 17-state task model, per-agent contracts, model routing by policy, a hash-chained outcome log, strict verdict parsing, handoff and plan checks, approvals from the maintainer only, secret and personal-info scan, Activity & Logs, Obsidian and Graphify for knowledge.

## Layers and what each repo adds
| Layer | Gideon already has | Best idea found | Decision |
|---|---|---|---|
| Orchestration | Orchestrator, 17 states, retries, loop guard | SHIT lease and dispatch-check | Already covered; only a hidden-character check was missing (added) |
| Agent management | Contracts, roster, escalation | DoIA role packs | Reference only |
| Execution | Command guard, impacted tests, local gate | HITMAN two-phase install and run | Idea recorded; needs Linux containers |
| Observability | Outcome log, Activity & Logs | FAFO attention rules | Built as the Health tab (PR 171) |
| Security | secscan, hooks, security-audit skill | AI security talk, CAH checks | AI-security skill and knowledge pack (PR 172) |
| Engineering | Gate, feature map, review rules | GYST pinning and least privilege | Adopted earlier (PR 26, 27) |
| Knowledge | Obsidian, Graphify | none needed | Unchanged |
| Review | CRITIC, second review on risk | DoIA adversarial review | Built as bounded internal review (PR 173) |
| Upkeep | none | none | Built weekly upkeep (PR 177) |

## Lifecycle
The requested REQUESTED to COMPLETED/FAILED lifecycle already maps onto Gideon's 17 task states. No second lifecycle was added.

```
request -> plan -> assign -> execute -> review -> complete | fail
   (Gideon task states cover each step; internal review is an optional step before complete)
```
