# Floorplan added, SAFO and Internal Arguments refreshed (2026-10-31)

Sources read at: Floorplan 0.6.0 (`main` at cec1075), DoIA 0.4.0 plus unreleased (`main` at 81ef318), SAFO 0.1.2 plus unreleased (`main` at 5a1fa09). Earlier work: `safo-doia-assessment.md`, `safo-doia-status.md`.

None of the three repos' code was run for this work. The permission check refused running code cloned from outside, including their test suites and dry runs. Everything below about their behaviour comes from reading the source and docs (INFERRED unless marked). `python` on this local machine was queried directly: Python 3.15 on Windows has no `fcntl`, `os.O_DIRECTORY`, `os.O_NOFOLLOW`, `os.O_CLOEXEC` or `os.getuid` (VERIFIED).

## Floorplan

A Claude Code plugin (MIT, no dependencies, hooks or MCP servers). Its scripts scan a codebase, Claude names the parts, and it writes a self-contained `floorplan/index.html` with health checks, flows and recent-work highlights. It can also draw a blueprint from a PRD.

How it fits next to Graphify and the Neural map: Graphify and Neural are retrieval graphs for agents. Floorplan is the plain-English map for the maintainer, with a health check Gideon lacks.

| Piece | Status | Where |
|---|---|---|
| Floorplan board node: shows `floorplan/index.html` in the same sandboxed frame as Graphify's views | IMPLEMENTED; not opened in the running app (NOT RUN) | `src/floorplan.ts` |
| GIDEON rule: have Explore Grep `floorplan/graph.json` before searching source, as hints only | IMPLEMENTED; not exercised in a live mission | `contract()` in `src/mission.ts` |
| GIDEON rule: load the `floorplan` skill for maps and PRD blueprints, and say the map is stale after files move | IMPLEMENTED; not exercised in a live mission | same |
| Plugin installed on the local machine | NOT RUN: the maintainer's step, below | `~/.claude/plugins` |

Decisions:
- **Gideon runs no `floorplan/` scripts of its own accord.** A hostile repo could commit its own `floorplan/query.mjs`, so the node only shows the page, whose scripts run inside the sandboxed frame with no app access, and GIDEON greps `graph.json`. The exception is the Floorplan skill's own steps: its `build.mjs` rewrites `serve.mjs` and `query.mjs`, then `open.mjs` starts the server. The map's own search and Health panel cover the node. The Ask bar needs that server.
- **No vendored copy.** The plugin stays upstream and updates with its releases, so check a release before updating.
- **Map updates are not automatic.** Describing new files costs tokens, so GIDEON only reports the map is stale.

Install, from a normal terminal:

```
claude plugin marketplace add haydenschmitty/floorplan
claude plugin install floorplan@floorplan
```

Then start a new session and ask GIDEON: "Make me a floorplan of this app." To check the installed copy against its release: `node <clone of tag floorplan--v0.6.0>/tools/checksums.mjs --check ~/.claude/plugins/cache/floorplan/floorplan/0.6.0`.

## Department of Internal Arguments

**The installer should not start on native Windows.** `scripts/install.py:596` reads `os.O_DIRECTORY`, `os.O_NOFOLLOW` and `os.O_CLOEXEC` at import, before any argument is parsed. All three are missing here, so even the preview should fail with `AttributeError` (INFERRED from the source plus the VERIFIED flags; the script itself NOT RUN). There is therefore no dry run on this local machine, and no install was done. Separately, `python3` here is the Microsoft Store stub; use `python` or `py`.

Adopted into Gideon's own sources, the same way as last time:

| From DoIA | Gideon change |
|---|---|
| `researcher` role | new `researcher` sub-agent (sonnet, read-only, web), persona ORACLE |
| Fresh single-use approval and a quota line for paid actions | contract rule |
| Finding severity, stop after two failed rounds on one finding class | contract rule |
| "Done" needs an observation through the path the user will use | contract rule |
| Preview before `--apply` | contract rule, for whenever the installer becomes usable |

Left out, and why:
- `cloud-engineer`, `devops-engineer` and the `opentofu-spacelift`, `twingate-doppler`, `cyber-tier-review` packs: Gideon has no cloud stack, CI or cyber-tier access.
- The refreshed `python-untrusted-input` pack: `aegis-untrusted-input` is an approved skill, so changing it needs the maintainer's re-approval. PROPOSED.
- "You do not wait": GIDEON's `gideon check --wait` flow relies on waiting, and it is short and bounded.
- Generated agents in a project: still a second registry beside `ROSTER`.

Data class (decided 2026-10-31; the maintainer said "do whats best"): DoIA says an unpaid tier gets public material only. Free NVIDIA terms are UNVERIFIED (see `AGENTS.md`), so the risky-change review now runs on a fresh opus reviewer, and a private diff goes to `gideon llm` only if the maintainer has said that project's code may go there. This gives up the cross-family check, and the review counts against the Claude plan, but it only fires on changes to network, parsing, credentials, hooks, subprocess or logging code. The other `gideon llm` uses (text-only work, second brain) are still told only to leave out secrets. In free mode everything still goes to free models.

One DoIA rule Gideon knowingly does not follow: "A 429 is final." Gideon's router falls back once to a free model on a rate limit. It never falls back to a paid tier or to Claude.

## SAFO

**Still blocked on native Windows.** `safo/cli.py` imports `guardlog`, and `guardlog.py:13` imports `fcntl`, so every `safo` command should fail at start, including `route` and `audit` (INFERRED; the same crash was measured on 0.1.2 on 2026-10-25). `pip install .` should succeed and then give a `safo` that cannot run. Patching SAFO's security code stays ruled out.

Ways to run it, all the maintainer's choice: WSL (declined on 2026-10-25), or the GitHub Action on a Linux runner. The Action needs a GitHub App, a `board.yaml`, a workflow, and a remote that Gideon pushes to. Not set up.

Adopted: a threat-model-first rule for new network, credential, hook or parser surfaces. "No hidden work" is already covered, because the Agile board derives cards from missions and pipelines. `route` is covered by `ROSTER` plus `router.ts`.

### The repository baseline

An agent never runs `--apply`. Gideon adds a contract rule and a `--disallowedTools` entry for it. The entry is a speed bump, because a shell can spell the command other ways.

Plan mode needs only Git Bash; the script prints without calling `gh`. From a clone of SAFO:

```
bash scripts/apply-baseline.sh --repo PrometheusFoundry/Codename-Gideon
```

Read this before applying it to Gideon. From the script source:
- It requires the checks `ci / CI green` and `shell / CI green`. Gideon has no `.github/workflows`, so those checks never report, and any pull request stays blocked.
- `enforce_admins` is false, so the maintainer as admin should still be able to push to `main` directly.
- It limits Actions to GYST's allow-list and enables auto-merge. The tag ruleset makes `v*` tags immutable.

Recommendation: do not apply it to Gideon until the repo has CI with those check names.

## Verification

`npx tsc --noEmit` exit 0, `npm test` exit 0 (112 pass), `npm run check -- repo` 0 fail. Independent Sonnet review: findings fixed. Installed as 0.9.20. Not run: anything from the three upstream repos, the Floorplan node in the running app, a live mission with the new rules, and the `--disallowedTools` pattern against a real command.

## Rollback

Revert the commit. Nothing outside the repo was changed, and the plugin is not installed.
