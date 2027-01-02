> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# garrytan_gbrain (audit; sampled, not exhaustive: 16,441 files, ~635 files in src/core alone)

## 1. Identity
- URL https://github.com/garrytan/gbrain ; HEAD 87bdceed 2026-11-22 ; MIT (LICENSE, "Copyright (c) 2026 Garry Tan").
- TypeScript on Bun >=1.4.4 (package.json), compiled single binary option; also rust/, native/, apple/, admin/ (web UI), vendor/postgres. Schema alone is 3,795 lines (src/schema.sql); 150+ migrations (src/core/schema-migrations/vNNN-*).
- Description match: partially. package.json says "Postgres-native personal knowledge brain with hybrid RAG search"; README says "one brain for you and your company, read by every agent". It is far larger than a "memory brain": job queue (minions), OAuth server, admin UI, hosted-product upsell (gbrain.io), eval harnesses, connectors.

## 2. Purpose and architecture
- A brain = Markdown pages (git repo "source of truth" for the user) indexed into Postgres or embedded PGLite (src/core/pglite-engine*, engine-factory.ts). Both engines share one BrainEngine interface (src/core/engine.ts).
- Surfaces: CLI (`gbrain ...`, src/cli.ts), MCP stdio/HTTP serve (src/mcp), agent hooks (src/commands/hook.ts; src/core/setup/*), cron-like "dream cycle" maintenance phases (src/core/cycle*, facts/claim-conflicts.ts), minion job queue (src/core/minions), 80+ skills (skills/, RESOLVER.md, manifest.json).
- Pages have `compiled_truth` (current synthesis) + `timeline` (append-only evidence), plus typed `facts`, `takes`, `links`, `tags`, `raw_data` (src/schema.sql:99,550,617,632,646).

## 3. Memory lifecycle
- Storage: Markdown file with YAML frontmatter on disk + DB index (pages.compiled_truth/timeline/frontmatter JSONB, content_chunks with pgvector embeddings). Facts are rows (table `facts`, migration v045-facts-hot-memory-v0-31.ts:113: fact, kind in event/preference/commitment/belief/fact/idea, visibility private/world, valid_from/valid_until/expired_at, superseded_by, source, source_session, confidence, embedding).
- Create: "markdown-first" write path: new facts land in the entity page's `## Facts` fence first (atomic .tmp+rename, FS page lock), then the DB index is stamped (src/core/facts/fence-write.ts:1-30). DB-only insert is legacy/thin-client fallback. LLM extraction pipelines (facts/extract.ts, backstop.ts, conversation-*.ts).
- Retrieve: MCP ops/CLI `search`, `query`, `recall`; hooks inject context (see 5/6).
- Update: page upsert with content_hash; trigger bumps `generation` on material change (schema.sql ~line 120-150); page_versions snapshots (schema.sql:680).
- Delete: soft delete (`pages.deleted_at`), fact expiry (`expired_at`), plus a hard "memory purge" path with guard triggers (facts/purge-schema.ts, belief/purge.ts) and `fact_withdrawals` (schema.sql:829). facts/forget.ts (391 lines).

## 4. Provenance, corrections, conflicts, dedup, history  (strongest area)
- Provenance columns: facts.source, source_session, confidence, valid_from/until (v045:113-150). Belief ledger: append-only `belief_events` with event_key, trust_tier, writer_tier, origin, cause JSONB, value_hash/prior_hash/state_hash, valid_from/until, purged/redacted_fields (src/core/belief/schema.ts:17-52; ledger.ts "finalization contract"; docs/designs/BELIEF_LEDGER.md). Opt-in per source (`gbrain beliefs enable`, ledger.ts header: batch is inert without coverage).
- Conflicts: keyless claim-conflict lane finds two active facts with same entity/metric/unit/period/bucket but different value, and files a pending supersede PROPOSAL; "Writes only proposal rows; it never changes a fact" (src/core/facts/claim-conflicts.ts:1-25). Accept/reject/undo with stale detection and stored pre-images in facts/proposal-supersede.ts. Contested-claims guard (facts/contested-claims.ts) and "held" writes (blocking write gate, schema.sql ~3505) = no silent overwrite. This is DEMONSTRATED IN CODE.
- Corrections: skills/correction-pipeline/SKILL.md (285 lines): acknowledge, root-cause (search brain, classify data error vs hallucination), fix source, prevent recurrence. This is a prompt procedure, not a mechanism ("Routing here is a harness convention, not a mechanical guarantee").
- Dedup: facts/capture-dedup.ts, collapse in search (search/dedup.ts, collapse.ts). Versioning: page_versions + generation + belief_events + git.
- Caveat: ledger and conflict machinery is very complex (dozens of tables, trust tiers, lifetimes, redactions).

## 5. Retrieval
- Hybrid: keyword (Postgres FTS) + vector -> RRF (k=60) -> normalize -> compiled_truth boost 2.0x -> cosine rescore 0.7/0.3 -> dedup (src/core/search/hybrid.ts:1-10). Plus graph signals (links, hub dampening), recency-decay, facts arm, relational plan, entity anchor, intent weights, optional reranker, query cache, token-budget/evidence packing (search/token-budget.ts, evidence-packing.ts). Returns pointers/snippets with caps (snippet-cap.ts).
- Keyless mode works: "starts with no API keys: search is by keyword until you add one" (README); `gbrain init --pglite --no-embedding` (src/commands/init.ts:131); search/hybrid/keyword-only.ts.
- Embeddings: default `voyage:voyage-4`, 1024 dims, reranker voyage rerank-3-lite (src/core/ai/defaults.ts:15-19) = paid API by default. Providers (src/core/ai/recipes): openai, voyage, google, ollama (local, unauthenticated, per-model dims), llama-server, lmstudio, litellm, nvidia, deepseek, groq, mistral, etc. So a local Ollama/NVIDIA embedding path exists in code (ollama.ts:5-13, nvidia.ts), but it requires dimension/column rebuild if switched (`gbrain migrate embeddings`).

## 6. Multi-agent, continuity, verification, learning
- Sharing: one brain, many agents via MCP (HTTP with OAuth: oauth_clients/oauth_tokens, access_tokens, mcp_request_log in schema.sql 736-860); per-source scope, private/world visibility, member-facts access (src/core/access). Remote MCP forces world-only visibility on injected context (context/turn-context.ts header).
- Session continuity: SessionStart hook fetches a "context pack" from the serve over an IPC socket (context/session-start-pack.ts); UserPromptSubmit hook injects turn-context (reflex pointers + volunteered pages + hot facts) wrapped in a "subordinate provenance envelope" and capped at 8 KB (turn-context.ts:1-30). Stop/SessionEnd capture hooks (setup/capabilities.ts:40-43). `session_context_state`, `op_checkpoints` tables. No explicit handoff document concept found beyond these.
- Verification: skills/cross-modal-review (second different-provider model reviews work product before commit), fact-check, academic-verify, data-loss-gate, dream_verdicts, eval harnesses (evals/, src/eval). Prompt-driven skills, not enforced.
- Learning loop: skillopt (src/core/skillopt/*: orchestrator, held-out set, validate-gate, rejected-buffer, version-store, benchmark) optimizes SKILL.md files against held-out tasks; skillify, skillpack-harvest, skill-creator; friction protocol (skills/_friction-protocol.md); retrieval_feedback/retrieval_weights tables (schema.sql:960-975). Approval: proposals tables (decide_proposals) need explicit accept; skillopt gating by validation score; whether a human must approve each skill change was NOT confirmed in sampled code.

## 7. Model/framework support
- Claude Code (full hooks), Codex, Hermes, OpenClaw, opencode, Cursor via MCP; ChatGPT/Claude Desktop remote MCP. LLM gateway supports many providers incl. Anthropic, a `claude-cli` recipe (ai/recipes/claude-cli.ts, ai/providers/claude-cli-language-model.ts), Ollama, NVIDIA. Local models supported for embedding and chat.

## 8. Dependencies, ops, security
- Bun, PGLite (embedded WASM Postgres; no server) or Postgres+pgvector. No GPU needed unless a local model server. Windows: README says installer is for macOS/Linux; binary self-update notes no Windows asset (src/core/binary-self-update.ts:1-25). Windows support is doubtful (hook launcher, FS locks, IPC sockets, Unix paths). Gideon is Windows/Tauri.
- Writes to global config: `gbrain setup claude-code` edits ~/.claude/CLAUDE.md, settings hooks, MCP registration (README; setup/*.ts). Hooks run on every prompt (UserPromptSubmit) and SessionStart. Optional skill-resolver hook also on UserPromptSubmit (setup/skill-resolver-hook.ts).
- Install: `bun install -g github:garrytan/gbrain#stable` (moving ref); `curl | bash` for hosted. Self-update machinery exists (binary-self-update.ts, commands/upgrade.ts). Hosted product upsell. Telemetry: spend/usage logs are local tables; a remote telemetry endpoint was not found in sampled code (not exhaustively searched).
- Prompt injection: context injected under a "subordinate provenance envelope" and output redaction (search/output-redaction.ts); an outside-content module exists (src/core/outside-content.ts). Not audited in depth.
- Huge attack/maintenance surface: ~16k files, many releases a day (README "Stability").

## 9. Demonstrated vs documented only
| Claim | Status |
|---|---|
| Markdown-first facts with atomic write | Demonstrated (fence-write.ts) |
| Append-only belief ledger with provenance | Demonstrated (belief/schema.ts, ledger.ts), opt-in per source |
| Conflict detection -> proposal, never silent overwrite | Demonstrated (claim-conflicts.ts) |
| Supersede accept/undo | Demonstrated (proposal-supersede.ts) |
| Hybrid RRF retrieval, keyword-only fallback | Demonstrated (hybrid.ts, init.ts) |
| Hook-injected, byte-capped context | Demonstrated (turn-context.ts) |
| Correction pipeline | Documented procedure (SKILL.md), not enforced |
| Cross-model review | Documented skill |
| Skill self-optimization | Demonstrated code (skillopt/*); human-approval step unverified |
| "Works with every agent" | Mostly docs; hooks only verified for Claude Code/Codex per capabilities.ts |

## 10. Reuse verdict for Gideon
- LEARN (REIMPLEMENT IDEA, not code): (a) facts as first-class rows with valid_from/valid_until/superseded_by/source/source_session/confidence, with the Markdown page as source of truth and DB (or JSON ledger) only an index; (b) conflict handling as proposals that never mutate the fact, with accept/reject/undo and stored pre-image; (c) append-only belief/event log with cause + prior_hash for audit; (d) context injection capped at a byte budget inside a "subordinate/untrusted" envelope, pointers not bodies; (e) keyless keyword-first retrieval with optional embeddings; (f) cross-model review gate; (g) skill optimization against held-out tasks with a validation gate.
- Components improved: memory/vault (facts fence + provenance), correction/conflict handling, retrieval (budgeted pointers), learning loop (proposal queue), verification (second-model review).
- REUSE CODE: no. TypeScript/Bun with Postgres-flavored SQL, 16k files and Unix assumptions; incompatible with a Tauri Rust core plus vanilla TS and Windows. Pulling modules out is entangled (engine, page-state, belief, access layers).
- REJECT as dependency: global ~/.claude hook installation, moving `#stable` install ref, hosted-product coupling, size/churn.
- Complexity of adopting the ideas: M (facts + proposals + simple event log in the JSON ledger / Obsidian frontmatter), L if you copy the belief ledger faithfully. Skip the ledger; use a minimal append-only JSONL with {id, subject, value, source, session, agent, ts, supersedes, status}.
- Maintenance cost: low if only ideas are copied. Risks: over-engineering (trust tiers, lifetimes, redaction), embedding column dimension lock-in, Voyage default being paid (Gideon would use Ollama/NVIDIA embeddings or keyword-only on 4 GB VRAM).
