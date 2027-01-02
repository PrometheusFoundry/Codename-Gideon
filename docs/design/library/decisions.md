# Design decisions (append-only, newest last)

- 2027-01-02 ATLAS stays the architecture agent only (system design, technical plans); it is NOT the UI/UX design agent. Who owns visual design is an open decision (new agent vs mode of an existing one). FORGE builds, CRITIC reviews, SENTINEL checks the running app.
- 2027-01-02 Adopted Impeccable's detector only (`npm run design:check`, ratchet baseline). Its install step, skills and agent files are not used: Gideon allows one orchestrator (`AGENTS.md`).
- 2027-01-02 Hallmark's floor gates adapted as `review-checklist.md`; its themes rejected (marketing look).
- 2027-01-02 No animation library added. CSS motion tokens first; Motion only with a written reason; never two engines.
- 2027-01-02 3D assistant visual deferred: needs a 2D fallback, a frame budget on a 4 GB GPU, and off under `reduceEffects`.
