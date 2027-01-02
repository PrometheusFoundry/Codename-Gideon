> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# itechmeat_open-second-brain findings

## 1. Identity
- URL: https://github.com/itechmeat/open-second-brain (git remote origin confirms).
- HEAD: fb77e14 2026-11-21 (plugin.yaml version 1.98.0, so ~100 releases).
- License: MIT ("Copyright (c) 2026 Open Second Brain contributors").
- Stack: TypeScript on Bun (1,652 .ts files under src/, ~483k lines incl. tests/ ~2,260 test files), Python only as a thin Hermes-agent plugin (`__init__.py`, `cli.py`, ~9k lines, mostly tests/python). Deps: proper-lockfile, signal-exit; optional sqlite-vec, jieba, tiny-segmenter. SQLite (bun) index. openspec/ holds spec-driven change records; schemas/brain/ holds 5 small JSON schemas (search-query, retention-review, monthly-review, intent-review, complexity-report); skills/ has brain-memory, open-second-brain, embeddings-setup, decision-model-setup, schema-author, codegraph-partner; hooks/ has 20+ TS hook scripts + hooks.json.
- Matches "Open Second Brain": yes. An Obsidian-vault-based memory layer. Very large feature surface relative to its core idea.

## 2. Purpose and architecture
Memory layer for AI agents living in an Obsidian vault under `Brain/` (README.md; docs/how-it-works.md:20-60). Three entry points sharing one core (`src/core`): two MCP servers (`open-second-brain`, `open-second-brain-writer`, src/mcp), lifecycle hooks (`o2b-hook`, hooks/*.ts), CLI `o2b` (src/cli). Core writes Markdown atomically (src/core/fs-atomic.ts, lock via proper-lockfile) and maintains a rebuildable SQLite+FTS5(+sqlite-vec) index at `.open-second-brain/brain.sqlite`. Learning loop: agent -> `brain_feedback` -> `Brain/inbox/sig-*.md` -> deterministic `dream` pass -> `Brain/preferences/pref-*.md` -> rendered into derived `Brain/active.md` -> injected at SessionStart -> agent reports `brain_apply_evidence` (applied/violated/outdated) -> dream confirms, quarantines, retires. Explicitly "no LLM inside the algorithm" (docs/how-it-works.md:15-20); dream code is counters/thresholds (src/core/brain/dream*.ts, config keys `candidate_threshold`, `stale_evidence_days` at src/core/brain/config-template.ts:187,215).

## 3. Memory lifecycle
- Storage: Markdown + YAML frontmatter in vault (Brain/inbox, preferences, retired, log, .snapshots, pending); JSONL log sidecars sharded per device/day; derived SQLite index and active.md can be deleted and rebuilt (docs/how-it-works.md:30-62).
- Create: `brain_feedback` signals, note tools (caller names path), ingest summary pages, session-log import, handoff notes, lessons, atomic facts, claim ledger (`truth ingest`).
- Retrieve: `brain_search`, `brain_context_pack`, hooks (see 5).
- Update: preferences move through a 5-state machine unconfirmed/confirmed/quarantine/retired with named retire reasons: stale-no-evidence, expired-unconfirmed, rebutted, user-rejected, quarantine-violated, superseded (docs/how-it-works.md:80-125; code dream-plan-retires.ts, apply-evidence.ts, retire-siblings.ts). Pinned prefs skip natural decay.
- Delete: retire (move to Brain/retired/), validity-close, or tombstone (`src/core/brain/lifecycle/tombstone.ts`); snapshot before every dream mutation (`snapshot.ts`, tar.zst, `o2b brain rollback`).

## 4. Provenance, corrections, conflicts, dedup, versioning
- Provenance: `src/core/brain/provenance/` (provenance.ts levels stated > deduced > inferred; page-origin.ts; source-archive.ts; epistemic.ts; content-class.ts). `trust-order.ts:1-10`: trust ordering in recall is DEMONSTRATED but OFF by default (guardrail `provenance_trust_ordering`). Preference provenance in preference-provenance.ts. Every note write is attributed by agent and device (`o2b brain writes`), logged in a hash-chained JSONL log (`src/core/brain/log-chain.ts:1-22`, per-shard chain; markdown twin not chained). Strongest tamper-evidence of the two repos.
- Corrections: `lifecycle/correction.ts:1-28` implements `correct`: default dry run returns blast radius (claim-graph closure of replaced/contested, wikilink mentions, same-entity ledger claims); apply retires targets validity-closed (still servable inside historical window) or tombstoned with `--flatly-wrong`, writes correction events, retargets wikilinks, writes receipts; replay-idempotent. Retired records that recall can still serve are served only beside their correction (README). `temporal-replace.ts`, `validity.ts` give time-windowed truth. This is the best correction model seen.
- Conflicts: rebuttal by opposite-sign signals (dream), `whatContests` claim graph, `hygiene scan` finds contested/duplicate/stale/unused; no auto-resolution of contested claims (operator applies picked findings).
- Dedup: dedup-hash.ts, page-dedup.ts, near-duplicate.ts / near-duplicate-vectors.ts, merge-candidates.ts, idempotency-ledger.ts.
- Versioning: snapshots + rollback, note-history.ts, git integration dir src/core/brain/git, write revert plan (`writes revert`), freeze marker (`freeze.ts`) stops all writers.

## 5. Retrieval
Keyword FTS5 with CJK tokenizers, optional semantic lane (sqlite-vec) and optional relational/graph arm (traversal budgets 8 seeds/4 edges/16 nodes), fusion (src/core/search/fusion.ts), MMR (mmr.ts), recency/activation, optional cross-encoder rerank and "decision model" rerank (LLM, off by default), query expansion, result explanations, compact cards, recall budgets (recall-budget.ts), surfacing gate to avoid re-showing (surfacing-gate.ts). Prompt-time injection is opt-in, bounded, fail-closed with abstain decisions and a confidence floor (src/core/brain/recall-inject.ts:1-20). Embeddings: providers in src/core/search/embeddings: `openai-compat` (recommended, paid unless pointed at Ollama/local), zeroentropy, and a built-in `local-provider.ts` which is only a feature-hashing lexical embedder, NOT semantic (its own header says so). So real semantic search needs an external embedding endpoint (could be local Ollama). Embedding spend is disclosed and consent-stamped (embedding-spend.ts, belief-semantic.ts).

## 6. Multi-agent, continuity, verification, learning
- Multi-agent: one vault, many clients (Claude Code, Codex, Hermes, OpenClaw, opencode, Grok, Cursor, kiro, Copilot, Gemini, Aider, Pi). Shared namespaces (shared-namespace.ts), owner-scope write gate (`integrity.owner_scope_writes`, default off), `Brain/_permissions.yaml` allow/ask/deny per agent/role/target (permissions/), staged review `write_approval.*` into `Brain/pending/` (default off), sub-agent context injection hook (hooks/subagent-inject.ts).
- Continuity: handoff notes deterministic (regex, no LLM) answering asked/done/learned/next (src/core/brain/handoff.ts:1-10); session checkpoints, `continuity/` store, pre/post-compact hooks (hooks/hooks.json has PostCompact, PreCompact, SessionEnd), session-log import and coverage recall under char budget.
- Verification: `hooks/answer-quote-check.ts:1-25` Stop hook checks quoted spans in the final answer against the note they cite or notes injected this session; verdicts verified/not-in-note/source-truncated/...; NEVER blocks, only annotates. `skill-proposal-verifier.ts:1-25` deterministic gate (min 3 evidence, confidence >= 0.55) before a skill proposal reaches the pending queue. Context receipts verification (context-receipts-verify.ts). Not an independent model verifier.
- Learning loop: dream (deterministic) for preferences; skill proposals / lessons promotion (lessons-promotion.ts, skill-proposals.ts, skill-accept-journal.ts) land in pending for human accept; `o2b brain reject` by operator. Preference promotion itself is automatic by thresholds; human approval only where write_approval/pending enabled.

## 7. Model/framework support
Not Claude-only; MCP + hooks + CLI. Claude Code/Codex plugins, Hermes memory provider (plugin.yaml hooks: system_prompt_block, prefetch, sync_turn, on_pre_compress...), OpenClaw in-process. Core algorithm uses no LLM. Optional "decision models" (src/core/decision-model, docs/decision-models.md) call an LLM for rerank/filter, off by default. Local models only via an openai-compat embedding endpoint.

## 8. Dependencies and ops
- Runtime: Bun >=1.1; optional native sqlite-vec. No daemon required (CLI/hook invoked on demand); `watch-runner.ts` exists for optional index watching. No GPU. Windows covered (install/windows.md).
- Hooks: 8 event types in hooks/hooks.json: SessionStart(startup|resume|clear|compact), UserPromptSubmit, PreToolUse, PostToolUse (matcher `*` runs reground-deliver on every tool call), PostCompact, Stop, SubagentStart, SessionEnd. Each spawns `o2b-hook` with 10 s timeout, falls open (`exit 0`) if absent. Per-tool-call process spawn on Bun = latency tax.
- Writes outside vault: `o2b install --target X --apply` edits client configs (Codex, Cursor, kiro, Gemini, etc.) and removes them with uninstall; state in user data dir; `claude-memory` import/manifest reads Claude's own memory files (claude-memory-parser.ts, import-claude-memory.ts).
- Network: only to configured embedding/rerank/research endpoints (SECURITY.md Scope); egress guard (src/core/egress/guard.ts) redacts and refuses truncated-scan exports; no telemetry found (recall-telemetry is local). Secrets: encrypted custody store with `$secret:NAME` references.
- Security posture is strong by design: redactor, egress guard, path-safety.ts, freeze, hash-chained log, tamper-evident writes. Prompt-injection: untrusted-content handling via provenance and content-class modules (docs only partially verified); trust ordering is off by default.
- Maintenance: gigantic code surface for a memory layer (1,652 TS files); frequent releases; high churn risk.

## 9. Demonstrated vs documented-only
| Claim | Status |
|---|---|
| Deterministic dream, preference state machine | Demonstrated (dream*.ts, apply-evidence.ts, config-template.ts) plus docs diagram |
| Correction with blast radius, tombstone vs validity-close | Demonstrated (lifecycle/correction.ts, tombstone.ts) |
| Hash-chained write log | Demonstrated (log-chain.ts) |
| Snapshot + rollback | Demonstrated (snapshot.ts) |
| Answer-quote verification at Stop | Demonstrated (hooks/answer-quote-check.ts), advisory only |
| Skill proposal verifier gate | Demonstrated (skill-proposal-verifier.ts) |
| Handoff notes | Demonstrated (handoff.ts), deterministic regex |
| Local semantic embeddings | Misleading: local provider is a hashing lexical baseline (local-provider.ts:1-15) |
| Trust ordering of provenance | Code exists, default off |
| Staged review / permissions doc | Code exists (pending/, permissions/), default off |
| Real semantic search | Requires external embedding endpoint |
| Independent LLM verifier | None found |

## 10. Reuse verdict for Gideon
- LEARN (strongest match to Gideon's goals of the two repos):
  1. Signal -> rule lifecycle with explicit states, evidence counters, quarantine and named retirement reasons, all deterministic (no LLM spend). Maps to Gideon's human-approved learning loop; REIMPLEMENT idea (M): vault dirs inbox/preferences/retired, `applied/violated/outdated` evidence events, thresholds in a yaml.
  2. `correct` verb: dry-run blast radius, validity-close vs tombstone, never silent overwrite, retired record served only next to its correction. Directly Gideon's correction/conflict requirement. REIMPLEMENT (M).
  3. Hash-chained append log + per-agent attribution + freeze switch for the JSON work ledger (S). Cheap tamper-evidence.
  4. Deterministic handoff note (asked/done/learned/next) without an LLM, which fits the free-model/Qwen routing (S).
  5. Bounded, fail-closed prompt-time recall with abstain and confidence floor, plus a surfacing gate against re-injecting the same note (S-M). Answers "don't flood context".
  6. Answer-quote check as a cheap, deterministic verification hook; only advisory, so for Gideon make it a ledger-visible verdict (S).
  7. Staged pending queue with deterministic verifier gate before human sees skill proposals (S).
- REUSE CODE: no. TypeScript/Bun runtime vs Gideon's Rust core + vanilla TS under Tauri; code is tightly interwoven (67 core dirs); adopting means shipping Bun. Files like log-chain.ts, trust-order.ts, skill-proposal-verifier.ts are small enough to port as ideas.
- REJECT as dependency: running its hooks per tool call, the two MCP servers, and its install writer touching other clients' configs.
- Retrieval on a small GPU: its built-in embedder is not semantic; if semantic is needed point openai-compat at a local model server (small embedder on CPU). FTS5 alone is a fine start.
- Complexity: ideas S-M each; whole system L. Risks: feature sprawl, many default-off features whose interactions are untested for Gideon, Bun dependency, doc claims ahead of defaults (trust ordering, approval staging are off by default).
