# EVOLVE: process review of waves 1-3 (Gideon 0.9.39 to 0.9.41)

Status: PROPOSED. Nothing applied. Evidence: `git log`, `git show --stat`, and `git log -- HANDOFF.md` (VERIFIED). Items marked [GIDEON] come from the orchestrator's brief and are not in the repo (UNVERIFIED here).

## Evidence

| Wave | Commit | Files | +/- | styles.css churn | Workers (per brief) |
|---|---|---|---|---|---|
| 1 | 85fc73a (0.9.39) | 17 | 423/71 | ~126 lines | 4 sonnet FORGE, then CRITIC |
| 2 | fdcf60b (0.9.40) | 17 | 990/143 | ~530 lines | 4 sonnet designers, one shared file |
| 3 | 3a58def (0.9.41) | 21 | 699/51 | ~129 lines | 1 reviewer |

- E1. Wave 1 CRITIC found 2 majors, both verdict-reading bugs that already passed tests: a tester summary "pass 160" read as a pass, and a budget read that failed open over 2 MB (HANDOFF.md, 85fc73a). The tests did not cover those parse paths.
- E2. Wave 1 workers all hit the Claude 5-hour limit once and were resumed after reset [GIDEON]. No checkpoint exists in the repo.
- E3. Wave 2 had four designers on one `styles.css` concurrently. No git conflict, but one worker saw a half-written file break `tsc` [GIDEON].
- E4. After wave 1 the user saw no visible change, although 17 files moved [GIDEON]. The visible overhaul arrived one wave later, in 0.9.40.
- E5. Wave 3 reviewer found a voice reply spoken over the user, after build [GIDEON].
- E6. HANDOFF.md was updated only in 85fc73a (and its follow-up 0ab045c). No entry exists for 0.9.40 or 0.9.41 (VERIFIED by `git log -- HANDOFF.md`).
- E7. All three commit trailers say Claude Opus 5.5, yet the brief says sonnet workers. Trailers show the orchestrator, not the workers, so the worker models are unrecorded (UNVERIFIED which is right).

## Process changes

1. **Brief template with fixed fields.** Each worker brief lists: exclusive owned files, forbidden files, the visible result (or "backend-only: why"), behaviour that can fail open or closed (stated explicitly), the test command with pass criterion (exit code and fail count, not a summary regex), model tier, and checkpoint rule. Addresses E1, E4, E7. Benefit: fewer majors reaching CRITIC. Measure: CRITIC majors per wave (baseline 2 in wave 1); briefs missing a field (target 0).

2. **One owner per shared file.** `styles.css` took 126, ~530 and ~129 churned lines. Only one worker edits a shared file per wave. Others put CSS in a feature file imported by it, or hand a patch to the owner. If that split costs more than serialising, serialise. Addresses E3. Benefit: `tsc` stays green during a wave. Measure: worker reports naming another worker's partial file (baseline 1) and mid-wave `tsc` failures (baseline 1); target 0 of each.

3. **CRITIC reads the acceptance tests before coding, for risky behaviour.** Budgets, verdict parsing, voice and anything that spends or speaks get a CRITIC pass on the brief's tests before workers code. Full CRITIC review after the build stays. Pure styling skips the pre-pass. Addresses E1, E5. Measure: majors found pre-code versus post-code, and majors that reached a commit or the user (baseline: 1 user-found, E5). Cost: one extra CRITIC call per risky wave, counted from the budget's `spent` field (0.9.39).

4. **Visible-result gate at wave close.** Each wave ends with either a changed-screen check (debug port 9333 or a screenshot, as used for 0.9.39) or a "backend-only: why" line naming the next wave that will show it. Addresses E4. Measure: waves with a visible result or a named follow-up (baseline 0 of 3 explicit); "nothing changed" reports from the user (baseline 1).

5. **Quota-aware dispatch with checkpoints.** Record remaining quota or the daily budget before dispatch, cap workers at 4, and have each worker append done files and next step to a checkpoint note after each file. A killed worker resumes from its note, not from scratch. Addresses E2. Measure: workers killed per wave (baseline 4 of 4 in wave 1), resume steps needed, and tokens per wave from the budget. Target: 0 kills, or a resume from the checkpoint in one step.

6. **Every wave commit has a HANDOFF entry that names the actual worker models.** Addresses E6, E7. Measure: wave commits with a matching HANDOFF entry (baseline 1 of 3); entries whose worker models match the invocation log (baseline unknown, not recorded).

## Skill candidate

Changes 1 to 3 form one repeatable procedure. Drafted only as `<user-config-directory>/claude/skill-proposals\gideon-wave-brief\SKILL.md`, status PROPOSED. Not installed, not activated, not in any skills directory. Only the user can approve it.

## Experiment record

- Wave 4 is the first measured wave. Record the six measures above in this file before and after the wave.
- Expected change (direction only): 0 invisible waves, 0 shared-file collisions, at most 1 CRITIC major reaching a commit.
- Limit: three waves, so no statistical claim. Diff stats count lines, not quality. Costs are not measured in the repo.
