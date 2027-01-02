# ylove repositories: feature comparison with Gideon

"Have" means it is in Gideon's main branch today. "Built now" means this change. "Later" and "Rejected" are reasoned below.

| Capability | Source | Gideon before | Decision |
|---|---|---|---|
| Separate READ from EXECUTE of an outside repository | git-bouncer | `cmdguard`, `secscan`; no per-repository trust step | **Built now**: `src/repotrust.ts`, `npm run repotrust` |
| Approval bound to one commit and one set of findings | git-bouncer | none | **Built now**: `approvalKey`, `approvalStillValid` |
| Origin look-alike check | git-bouncer | none | **Built now** (`checkOrigin`, offline, basic) |
| Throwaway container scan | git-bouncer | none | Later: needs a container runtime on the PC; an optional stage, not required |
| Live OSV / registry advisory lookup | git-bouncer | none | Later: sends package names to outside services; needs the user's OK |
| Frozen run limits (context, minutes, turns, failures, depth) | agent-union | partial: retries, budgets, 4 h session cap | **Built now**: `src/governance.ts` `checkBudget` and `limitsFor` (only tighten) |
| Work order must state Goal and Done when | agent-union | briefs carry it by convention | **Built now**: `checkWorkOrder` (write agents) |
| Structured blocker with code and evidence | agent-union | free-text `@@BLOCKED` | **Built now**: `parseBlocker`, `nextStep` (advice; GIDEON decides) |
| Resume record after a stop | agent-union | checkpoints, handoff files | **Built now**: `resumeRecord` / `parseResume` |
| No agent changes its own permissions | agent-union | tier ceiling in contracts | **Built now**: `checkAction`, `mayChangeGovernance` |
| Hooks that enforce in the harness | agent-union | deny rules and hooks staged by hand | Later: must be copied by the user (`.claude` files) |
| One challenge, bounded, recorded decision | agent-roundtable | `src/internalreview.ts` (not wired) | Have; wiring needs the maintainer's OK (see INTERNAL_REVIEW_ROOM) |
| Dissent kept with a predicted failure | agent-roundtable | dissent field in the record | Have; "tripwire" idea noted, not built |
| Frozen contract with consent per participant | agent-roundtable | contracts exist; no per-run consent | Rejected for now: a second planner beside GIDEON |
| Parallel workers, leases, dashboard, duels, public sessions | agent-roundtable | one task at a time | Rejected: competing orchestrator |
| Fixed prompts, same for every model | agent-im | `evals/routing`, GIC model stats | **Built now**: `src/modeleval.ts` (10 synthetic cases, 7 categories) |
| Spend and output caps per run | agent-im | budgets | **Built now** in the plan (`estTokensOut`, output caps per case) |
| Router-based model chat window | agent-im | none | Rejected: needs an outside router and key |
| Quote verified against source, with line | lawglass | none for reports | **Built now**: `src/claims.ts` `checkCitation` |
| Fact / inference / recommendation / unverified / conflicting | lawglass | none | **Built now**: `judge`, `findConflicts` |
| Freshness of a source | lawglass | none | **Built now**: `freshness` (undated is unknown) |
| Reading-grade control, illustrations, legislation fetchers | lawglass | n/a | Not relevant |
| Vector retrieval stack | lawglass | Graphify, vault | Rejected: a second knowledge store without a shown need |
| Advanced Protection signal | expo-advanced-protection | n/a (desktop only) | Future: mobile companion reference only |
