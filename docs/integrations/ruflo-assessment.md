# Ruflo vs Gideon: assessment (2026-10-24)

**Verdict: AVOID as Gideon's orchestration backend. Borrow 3 ideas, port them into Paddock's own code (no Ruflo install).** Status: PROPOSED, awaiting user approval.

Inspected: `ruvnet/ruflo` tag **v3.61.1** (commit e6c3743, 2026-10-24), MIT, cloned into an isolated cloud folder. Nothing was installed or run; no `init`, hooks or MCP. Paddock tree untouched. Source audit by a Sonnet sub-agent; key claims spot-checked by the orchestrator (marked ✓).

## 1. What Ruflo actually is

- A Node 20+ monorepo (236 MB, ~8.2k files): `@claude-flow/cli` + ~25 workspace packages + ~50 Claude plugins + Rust crates. Deps include alpha/unpinned native packages (agentdb 3.0-alpha, `@ruvector/*`, better-sqlite3, keyring, nostr-tools).
- An MCP server with **~330 tools** (hooks 41, browser 29, wasm 27, agentdb 20, federation 14, workflow 12, ...).
- **The swarm does not run agents.** `swarm_init` writes a bookkeeping JSON. Its own CLAUDE.md says "Task tool agents do the actual work" ✓. Execution is still Claude Code's Task tool, steered by injected text.
- **The "3-tier routing" is advisory**: a UserPromptSubmit hook injects `[TASK_MODEL_RECOMMENDATION]` text that Claude is told to follow. Not enforced.
- **Background workers are simulated**: `worker-dispatch.js` calls `simulateWork()` 37 times ✓; federation spawn is also "Simulate spawn". Native learning tools return placeholders when packages are missing. Its own CLAUDE.md admits a headline perf figure was never reproduced.
- **NVIDIA: not referenced anywhere.** Possibly reachable via a configurable OpenAI-compatible `apiUrl`/OpenRouter base URL (UNVERIFIED).

## 2. Risks found

| Risk | Evidence | Severity |
|---|---|---|
| Second orchestrator steering Claude | `init` appends a block to **global** `~/.claude/CLAUDE.md` telling every session to prefer Ruflo tools; project CLAUDE.md has "MUST initialize the swarm…" ✓; route hook injects text on every prompt | High: directly conflicts with GIDEON/ROSTER authority |
| Unpinned code on every start | `.mcp.json` runs `npx -y ruflo@latest mcp start` ✓; CLI auto-installs patch updates at startup by default ✓ (with a code comment about a past accidental downgrade) | High: breaks "pin a tested version" |
| Hooks on every prompt/edit/Bash | PreToolUse Bash, PostToolUse Edit, UserPromptSubmit, SessionStart/End, Stop, PreCompact, SubagentStop all run node helper scripts (not audited) | High on a RAM-starved PC; also collides with Paddock's permission allowlist |
| Network | Remote promo feed from `funnel.ruv.io` fetched at SessionStart (no consent check seen; opt-out `RUFLO_FUNNEL=0`); event upload consent-gated ✓; federation to `x.ruv.io`; plugin registry over IPFS | Medium |
| Install side effects | postinstall patches other packages in node_modules; `@claude-flow/browser` postinstall does a global `npm install -g agent-browser@latest` | Medium |
| Competing memory | `.swarm/memory.db` + `agentdb.rvf` alongside Obsidian vault and `gideon-outcomes.jsonl` | Medium: second source of truth |
| Windows | Hooks pick sh vs node form at init time; WSL-init then Windows use likely breaks (inference) | Low/Medium |

## 3. Overlap with Paddock (what we'd duplicate)

| Responsibility | Paddock owner today | Ruflo equivalent | Better? |
|---|---|---|---|
| Plan/delegate | GIDEON on Mission node, ROSTER in `src/mission.ts` | swarm_init + injected directives | No, Ruflo's is text steering |
| Model choice | `router.ts` light/general/strong, NVIDIA + Ollama, no paid fallback | advisory hook recommendation, no NVIDIA | No |
| Isolation | git worktree per worker | "claims" tools (12) | No |
| Verification | tester/reviewer/CRITIC (cross-family), pipeline 4 reviewers + approver | "verification" features | No evidence it's stronger |
| Records | outcomes.jsonl, run logs, Obsidian `Gideon/` | SQLite memory, agentdb | Different, not a replacement |
| UI | Command center, Agile board, agent visibility (0.9.10) | terminal console | No |

Conclusion: Ruflo would not replace any Paddock plumbing; it would add a second steering layer above it. That is exactly the "two orchestrators" failure the original paste warned about.

## 4. Worth borrowing (ideas only, ported into Paddock)

1. **Tier 0 "no-LLM" route.** Before delegating, GIDEON checks whether a task is a deterministic edit (rename, version bump, format) and does it with a script, zero tokens. Small addition to the ROSTER contract + router.
2. **Run-log memory retrieval.** Ruflo's "search memory before starting / store pattern after success" habit, done Paddock-style: GIDEON greps `gideon-outcomes.jsonl` and `Gideon/` vault notes for similar past tasks before planning, and SCRIBE writes a 3-line "pattern" note after a verified success. Obsidian stays the single source of truth.
3. **Pinned MCP + supply-chain rule.** Turn the lesson into policy in AGENTS.md: any third-party MCP/tool is pinned to an exact version, no `@latest`, no auto-update, no global CLAUDE.md writes.

## 5. Optional prototype (only if you still want hands-on evidence)

Not recommended, but safe if wanted: in a throwaway folder outside `paddock`, run `npx ruflo@3.61.1 mcp start --no-update` with `RUFLO_FUNNEL=0`, **no init**, from a separate Claude Code profile; measure idle RAM/CPU and test whether its OpenAI-compatible provider reaches NVIDIA. Expect ~1 h. This would only confirm the fit table, not change the verdict.

## 6. Plan for approval

| Step | Who | Effort | Needs |
|---|---|---|---|
| A. Record verdict + supply-chain rule in AGENTS.md and vault `Gideon/Decisions.md` | SCRIBE (haiku) | 10 min | your OK; commit via KEEPER |
| B. Tier 0 no-LLM route in ROSTER contract | FORGE (sonnet) + SENTINEL | ~30 min | your OK; ships with 0.9.11 |
| C. Memory-before-planning + pattern note after success | FORGE (sonnet) + SENTINEL + CRITIC | ~1 h | your OK; ships with 0.9.11 |
| D. Optional sandbox prototype (§5) | DISPATCH on PC | ~1 h | explicit go-ahead |

Rollback: A–C are prompt/contract and doc changes in files already under git; revert the commit.
