# ASD-STE100 skill assessment for Gideon (2026-12-05)

Source: github.com/danyuchn/asd-ste100-skill. Shallow clone, HEAD `c5026c9e262e62bf8c500a46a195a92b2469765f`. License: MIT (Copyright 2026 Dustin Yuchen Teng).

Decision: **ADOPTED (ideas only).** Gideon adapts the structural rules into an advisory check. No upstream code is copied into Gideon.

## What it is
A Claude Code plugin named `asd-ste100`, version 0.4.1 in `plugin.json` and in the SKILL.md metadata. It teaches an agent to rewrite English that another agent or system must parse. It has three parts:
- `SKILL.md`: rewrite rules and two modes (strict, and STE-flavored for prose).
- `references/writing-rules.md`: a summary of the ASD writing rules.
- `scripts/ste-lint.py`: a deterministic linter, 3698 lines, standard library only.

The plugin ships no hooks and no MCP server. It does not ship the ASD approved dictionary. ASD restricts reproduction of that dictionary.

## Files read
- `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`
- `SKILL.md` (front matter and the first 60 lines, plus a search for install or network lines)
- `README.md` (install and licence sections)
- `scripts/ste-lint.py` (imports, the `RULES` table, the `main()` function, file I/O)

Not read in full: `references/writing-rules.md`, `examples/*.md`.

## Linter facts (read only, no execution)
- Imports: argparse, bisect, contextlib, html.entities, io, json, os, re, sys, tempfile, unicodedata.
- A search found no `subprocess`, `socket`, `urllib` or `requests` use.
- File writes happen only inside `selftest()`, in a temporary directory.
- Without file arguments, the linter reads stdin. With file arguments, it reads those files.
- Rule IDs include `semicolon`, `phrasal-verb`, `marketing-adjective`, `nominalization`, `passive-voice`, `present-perfect`, `long-sentence` and `dangling-conjunction`.

## Risks
- Security: low. The main path only reads text. Nothing in the clone was executed.
- Licence: MIT. Compatible with Gideon's use.
- Coverage: the dictionary is absent, so lexical rules stay advisory. Only structural rules are checkable.
- Fit: Gideon uses 5 checks, not the full rule set. This is intentional. Gideon's sentence cap is 25 words. Upstream uses 20 for instructions and 25 for descriptions.
- Install scope: the plugin adds a third-party skill to a user's Claude Code. That is the user's decision.

## Gideon status
- `steAdvice()` exists in `src/memorycli.ts` (line 32). Its header credits this repo.
- `steNote()` is called from the memory propose path (line 177). The output is advisory. It does not block writes.
- These changes are uncommitted in the working tree.
- Tests for `steAdvice`: NOT RUN in this assessment.

## Decision
- Ideas and `steAdvice`: **ADOPTED.**
- Plugin install: **OPTIONAL**, user action only. Gideon does not install it.

## Commands the user can run (not run by SCRIBE)
```
claude plugin marketplace add danyuchn/asd-ste100-skill
claude plugin install asd-ste100@asd-ste100-skill
```
Run these from a normal terminal, not from a Claude Desktop session (see `CLAUDE.md`, install safety).

## Verification status
- Clone HEAD: VERIFIED with `git rev-parse HEAD`.
- Licence text: VERIFIED by reading `LICENSE`.
- Linter self-test (`ste-lint.py --selftest`): NOT RUN. Code in the clones was not executed.
- Facts from the brief that did not match the clone: none found.

## Attribution
See `docs/third-party/NOTICE-asd-ste100-skill.md`.
