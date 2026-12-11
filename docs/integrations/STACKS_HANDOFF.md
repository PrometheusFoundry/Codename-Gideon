# Handoff: mstack, pstack, gstack and astack integration

Read this first when resuming. Update it at the end of every phase.

- Task: integrate four upstream stacks into Gideon. Project: Codename Gideon.
- Status: **Stage A complete, AWAITING USER APPROVAL of the architecture.** No source changed, nothing installed, nothing pushed.
- Branch: `claude/project-thread-j3k6gv`. Worktree: `.claude/worktrees/stacks`. Base: `369759a` (0.9.61).
- Updated: 2026-12-11.

## Done
- Four upstreams read at pinned commits: mstack `843dd94`, pstack `9fa04c9`, gstack `c5ac3d0`, astack `e4c4553`.
- Gideon baseline checked against source: `upstream-notes/gideon-baseline.md`.
- `UPSTREAM_AUDIT.md`, `UPSTREAM_COMPATIBILITY.md`, `LICENCE_AND_ATTRIBUTION.md`, `INTEGRATION_ARCHITECTURE.md`, `INTEGRATION_ROADMAP.md`.
- Independent review by CRITIC: pass with fixes; the fixes are applied. CRITIC did not read `UPSTREAM_AUDIT.md`; GIDEON read it against the notes only.

## Decisions waiting for the user
1. Native reimplementation, one manifest per upstream (recommended).
2. Pipeline auto-merge off by default (recommended; changes current behaviour).
3. Keep ten runtime roles and map the seventeen documented agents to them (recommended).

## Not verified
- `npm test` and `tsc` were NOT RUN: the worktree has no `node_modules`.
- SkillSpector coverage was partial for all four repos and the HIGH findings were not fully triaged.
- No upstream code was run. Whether Claude Code accepts an "ask" reply from an HTTP hook is untested.

## Next actions, after approval
1. Merge `origin/main` into the branch.
2. Phase B: install dev dependencies in the worktree, run the full tests, record benchmark "before" numbers.
3. Phase C: `src/capabilities/` behind a setting that is off.

## Constraints that carry over
- GIDEON is the only orchestrator. No new agents. Sub-agents run on Haiku or Sonnet.
- Do not copy upstream code without a provenance row in `LICENCE_AND_ATTRIBUTION.md`.
- Push only when the user says so. Never merge. Other threads share the main checkout, so work only in this worktree.
- The account hit its weekly limit on 2026-12-10 during the audit. Write notes to disk as you go.

## Agents and models used
GIDEON on Opus 5.5 (plan, architecture, roadmap, review). ORACLE x5, SCRIBE and CRITIC on Sonnet 5.5. No NVIDIA or Qwen model was used.
