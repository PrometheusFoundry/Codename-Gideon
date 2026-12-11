# Licence and attribution

This is an engineering assessment, not legal advice. Have a lawyer confirm before shipping any copied third-party material.

Status: 2026-12-11. Author: SCRIBE (Sonnet). Licence files were read from the upstream clones; third-party notice lists were read from `NOTICE` files. Dependency licences (npm, pip, jars) were NOT checked. Provenance and scan results: `UPSTREAM_AUDIT.md`.

## Confirmed licences (read from the clones)

| Repo | Commit | Licence file | Copyright line | Notice file |
|---|---|---|---|---|
| mstack | 843dd94e | `LICENSE` Apache-2.0 | "Copyright 2026 mubeda" | No root NOTICE. Per-skill `THIRD_PARTY_NOTICES.md` |
| pstack | 9fa04c93 | `LICENSE` MIT | Copyright (c) 2026 Lauren Tan | None |
| gstack | c5ac3d0d | `LICENSE` MIT | Copyright (c) 2026 Garry Tan | `NOTICE.md` plus `licenses/` |
| astack | e4c45537 | `LICENSE` MIT | Copyright (c) 2026 Alex Vakhitov | `NOTICE` |

## Third-party material inside the upstreams

- gstack, Apache-2.0: material derived from impeccable (Paul Bakaus, github.com/pbakaus/impeccable). Modified files: `lib/design-catalog.ts`, `scripts/resolvers/design.ts`, `design-consultation/sections/proposal-and-preview.md.tmpl`. One unmodified file: `test/fixtures/impeccable-antipatterns.json`. Licence text: `licenses/Apache-2.0.txt`. `NOTICE.md` says each modified file carries a change notice.
- gstack, MIT-derived: `licenses/` holds texts for Elaya, Hallmark contributors, Julien Thibeaut (ibelick), Lauren Tan (pstack), Nico Bailon (skill-diet) and Theo Browne (tstack). The Elaya and Hallmark derivations are listed in `NOTICE.md` (design-html, design-review, design-motion, `lib/design-lint`, motion capture and encode).
- astack, MIT: `NOTICE` lists material adapted from pstack (Lauren Tan, 27 paths including agents `comment-judge` and `delegate`, skills `plan`, `interrogate`, `mode`, `show-me-your-work`, `swarm`), mattpocock/skills (Matt Pocock: `code-review`, `codebase-design`, `coding-rules`, `diagnosing-bugs`, `domain-modeling`, `grilling`, `plan`, `reflect`, `setup`, `tdd`, `write-docs`, `write-ticket`), cursor-team-kit (Cursor: `control-cli`, `control-ui`, `deslop`) and tstack (Theo Browne: `babysit-pr`, `council`, `file-pr`, `full-send`, `full-stop`, `leaving-pr-comments`, `modernize`, `sol-loop`, `takeover`). It also bundles `yaml` 2.9.1 (ISC) in `bin/astack.js`, and uses an STE word list that is its own work (ASD-STE100 is a trade mark, not shipped).
- mstack, Apache-2.0: three Anthropic `skill-creator` files copied unchanged (`aggregate_benchmark.py`, `generate_review.py`, `viewer.html`) plus that project's `LICENSE.txt`, under `plugins/mstack-skill-creator/skills/mstack-skill-creator/scripts/vendor/anthropic-skill-creator/`. Other items in its notices are adapted methods rewritten in its own words.
- pstack: `assets/logo.png`, `mirror-assets/*.svg` (Plannotator and Inbox sponsor images) and `docs/guide/images/*.jpg` have no declared licence. UNVERIFIED. Do not copy them.

## Obligations

| Action | MIT (pstack, gstack, astack) | Apache-2.0 (mstack, gstack impeccable files) |
|---|---|---|
| Reimplement the concept in our own code and words | No licence obligation. Credit is courteous. | Same. |
| Copy or adapt a file | Keep the copyright and permission notice with the copy. | Keep the licence text, keep copyright, patent and attribution notices, mark files you changed, carry any upstream NOTICE text that applies (Apache-2.0 section 4). |
| Copy a file that is itself derived (astack skills, gstack design files) | Carry the notice of the original author too, not only the repo's. Example: astack `tdd` is adapted from mattpocock/skills, so the Matt Pocock MIT notice applies, not only astack's. | Same, plus the impeccable Apache notice for gstack design files. |
| Copy pstack images | Not allowed on current evidence (no licence). | n/a |

Practical rule for Gideon: prefer reimplementing from the idea in our own words. If a file is copied, record it in the provenance record below in the same commit.

## Gideon's own licence

ABSENT. There is no `LICENSE` file at the repo root of this worktree, `package.json` has `"private": true` and no `license` field (`package.json:3`), and `src-tauri/Cargo.toml` (name `gideon`, version 0.7.0) has no `license` key. I found no `license` key in any Cargo.toml within depth 3. With no licence, default copyright applies and nobody else may reuse the code. Choose a licence before any copied Apache-2.0 or MIT file is shipped in a distributed build. MIT and Apache-2.0 material can be combined with either a permissive or a proprietary Gideon licence provided the notices are kept. That is a decision for the user.

## Provenance record template

Add one row per upstream item that was copied, adapted or used as a concept. Keep the table in this file or in `docs/integrations/PROVENANCE.md`, not both.

| Capability | Upstream repo and path | Upstream commit | Gideon path | Treatment (copied / adapted / concept) | Upstream licence and copyright | Notice carried (file and line) | Date, who, approved by |
|---|---|---|---|---|---|---|---|
| example: handoff check | mstack `plugins/mstack-handoff/skills/mstack-handoff/scripts/check-handoff.mjs` | 843dd94e | (future path) | adapted to TypeScript | Apache-2.0, mubeda | (to be filled) | (to be filled) |

The example row is a template, not a record of a real copy. Nothing from any upstream has been copied into Gideon.

## Not verified

- Dependency licences (commander, fast-check, Playwright, TLC jar, and all npm trees).
- gstack `licenses/*.txt` bodies beyond the first copyright line.
- Whether the unmodified/modified claims in `NOTICE` files match the files themselves.
- Patent, trade mark and terms-of-service questions (ASD-STE100 trade mark is noted by astack; not assessed further).
