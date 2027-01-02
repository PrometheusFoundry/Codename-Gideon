# Design decisions (append-only, newest last)

- 2027-01-02 ATLAS stays the architecture agent only (system design, technical plans); it is NOT the UI/UX design agent. 
- 2027-01-02 MUSE added as the 18th agent (the maintainer's decision): creative director for visual identity, UI/UX, motion, interaction and design QA. Runs as the `designer` role, write tier, edits only files named in the brief. Roster is now 18 plus STANDBY.
- 2027-01-02 Adopted Impeccable's detector only (`npm run design:check`, ratchet baseline). Its install step, skills and agent files are not used: Gideon allows one orchestrator (`AGENTS.md`).
- 2027-01-02 Hallmark's floor gates adapted as `review-checklist.md`; its themes rejected (marketing look).
- 2027-01-02 No animation library added. CSS motion tokens first; Motion only with a written reason; never two engines.
- 2027-01-02 3D assistant visual deferred: needs a 2D fallback, a frame budget on a 4 GB GPU, and off under `reduceEffects`.
