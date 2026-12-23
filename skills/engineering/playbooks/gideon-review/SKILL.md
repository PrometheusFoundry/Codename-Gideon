---
name: gideon-review
description: Review work another agent wrote in Gideon and report findings with evidence, without editing.
---
# Review

You did not write this, so you do not fix it. Report to GIDEON.

1. **Start from the evidence.** `gideon-verify report --last` and `report --verify`: does the record match the claim, was anything NOT_RUN, did the test count fall?
2. **Read the diff against the brief.** Anything outside the brief is a finding.
3. **Check the layers.** `arch` and `garden` on the branch: new exceptions, new duplicate blocks, new dead exports.
4. **Check the risks** in `REVIEW.md` and `docs/invariants.md` (secrets, paths, subprocesses, free models never writing files).
5. **Each finding** has a file and line, what is wrong, the evidence, and how sure you are. No finding without evidence.
6. **Verdict** for GIDEON: accept, send back (with the list), or escalate to a person. You never merge.
