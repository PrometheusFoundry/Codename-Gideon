# Evidence and knowledge engine (SCRIBE and SHERLOCK)

Status: module built and tested (`src/claims.ts`, `tests/claims.test.ts`); NOT wired into SCRIBE or SHERLOCK. Idea source: Lawglass (Apache-2.0), studied as reference, nothing copied.

## What Lawglass does
Gives a model a document, asks for an answer with citations, then checks each citation against the passages the model was shown. An answer that cites nothing is flagged. A pasted sentence can be located in the source and returned with section, version and link. Amended text is shown struck and added, and removed words are never read as current.

## What was built (`src/claims.ts`)
| Need | Function |
|---|---|
| Source-linked answers, line-level references | `checkCitation`: the quote must appear in the named source; exact match gives the line; a match that differs only in spacing, case or quote marks is found-but-not-exact; no fuzzy matching; too-short quotes prove nothing |
| Claim classes | `judge`: **verified** (a fact with a verified quote), **inference** (needs a verified premise), **recommendation** (never a fact), **unverified** (no verified quote), **conflicting** (see below) |
| Evidence confidence | high: two independent sources with exact quotes; medium: one exact; low: normalized only; none |
| Contradiction detection | `findConflicts`: same subject, different value, both verified. Both claims are kept and shown; neither is dropped |
| Provenance and freshness | `Source` carries label, kind, location, retrieval date; `freshness`: fresh, stale or unknown (undated is never fresh) |
| Research report check | `checkReport`: fails when an important fact has no verified source or verified facts conflict; lists stale and undated sources |
| Report rendering | `renderReport`: class, confidence, source label and line next to each claim, plus sources to refresh |

## What it does not do
- It does not fetch or store sources: SCRIBE and SHERLOCK supply `Source` objects (file contents, notes, a fetched page).
- It does not build a retrieval index or a database. Obsidian sync and Graphify are untouched, and no second knowledge store is added.
- It cannot judge whether a true quote supports the claim drawn from it: that stays with the reviewer (CRITIC) and the confidence label says how strong the quote evidence is.
- Contradictions are found only where claims share a `subject`. Free-text contradiction needs a model and is not attempted.

## To wire it (proposed, needs OK)
1. SCRIBE and SHERLOCK reports carry claims as `{kind, text, cites}` lines; `checkReport` runs before the report is accepted.
2. The Knowledge page shows class, confidence and source line; unverified claims are visible as such.
3. Retrieval accuracy measurement: use the evaluation lab's case format with question and expected source, run against the existing vault and Graphify (not built).
