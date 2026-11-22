> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# akitaonrails_ai-memory findings

## 1. Identity
- URL: https://github.com/akitaonrails/ai-memory . NOTE: the user typed github.com/akaitonrails/ai-memory, which does not exist; real owner is akitaonrails (Fabio Akita).
- HEAD: 6a14185 2026-11-19 (version 3.5.1 per Cargo.toml workspace deps).
- License: MIT (LICENSE, "Copyright (c) 2026 Fabio Akita").
- Stack: Rust workspace, 11 crates (core, store, wiki, hooks, mcp, llm, consolidate, workstream, web, cli, test-support), ~684k lines of .rs (a lot of it inline tests; server.rs alone has 29k+ lines). SQLite via rusqlite+refinery (112+ migrations, V01..V112), axum HTTP, rmcp MCP server, candle for local embeddings. Shell/PowerShell hooks in hooks/<harness>/ for ~20 harnesses; plugins/claude-code, plugins/codex.
- Matches description "AI Memory: persistent memory for AI coding agents": yes, and it is far larger than a "memory" library: it is a server product with multi-user auth, web console, managed workstreams, auto-improve loop.

## 2. Purpose and architecture
Long-term memory + cross-agent handoff for coding agents. Flow (README "How it works"): capture (lifecycle hooks POST sanitized events to a local server, `hooks/claude-code/post-tool-use.sh:15-16`, default http://127.0.0.1:49374) -> consolidate (session-end observations compiled into Markdown wiki pages; zero-LLM rule-based path, optional LLM path in `crates/ai-memory-consolidate/src/consolidator.rs`) -> recall (MCP tools `memory_query`, brief injected at session start) -> handoff (`memory_handoff_begin/list/accept/cancel`, `crates/ai-memory-mcp/src/server.rs:7265-7744`).
Components: single binary `ai-memory` serving MCP (stdio or streamable HTTP) + `/hook` endpoint; wiki crate writes Markdown files and git-commits them (`crates/ai-memory-wiki/src/git.rs`); store crate keeps a SQLite derived index (FTS5, links, entities, embeddings, evidence, handoffs, users, grants); workstream crate runs "managed" agents (`ai-memory run codex`) with a jail (`crates/ai-memory-workstream/src/jail.rs`).

## 3. Memory lifecycle
- Storage: Markdown files in a git-backed wiki are the source of truth; SQLite is a rebuildable index (README; `crates/ai-memory-wiki/src/frontmatter_yaml.rs`, `wiki.rs`). Raw observations live in SQLite (and `log.md` ledgers, never git-staged, git.rs:11-15). Tiers on pages (`Page.tier`, core/src/page.rs). OKF frontmatter vocabulary (docs/okf.md, core/src/okf.rs).
- Create: hooks -> observations (sanitizer `crates/ai-memory-core/src/sanitize.rs`) -> consolidation to pages; agents can also call `memory_write_page` (server.rs:5486), `memory_write_pages_batch`, `memory_patch_page` (server.rs:6203).
- Retrieve: `memory_query` (server.rs:3481), plus a bounded tiered brief at SessionStart (docs/design-tiered-session-brief.md; `briefed/<key>` sentinel in hooks router).
- Update: new page version with `supersedes` pointer (core/src/page.rs:677), `is_latest` flag; old versions kept.
- Delete: "Nothing is hard-deleted" by default (README); decay tombstones (V49), page expiry (V36), purge commands (V52, V59) for real deletion; `restore-page` recovers prior version (README claim; CLI has `restore` args cli.rs:2502).

## 4. Provenance, corrections, conflicts, dedup, versioning
- Provenance DEMONSTRATED: `page_sources(page_id, observation_id)` written in the page-upsert transaction (V112__page_sources.sql; docs/design-memory-poisoning-provenance.md "Step 1 as built"; read path `ReaderPool::page_compiled_sources`, store/src/provenance.rs). `PageProvenance` returns sources + disagreements (provenance.rs:28-39). `author_id` on pages (V15), audit log with author (V16), page_evidence (V63).
- Trust class / rule-emission gating / trust ranking: DOCUMENTED ONLY (design doc steps 2-5 "design, partially staged"; no trust_class in code beyond V112).
- Conflicts: typed `contradicts` link edges declared by pages feed a rule-based lint finding (`contradiction_edges`, store/src/reader.rs:11650-11670). It "does not establish which page is correct" (provenance.rs:23). Supersession always wins regardless of evidence count (belief.rs header, "invariant #16"). Server has a contradiction band for near-duplicate detection (`with_contradiction_band`, server.rs:3380). Disagreement is flagged, never auto-resolved.
- Belief confidence: read-time, bounded, derived from distinct supporting sessions + recency + contradiction count, capped below 1.0 (`crates/ai-memory-store/src/belief.rs:1-60`, `confidence()` at :97). Good anti-entrenchment design.
- Feedback: `memory_feedback` tool with signal enum, flagged and retired on rewrite (server.rs:4334, test 14099; V37).
- Dedup: near-duplicate collapse in aging/compaction, off by default (README, docs/design-memory-aging.md "implemented in 2.4").
- Versioning: page version chain + git commits at SessionEnd/consolidation (git.rs); migrations immutability script `scripts/check-migrations-immutable.sh`.

## 5. Retrieval
Hybrid: FTS5 (lexical, CJK repair, diacritics removal V12/V87) + entity match + link graph + optional vectors + observation stream, fused by RRF (server.rs:3451 description; "post-RRF reranker" server.rs:639). Metadata filters (project, as_of temporal, min_relevance V110, retrieval criteria V109). Ranking has access-weighted retention/decay (`crates/ai-memory-store/src/decay.rs:130-209`), salience 0.25-2.0, page expiry. Embeddings: default local candle BERT `all-MiniLM-L6-v2` 384-dim, no API key, model downloaded on first start (docs/local-embeddings.md; Cargo.toml:203-205; llm default feature `local-embeddings`). Alternative providers OpenAI/Voyage/Google/Ollama (llm/src). Optional reranker adapter (llm/src/reranker.rs). Paid API not required. Zero-LLM default path.

## 6. Multi-agent, continuity, verification, learning
- Multi-agent: 20+ harnesses share one memory (support matrix; hooks/ dirs: claude-code, codex, cursor, gemini-cli, opencode, kiro-cli, devin...). Multi-user auth, per-project grants (V68), restricted projects, admission webhooks (wiki/src/admission.rs). Agent-to-agent messages (`memory_*` messages, V64, mcp/src/messages.rs, docs/agent-messaging.md).
- Handoffs: typed protocol with owner and exactly-once claim (V39 handoff_ownership; claim site `fetch_and_accept_handoff_at`, hooks/src/router.rs:2154). Known design flaw documented: pending handoff is consumed by whichever session starts next, even an unrelated one (docs/design-handoff-offer-not-claim.md:19-36), fix is only a design.
- Managed workstreams: `ai-memory run <harness>` carries session + local transcript projection (crates/ai-memory-workstream/src/transcript.rs; docs/managed-workstreams.md); opt-in.
- Verification: no independent verifier agent. Closest: evals crate (`evals/`), eval gates for auto-improve (docs/auto-improve-eval-gates.md), lint rule findings (consolidate/src/lint.rs), frozen oracle tests (consolidator_frozen_oracle.rs).
- Learning loop: auto-improve proposes wiki edits per completed session, validated (schema, confidence floor, caps, eval gate), staged in `_pending/auto-improve/`, then AUTO-APPROVED BY DEFAULT; `[auto_improve] require_approval = true` makes humans approve (docs/auto-improvement-loop.md:3-26; tables V21-V24, V66). Rejections recorded (V24). Rule promotion into AGENTS.md is "design proposal, not implemented" (docs/design-rules-promotion.md:6). Cross-project user profile with candidates (V75, core/src/profile.rs) shipped.

## 7. Model/framework support
Harness-agnostic (hooks + MCP); Claude Code, Codex, Cursor, Gemini CLI, OpenCode etc. LLM providers for consolidation: Anthropic, OpenAI, Gemini/Google, openai-compat (Ollama/LM Studio), Codex/Copilot/Cursor-agent OAuth, with fallback chain (llm/src/fallback.rs, docs/llm-provider-fallback.md). Local models supported via openai-compat. Windows native is "Experimental"; WSL2 supported.

## 8. Dependencies and ops
- Runtime: one Rust binary; bundled SQLite; no external DB. Needs a long-running server process (systemd/NixOS/launchd/docker). Local embedder: ~90 MB model download, CPU in-process (candle). No GPU needed.
- Hooks fire on every event incl. every tool call and prompt, fire-and-forget curl POST (`hooks/claude-code/post-tool-use.sh:15`), `|| true`, so a dead server is tolerated. SessionStart/UserPromptSubmit inject context (injection surface).
- Writes global agent config: `install-hooks --apply` edits `~/.gemini/settings.json`, `~/.commandcode/settings.json`, `~/.factory/...` etc. (cli.rs:2593-2721), plus Claude settings. Install is `curl | sh` from GitHub releases "latest" (install.sh:4); has `ai-memory upgrade` self-update. Telemetry: not verified; `token_calls`/`session_usage` tables are local (V91/V92).
- Security: sanitizer strips secrets and bounds size, explicitly does not make text trusted; "untrusted data, not instructions" is prompt prose only (design-memory-poisoning-provenance.md:12-20). Cites ~98% poisoned-write survival. Threat model in SECURITY.md: single-tenant workstation service; docs/security-boundaries.md maps guards to adversarial tests.
- Maintenance cost: huge surface (684k LoC, 20 harnesses, web UI, auth, SSO).

## 9. Demonstrated vs documented-only
| Claim | Status |
|---|---|
| Markdown wiki + SQLite index, git commits | Demonstrated (wiki/git.rs, store migrations) |
| Hybrid FTS+entity+graph+vector RRF | Demonstrated (server.rs memory_query; tests) |
| Local embeddings, no key | Demonstrated (candle deps, llm/embedding.rs) |
| Observation-level page provenance | Demonstrated (V112, provenance.rs); only for LLM/consolidated writes, not hand edits |
| Trust class / poisoning defenses | Documented only (design steps 2-5) |
| Supersession + contradicts lint, no auto-resolve | Demonstrated (page.rs:677, reader.rs:11650) |
| Belief confidence | Demonstrated (belief.rs) |
| Handoff exactly-once claim | Demonstrated, but with known wrong-claim flaw documented |
| Auto-improve w/ approval option | Demonstrated (migrations, consolidate/auto_improve.rs); auto-approve default |
| Rules promotion to AGENTS.md | Documented only (design) |
| Dream (LLM cold-cluster merge) | Code exists (consolidate/dream.rs), default off |
| Independent verification agent | None found |

## 10. Reuse verdict for Gideon
- LEARN (reimplement ideas, S-M each):
  1. page_sources table: each memory records the observation/ledger ids it was compiled from, in the same transaction; "zero rows = not recorded" semantics. Improves vault provenance. REIMPLEMENT in Gideon's JSON ledger + frontmatter `sources:`.
  2. Supersede-never-overwrite + typed `contradicts` edges + lint finding, with supersession beating popularity. Directly matches Gideon's correction/conflict need. REIMPLEMENT (S).
  3. Read-time belief confidence from distinct sessions, recency, contradictions, capped (belief.rs). Pure math, ~150 lines; REIMPLEMENT (S).
  4. Handoff as typed object with owner + single claim, plus the lesson from design-handoff-offer-not-claim.md: do not let an unrelated session consume a handoff; target by session/agent. REIMPLEMENT (M).
  5. Tiered bounded session brief and "briefed" sentinel to avoid re-flooding context (design-tiered-session-brief.md). REIMPLEMENT (S).
  6. Auto-improve: staged proposal with evidence quotes + confidence + sidecar, but invert the default: require human approval (matches Gideon's human-approved learning loop).
  7. Trust-class idea (tool output ranks below operator text; instructions from tool results never become rules) is valuable for Gideon's agents even though ai-memory has not built it.
- REUSE CODE: no. Rust is reusable in principle (MIT) but the crates are tightly coupled to its server, SQLite schema, and ~700k LoC; vendoring belief.rs/decay.rs only is plausible (L if more). Do not adopt the server: another always-on process, 20-harness hook sprawl, auth stack Gideon does not need.
- REJECT as dependency: running it beside Gideon would duplicate the vault + ledger and write hooks into global agent configs.
- Retrieval: Gideon's 4 GB VRAM box can run a MiniLM-class embedder on CPU (about 90 MB) if semantic search is ever needed; FTS5-only is the zero-cost start.
- Risks: complexity creep; auto-approve default; hook-per-tool-call overhead; poisoning protections incomplete (its own docs admit ~98% write survival).
