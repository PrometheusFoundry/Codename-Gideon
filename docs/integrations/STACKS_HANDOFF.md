# Handoff: mstack, pstack, gstack and astack integration

Read this first when resuming. Update it at the end of every phase.

- Task: integrate four upstream stacks into Gideon. Project: Codename Gideon.
- Status: **Stages A to E are built and the benchmark is done. Not tested in the running app. The final review and IMPLEMENTATION_REPORT are done. Pushed on the user's word, 2026-12-12.** Pushed as a draft pull request. Not installed.
- Branch: `claude/project-thread-j3k6gv`. Worktree: `.claude/worktrees/stacks`. Merged with `origin/main` at `1e926fc`.
- Updated: 2026-12-12.

## Done
- A: audit, matrix, licences, architecture, roadmap. Upstream commits: mstack `843dd94`, pstack `9fa04c9`, gstack `c5ac3d0`, astack `e4c4553`.
- C: `src/capabilities/` (registry, four manifests, selector, ten gates), setting `engineeringLayer` (off).
- C: pipeline `autoMerge` is off for new pipelines. Pipelines saved earlier keep the old value, which is usually on.
- B: benchmark in `scripts/bench/` (eight tasks, caps of 0.50 per task and 4 USD per run).
- CRITIC reviewed the code and found seven issues. All are fixed with tests.
- D1: blocking guard in `gideon-core/src/cmdguard.rs`, served by `extras.rs` as an HTTP hook, on only with `engineeringLayer`. It shares 170 test vectors with `src/cmdguard.ts`. AEGIS found three medium and two low issues; the medium ones are fixed and the rest are fixed or listed in `SECURITY.md`.
- D2: five mstack briefs, sent with GIDEON's dispatches only when the setting is on. `checkPlan` logs gaps in orchestrator plans and `checkHandoff` logs gaps in handoffs between consoles (`src/capabilities/checks.ts`). The review follow-up brief is sent only when the task mentions a review, because a dispatch carries three briefs at most.
- D1: the ten gates run before a pipeline's merge decision and when a mission's verdict settles (`src/capabilities/facts.ts`). They only add caution. Review results: [SECURITY_AUDIT](SECURITY_AUDIT.md).
- D3 and D4: eight briefs. Each dispatch names the sub-agent for each brief and carries three at most. `subtract-first`, `prove-it-works` and the duplicate review and guard entries stay `planned`.

- E: section "Engineering capabilities" in Settings (`src/engineering.ts`), a switch per agent brief (`enabledCaps`, all off by default), the gate line in task records, and a manifest check in `npm run check`. The layout was checked in a static page, not in the app.

- B and F: the benchmark rules were NOT MET: 17% to 29% more tokens and 14% to 17% more cost in two runs, no measured gain. All briefs are therefore off until the user switches them on. See [BENCHMARK_RESULTS](BENCHMARK_RESULTS.md).

## Verified
- `npm run gate` on the merged tree, 2026-12-12: type-check, 712 TypeScript tests, vite build and the gideon-core Rust tests all pass.

## Decisions (user, 2026-12-11)
1. Native reimplementation, one manifest per upstream.
2. Pipeline auto-merge off by default.
3. Keep ten runtime roles and map the seventeen documented agents to them.

## Blocked or not verified
- Claude Code started from inside a Claude desktop session is held in default permission mode, so it cannot edit the test project. Do not work around this: the user runs the benchmark in a normal terminal. The runner stops with exit 3 when the mode is wrong.
- Several gate facts are not recorded by the app, so those gates read BLOCKED. See the limits in SECURITY_AUDIT.
- The seeded-defect checks for D4 are NOT RUN. They need live model runs.
- The D2 test "kill a session, resume from the handoff alone" is NOT RUN.
- `classifyTask` reads "address the feedback" as a question, so that wording gets no brief.
- The guard worked against a live Claude Code session through a temporary server (see SECURITY_AUDIT). Its route inside the app is not tested. The version check's 3 second timeout was not exercised.
- SkillSpector coverage was partial for all four upstreams.

## Next actions
1. Check the guard, the gate line and the Settings section in the running app.
2. Optional: a better benchmark, see the last section of BENCHMARK_RESULTS. It runs in a normal terminal only.
3. D4 seeded-defect runs and the D2 resume test.
4. G: run `/code-review`, push and open a draft pull request, only on the user's word.

## Constraints that carry over
- GIDEON is the only orchestrator. No new agents. Sub-agents run on Haiku or Sonnet.
- Do not copy upstream code without a provenance row in `LICENCE_AND_ATTRIBUTION.md`.
- Push only when the user says so. Never merge. Other threads share the main checkout, so work only in this worktree.
- The account hit its weekly limit on 2026-12-10 during the audit. Write notes to disk as you go.

## Agents and models used
GIDEON on Opus 5.5 (plan, architecture, roadmap, review). ORACLE x5, SCRIBE and CRITIC on Sonnet 5.5. No NVIDIA or Qwen model was used.
