# Motion

Tokens live in `src/styles.css` `:root` and are listed in `DESIGN.md` (Motion): `--dur-fast` 90ms, `--dur` 120ms, `--dur-slow` 240ms, `--ease`, `--ease-io`, `--stagger` 24ms, `--move` 6px, `--press` .98.

Approved patterns: drawer in, needs-you nudge, running indicator, press feedback. Rule: animate only a real change of state; no idle loops except a working orb. Everything off under `prefers-reduced-motion` and `reduceEffects`. No bounce or elastic easing (the detector flags it).
