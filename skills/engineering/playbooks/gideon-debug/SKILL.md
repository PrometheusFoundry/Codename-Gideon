---
name: gideon-debug
description: Find and fix the cause of a broken or vaguely reported behaviour in Gideon, with a failing test first.
---
# Debug

1. **Locate.** Map the report to a feature with the feature map ("How to access"). Say which feature and file you suspect.
2. **Reproduce.** Make it fail on purpose: a unit test if the logic is pure, `gideon-verify runtime` if it is the UI. If you cannot reproduce, stop and report that, do not guess a fix.
3. **Cause, not symptom.** Trace to the first wrong value. Name it in one sentence. A guard that hides the bad value is not a fix.
4. **Fix at the lowest layer that owns it**, in the paved-path helper if there is one.
5. **Pin it.** The reproducing test stays as the regression test. Never delete or skip a test to get green (`regression` fails on a falling count).
6. **Prove.** `gideon-verify test`, then `regression` before handoff. Two failed rounds: stop and report to GIDEON with what you learned.

Handoff names the cause and the test that now fails without the fix.
