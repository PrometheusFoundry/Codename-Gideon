# Integration assessment — icm-architect (RinDig)

- Source: https://github.com/RinDig/icm-architect @ `8bc2f56`, MIT (Jake Van Clief). Method paper arXiv:2603.16021.
- Decided 2026-12-13: **ADOPTED — vendored as a project skill for ATLAS** (`.claude/skills/icm-architect/`). The maintainer asked to install it into the design agent; ATLAS is Gideon's design agent.

## What it is
A single Claude skill (SKILL.md ~13 KB, 4 reference files, 14 templates, 4 standard-library Python scripts). It designs
or restructures a folder, repo or vault into an "ICM workspace": numbered stage folders, a small `AGENTS.md` router,
a `CONTEXT.md` contract per stage (inputs, process, outputs, check), checks written to disk, under ~8k tokens per step.

## Safety (read before vendoring)
- No install script, hooks, MCP server or plugin. Scripts are stdlib Python (`json, os, re, sys, urllib.parse, pathlib`),
  no network calls; `viz.py` writes an HTML page that loads pinned cytoscape and marked from jsdelivr. Ran
  `python3 -I scripts/links.py .` on the skill itself: 18 files checked, 1 "broken" link (a template placeholder, expected).
- Not a second orchestrator: it structures files on request; it does not claim a default role or inject routing.
  Its Restructure mode has its own approval gate (propose a migration map before moving), which Gideon keeps.

## Fit and token cost
- ATLAS gets it as a "when needed" skill (CLAUDE.md table). SCRIBE may use it for the Obsidian vault.
- Only the frontmatter description is in context until it fires. Upstream's is ~95 words; shortened to ~35
  (the one edit to upstream text, plus an appended "Gideon notes" section). Body and references load only when invoked.
- Overlap: Gideon's own handoff/vault conventions. Not applied to Gideon's repo or vault; that needs the maintainer's OK.

## Wiring
`.claude/skills/icm-architect/`, `docs/third-party/NOTICE-icm-architect.md`, CLAUDE.md ATLAS row, AGENTS.md decision entry.
Reference copy without .git at `C:\Users\user\.paddock\ext\icm-architect` (the local machine has no GitHub network from Claude's shell).
