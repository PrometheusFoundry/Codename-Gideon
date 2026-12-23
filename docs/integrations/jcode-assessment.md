# Integration assessment: jcode (1jehuang/jcode)

- Source: https://github.com/1jehuang/jcode, read at commit `dc15278` (2026-12-23, shallow clone), crate version 1.11.8, MIT (Jeremy Huang). Vendored `ratatui-jcode` has its own MIT notice; `form-mermaid` has a separate licence note (`docs/FORM_MERMAID_LICENSE.md`) that was not audited.
- Decided 2026-12-23: **REFERENCE ONLY.** Nothing installed, vendored, built or run. The clone is kept outside the repo (`/tmp/jc/src` in the cloud sandbox, disposable).
- Status: assessed from README, docs and the `jcode-command-risk` crate. jcode was NOT built or executed (about 1.2 million lines of Rust, 100+ crates; not needed for the assessment).

## What it is
A standalone, terminal-first coding-agent harness written in Rust. It is a replacement for Claude Code / Codex CLI, not a library or plugin. It brings its own always-on daemon, TUI and desktop client, provider layer (Claude and OpenAI OAuth, Bedrock, Gemini, Copilot, Antigravity, OpenRouter and more), tool registry, persistent memory, a "swarm" where agents coordinate on one repo, ambient/overnight modes, a "self-dev" mode where it edits its own source, a browser provider, voice, iOS/cloud sync, and its own telemetry.

## Licence
MIT. Compatible with a public Gideon repo. Credit is recorded in `docs/third-party/NOTICE-jcode.md`; no code was copied.

## Verdict: second orchestrator, so reference only
`AGENTS.md` ("One orchestrator") rejects a tool that plans, dispatches or steers agents on its own. jcode does all three:
- Its swarm tool turns the main agent into a coordinator that spawns and manages teammates, with a server that watches file reads and edits across agents. That is a second planner and dispatcher over the same repos as GIDEON and `ROSTER`.
- It owns the model session (provider auth, routing, tool execution, compaction), so it would replace Claude Code underneath Gideon rather than sit beside it. Gideon's premise is Claude Code as the primary executor with its permission model, hooks and deny rules intact.
- Self-dev, ambient and overnight modes let it act unattended and rewrite itself, which conflicts with Gideon's approval gates and "never merge" rule.
- There is no MCP server or importable library to register by reference like `bla` or `context-mode`. Its MCP support is as a client of other servers. Its stable surface is `api-bridge` / SDK for driving jcode sessions, which would make jcode a worker that Gideon dispatches; that works against the single-orchestrator rule and is not worth a Rust toolchain and a daemon.

Also noted, none of it blocking on its own:
- Install is `curl | bash` / `irm | iex` of a hosted script (jcode.sh). Not something a thread runs.
- Telemetry is on by default (usage statistics, and per its policy possibly the account email; transcript sharing is opt-in). Opt-out is `JCODE_NO_TELEMETRY` or `DO_NOT_TRACK`. Gideon's rule is that nothing about the project leaves the machine unasked.
- Memory recall sends bounded memory batches to a third-party relevance service (Jev). Gideon's memory stays in the vault and `memory.yaml`.
- It reads credentials from other tools (`~/.claude/.credentials.json`, Codex, OpenCode) after a prompt. That is the exact surface AEGIS keeps closed.
- Hooks, skills or instruction files it ships would be third-party text steering Claude, so data, not instructions.

## What overlaps with Gideon (nothing to import)
- Parallel agents and file-conflict awareness: Gideon has `maxWorkers`, worktrees, the SAFO board and the shared-tree rules.
- Persistent memory: vault, `memory.yaml`, second brain.
- Provider failover and cost control: free-tier routing, `gideon llm`, budgets, the Antigravity provider.
- Lifecycle hooks: Claude Code hooks plus `npm run event`.
- On-demand MCP tool search (`mcp_tools = "on-demand"`): already noted from NOCA as a possible idea, still PROPOSED.
- Memory and speed benchmarks (about 0.7 MiB per extra headless session): a different product class (a CLI daemon), so not comparable with a Tauri desktop app.

## Idea taken: judge by blast radius, not command name
`crates/jcode-command-risk` classifies a shell command as safe, low, confirm or catastrophic by what it would destroy and whether it can be undone, with a small absolute path deny that does not depend on parsing the command correctly. Gideon's `src/cmdguard.ts` already covers `rm`, `rd`/`del`, `Remove-Item`, `mv`, `truncate`, protected roots and risky git. jcode's list of destructive verbs showed gaps, so these were added to the warn-only guard (no code copied, idea only):
- `shred`, `wipefs`, `srm` on a drive, home dir or protected root.
- `find <danger path> ... -delete` or `-exec rm|shred|rmdir`.
- `chmod -R` / `chown -R` / `chgrp -R` on a drive, home dir or protected root.
- `dd of=` a block device, a drive, home dir or protected root.
New rule name `destructive-verb`. It is warn-only like the rest of the guard. It is deliberately NOT in the blocking set shared with the Rust port (`recursive-delete`, `force-push`, `git reset --hard`, `git clean -f`), so the parity vectors are unchanged. Tests: `tests/cmdguard.test.ts` (7 new warning vectors, 5 new clean vectors). Not built: jcode's two-stage "reflection" step, where the model must re-justify a risky command against the user's request. That would be a new approval flow and stays PROPOSED.

## Other ideas, PROPOSED only, none started
1. **Reflection gate** for risky commands (see above), as an optional step before a blocking Rust-side decision.
2. **Exact-resume and turn-outcome semantics** (`turn_done.success`, stop reasons): worth comparing with Gideon's mission liveness and restart handling next time that code is touched.
3. **Prompt-cache-cold notice**: jcode warns when the cache goes cold. Could feed the Usage page if Claude Code exposes the signal.

## Decision
Reference only, plus the small `cmdguard` extension. Revisit if jcode ever ships a mode that exposes tools without running its own orchestrator, ideally as an MCP server with telemetry off by default.
