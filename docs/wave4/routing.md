# Wave 4 routing (DISPATCH proposal)

Status: PROPOSED. GIDEON decides. Read: AGENTS.md, src/models.ts, src/router.ts, docs/wave4/usage-requirements.md, docs/wave4/evolve.md. NOT RUN: no tests, build or model calls. Effort is advisory; no effort setting is verified in the repo. GIDEON runs on claude-opus-5-5.

| Task | Agent (model) | Effort | Why | Group | Fallback if Claude 5-hour limit |
|---|---|---|---|---|---|
| w4-1 usage data module | coder (claude-sonnet-5-5) | medium | New pure logic: grouping, fresh/cached, cost, parseUsageLog. Not mechanical, so not quick-edit. | A | Checkpoint per file (EVOLVE 5), resume after reset. No free model for code. |
| w4-2 usage UI | coder (claude-sonnet-5-5) | medium | Page, top-bar cell, home card in command.ts, main.ts, styles.css. Needs w4-1 exports. | B | As w4-1. Sole styles.css editor this wave. |
| w4-3 direct local model server log (R5) and fallback record (R6) | coder (claude-sonnet-5-5) | medium | Edits router.ts ollama() and askTier/askChat. Network/IPC code, so coder not quick-edit (AGENTS). Blocked until Q3 is answered. | B | Resume after reset. Not qwen3.5:0.8b (too small for this; UNVERIFIED for code). |
| w4-4 open defects (mission.ts) | debugger (claude-sonnet-5-5) to reproduce, then coder (claude-sonnet-5-5) to fix | medium | Reproduce before fixing (SHERLOCK rule). Wave-1 majors were verdict-parsing bugs, so fix the shared parser once. | A | Repro notes checkpointed, resume after reset. |
| w4-6 usage tests | coder (claude-sonnet-5-5), not the w4-1 author | medium | Hand-computed fixtures for R1-R6 need judgement. Test-first from usage-requirements ACs. Existing tests are not weakened. | C | Resume after reset. tester (haiku) may run tests, not write them. |
| w4-7 security review (R9, logging, key handling) | security (claude-sonnet-5-5), read-only | low-medium | Read-only threat review of the diff, plus the R9 grep. | D | Read-only; re-run from the diff after reset. Escalate to architect (claude-opus-5-5) only for a blocking finding with no clear fix. |
| w4-8 independent review | CRITIC: `paddock llm strong` (nvidia/nemotron-3.5-lightning-30b-a3b, reasoning off), diff pasted in | medium | AGENTS.md: CRITIC uses a different family from the author. Authors are Claude, so NVIDIA strong is the registry route. Needs user OK first (see note 3). | D | No OK or call fails or empty: split the diff into smaller chunks; else architect (opus) pass, labelled same family, not independent. |
| w4-9 perf measurement | tester (claude-haiku-5-5) runs deterministic commands | low | Measurement is deterministic. Baseline now on 0.9.41; after-run post-build. | A (baseline), E (after) | GIDEON runs the same command directly. |
| w4-10 build and install | release (claude-haiku-5-5) runs commands; user approves install | low | Deterministic: stop Langflow, check 3 GB commit, scheduled-task install, boards.json check. | E, alone | Resume after reset. If install breaks: phoenix (claude-sonnet-5-5) restores from ~/.paddock. |
| w4-11 docs and Obsidian | scribe via docs (claude-haiku-5-5) | low | Extends existing vault notes; mechanical. HANDOFF must name actual worker models (EVOLVE 6). | F | Resume after reset. NVIDIA general only for prose with no code pasted, and only if the user agrees. |

Notes
1. Order: A (w4-1, w4-4, w4-9 baseline) then B (w4-2, w4-3) then C (w4-6) then D (w4-7, w4-8) then E (w4-10, then w4-9 after) then F (w4-11). At most 3 workers at once (cap 4, EVOLVE 5).
2. One owner per file: styles.css = w4-2; router.ts = w4-3 (R5 and R6 both live there); mission.ts = w4-4. w4-1 reads mission.ts totals() only; re-run its tests after w4-4.
3. NVIDIA is text-only, no file or tool access. Sending the diff to NVIDIA (w4-8) sends private code out. AGENTS.md documents this for CRITIC, but I found no recorded user decision that specifically allows private code to go to NVIDIA. GIDEON should ask the user once before w4-8 uses it.
4. Independence: CRITIC on opus or sonnet is the same family as the Claude authors, so it is not fully independent. Only NVIDIA strong is a different family, and it is weaker on long diffs (minimax took 122 s on a 3.5k-token review; lightning needs reasoning off).
5. Free fallback: freeproxy sends claude to qwen3.5:0.8b, then NVIDIA. No evidence of code quality for these, so no code edits, reviews or security passes on them. Preferred fallback: checkpoint and wait for reset.
6. Gaps: w4-5 is not in the request, so it has no route. The defect list for w4-4 is not in the files I read. Q1 (page location) and Q2 (cost estimate) are open; Q2 affects w4-1. Q3 blocks w4-3.
7. Haiku only for deterministic or mechanical steps. Opus is not used by default; it is the escalation tier. Opus-family reviewers are not independent of Claude authors (note 4).
8. Untracked and not touched: docs/wave4/ (other than this file) and tests/recovery.test.ts. Nothing is committed or pushed (project rule).
