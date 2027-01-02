# ylove repositories: integration roadmap

Status key: DONE (this change, tested), NEXT (ready once the maintainer says go), LATER (needs something Gideon does not have yet), NO (rejected).

## DONE in this change (pure modules, tested, not wired into missions)
1. Repository trust gateway: `src/repotrust.ts`, `scripts/repotrust.mjs` (`npm run repotrust -- <folder>`).
2. Agent governance: `src/governance.ts` (limits, action check, work order check, blocker, resume record).
3. Evidence and claims: `src/claims.ts`.
4. Model evaluation lab: `src/modeleval.ts` (plan, grade, summarise, advise, compare with real results).
5. One registry for all 15 repositories: `docs/research/registry.json`, `scripts/research-registry.mjs`.

## NEXT (each needs a go, because it changes how missions run)
1. Call `assessRepo` before an outside repository is opened by a mission (read as data; execution asks the user, with the `approvalKey`). Show the result on the Agents and Activity pages.
2. Check every task brief with `checkWorkOrder` and every run with `checkBudget`; log a governance row when a limit stops work. Accept `@@BLOCKED CODE: reason | evidence: ...` alongside today's free text.
3. Wire the internal review step (already built) for decision tasks, with the decision record stored next to the task.
4. Evaluation lab runner: a command that sends `CASES` to the models the provider registry says are available, writes `EvalResult` rows, and shows them on the Models page next to real-task results.
5. Research reports from SCRIBE and SHERLOCK go through `checkReport`; the Knowledge page shows class, confidence and source line.

## LATER
- Container sandbox stage for repository checks (needs a container runtime on the PC).
- Advisory lookups for dependencies (sends package names outside; needs the user's OK).
- Harness hooks for limits and work orders (`.claude` files are copied by the user).
- Mobile companion: evaluate expo-advanced-protection when a mobile client exists.

## NO
- A second orchestrator, task manager, planner or permanent agents (agent-roundtable heads-down, agent-union "management" role).
- A router-based chat window and an outside model router as a dependency (agent-im).
- A second knowledge database or vector stack (lawglass).

## Weekly maintenance
One job for all 15 repositories: `npm run research:update` (dry run) and `npm run research:update -- --apply`, then a review of the printed new commits. It never edits Gideon's code; production changes follow the normal approval and gate steps.
