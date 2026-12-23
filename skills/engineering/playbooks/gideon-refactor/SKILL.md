---
name: gideon-refactor
description: Change the structure of Gideon code while behaviour stays identical, proven by unchanged tests.
---
# Refactor

1. **Pin behaviour.** Run `gideon-verify regression` and `snapshot` first. If the area lacks tests, add characterisation tests before moving anything.
2. **One move at a time.** Extract, rename or move, then run `test`. Do not mix a behaviour change into a structural one.
3. **Remove the old path.** Delete what you replaced. Remove an `architecture-rules.json` exception when your change makes it unnecessary; that is the best result a refactor can have.
4. **Count.** Report lines removed, exceptions removed, cycles removed. A refactor that adds net code needs a reason.
5. **Prove.** `regression` (test count must not fall), `arch`, `build`, then `runtime` for UI code.

Handoff includes the before and after test counts and the files that moved.
