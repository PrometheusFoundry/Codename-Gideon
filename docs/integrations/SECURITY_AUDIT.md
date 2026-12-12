# Security audit: engineering layer

Status: PARTIALLY VERIFIED. Code and tests are reviewed, and the guard was tested against a live Claude Code session. The Gideon app itself was not run.
Date: 2026-12-12. Scope: the command guard, the completion gates, the briefs and the plan and handoff checks. All are active only with the `engineeringLayer` setting, which is off by default. The briefs also need their own switch.

## Reviews

| Review | Scope | Result |
|---|---|---|
| CRITIC (Sonnet) | Foundation | Seven findings, fixed |
| AEGIS (Sonnet) | Guard | Three medium, two low. Medium fixed, low fixed or listed |
| CRITIC (Sonnet) | Briefs, selection, checks | Two high, five medium, fixed |
| AEGIS (Opus) | Guard and gates, second review | Three medium, several low. Fixed, or listed below. The fixes were checked by tests and by GIDEON, not by a third review |

## What was checked

- Merge authority: the second review simulated 84 automatic decisions and none merged. The gates can only add a reason for a person. Only the user's click counts as merge approval.
- Guard: fails closed on a malformed request, checks the token before the body, and leaves normal permission prompts in place when it allows a command. The live test below confirms the last point.
- Upstream text: all briefs are written for Gideon. No upstream code, installer or hook was copied or run.
- An older pipeline bug was found and fixed, also with the setting off: an approval that finished after "Start again" could merge the newer, unreviewed run. There is no automated test for this fix, because the pipeline code needs the running app.

## Live guard test, 2026-12-12

A temporary program served the real Rust guard rules and the real generated hook settings to Claude Code (Haiku) in a throwaway repository.
- `git status --short` ran.
- `git reset --hard` was refused with the guard's message, although the session's own allowlist permitted it. The changed file was intact.
- `touch b.txt` passed the guard and still needed the normal approval. The guard does not grant permission.
- With the server stopped, `git status --short` was refused, because the hook fails closed.

## Known limits

- The guard reads command text. It does not see scripts, variables, aliases or other tools, and it covers Claude consoles only. It stops mistakes, not a hostile agent.
- Some safe commands are blocked: `rm -rf *`, folders inside `~/.claude`, and heredoc text that mentions a blocked command.
- If Gideon closes while a console runs with the guard, that console's shell calls are refused.
- Gates 1, 2, 7 and 9 always read BLOCKED today, because the app does not record requirements approval, plan approval, a full test run after the last edit or the tree state. Gate 4 reads BLOCKED in pipelines. With the layer on, a pipeline therefore always waits for the user's merge click.
- Red-green evidence is text from a report. It is a note and does not change a gate.

## Not verified

- The guard's route in `extras.rs`, the gate lines, the Settings section and the 3 second version check in the running app.
- Settings that restrict HTTP hook addresses (`allowedHttpHookUrls`).
- Full SkillSpector coverage of the four upstream repositories.
