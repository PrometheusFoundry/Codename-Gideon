---
id: assurance
name: Engineering Assurance page
files: src/assurance.ts, src/geaevidence.ts
tests: tests/assurance.test.ts, tests/geaevidence.test.ts
verify: node scripts/gea.mjs verify --profile quick --task assurance
nav: assurance
---

# Engineering Assurance page

## Purpose

Shows, per open project, what GEA verification last ran: the latest verdict, failing and not-run checks, whether the evidence chain is intact, and when. Read-only, only real records.

## Where it lives

- `src/assurance.ts` (pure row building, sorting and the table HTML)
- `src/geaevidence.ts` (record summary that also feeds the mission verdict)
- page, panel and loader in `src/command.ts` (`loadAssurance`, `assurancePanel`); nav entry in `src/nav.ts`

## How it works

On opening the page (and at most every 30 s) `loadAssurance` lists `<project>/.gea/evidence/*.json`, reads the newest 30, and asks `node scripts/gea.mjs report --verify` for the chain verdict; exit 0 is intact, 1 broken, anything else is shown as not re-checked. `assuranceRow` and `sortRows` turn that into table rows.

## How to access

Sidebar, Knowledge group, "Assurance" (no number key), or the command palette entry "Go to Assurance".

## Dependencies

`.gea/` records written by `scripts/gea.mjs` in each project; the native `list_dir`, `read_text` and `run_cmd` commands.

## How to reproduce

Run `node scripts/gea.mjs verify --profile quick` in a project, then open the page. With no records it says so.

## How to verify

`node --test --experimental-strip-types tests/assurance.test.ts tests/geaevidence.test.ts`, then `gideon-verify runtime` (the page renders with the stubbed native layer, so it shows the empty state).

## Gotchas

- Evidence is per machine and per project; a project without `scripts/gea.mjs` shows "chain not re-checked".
- The page never decides acceptance. GIDEON does.
