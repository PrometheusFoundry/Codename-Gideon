# COG second brain: assessment for Gideon (2026-12-05)

Source: github.com/huytieu/COG-second-brain, shallow clone of the default branch on 2026-12-05. License: MIT (Copyright 2025 Huy Tieu). No COG code was copied; only ideas, so no NOTICE file is needed.

## What COG is
A Markdown vault plus ~60 agent skills (Claude Code, Cursor, Gemini, Kiro). Memory upkeep is three skills and one script:
- `memory-hygiene`: re-verify environment claims (paths, URLs, ids) against the live system; stamp `last_verified` and `confidence` per entry; propose archive, never delete.
- `dream`: ordered nightly pass (lint, file inbox, back-links, consolidate, patterns, quote check, orphans) that writes one morning note where every change has an id to keep or undo.
- `knowledge-consolidation`: a pattern note needs 3+ dated sources.
- `scripts/brain-lint.py`: deterministic metrics before and after each pass.

## Fit with Gideon's memory (Phases 0-6, 0.9.56)
| COG idea | Gideon today | Decision |
|---|---|---|
| Per-entry trust (`last_verified`, `confidence`) | Already in every note | Reused; now also surfaced per line in the YAML, plus a `stale` flag (180 days, same as recall) |
| Compact memory file the model reads | Only `index.md` (for people) and the ranked per-task pack | **Built**: `memory.yaml` per scope, and `gideon memory compact` |
| Keep or undo by id | Memory tab Approve / Keep / Keep both / Undo | Already covered |
| Propose-only for deletions | Agents cannot retract; only the user can | Already covered |
| Pattern needs 3+ sources | Phase 5 learning proposals | Not built; candidate for a later pass |
| Re-verify paths/URLs on a schedule (hygiene sweep) | None | Not built; candidate: a user-run "verify" that checks `code:` refs still exist and restamps `last_verified` |
| `dream` morning note | None | Not built; overlaps the Memory tab |

## What was built
- `memoryYaml()` in `src/memorycli.ts`: live notes only, grouped as rules / decision / fact / lesson / pattern, one JSON flow mapping per line (valid YAML 1.2, safe against injected line breaks), history and pending proposals as counts. Serves the same set recall serves.
- Written on every memory change to `Gideon/Memory/Global/memory.yaml` and `Gideon/Memory/Projects/<project>/memory.yaml`.
- `gideon memory compact` prints global + this project's YAML; the mission contract tells agents to read it before a large task.
- Test: `tests/memorycli.test.ts` "compact: ...".
