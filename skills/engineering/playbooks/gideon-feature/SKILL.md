---
name: gideon-feature
description: Add new behaviour to Gideon test-first, in the smallest change that fits the existing architecture.
---
# Feature

1. **Place it.** Find the feature in the map; if none fits, add a feature file in the same change. New logic goes in a pure module under `src/` that needs no DOM and no Tauri; UI and native calls stay thin.
2. **Tests first.** Write the failing tests for the behaviour and the edge cases (empty, huge, hostile input).
3. **Smallest change.** Reuse the helper the map names. If you need a second way to do something that already exists, change the first instead.
4. **Respect the layers.** `gideon-verify arch` must pass; do not add an exception to make it pass without a stated reason.
5. **Update the map.** Files, access path and how to verify. Run `map check`, then `map update` after you have read the map against the source.
6. **Prove.** `node scripts/gea.mjs verify --profile standard --task <id>`; for UI work also `gideon-verify runtime`.

Handoff lists the evidence record and anything the verification could not cover (native commands, the Tauri window).
