# Integration assessment — squeez (claudioemmanuel/squeez)

- Source: https://github.com/claudioemmanuel/squeez, commit `a7e0ab2` (2026-11-24), `Cargo.toml` version 1.50.0, Apache-2.0 (`LICENSE`, `NOTICE`). Clone at `C:\Users\m.ahmed\ext\squeez`, read-only. `Cargo.toml` has no runtime dependencies (only `libc` on unix).
- Decided: **INTEGRATE BY REFERENCE, one hook only, after the user approves that exact settings.json entry.** Do not run `squeez setup` or `install.sh`. Proposed by INTEGRATOR, not yet confirmed by the user.
- Status: assessment from reading source and docs only. Nothing was built, run or installed. Whether the proposed single-hook command works on Windows is UNVERIFIED (see "How it would be wired"). All benchmark numbers are the vendor's claims.

## What it is
A single static Rust binary that sits in Claude Code hooks and compresses tool output before the model reads it. Mechanism (`README.md:15-18`, `README.md:64-100`): Bash commands are rewritten to run through `squeez wrap` (handlers for 60-plus programs, filter DSL, dedup, truncation of outputs over 500 lines); repeated reads collapse to "identical to Read #N" or a diff; large images are downscaled; dropped content is stashed and retrievable via `squeez_retrieve` (MCP server, 18 tools); Agent/Task prompts are compressed at dispatch; a budget advisor and a cap on concurrent sub-agent spawns. It does no model routing.

Vendor claims: aggregate "91.2% total token reduction" on its own fixtures, "Bash output -88.7%", markdown/context files -18.1% (`README.md:219-226`). Those are synthetic fixtures; several common cases are about 0 to -2% (`git_diff -1%`, `jest_failures -1%`, `kubectl_pods 0%`, `README.md:204-211`). Its own real-session receipt example shows 323,964 tokens avoided over 27 sessions (about $1.30 at Opus input price) (`README.md:20-26`). Expect real savings far below the headline.

## What `squeez setup` would change in `~/.claude` (`src/hosts/claude_code.rs`)
- **`settings.json` hooks** (`claude_code.rs:274-329`): PreToolUse (matcher `Bash|Read|Grep|Glob|Agent|Task`, `:44`), SessionStart, PostToolUse, SubagentStop, PreCompact, PostCompact. Hook scripts are written to `~/.claude/squeez/hooks/` and called as `bash <path>` (`:61-63`). Existing entries are upgraded in place.
- **`statusLine`: yes, it rewrites it.** `patch_settings` first strips any squeez statusLine, then, because `buddy = true` by default (`src/config.rs:396`), calls `register_buddy_statusline` (`claude_code.rs:213-236`, `:288-293`). That stores the user's current statusLine command in `<buddy>/hud-command` and replaces `statusLine` with a buddy chain shim that runs the original and then squeez's. The bridge would still run, but `settings.json statusLine` would no longer point at `statusline-tee.mjs`, and anything that reads that key (including a bridge that checks the command string) would see a different value. It is restored on uninstall (`claude_code.rs:239-247`, `:331-360`). Set `buddy = false` in squeez's `config.ini` before setup to avoid it: the `buddy` key is read at `config.rs:666` and `setup` strips the buddy hooks when false (`claude_code.rs:288-293`, `:467-470`). Whether `config.ini` can be pre-created before first `setup` is UNVERIFIED.
- **`~/.claude/CLAUDE.md`: yes.** `inject_memory` writes a "persona" block between `<!-- squeez:start -->` markers (`claude_code.rs:517-548`). The default persona is Ultra, a terse-output steering text (`persona.rs:1-20`, `config.rs:315`), plus optional "focus" rules. This is exactly the prompt-steering the governance rejects. `persona = off` and `focus = off` skip the injection (`claude_code.rs:524-527`).
- Slash commands `~/.claude/commands/squeez.md` and `buddy.md` (`:62-75`, `:92-94`). Commands are not skills, but they are new prompts that a user could trigger.
- MCP: `squeez mcp` is a stdio server; the Claude Code adapter code I read does not register it in settings (grep for `mcpServers` in `src/hosts` found nothing). So the "retrieve" tool is not wired unless you add it by hand.
- Session memory: each session start injects summaries of previous sessions in the same repo (`README.md:99-100`). That is a second memory next to Gideon's `memory.yaml`.

## Network and telemetry
No telemetry endpoint found. Network code is in `src/commands/update.rs` (GitHub releases and API, `update.rs:130-141`, SHA256-checked unless `--insecure`) and `src/commands/export.rs` (OTLP POST to an endpoint you give, `http://` only, `export.rs:134-135`). Neither runs unless you invoke it; I did not find an automatic update call in the hooks (`grep curl|wget hooks/*.sh` found none). `install.sh` downloads from `releases/latest` (`install.sh:13`), which is an unpinned URL, then verifies against a checksums file from the same release, so a compromised release would pass its own check. Content-free metrics only for export. Secret-looking content is never stashed (`README.md:76`). UNVERIFIED: I read the hooks and adapters, not every handler.

## License
Apache-2.0. Personal and internal use is allowed with no restriction. Obligations only if you redistribute: keep the license text and `NOTICE`. Gideon does not ship it; if it ever bundles the binary, add `docs/third-party/NOTICE-squeez.md`. NOTICE also credits an MIT-licensed ruleset (`NOTICE`).

## Overlap with Gideon
- `src/router.ts` routes models; squeez does not. It will not stop Opus overuse.
- `src/budget.ts` tallies LLM usage and grades it; squeez's "receipt" is a different metric (tokens avoided).
- `gideon memory compact` and `memory.yaml` (`src/mission.ts:118`) overlap squeez's session memory, so turn that off.
- Output compression and read dedup in Claude Code sessions: **not present in Gideon.** That is the real gap this tool fills.
- `~/.claude/hooks/` has only `skill-guard.mjs` (names only checked), so there is no competing PreToolUse output hook.

## Risks
1. `setup` touches `settings.json` (six events), `CLAUDE.md` (persona injection), `statusLine` (buddy shim) and `commands/`. Four of those need separate approval under AGENTS.md section "Third-party tools and orchestrators".
2. Rewrites the command Claude Code runs (`squeez wrap <cmd>`) in PreToolUse, behind its own "safe" gate (`README.md:64`). A wrapped command changes what a permission rule sees. Fails open, but still a behaviour change; test with Gideon's own `npm test` output.
3. The agent-spawn ceiling can deny a sub-agent spawn (`pretooluse.sh:9`). That could block GIDEON's parallel delegation. Set it high or disable it.
4. Agent/Task prompt compression rewrites GIDEON's briefs (`README.md:93`, `README.md:259`). That corrupts the contract format in `src/mission.ts` if it trims fields. Exclude Agent/Task from the matcher.
5. Needs Git Bash on Windows (`README.md:37`); it already exists here, but hooks run under bash, not PowerShell.
6. Unpinned `releases/latest` in `install.sh`. Use a pinned source build.

## How it would be wired (smallest safe path)
1. Build from the pinned commit outside the repo: `cargo install --git https://github.com/claudioemmanuel/squeez --rev a7e0ab2 --locked`. This only builds the binary and does not run `setup` (a `cargo install` cannot run post-install scripts; VERIFIED by Cargo semantics, not run here). Record the binary SHA256.
2. Do not run `squeez setup`, `install.sh` or `npx squeez`.
3. Smoke test with no hooks: pipe real test output through `squeez filter` or `squeez wrap` by hand and compare token counts against the Gideon `npm test` log. NOT RUN.
4. If the savings are real, ask the user to approve this single hook (below). Bash only, so no Read, Agent or Task rewriting, no persona, no statusLine change.

### PROPOSED `~/.claude/settings.json` diff (NOT applied; needs the user's approval for this specific change)
```diff
   "hooks": {
+    "PreToolUse": [
+      {
+        "matcher": "Bash",
+        "hooks": [
+          { "type": "command", "command": "\"C:/Users/m.ahmed/.cargo/bin/squeez.exe\" hook pre-tool-use", "timeout": 10 }
+        ]
+      }
+    ],
```
No `statusLine`, `env`, `model` or `CLAUDE.md` change. If the user already has a `PreToolUse` array, append the object instead of adding the key. UNVERIFIED: that the `squeez hook pre-tool-use` subcommand accepts stdin directly (the shipped script `hooks/pretooluse.sh` calls it that way, `pretooluse.sh:4`) and that it behaves with a `Bash`-only matcher on Windows; check in a scratch `CLAUDE_CONFIG_DIR` first. Rollback: delete the entry.

## Verdict
**INTEGRATE BY REFERENCE (single approved Bash-only hook, pinned source build).** It is Apache-2.0, dependency-free and the only candidate here that adds a capability Gideon lacks (tool-output compression). But `squeez setup` as shipped writes four things the governance forbids without approval (hooks, CLAUDE.md persona, statusLine shim, slash commands), so skip it. Savings are real only on noisy output (builds, installs, logs); the 91% headline is from synthetic fixtures. It will not stop Opus overuse; keep that in Gideon's router and the delegation rules.
