> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# jessepinkman9900_claude-second-brain (Claude Second Brain)

## 1. Identity
- URL: https://github.com/jessepinkman9900/claude-second-brain. HEAD `599f55a 2026-04-19`. License: MIT (jessepinkman9900, 2026). npm package `claude-second-brain` v1.1.0.
- Stack: Node >=22 scaffolder (`bin/create.js`, 1327 lines, deps @clack/prompts, picocolors), a `template/` Obsidian vault, 5 SKILL.md files, 2 TypeScript qmd scripts (`template/scripts/qmd/setup.ts` 66 lines, `reindex.ts` 48 lines), Vocs docs site (docs/). 68 files, 2.9 MB (bulk is vendored minified `obsidian-git` main.js and lockfiles).
- Matches description "Claude Second Brain": yes. It is a scaffold plus an operating-manual implementation of Karpathy's LLM Wiki pattern, adding qmd semantic search and git sync. Almost no logic of its own.

## 2. Purpose and architecture
`npx claude-second-brain` scaffolds a vault: `raw-sources/` (immutable), `wiki/` (LLM-owned: `index.md`, `log.md`, `overview.md`, `sources/`, `qa/`, topic/entity pages), `CLAUDE.md` schema, `.claude/skills/{brain-ingest,brain-search,brain-refresh,brain-rebuild,lint}`, qmd scripts, obsidian-git preconfigured. A central registry `~/.claude-second-brain/config.toml` maps brain names to paths, so global skills can find a brain (`bin/create.js:14-15, 556-660`). CLI subcommands: create, use, path, qmd, exec, doctor, remove. Optional remotes: GitHub via `gh`, or Cloudflare Artifacts via wrangler (create.js:98-246). Everything operational is in the Markdown instructions; the CLI is plumbing.

## 3. Memory lifecycle
- Storage: Markdown + YAML frontmatter, six page types (`overview|topic|entity|source-summary|qa|admin`), fields `type, tags, sources, related, updated` (template/CLAUDE.md "Frontmatter Format"). Search index is a separate gitignored SQLite `.qmd/index.sqlite`.
- Create (ingest): 9-step workflow: read source, DISCUSS with user (3-5 bullets, what to emphasize), create `wiki/sources/<slug>.md` (abstract, key claims, <=3 quotes, synthesis), update index, find affected pages via qmd + Glob, update/create pages adding the source to `sources` frontmatter, flag contradictions, maybe update overview, append to log (template/CLAUDE.md "Ingest Workflow"; mirrored in .claude/skills/brain-ingest/SKILL.md).
- Retrieve: `qmd query -c wiki`, read `wiki/index.md`, read 2-5 pages fully, answer with inline `[[wiki/page]]` citations; offer to file answer as `wiki/qa/` page.
- Update: LLM edits pages in place, bumps `updated`, adds source link.
- Delete: not specified (lint suggests deleting stubs; no deletion workflow).

## 4. Provenance, corrections, conflicts, dedup, history
- Provenance: page-level only. `sources:` frontmatter links to a source-summary page, which links to the immutable raw file (CLAUDE.md Hard Rule 1). Claim-level attribution is "write in your own words with source attributions" (prose convention). `[?]` marks uncertainty inline.
- Conflicts: explicit convention: `> [!WARNING] Contradiction` callout on the affected page stating both claims and both sources (CLAUDE.md "Naming Conventions", ingest step 7). Lint check 2 greps for unresolved callouts and escalates to the user. This is the best conflict-handling idea in the set: nothing is silently overwritten, but also nothing is resolved automatically, and the callout is free text.
- Dedup: none beyond "one source summary per source". Lint finds orphans, broken links, missing pages, stale claims (LLM judgment comparing `updated` dates with source dates), data gaps.
- History: `wiki/log.md` append-only with greppable prefix `## [YYYY-MM-DD] ingest|query|lint | Title` plus pages touched (log.md template); git via obsidian-git (autoSaveInterval 5 min, autoPull 5, rebase) (template/.obsidian/plugins/obsidian-git/data.json). Hard rule: never overwrite log, never modify raw-sources.

## 5. Retrieval
Hybrid: qmd (github.com/tobi/qmd, `@tobilu/qmd ^2.1.0`) gives BM25 + vector search + LLM rerank, all local, run via `npx -y claude-second-brain qmd -- query|search|vsearch`. Plus `index.md` catalog read first, plus Glob. Embeddings use local GGUF models via node-llama-cpp; "first run downloads ~2GB" (brain-refresh SKILL.md Notes; reindex.ts header). No paid API. Indexing is manual/batched (`pnpm qmd:reindex`, incremental; `embed -f` for force), so freshness is a separate chore; reindex.ts suggests an hourly cron. No ranking by recency or trust.

## 6. Multi-agent, continuity, verification, learning
- Multi-agent: none. Single Claude Code session, one brain, schema read at session start. Sharing = git remote. A global registry lets any session find the default brain.
- Continuity: via `wiki/log.md`, `index.md`, `overview.md` only. No handoff/session artifact.
- Verification: `/lint` is the only loop (6 checks; LLM does them by reading files; no script). No independent verifier; ingest has a human discussion checkpoint at step 2 (human-in-the-loop). `brain-rebuild` demands explicit approval before destructive reindex.
- Learning loop: "You and the LLM co-evolve [the schema] over time" (idea inherited from Karpathy); no mechanism, no approval flow.

## 7. Model/framework support
Claude Code only in practice (skills + CLAUDE.md); content is plain Markdown so portable. qmd also has an MCP server (not wired here). Local models for embeddings only.

## 8. Dependencies and ops; security
Node 22, pnpm, mise (doctor reports it as a hard failure if missing, create.js:716), tsx, qmd (+ ~2 GB models, better-sqlite3, node-llama-cpp native builds), git, optional `gh`/wrangler. Security notes: (a) skills run `npx -y claude-second-brain ...` and `pnpm dlx @tobilu/qmd` on every query: unpinned network fetch + code exec at each use (supply-chain surface, no lockfile for dlx); (b) the CLI installs three skills globally into `~/.claude/skills/` and silently overwrites on version mismatch in non-interactive mode (create.js:302-345); (c) vendored 3rd-party minified plugin `obsidian-git/main.js` committed into the template (can't audit cheaply); (d) obsidian-git auto-commit/auto-pull; (e) Cloudflare/GitHub tokens handled by CLI, repo delete helper `gh repo delete --yes` (create.js:274-282) behind `remove`. No hooks, no telemetry found. Fetching URLs during ingest gives prompt-injection exposure; no mitigation text.

## 9. Demonstrated vs documented only
| Claim | Status |
|---|---|
| Scaffold, registry, doctor, remote setup | DEMONSTRATED in code (bin/create.js) |
| qmd collections/contexts, reindex | DEMONSTRATED (setup.ts, reindex.ts) |
| Hybrid semantic search quality | Delegated to qmd; not verifiable here |
| Ingest/query/lint workflows | DOCUMENTED only (prompts; no code) |
| Contradiction flagging, stale-claim detection | DOCUMENTED only |
| Cross-linking, log discipline | DOCUMENTED only |
| "compounding wiki" benefits | Claim from Karpathy pattern, no evals |

## 10. Reuse verdict for Gideon
REIMPLEMENT IDEAS; REJECT code (Node/qmd/pnpm stack, Claude-only, unpinned npx at runtime).
Learn:
1. **Raw-sources immutable + wiki LLM-owned + schema file** three-layer split, with a hard rule that agents never touch the raw layer -> Gideon vault boundaries (enforce in Rust: write guard on `raw/` paths). S.
2. **Contradiction callout instead of overwrite** and a lint check that lists open callouts -> Gideon's correction handling. Better in Gideon as structured data (JSON ledger entry: claim A, claim B, sources, status open/resolved, resolver) with the callout rendered into Markdown for the human. S-M.
3. **Source-summary page per source, `sources:` frontmatter on every synthesized page** -> provenance chain from memory to raw artifact. S.
4. **log.md with greppable prefix** `## [date] op | title` + pages touched -> cheap session continuity and audit; Gideon can append it from Rust at each ledger event. S.
5. **index.md read-first retrieval** to avoid embeddings at small scale; qmd as later upgrade. Gideon's retrieval should start with index + BM25 (no GPU load). qmd would use the 4 GB GPU/RAM and ~2 GB models; REIMPLEMENT as optional later (a Rust BM25 over frontmatter+headings is S).
6. Discussion checkpoint (step 2) = human steers emphasis before the write -> cheap human-in-the-loop on ingest. S.
Risks: Everything depends on the LLM obeying a prompt; no enforcement; lint is LLM-read-all-files (does not scale, expensive in tokens); stale detection by LLM judgment. Maintenance cost low (ideas only).
