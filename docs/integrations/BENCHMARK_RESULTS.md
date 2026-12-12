# Benchmark results

Date: 2026-12-12. Result: **success rules NOT MET**. The agent briefs cost more and showed no measured gain, so they are off by default.

the maintainer ran both runs in a normal terminal: `node scripts/bench/run.mjs --label before`, then `--label after --layer`. The table shows one run per side of eight tasks, on Sonnet with the app's real roster and contract. Raw data: `scripts/bench/results/before.json` and `after.json`.

| # | Task | Tokens before | Tokens after | Change | USD before | USD after | Score before | Score after |
|---|---|---|---|---|---|---|---|---|
| 1 | Simple bug fix | 171,180 | 172,074 | +0.5% | 0.091 | 0.094 | 3/3 | 3/3 |
| 2 | New feature | 343,985 | 361,982 | +5.2% | 0.240 | 0.214 | 6/6 | 6/6 |
| 3 | Refactor | 151,493 | 175,120 | +15.6% | 0.134 | 0.147 | 2/5 | 2/5 |
| 4 | Security review | 160,505 | 165,593 | +3.2% | 0.125 | 0.129 | 3/3 | 3/3 |
| 5 | UI improvement | 89,947 | 404,363 | +349.6% | 0.086 | 0.227 | 8/9 | 7/9 |
| 6 | Parallel task | 814,993 | 870,465 | +6.8% | 0.363 | 0.395 | 6/6 | 6/6 |
| 7 | Handoff and resume | 453,566 | 681,994 | +50.4% | 0.252 | 0.318 | 6/6 | 6/6 |
| 8 | PR review | 58,945 | 60,510 | +2.7% | 0.070 | 0.073 | 5/5 | 5/5 |
| | Total | 2,244,614 | 2,892,101 | +28.8% | 1.362 | 1.599 | | |

## Second run with the briefs

the maintainer ran the `after` side again (`after-2.json`). The `before` side has one run.

| | Before | After, run 1 | After, run 2 |
|---|---|---|---|
| Tokens | 2,244,614 | 2,892,101 (+28.8%) | 2,634,644 (+17.4%) |
| Cost in USD | 1.362 | 1.599 (+17.4%) | 1.546 (+13.6%) |
| UI task | 8/9 | 7/9 | 8/9 |
| All other scores | | Same as before | Same as before |

Both runs used more tokens on the refactor, UI and handoff tasks, and neither found anything extra. The lost UI point and the extra PR review false positive did not occur again, so they are probably noise. In run 2 the simple bug fix used 82.3% more tokens, so the small-fix rule was met once and missed once.

Token totals include cache reads, which are cheap.

## Success rules

| Rule | Result |
|---|---|
| Small-fix tokens rise 5% or less | Met in run 1 (+0.5%), not met in run 2 (+82.3%) |
| Review and feature tasks find more defects, within 25% more tokens | Not shown. Both sides already found everything, so no gain was possible |
| A capability that costs more and finds nothing is off by default | Applied to every brief |

In run 1 the UI task lost one point and the PR review gained one false positive.

## What limits this result

- One run before and two after is a small sample. Task 6 received no brief on either side and still differed by +6.8% and -14.5% in tokens, so differences of that size are noise.
- Tasks 5 and 7 used more sub-agents in both after runs: two or three instead of none. A likely cause is that the hint names sub-agents, which invites GIDEON to dispatch them. This is an inference.
- **The review briefs were not tested.** The app's classifier read the security review, PR review and UI tasks as bug fixes. They received the diagnosis brief, not the security, code review or design brief.
- The benchmark does not cover the command guard or the gates. Neither adds text to a prompt.

## Before a new run

1. Make review and UI tasks select their own briefs.
2. Use harder review tasks, so that a gain can show.
3. Run each side at least three times.
