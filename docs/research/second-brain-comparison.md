---
title: Second-brain repositories compared for Gideon
date: 2026-11-22
status: PROPOSED (research only, nothing adopted yet)
author: GIDEON (Opus 5.5) with three Sonnet research agents
related: [gideon-memory-architecture.md, second-brain-implementation-plan.md, second-brain-decisions.md]
---

# Second-brain repositories compared for Gideon

Seven sources were cloned read-only into a scratch folder on 2026-11-22 and read from source. Nothing was installed, built or run, and no upstream script was executed. Each repository has a full audit note in [`second-brain-sources/`](second-brain-sources/) with file:line evidence. This page holds the comparison and the verdict.

Method: three Sonnet agents each audited two or three repositories against one fixed brief (10 sections, "demonstrated in code" kept apart from "documented only"). GIDEON spot-checked the load-bearing claims against source, for example: `open-second-brain/src/core/brain/lifecycle/correction.ts`, `log-chain.ts` and `recall-inject.ts` exist; `gbrain/src/core/facts/claim-conflicts.ts` and `proposal-supersede.ts` exist and its default embedding is the paid `voyage:voyage-4` (`src/core/ai/defaults.ts:15`); `ai-memory` pages carry `supersedes` (`crates/ai-memory-core/src/page.rs:677`) and `auto_improve_require_approval` defaults to `false` (`crates/ai-memory-mcp/src/server.rs:2392`).

## Two URLs in the brief were wrong

| Given | Result | What was audited instead |
|---|---|---|
| `github.com/karpathy/llm-wiki` | Does not exist (GitHub: not found) | The LLM Wiki is a gist: [gist 442a6bf5…](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f), one Markdown "idea file" with no code and no license file |
| `github.com/akaitonrails/ai-memory` | Does not exist (owner misspelled) | [`akitaonrails/ai-memory`](https://github.com/akitaonrails/ai-memory), Fabio Akita's project, which matches the description |

The other five URLs resolved and match their descriptions.

## At a glance

| | Code that exists | Storage | Retrieval | Licence | Runtime it needs | Fit for Gideon |
|---|---|---|---|---|---|---|
| [gbrain](https://github.com/garrytan/gbrain) @87bdceed | Large (TS on Bun, ~16k files, 150+ migrations) | Markdown pages as truth, indexed into Postgres/PGLite; facts as rows with validity and `superseded_by` | Hybrid keyword + vector with RRF, recency, token-budgeted packs | MIT | Bun, PGLite or Postgres; paid Voyage embeddings by default | Ideas only |
| [ai-memory](https://github.com/akitaonrails/ai-memory) @6a14185 | Very large (Rust, 11 crates) | SQLite + git-backed Markdown wiki | FTS5 + entities + graph + optional local MiniLM vectors, RRF | MIT | Long-running server, hooks on every tool call, `curl \| sh` install | Ideas only |
| [COG Second Brain](https://github.com/huytieu/COG-second-brain) @144c7a3 | Almost none (prompts + two bash helpers) | Markdown vault folders | File reads by the agent | MIT | Any agent CLI | Ideas only (best for multi-agent) |
| [Agent Second Brain](https://github.com/smixs/agent-second-brain) @7828ed6 | Medium (Python bot + ~5k-line "autograph" skill) | Markdown cards with frontmatter | Metadata, graph, recency tiers | MIT | Linux VPS, tmux, systemd, Telegram; runs Claude with permissions skipped | Two small ideas; runtime rejected |
| [Open Second Brain](https://github.com/itechmeat/open-second-brain) @fb77e14 | Very large (TS on Bun, ~1.6k files, ~2.3k tests) | Obsidian vault under `Brain/` + rebuildable SQLite/FTS5 index | FTS5, optional vectors, graph arm, MMR, bounded fail-closed injection | MIT | Bun, hooks on 8 events incl. every tool call | Ideas only (closest to Gideon's goals) |
| [Claude Second Brain](https://github.com/jessepinkman9900/claude-second-brain) @599f55a | Small (Node scaffolder + template vault) | Markdown wiki with `sources:` frontmatter | `qmd` (BM25 + local GGUF vectors, ~2 GB models) | MIT | Node; `npx -y` at query time | Two small ideas |
| [LLM Wiki gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) @ac46de1 | None (idea file) | Raw sources, LLM-owned wiki, schema file | `index.md` read first, optional search | No licence file | None | Pattern only |

None of the seven should be added as a dependency. Each one either brings a second runtime (Bun, a server, Postgres), installs hooks that run on every prompt or tool call, writes to global agent settings, or is only prompts. Their best ideas are small and can be rebuilt inside Gideon's existing TypeScript modules in a few hundred lines each.

## Per repository

### 1. gbrain (Garry Tan)
- **Learn:** facts carry `valid_from`, `valid_until`, `superseded_by`, `source`, `source_session` and `confidence` (demonstrated). A conflict between two active facts files a supersede *proposal* and never edits a fact (`facts/claim-conflicts.ts`); accept, reject and undo keep pre-images (`facts/proposal-supersede.ts`). Fact writes go to the Markdown page first, through a temp file, rename and lock (`facts/fence-write.ts`). Injected context is byte-capped and wrapped in a "subordinate provenance" envelope.
- **Improves:** memory correction (Phase 1), retrieval envelope (Phase 2), cross-model review (Phase 4).
- **Reuse:** reimplement the ideas; reject the code.
- **Compatibility:** low. Bun, Postgres/PGLite, OAuth server, admin UI; Windows install not supported by its own installer.
- **Cost and risk:** `gbrain setup claude-code` edits `~/.claude/CLAUDE.md` and installs hooks, which Gideon's third-party rule forbids. The default embedding is a paid API; switching to local needs a vector rebuild. Complexity M for the ideas, L for the whole thing.

### 2. ai-memory (Fabio Akita)
- **Learn:** `page_sources` provenance (which observations a page was compiled from); new versions carry `supersedes`; typed `contradicts` edges raise a lint finding and are never auto-resolved; read-time confidence that caps repeated citations from the same session (so one chatty session cannot "prove" a claim); handoffs with an owner and an exactly-once claim.
- **Improves:** provenance and conflict records (Phase 1), handoff targeting (Phase 3), learning-loop evidence counting (Phase 5).
- **Reuse:** reimplement the ideas. The Rust is MIT but tightly coupled to its own store and server.
- **Compatibility:** low as a component: a long-running server, a hook POST on every tool call, `install-hooks` edits other agents' global settings, `curl | sh` install with self-upgrade.
- **Risks:** its own design doc reports about 98% survival of poisoned writes before its (still unimplemented) trust gating, and its auto-improve loop approves changes by default. Gideon must invert that default.

### 3. COG Second Brain (huytieu)
- **Learn (multi-agent):** acceptance criteria `AC-n` written before work; evidence rows `EVIDENCE <AC> | <checkpoint> | PASS|FAIL | observation | artifact`; ship only when every AC has a PASS row; verifiers are read-only and get **paths and criteria only**, never the worker's narrative ("never grades its own homework"); a different model family verifies on high-risk runs; at most 2 fix attempts, then a fixed escalation template; workers write results to a file and return a short status; do not delegate what the lead can do in a few tool calls; a `STATUS.md` with "next action, resume cold"; `/harvest` stages lessons, a propose-only curator drafts, a human promotes.
- **Improves:** verification (Phase 4), handoffs (Phase 3), learning loop (Phase 5), orchestrator contract.
- **Reuse:** reimplement. There is almost no code: everything is a prompt, so its discipline holds only when the model obeys. Gideon should enforce the checkable parts in code (AC closure, retry caps).
- **Gaps found:** `harvest/SKILL.md:18` names a hook that does not exist; harvest promotes into a folder that is not in the repo; no retrieval index; provenance is a citation-string convention with no linter. About 40% of its skills are unrelated.

### 4. Agent Second Brain (smixs)
- **Learn:** non-destructive dedup (merge into a canonical card, move extras to a dated trash, log every action, dry-run manifest before apply: `dedup.py`); tiered recency decay where core cards are never demoted (`common.py:457-487`, linear in days despite the README's "Ebbinghaus"); a schema enforcer for cards; a `handoff.md` shape (Last session, Key decisions, In progress, Next steps, Observations).
- **Improves:** memory hygiene (Phase 6), handoff template (Phase 3).
- **Reuse:** reimplement two small ideas; reject the runtime.
- **Risks:** runs Claude Code with permissions skipped behind a Telegram bot, so untrusted forwards, PDFs and URLs reach an agent with full rights; the vault is `git add -A` and pushed automatically; optional enrichment uses a paid OpenRouter key.

### 5. Open Second Brain (itechmeat)
- **Learn (strongest match):** a deterministic, LLM-free signal-to-rule lifecycle (inbox, unconfirmed, confirmed, quarantine, retired, with named retire reasons) driven by `applied / violated / outdated` evidence events; a `correct` verb that dry-runs the blast radius first, then closes validity or tombstones, retargets wikilinks and writes receipts (`lifecycle/correction.ts`); retired records shown only beside their correction; a hash-chained write log per agent and device (`log-chain.ts`); snapshots and rollback before batch changes; a freeze switch; bounded, fail-closed prompt-time recall that can abstain (`recall-inject.ts`); a deterministic gate (minimum evidence, confidence floor) before a skill proposal reaches a human (`skill-proposal-verifier.ts`).
- **Improves:** correction and conflicts (Phase 1), retrieval and injection (Phase 2), learning loop (Phase 5).
- **Reuse:** reimplement. Several of these files are small enough to port as ideas, but adopting the package means shipping Bun, two MCP servers and per-tool-call hooks.
- **Caveats:** its "local" embedder is a feature-hashing lexical baseline, not semantic; real semantic search needs an external embedding endpoint. Many governance features (write approval, permissions file, trust ordering) exist but are **off by default**. `o2b install --apply` edits other clients' configs.

### 6. Claude Second Brain (jessepinkman9900)
- **Learn:** contradictions are shown as a `> [!WARNING] Contradiction` callout naming both claims and both sources, and lint lists unresolved ones; every synthesized page lists `sources:` in frontmatter; raw sources are immutable; `log.md` is append-only with a greppable `## [date] op | title` prefix; ingest pauses for a human checkpoint before writing.
- **Improves:** how conflicts are shown to the user in Obsidian (Phase 1), the vault log (Phase 1).
- **Reuse:** reimplement the conventions; reject the scaffolder.
- **Risks:** non-interactive mode silently overwrites global skills in `~/.claude/skills` (`bin/create.js:302-345`); `qmd` runs through `npx -y` / `pnpm dlx` unpinned on every query and wants ~2 GB of local models, which competes with the 4 GB GPU; it ships a minified third-party Obsidian plugin.

### 7. LLM Wiki (Karpathy gist)
- **Learn:** three layers (immutable sources, an LLM-maintained wiki, a schema file); three operations (ingest, query that files good answers back, lint for contradictions, stale claims, orphans and gaps); `index.md` read first instead of embeddings, which the gist says holds up to about 100 sources; `log.md` append-only.
- **Improves:** the vault shape and the decision to start without embeddings (Phase 2), a vault lint (already partly in `scripts/check.mjs`).
- **Reuse:** pattern only. Every claim in it is anecdotal; it leaves provenance, conflict records, approval gates and deterministic lint to the implementer.

## What none of them does (Gideon has to build it)

- Per-memory provenance that is **enforced** at write time (only gbrain and Open Second Brain come close, and both make it optional or partial).
- A human approval default for durable instructions (ai-memory defaults to auto-approve; Open Second Brain's staging is off by default; COG's is prompt-only).
- Independent verification of **memory correctness** (as opposed to work correctness).
- Integration with an existing orchestrator. All seven assume they are the agent's memory system and install themselves around the agent with hooks; Gideon already owns the orchestrator, the agent roster and the vault, so it needs a library, not a framework.

## Scorecard (higher is better for Gideon)

| | Idea value | Code reuse | Ops fit (Windows, no new runtime) | Security posture as shipped | Maintenance if adopted |
|---|---|---|---|---|---|
| gbrain | High | None | Poor | Medium (global writes, hooks) | Heavy |
| ai-memory | High | None | Poor | Medium (hooks, curl install, auto-approve) | Heavy |
| COG | High (coordination) | None | Good (prompts) | Good (no hooks) | Light, but prompt cost |
| Agent Second Brain | Low-medium | None | Poor | Poor (permissions skipped) | Medium |
| Open Second Brain | Highest | None | Poor (Bun, hooks) | Good by design, defaults off | Very heavy |
| Claude Second Brain | Medium | None | Medium | Poor (global skill overwrite, unpinned npx) | Light |
| LLM Wiki | Medium | n/a | n/a | n/a | n/a |

Stars were not considered.
