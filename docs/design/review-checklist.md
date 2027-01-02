# Design review checklist (floor gates)

CRITIC runs this on work it did not write; the author runs it first. A "no" on any gate blocks the hand-off.

## Gates (must pass)
1. **Contrast.** Text tokens keep >= 4.5:1 on every surface (`tests/design-tokens.test.ts`). New colours come from `DESIGN.md` tokens only. State is never colour alone: a word or icon goes with it.
2. **Keyboard.** Every control reachable by Tab, visible `:focus-visible` ring, Esc closes overlays, no keyboard trap.
3. **Reduced motion.** Animation stops under `prefers-reduced-motion` and the `reduceEffects` setting; the state still shows.
4. **No invented data.** Every number, status and activity line has a real source. Unknown shows "unknown" or is hidden.
5. **Narrow layout.** Works at ~360 px wide and in a small desktop window; nothing clipped or overlapping.
6. **States exist.** Empty, loading, error, and (where relevant) needs-you and done are designed, and empty states say what to do next.
7. **Slop check.** `npm run design:check` is not worse than `check-baseline.json`. Plus the manual list below.

## Critique prompts (answer each with a specific problem and fix, not "looks fine")
Hierarchy (what is read first, is it the right thing?), alignment, spacing on the scale, type sizes on the scale, density (too sparse or too busy), consistency with existing components, interaction clarity, visual noise.

## Manual anti-slop list
- Same card repeated more than 4 times.
- An icon tile above every heading.
- A chart or number with no source.
- Motion with no state change behind it.
- Glow, gradient, glass or purple used as decoration.
- A side-stripe border on a rounded box, gradient text, bounce easing (the detector also flags these).
- A second component or animation system next to an existing one.

## Evidence to attach
Before/after screenshots (`npm run design:shots`, dark and light) and the gate output. Say what was not checked.
