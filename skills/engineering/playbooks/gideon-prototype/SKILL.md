---
name: gideon-prototype
description: Explore an unclear idea in Gideon with a throwaway build whose output is a decision.
---
# Prototype

1. **Question first.** Write the one question the prototype answers and what result would change the plan.
2. **Isolated.** Work in a scratch branch or worktree under `.worktrees/`, never in the shared tree and never against `%APPDATA%\com.paddock.app`.
3. **Cheap.** Hard-code, stub and skip tests. Time-box it; stop when the question is answered.
4. **Report the answer**, with the numbers or screenshots that show it (`gideon-verify runtime` gives load time, DOM size and screenshots).
5. **Throw it away.** Prototype code is never merged. If the answer is "build it", the build starts from `gideon-feature` with fresh tests.

Handoff says what was learned, what it cost, and the recommendation.
