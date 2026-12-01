# claude-bughunter — integration assessment

- Decided: **INTEGRATE BY REFERENCE** (read-only knowledge adapter), 2026-11-25.
- Source: `elementalsouls/Claude-BugHunter` @ `464251e`, clone fast-forwarded to `04abf74` on 2026-12-01 (upstream fixes to engine/OSINT/scope plus more cited disclosures in `hunt-*`; still 58 `hunt-*` skills; licence unchanged; nothing we run) (clone: `C:\Users\m.ahmed\Claude-BugHunter`, outside the Gideon tree).
- Read in full before this decision; this is untrusted third-party content.

## What it is
A Claude Code plugin ("84 skills, 15 slash commands, Burp MCP") for bug bounty and external red-team work, by Sachin Sharma. Four layers: methodology skills, 58 `hunt-*` web/vuln-class reference skills built from ~681 disclosed HackerOne reports, enterprise platform attack chains, and reporting/validation gates. Ships a Python "engagement engine" (deterministic recon → arsenal map → opt-in active hunt) and a HackerOne MCP server.

## Licence
- Code: **MIT** (`LICENSE`, © 2026 Sachin Sharma). Copying with attribution is permitted.
- Content/docs: **CC-BY 4.0** (`LICENSE-CONTENT`), attribution required.
- We integrate by reference anyway (cleaner, no vendored copy to maintain); attribution recorded in `docs/third-party/NOTICE-claude-bughunter.md`.

## Risk flags (why we do NOT install it as a plugin)
This is active offensive tooling. Installing the plugin would auto-load 84 skills + 15 commands + the HackerOne MCP globally and let it "stop being a chatbot and start behaving like a red-team operator" — a second orchestrator, which `AGENTS.md` rejects. Specific flags:

| Area | Behaviour | Our stance |
|---|---|---|
| `engine/recon.py`, `verifier.py`, `osint.py` | Fire HTTP requests at targets; shell out to `gau`, `katana`, `curl`, `httpx-toolkit` | **Fenced off.** Never run from Gideon. |
| `engine/agent.py` | Headless `claude -p` dispatch for opt-in active hunting | **Fenced off.** |
| `mcp/hackerone/server.py` | HackerOne API client; needs a user API token | **Not installed.** No MCP server added. |
| `skills/offensive-osint/scripts/*.py` | Only skills dir shipping executable Python (dashboard, h1_reference, secret_scan) | **Fenced off.** Not referenced. |
| `engine/memory.py`, `state.py`, `attack_metrics.py` | `shutil.rmtree` / `os.remove` on the engine's own engagement/evidence dirs | N/A — engine not run. |
| `hunt-*/SKILL.md` (×58) | Pure Markdown vuln-class references (detection patterns, payloads, bypass tables) | **The useful, safe part.** Read-only reference for defensive review. |

No obvious backdoor, exfil, or destructive host-level command found in the read. The `rmtree`/`remove` calls are scoped to the engine's own state dirs and only run if you run the engine, which we do not.

## Integration
A GIDEON sub-agent `bughunter` (`~/.claude/agents/bughunter.md`, model sonnet, **tools Read/Grep/Glob only** — no Bash, no network, so it physically cannot run any of the fenced tooling). It reads the clone's `skills/<class>/SKILL.md` files as reference data and applies the patterns to Gideon's **own** source. It is a defensive code-review helper, not a scanner.

- **Not a roster member.** Roster stays at 17 (`src/mission.ts` ROSTER unchanged). BUGHUNTER is an invokable helper only.
- SENTINEL may consult it too (via GIDEON, added 2026-12-01): BUGHUNTER returns security test cases per class (hostile input, target `file:line`, expected safe behaviour) and SENTINEL writes and runs the tests. BUGHUNTER stays Read/Grep/Glob only and never writes or runs tests.
- AEGIS and SHERLOCK may consult it (via GIDEON) for per-class detection patterns, or read the same skill library directly — they already have Read/Grep/Glob.
- The clone stays outside the Gideon tree and is treated as untrusted data.

## Not done / open
- The clone is not pinned beyond the recorded commit; if kept, `git -C ...Claude-BugHunter checkout 04abf74` to freeze it. PROPOSED.
- Enterprise-platform and `offensive-osint` skills are out of scope for defensive self-review; the adapter points at web/vuln-class `hunt-*` references only.
