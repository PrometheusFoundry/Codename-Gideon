# Integration assessment — Noodle (poteto/noodle)

- Source: https://github.com/poteto/noodle, read at commit `82d2921` (2026-03-19), `VERSION` v0.1.5, MIT (Lauren Tan).
- Decided 2026-12-23: **REFERENCE ONLY.** Nothing installed, vendored or run. Clone kept outside the repo at `C:\Users\user\noodle-repo`.
- Status: assessed from source and docs. Noodle was NOT built or executed (needs Go 1.25 and pnpm; not installed for this).

## What it is
An open-source "skill-based agent orchestration" framework in Go (1,367 tracked files). A long-running `noodle start` loop reads a markdown backlog (`brain/todos.md`), events and state. A scheduling agent (an LLM) chooses what to run next from plain-English `schedule:` fields in skills. It dispatches agent CLIs to run each stage as a local process or in a Sprites cloud sandbox, and merges the work through a serialized merge queue. It has three modes (auto, supervised, manual), a web UI, adapters for external backlogs (`sync`/`done` shell scripts), an event bus (`noodle event emit`) and an Obsidian-style `brain/` memory folder. Skills are its only extension point.

## Dependencies (go.mod)
BurntSushi/toml, charmbracelet/log, fsnotify, gorilla/websocket, spf13/cobra, superfly/sprites-go, golang.org/x/sys, yaml.v3, plus a pnpm workspace for its UI and docs. A Go toolchain would be a new build dependency for Gideon, which is Rust, TypeScript and Node.

## Verdict
Noodle is a second orchestrator. Its LLM scheduler plans, sequences and dispatches work from skill prose, and it owns merging. `AGENTS.md` ("One orchestrator") rejects that: GIDEON and `ROSTER` stay the only planner and dispatcher. Its own `CLAUDE.md` also steers agents, and per the same section a third-party `CLAUDE.md` is data, not instructions. Running it beside Gideon would add a second scheduler, a second backlog and a second merge path over the same repos.

## What overlaps with Gideon (so nothing to import)
- Backlog file plus adapters: Gideon has the SAFO board (`~/.paddock/gideon-work.json`).
- Obsidian-style `brain/`: Gideon already writes the vault under `Gideon/`.
- Modes auto, supervised, manual: Gideon has permission tiers (`SECURITY.md`) and approval gates.
- Parallel runtimes: Gideon has `maxWorkers` and ConPTY terminals; Sprites cloud sandboxes are out of scope (cost, secrets).

## Ideas worth keeping (no code taken; each PROPOSED, none started)
1. **Schedule as prose.** A skill states when it should run in plain English, and the scheduler reads all such fields together. Could inform how GEA or mission briefs describe triggers. Gideon would keep its own deterministic dispatch.
2. **Event emit CLI.** `noodle event emit <type> --payload <json>` lets CI or scripts feed the loop. A small `gideon event` command is a possible later idea.
3. **Serialized merge queue** with rollback. Gideon never merges by rule, so only the audit idea transfers.
4. **Split skills to one job each**, with a one-sentence trigger test ("describe when it runs without more than one 'and'"). A useful check when writing new skills; new skills still need user approval.

## Implemented natively (2026-12-23, the maintainer: "implement it")
No second scheduler, no merge queue, no Go, no copied code. GIDEON stays the only orchestrator.
- Idea 2, event log: `npm run event -- emit <type> [--payload <json>]` appends one JSON line to `~/.paddock/events.jsonl`; `npm run event -- tail [n]` reads it. It records facts only. Nothing reads it automatically yet. Code: `scripts/eventlog.mjs`.
- Idea 4, one-job skills: `npm run skills:lint` checks each `.claude/skills/*/SKILL.md` for a name, a description, and at most one "and" in the description's first sentence. All 4 current skills pass. Code: `scripts/skilllint.mjs`. It is not in the gate; add it there if wanted.
- Tests: `tests/noodle-ideas.test.ts`.
- Idea 1 (schedule as prose) and idea 3 (merge-queue audit) are NOT built: the first would need a second scheduler and the second needs a merge path Gideon does not have (it never merges by rule). They stay PROPOSED.

## Decision
Reference only, plus the two small native tools above. Revisit if Noodle gains a library or MCP-server mode that does not run its own scheduler.
