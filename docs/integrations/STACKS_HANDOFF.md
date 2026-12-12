# Handoff: mstack, pstack, gstack and astack integration

Read this first when resuming. Update it at the end of every phase.

- Task: integrate four upstream stacks into Gideon. Project: Codename Gideon.
- Status: **Stages A and C done. B partly done. D1 guard built and reviewed, not yet tested live; D1 gate wiring not started. D2 (mstack) built, review and live check open.** Nothing pushed or installed.
- Branch: `claude/project-thread-j3k6gv`. Worktree: `.claude/worktrees/stacks`. Merged with `origin/main` at `9ae357a`.
- Updated: 2026-12-12.

## Done
- A: audit, matrix, licences, architecture, roadmap. Upstream commits: mstack `843dd94`, pstack `9fa04c9`, gstack `c5ac3d0`, astack `e4c4553`.
- C: `src/capabilities/` (registry, four manifests, selector, ten gates), setting `engineeringLayer` (off). All capabilities are `planned` with no brief, so nothing is sent even with it on.
- C: pipeline `autoMerge` is off for new pipelines. Pipelines saved earlier keep the old value, which is usually on.
- B: benchmark in `scripts/bench/` (eight tasks, caps of 0.50 per task and 4 USD per run).
- CRITIC reviewed the code and found seven issues. All are fixed with tests.
- D1: blocking guard in `gideon-core/src/cmdguard.rs`, served by `extras.rs` as an HTTP hook, on only with `engineeringLayer`. It shares 131 test vectors with `src/cmdguard.ts`. AEGIS found three medium and two low issues; the medium ones are fixed and the rest are fixed or listed in `SECURITY.md`.
- D2: five mstack briefs, sent with GIDEON's dispatches only when the setting is on. `checkPlan` logs gaps in orchestrator plans and `checkHandoff` logs gaps in handoffs between consoles (`src/capabilities/checks.ts`). The review follow-up brief is sent only when the task mentions a review, because a dispatch carries three briefs at most.

## Verified
- `npm run gate` on the merged tree, 2026-12-12: type-check, 616 TypeScript tests, vite build and the gideon-core Rust tests all pass.

## Decisions (user, 2026-12-11)
1. Native reimplementation, one manifest per upstream.
2. Pipeline auto-merge off by default.
3. Keep ten runtime roles and map the seventeen documented agents to them.

## Blocked or not verified
- The benchmark has never run for real: `claude auth status` reports signed out. The user must run `claude auth login`.
- `gates.ts` is not wired to the pipeline or missions yet. The main checkout has uncommitted work by another thread in `approval.ts`, `evidence.ts`, `mission.ts` and `pipeline.ts`. Wire the gates after that lands.
- The D2 test "kill a session, resume from the handoff alone" is NOT RUN. It needs the sign-in.
- `classifyTask` reads "address the feedback" as a question, so that wording gets no brief.
- The guard has never run in a live Claude console. The version check's 3 second timeout was not exercised.
- SkillSpector coverage was partial for all four upstreams.

## Next actions
1. Live check of the guard in a real console (needs the sign-in and a dev run of the app).
2. "Before" benchmark: `node scripts/bench/run.mjs --label before`. Use `--mission` with the base copy of `mission.ts` if it has changed.
3. D1 gates wiring, then D3 (pstack) and D4 (gstack).

## Constraints that carry over
- GIDEON is the only orchestrator. No new agents. Sub-agents run on Haiku or Sonnet.
- Do not copy upstream code without a provenance row in `LICENCE_AND_ATTRIBUTION.md`.
- Push only when the user says so. Never merge. Other threads share the main checkout, so work only in this worktree.
- The account hit its weekly limit on 2026-12-10 during the audit. Write notes to disk as you go.

## Agents and models used
GIDEON on Opus 5.5 (plan, architecture, roadmap, review). ORACLE x5, SCRIBE and CRITIC on Sonnet 5.5. No NVIDIA or Qwen model was used.
