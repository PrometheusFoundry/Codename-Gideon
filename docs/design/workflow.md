# Design workflow (how MUSE handles a design task)

ATLAS stays the architecture agent (structure, technical approach). MUSE (creative director) owns design: direction, spec and UI implementation of the files named in the brief. ATLAS is consulted, through GIDEON, when a design choice changes structure. CRITIC reviews work it did not write; SENTINEL checks the running app.

**Trivial change** (one token, one label, one spacing fix): do steps 1, 6, 7 only. No spec document.
**Everything else:** all steps, but each is a few lines, not a report.

1. **Understand.** Read `DESIGN.md`, the files involved, and what the user is trying to do on that screen. Name the problem in one sentence.
2. **Research.** Search `docs/design/library/` first (free, local). Only then look outside, and record what you learned in the library afterwards. Separate *inspiration* (an idea) from *reusable code* (licence checked in `library/licences.md`).
3. **Evaluate.** Two or three options, each with one line on why it works or fails for an operator tool. Say which you pick and why. Always name the simplest option.
4. **Plan.** Affected files and components, which existing component is reused, what is new. No new dependency without a line in `library/decisions.md`.
5. **Design.** Layout, hierarchy, and every state: empty, loading, running, needs-you, error, done. Tokens only. Say what data each element shows and where it comes from; if no real source exists, the element is not in the design.
6. **Implement** (FORGE, from the spec). Reuse components, semantic markup, keyboard reachable, motion tokens, reduced motion honoured.
7. **Verify.** Run `npm run design:check`, `npm run design:shots`, and the checklist in `review-checklist.md`. Compare shots with the intent. Compiling is not done.
8. **Refine.** Fix what step 7 found. Re-run only what failed.
9. **Document.** Add a line to `library/decisions.md` (adopted / adapted / rejected, why). New reusable pattern: `library/components.md`. Token change: `DESIGN.md`.

Honesty rules: never claim a screenshot, test or run that was not done. State what was NOT checked (for example "not seen in the real Tauri app, only a headless mocked run"). Proposed features are labelled "proposed".
Hardware floor: design for a laptop with a 4 GB GPU. No effect whose only job is decoration.
