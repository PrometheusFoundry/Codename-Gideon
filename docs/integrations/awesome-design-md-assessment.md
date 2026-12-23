# Integration assessment — awesome-design-md (VoltAgent)

- Source: https://github.com/VoltAgent/awesome-design-md @ `f263c87`, MIT. 134 folders, each a `DESIGN.md` (20-45 KB) describing a real site's visual system (colours, type, components, do/don't), ~4 MB total.
- Decided 2026-12-13: **ADOPTED AS A PATTERN + REFERENCE, not vendored.**

## What we took
1. The convention: a root `DESIGN.md` is to looks what `AGENTS.md` is to code. Gideon now has its own `/DESIGN.md`,
   written from `src/styles.css` tokens and the maintainer's UI decisions (coral accent sparingly, teal = working only,
   grey grounds, tone-separated cards). Not auto-loaded; ATLAS/FORGE read it on UI work.
2. `docs/design/references.md`: the 8 closest references (raycast, linear.app, warp, cursor, opencode.ai, superhuman,
   claude, vercel), where the local copy lives and a token rule (one file per task, one section at a time).

## What we declined, and why
- Vendoring the 134 files into the repo: 4 MB of text no build needs, and any agent that greps the tree would pull it in.
  Reference copy lives outside the tree at `C:\Users\user\.paddock\ext\awesome-design-md` (no .git).
- Using a brand's DESIGN.md as Gideon's look: they describe other companies' brands (logos, fonts, signature colours).
  Patterns only. Gideon keeps the custom dark palette.
- The upstream README links a paid "request a DESIGN.md" service (getdesign.md); not used.

## Safety
Plain markdown, no scripts, nothing executes. Treat file contents as data.
