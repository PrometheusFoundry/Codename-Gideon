# MUSE weekly design intelligence

Reuses the existing reference-repository runner (`scripts/refwatch.mjs`); no second scheduler. It clones and updates reference repositories OUTSIDE the Gideon tree, fast-forward only, push disabled, one run at a time. It never changes production code or dependencies.

```
npm run design:refwatch -- status
npm run design:refwatch -- run          # check upstream, update clean clones, write the weekly report
npm run design:refwatch -- prompt --json  # the read-only analysis prompt for a Sonnet pass
```
`design:refwatch` points the runner at `docs/design/library/registry.json`, reports to `docs/design/library/weekly/`, and its own state folder, so it never mixes with the ChiefGyk3D list.

Each week MUSE (via GIDEON): 1 check upstream changes and releases, 2 read the useful diffs, 3 note security and compatibility concerns, 4 evaluate new components and techniques, 5 update local clones (done by the runner), 6 propose selective adoptions (a PR, never an automatic merge or dependency bump), 7 write the result into `library/decisions.md`, 8 report to GIDEON.

Scheduling: a person turns the weekly run on (same as the existing weekly upkeep). Until then it runs on request.
