---
title: Second-brain implementation plan
date: 2026-11-22
status: PROPOSED, awaiting the maintainer's approval. Nothing below has been built.
approach: A (lightweight, Gideon's own components) — see gideon-memory-architecture.md Part 3
related: [gideon-memory-architecture.md, second-brain-decisions.md, second-brain-comparison.md]
---

# Second-brain implementation plan

Order follows the brief (memory reliability, retrieval, continuity, verification, learning, optimisations) with one change: a small Phase 0 first, because two defects in today's patterns memory would otherwise be carried into the new design.

One phase at a time. Each phase is its own branch, its own commit series, its own review, and ships in its own build. No phase changes more than one of: the memory store, the prompt contract, the UI.

Shared rules for every phase:
- New logic goes in pure modules under `src/` with tests in `tests/`, as `TESTING.md` requires (no DOM, no `@tauri-apps` imports in the module, erasable TypeScript only).
- Gates: `npx tsc --noEmit` exit 0, `npm test` all pass, `npm run check` (repo + vault) no new FAIL, `cargo test --lib -j 1` when Rust changes.
- Crew: FORGE (`coder`, Sonnet) writes; SENTINEL (`tester`, Haiku) runs gates; SENTINEL `reviewer` (Sonnet) reviews against the ACs; CRITIC (NVIDIA `strong`) gives the cross-family advisory review on memory-write and parsing code; AEGIS (`security`, Sonnet) on Phases 1 and 2; SCRIBE (`docs`, Haiku) updates docs and the vault; RELEASE builds and installs with the backup steps in `CLAUDE.md`. Opus only for GIDEON and a risky-change second review.
- Every phase ends with: vault task note, `Decisions.md` entry if a decision was approved, HANDOFF.md "Current state", the TESTING.md "Last recorded run", and a commit (pushed only when the maintainer says so).

## Phase 0. Fix the existing patterns memory (S, about half a day)

- **Adds:** per-project patterns in the vault; a validation step for pattern entries.
- **Files:** `src/mission.ts` (`writeRunLog`, lines ~512-528: write to `Gideon/Projects/<Project>/Patterns.md` and `Gideon/Projects/<Project>/Runs/`, not one shared file); contract text for the pattern entry (lines ~107-109); a tiny pure helper `src/patterns.ts` that rejects entries with brief boilerplate (`Constraints:`, `Ownership:`, `Done when:`) or over 6 lines.
- **Vault:** move the one existing Patterns entry under `Projects/Paddock/` (Gideon's project area) after cleaning it; refresh `Home.md` and `Architecture.md`, which describe a pre-rename Gideon.
- **Dependencies:** none.
- **Tests:** `tests/patterns.test.ts` (boilerplate rejected, length cap, project path built safely from a board name).
- **Risks:** run logs move folder; the Knowledge page lists notes recursively under `Gideon/`, so they still appear.
- **Benefit:** stops cross-project data loss and polluted entries now.
- **Acceptance:** two projects finishing missions leave two separate vault Patterns notes; a boilerplate entry is refused with a logged reason; Home and Architecture match the code.

## Phase 1. Memory reliability and source attribution (M, 2-3 days)

- **Adds:** `src/memory.ts`: the record schema in the architecture doc §2.3, frontmatter parse and serialise (reuse `frontmatter()` from `src/agents.ts` if it covers nested keys, else a small strict parser), validation rules, secret redaction (reuse `SECRETS` from `src/outcomes.ts`), dedup by `subject`, supersede, conflict, retract, and event-log rows with `prev_hash`.
- **Access:** `gideon memory propose|get|correct|conflicts` verbs in the local API switch in `src/main.ts` (next to `llm`, `worker`, `check`), writing through the existing `write_file` / `read_text` commands, so `scope.rs` keeps enforcing the vault root.
- **Contract:** in `src/mission.ts`, replace "quick-edit appends to patterns.md" with "propose lessons and facts with `gideon memory propose`, giving the source". Patterns entries become `type: pattern` memory.
- **Vault:** `Gideon/Memory/Global/`, `Gideon/Memory/Projects/<P>/`, `Gideon/.memory/events.jsonl`, `Gideon/Memory/README.md` (what each status means).
- **Migration:** a one-off user action, command palette (Ctrl+Shift+P) "Migrate patterns" (dry run first, asks before writing; runs in the Rust core since 0.9.61, was `scripts/migrate-patterns.mjs`; deliberately not a `gideon memory` verb, so no agent can run it) turns existing Patterns entries into `proposed` memory notes with `source.kind: agent`.
- **Dependencies:** none.
- **Tests:** `tests/memory.test.ts`: required fields; `instruction` without `approved_by` stays proposed; `verified` without evidence becomes `inferred`; same subject and value merges; different value with weaker evidence opens a conflict and touches neither note's body; stronger evidence supersedes and links both ways; retract keeps the file; secrets redacted; event rows chain; one session's repeated citations count once; oversize notes refused.
- **Risks:** frontmatter parsing edge cases (quoted colons, lists); concurrent writes from two consoles (mitigate with the same append pattern `outcomes.ts` already tests for concurrency); agents ignoring the new verb (the contract test in `tests/mission-contract.test.ts` checks the text is present; Phase 3 adds a post-task check).
- **Benefit:** every durable memory has provenance and status; nothing is silently overwritten; history is reversible.
- **Acceptance:** all tests pass; a live mission that proposes a lesson produces a note with complete frontmatter and an event row; a deliberately conflicting proposal shows up in `gideon memory conflicts` and changes no existing note; AEGIS review has no blocking finding.

## Phase 2. Shared agent memory and retrieval (M, 2 days)

- **Adds:** `src/recall.ts` (filter, rank, budget, envelope; pure); `gideon memory search`; automatic context pack in `give()` (`src/mission.ts:313`), `planPrompt` (`src/orchestrator.ts:74`) and the pipeline spec stage; a generated `Gideon/Memory/index.md` (one line per note) refreshed on write.
- **UI:** a Memory tab on the Knowledge page (`src/command.ts`, Knowledge page around line 819): filter by project and status, conflicts queue with "keep A / keep B / both valid (different scope) / retract", undo a supersede from the event log.
- **Dependencies:** none. No embeddings.
- **Tests:** `tests/recall.test.ts`: superseded, retracted and unapproved rules never returned; project scope respected; budget never exceeded; conflicted items carry a warning; envelope text present; ranking prefers verified and fresh; stable order for equal scores. A small fixture vault of ~40 notes with 10 labelled queries; record hit@5.
- **Risks:** a noisy pack costs tokens on every task (cap at ~1,500 tokens, measure in the Usage page); stale verified notes (freshness penalty, Phase 6 hygiene).
- **Benefit:** agents stop rediscovering; Team run and the pipeline get the same knowledge as GIDEON.
- **Acceptance:** hit@5 ≥ 8 of 10 on the fixture queries; pack ≤ 1,500 tokens in every test; on a live task the mission transcript shows the pack and a sub-agent brief quotes a relevant memory line; the conflicts queue resolves a conflict end to end in the app.

## Phase 3. Task continuity and session handoffs (M, 2-3 days)

- **Adds:** `src/taskrecord.ts` (pure): builds a task record from a mission (`c.subs`, verdict, summary), a Team run (`Run.workers`) or a pipeline run; wires `taskstate.ts` into mission status changes (first runtime use of it); renders the vault task note from `Templates/Task note.md` with a "Next action (resume cold)" block.
- **Triggers:** mission end, failure, stop, the 3h15 handoff step (`src/mission.ts:482-490`), app restart with an orphaned mission (liveness), and an agent-to-agent console handoff (`src/main.ts:1276-1308`) which is logged to the record.
- **Continue from handoff:** `CONTINUE_TASK` (`src/mission.ts:202`) reads the newest open task note first, then HANDOFF.md. HANDOFF.md gets a generated "Current state" block at the top; its history stays.
- **Files and commits:** the record captures `git diff --stat` and new commit hashes through the existing `run_cmd` (read-only git commands already allowed).
- **Dependencies:** Phase 1 (lessons from a task go through `memory.ts`, not into the task note's body as knowledge).
- **Tests:** `tests/taskrecord.test.ts`: record from fixtures for each of the three engines; illegal state transitions rejected; note rendering stable; "next action" always present for non-terminal states; a stopped-at-cap mission produces a resumable note.
- **Risks:** touching `mission.ts` status handling, which has had turn-end bugs (`HANDOFF.md` "Fixed bugs"); keep the change additive and covered by the recovery drills in `tests/recovery.test.ts`.
- **Benefit:** a new session, a different agent, or the maintainer can resume from one note; task state and knowledge stay separate.
- **Acceptance:** kill Gideon mid-task, restart, press Continue: GIDEON names the task, done items, files changed and the next step from the note without reading the whole HANDOFF.md; a finished task's note lists request, implementation, files, tests and results, incomplete items, commit or "not committed", and doc links.

## Phase 4. Independent verification (S-M, 1-2 days)

- **Adds:** numbered acceptance criteria in briefs (contract text and Team run `planPrompt` field `acceptance`); `EVIDENCE AC-n | PASS|FAIL | observation | artifact` rows in tester and reviewer prompts (ROSTER in `src/mission.ts`); `evidence.ts` closure rule (every AC has a PASS for "done (verified)"); reviewer briefs carry paths and ACs, not the coder's summary; the cross-family advisory review becomes mandatory for memory-write, network, parsing, credential, hook and subprocess changes.
- **Dependencies:** Phase 3 (evidence rows are stored in the task record).
- **Tests:** extend `tests/evidence.test.ts`: missing AC row means unverified; any FAIL means failed; rows parsed only from verifier agents; legacy "pass / SPEC: pass" still works when a brief has no ACs.
- **Risks:** stricter labels will mark more tasks "done (unverified)" at first; that is the intended signal. Prompt length grows a little.
- **Benefit:** "done" means each stated criterion was observed by someone other than the author.
- **Acceptance:** a seeded task with 3 ACs where the coder skips one ends "done (unverified)" naming the missing AC; a passing run shows 3 PASS rows in the task note.

## Phase 5. Controlled learning and skill improvement (M, 2-3 days)

- **Adds:** `src/learning.ts` (pure): signal intake (chat corrections by regex then free `light` model when ambiguous; recurring reviewer or tester failure kinds from the outcomes log; self-assessment answers), thresholds (3+ independent signals across 2+ tasks or sessions), conflict check against approved rules, suppression list, proposal note rendering, applied/violated tracking, retire proposals.
- **Vault:** `Gideon/Memory/Inbox/` (signals), `Gideon/Proposals/` (one note each, with evidence links and the exact change).
- **UI:** Approve / Edit / Reject on the Knowledge page Memory tab. Approve writes an `instruction` memory with `approved_by`, or opens a diff for `AGENTS.md`, the contract, or a skill draft in `~/.claude/skill-proposals/`, which goes through a normal commit.
- **EVOLVE:** gets a ROSTER-backed duty (runs the learning pass after each N tasks, on a free model for drafting only).
- **Dependencies:** Phases 1-3.
- **Tests:** `tests/learning.test.ts`: one signal never proposes; three from one session never propose; a rejected proposal is suppressed until evidence doubles; a proposal contradicting an approved rule is flagged, not raised; violated-twice raises a retire proposal; no file outside the vault is written without an approval event.
- **Risks:** false-positive correction detection (thresholds and human approval contain it); proposal fatigue (cap open proposals at 5).
- **Benefit:** Gideon improves from repeated corrections while the maintainer keeps control of every permanent change.
- **Acceptance:** replaying a fixture of 6 sessions with the same correction three times produces exactly one proposal with three evidence links; approving it changes behaviour in the next mission (the rule appears in the pack); rejecting it suppresses it.

## Phase 6. Optional optimisations, only with evidence

Each needs a measured reason from Phases 2-5 before it starts.
- **Memory hygiene job:** re-check `last_verified` claims that point to files, commands or URLs with deterministic probes; propose archive, never delete (COG memory-hygiene, Agent Second Brain dedup pattern).
- **Recency tiers:** demote unused notes out of the default pack (Agent Second Brain decay; core notes never demoted).
- **Local embeddings:** only if hit@5 falls below target as the vault grows. CPU embedding through the existing local model server, cached per note hash, as one more ranking signal in `recall.ts`.
- **Vault lint:** extend `scripts/check.mjs` with broken `supersedes` links, orphaned conflicts, task notes claiming unknown commits.
- **Hash-chain verification:** a check that `events.jsonl` is unbroken.

## Milestones

| Milestone | Phases | Visible result |
|---|---|---|
| M0 | 0 | Patterns stop overwriting; vault Home and Architecture correct |
| M1 | 1 | Every new memory has provenance and status; conflicts queue exists (CLI) |
| M2 | 2 | GIDEON, Team run and pipeline start every task with relevant memory; Memory tab |
| M3 | 3 | Resume after a crash or cap from one task note |
| M4 | 4 | "Done" means every acceptance criterion was independently observed |
| M5 | 5 | First learning proposal approved or rejected in the UI |

## What needs the maintainer

- Approval of Approach A and of this phase order (or changes to it).
- Permission to commit these research docs to a branch and open a draft PR on `Codename-Gideon`.
- Permission to write the research summary note and a "Proposed" entry into the vault now (the docs above stay the authoritative text).
- Per phase: the go to build and install, as today.
