> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# karpathy_llm-wiki-gist (LLM Wiki)

## 1. Identity
- Correction: the URL the user gave, github.com/karpathy/llm-wiki, does not exist as a repo. The real artifact is the gist https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f, cloned at /home/user/ext/karpathy_llm-wiki-gist (one file: `llm-wiki.md`, 11,985 bytes, ~1,930 words). HEAD `ac46de1 2026-04-04` (author Andrej Karpathy). No LICENSE file; no license stated (treat as "all rights reserved" for text; the ideas are free to reimplement).
- Stack: none. NO CODE, IDEA ONLY. It describes itself as "an idea file, designed to be copy pasted to your own LLM Agent". Content matches the description "LLM Wiki" exactly.

## 2. Purpose and core architecture
Pattern for personal knowledge bases where the LLM incrementally builds and maintains a persistent interlinked Markdown wiki instead of doing RAG over raw documents at query time ("knowledge is compiled once and then kept current"). Three layers:
1. **Raw sources**: immutable curated documents (articles, papers, images, data); LLM reads, never modifies.
2. **The wiki**: LLM-generated Markdown (summaries, entity pages, concept pages, comparisons, overview, synthesis); LLM owns it entirely, human reads it. Obsidian is "the IDE", LLM "the programmer", wiki "the codebase".
3. **The schema**: a document (CLAUDE.md / AGENTS.md) defining structure, conventions and workflows; human and LLM co-evolve it.

## 3. Memory lifecycle (as described, no code)
- Storage: Markdown files in a git repo; optional YAML frontmatter (tags, dates, source counts) queryable by Obsidian Dataview.
- Create/update = **Ingest**: drop source into raw; LLM reads it, discusses takeaways with the user, writes a summary page, updates the index, updates relevant entity/concept pages (a single source may touch 10-15 pages), appends to the log. Author prefers one-at-a-time ingest with human involvement; batch with less supervision is allowed.
- Retrieve = **Query**: LLM searches/reads relevant pages and answers with citations; output may be a page, table, Marp slides, matplotlib chart, canvas. Good answers should be **filed back into the wiki** as new pages so explorations compound.
- Maintain = **Lint**: periodic health check for contradictions between pages, stale claims superseded by newer sources, orphan pages, important concepts lacking a page, missing cross-references, data gaps fillable by web search; LLM also suggests new questions and sources.
- Delete: not discussed.

## 4. Provenance, corrections, conflicts, dedup, versioning
- Provenance: raw layer immutable as source of truth; summaries link back; the text says new data should be "noted where it contradicts old claims". No concrete field or format specified.
- Conflicts: surfaced at ingest ("noting where new data contradicts old claims") and at lint (contradictions between pages). Resolution policy not specified.
- Dedup: none discussed. Versioning: "the wiki is just a git repo" (history, branching, collaboration for free). Chronology via `log.md`.

## 5. Retrieval
No index of vectors required at modest scale: `index.md` is a content-oriented catalog (link + one-line summary + optional metadata, by category) that the LLM updates on every ingest and reads first at query time; "works surprisingly well at moderate scale (~100 sources, hundreds of pages) and avoids the need for embedding-based RAG infrastructure". `log.md` is append-only and chronological with a consistent entry prefix like `## [2026-04-02] ingest | Article Title`, so `grep "^## \[" log.md | tail -5` gives recent activity. Beyond that, optionally a local search tool such as qmd (hybrid BM25/vector with LLM re-ranking, CLI + MCP) or a naive script the LLM writes. Embedding model/paid API: none specified.

## 6. Multi-agent, continuity, verification, learning
No multi-agent design; one agent plus human. Continuity = index.md + log.md + schema. The business/team variant mentions "possibly with humans in the loop reviewing updates". Verification = lint pass by the LLM; no independent verifier. Learning = schema co-evolves with the human; no formal loop or approval flow. Tips: Obsidian Web Clipper, download images locally, graph view to spot hubs/orphans, Marp, Dataview.

## 7. Model/framework support
Agent-agnostic (Codex, Claude Code, OpenCode/Pi). Obsidian as viewer.

## 8. Dependencies and security
None (a text file). The only security-relevant point is inherited from the pattern: an agent ingesting untrusted web content writes into a trusted wiki; the gist says nothing about injection or approval.

## 9. Demonstrated vs documented only
Everything is DOCUMENTED ONLY (idea file, zero code, no evaluation). Claims such as "works surprisingly well at ~100 sources" are anecdotal.

## 10. Reuse verdict for Gideon
REIMPLEMENT IDEA (this is the conceptual base of the jessepinkman9900 repo). Complexity S.
- Adopt: raw-immutable / wiki-owned / schema-file split; `index.md` (read first, one-line summaries, cheap retrieval without GPU); append-only `log.md` with grep-able prefix; file good answers back as pages; periodic lint.
- Gideon improvements over the gist (it leaves these open): structured provenance per claim, conflict records with resolution state, a human approval gate before durable writes, deterministic (Rust) lint for orphans/broken links/index drift instead of LLM-read-all-files, and a ledger entry per ingest so a failed multi-page update can be audited or rolled back (a source touching 10-15 pages needs an atomic or at least logged batch).
- Risk: pure pattern with no safeguards; index.md will bloat past a few hundred pages and then needs a search layer.
- Component improved: memory/vault, retrieval (index+log), learning loop (lint output as proposals).
