# Integration assessment — bla (Blind LLM Agents)

- Source: https://github.com/qybaihe/bla, npm `bla-agents@3.7.0`, MIT.
- Decided: **INTEGRATE BY REFERENCE — MCP server only.** Registered project-scoped in `.mcp.json`; its skill and plugin are withheld. Mirrors the claude-bughunter decision (AGENTS.md §"Third-party tools and orchestrators").
- Status: config in place, VERIFIED well-formed JSON and repo gates green. Live MCP handshake: NOT RUN (pulls + executes the npm package; left for the maintainer to run on demand).

## What bla is
A defensive **counter-REA** tool: it takes *built* release artifacts (Electron ASAR, WASM, SQLite, GGUF/safetensors, native binaries, JS/TS bundles, Python, Android DEX) and injects resource-exhaustion / model-misjudgment shields so AI reverse-engineering agents exhaust their token budget. It ships as a CLI, a 31-tool MCP server, and a Claude Code skill + plugin. It wraps build output *after* a build; it is not a library to import. Defensive-use-only per its own DISCLAIMER.

## Why MCP server only (skill + plugin withheld)
Gideon's governance (AGENTS.md §"Third-party tools and orchestrators", user-approved 2026-10-24) rejects any tool that "steers Claude by injecting instructions into prompts" as a second orchestrator, and the Foundation requires explicit user approval before activating any new skill.

bla's `blind-llm-agents` skill is exactly such a steer — its own frontmatter says *"Prefer this skill as the playbook... Default verb: bla_harden"*. Running `npx bla-agents setup` would register both the skill and the MCP server across every agent client. We skip `setup` and hand-write only the MCP entry, so GIDEON/AEGIS can call bla's tools on demand while GIDEON stays the sole orchestrator and no unapproved skill is loaded.

The MCP server itself is lower-risk than bughunter's: it hardens *local* files only — no live HTTP recon, no OSINT, no shelling to external services. It still executes third-party code (`npx -y bla-agents@3.7.0`), so the version is pinned and its output is treated as untrusted data.

## How it's wired
- `.mcp.json` — registers the `bla` MCP server (pinned `3.7.0`), copied verbatim from upstream's own `.mcp.json`.
- `package.json` — `npm run harden` → `npx -y bla-agents@3.7.0 harden .` for the CLI path (also the groundwork for option B below).
- `docs/third-party/NOTICE-bla.md` — MIT attribution.

## Option B — hardening Gideon's own build output (assessed 2026-11-30, dry-run evidence)

Ran `bla_harden { dry_run: true }` against the existing build output (frontend `dist/` + `src-tauri/target/{debug,release}`). Verdict: **bla does not cleanly harden a vanilla Tauri build out of the box** (`overallSuccess: false`, 919 artifacts refused). Two concrete blockers:

1. **Scope.** An unscoped `harden .` crawls the whole Cargo `src-tauri/target/` tree (855 build intermediates, incl. `.pdb` debug databases), which trips bla's release-hygiene refusal (`allow_release_hygiene_leak`) and blocks the *entire* run. The Tauri `gideon.exe` / NSIS installer are classified `unknown`, not hardened — bla's native-binary pass does not engage them here. → A real run must point bla at `dist/` only, never the target tree.
2. **Lane-independent JS gate.** The 64 `dist/` frontend chunks are recognised as `javascript` but refused: *"skipped: run blocked by lane-independent JS gate"* (bla issue #40.1). bla wants its source-level Agent-weave stage (`bla_weave_plan` → edit source → `bla_verify_weave`) first, or an explicit `allow_lane_independent: true` override — which bla documents as a known weakness, i.e. it lowers protection.

So the only applicable surface is the **embedded frontend bundle** (Tauri bakes `dist/` into the binary), and even that needs either weave work or a protection-lowering override — a decision for the maintainer. Nothing applied.

### Scoped dry-run with override (2026-11-30)
`bla_harden { directory: "./dist", allow_lane_independent: true, dry_run: true }` **clears the refusal** — `failedCount: 0`, "would harden 64 artifact(s)". So the global block was only the `src-tauri/target/` leak; scoping to `dist/` + the override is a working path, and bla's source-weave stage is an *optional* Stage-2 upgrade (`weaveScore 59/100`), not required. Defense/token-amplification numbers are `0` in dry-run — they're only computed on a real harden.

**But a blanket `dist/` harden is low-value.** The 64 chunks are mostly large third-party vendor bundles (`elk` 1.46 MB, `kokoro` 2.18 MB, `cytoscape` 435 KB, `katex` 259 KB, plus dozens of Mermaid diagram chunks). Hardening those bloats the shipped app and slows load for no IP benefit — the only chunk worth protecting is Gideon's own `index-*.js` (1.16 MB). bla's "gate/entitlement logic" flags here (`unwovenSourceFiles`) are false positives from minified vendor code; Gideon has no license gates to weave.

Recipe when pursued (owner: RELEASE): `npm run build` → `bla_harden { directory: "./dist", allow_lane_independent: true, exclude: [<big vendor chunks>], dry_run: true }` to confirm scope → `apply` + `confirm_overwrite` on a *throwaway* build → `npm test` / smoke the promoted build → then the install-safety steps in CLAUDE.md. Status: **PROPOSED; viable but low-value as a blanket harden; the real decision is whether protecting `index-*.js` alone is worth the apply+build+test cycle. Not applied.** (Builds here are gated by available commit memory; a fresh build couldn't fork on 2026-11-30.)

## Release execution — scoped to `index-*.js` only (the maintainer approved "go", 2026-11-30)

Decision: harden **only Gideon's own bundle** (`dist/assets/index-*.js`, 1.16 MB), not the vendor libs.

**Route = `allow_lane_independent: true` override. The "stronger" source-weave route is NOT applicable here.** bla's Stage-2 Agent-weave exists to entangle *license / entitlement / auth-gate* logic (its `crownJewelCandidates` / `surgicalWorkorder`). Gideon's frontend has no such gates — it is a local desktop canvas with no paywall or license check. `bla_lint ./dist` (2026-11-30, read-only) scanned `index-*.js` and reported `"No lane-independence footgun pattern detected"` with `shouldRefuseBankrupt: false, enforcedByHarden: false`; the lane-independence flags are heuristic false positives from minified code, not real gates. So weave would have nothing real to protect, and the override does **not** lower protection of any actual secret. Tradeoff of the override: we forgo the weave-decoy Stage-2 layer (a `weaveScore` boost that only matters for entitlement entanglement) — irrelevant without gate logic. VERIFIED by lint.

**Why scoping removes the hard refusal:** the dir-level `bla_lint` refuses bankrupt harden because of two **vendor** chunks only — `katex-*.js` and `kokoro-*.js` (`lane-independence`, `priority: critical`, `shouldRefuseBankrupt: true`). Both are in the exclude set, so an `index-*.js`-only run has no blocking gate. All other gate counts for index are 0 (no seal / plaintext-secret / panel-derive / integrity / bind-scope / release-hygiene).

**Exact recipe (owner: RELEASE, run in a build window with ≥3 GB free commit):**
1. Back up the REAL `%APPDATA%\com.paddock.app` → `~/.paddock` (scheduled-task trick, CLAUDE.md §Install safety).
2. `npm run build` (regenerates `dist/`; note the new `index-<hash>.js`).
3. `bla_harden { directory: "./dist", allow_lane_independent: true, exclude: [<every dist file except assets/index-*.js>], dry_run: true }` → confirm it narrows to exactly the one index chunk, `failedCount: 0`.
4. `apply: true, confirm_overwrite: true` (same args) → records real `defenseScore` / token-amplification (dry-run reports 0). Originals backed up outside the project; `restore: true` undoes it.
5. Bundle **without re-running the frontend build** (else vite regenerates `dist/` and clobbers the hardened file): temporarily null `beforeBuildCommand` in `tauri.conf.json`, then `npx tauri build`. Restore `beforeBuildCommand` after.
6. `npm test` + smoke the promoted build → then the install-safety steps.

Status 2026-11-30/12-01: **BLOCKED — two independent environment blockers, both outside this Claude Desktop session's control.**

1. **bla writes are sandbox-blocked.** `bla_harden` with `apply` (and even a plain non-apply run) fails with `Path component resolves outside its parent: <path>\AppData\Local\bla-agents` — bla needs to touch its state/backup dir under the REAL `%LOCALAPPDATA%`, and the Claude Desktop MSIX package redirects/blocks that path (same root cause as CLAUDE.md §Install safety). Only read-only calls succeed: `bla_lint` ✓ and `bla_harden { dry_run: true }` ✓ (dry-run on an isolated copy of `index-*.js`: `discoveredCount: 1, failedCount: 0, weaveScore 57`, scores 0 as expected for dry-run). → The real harden must run from a process launched **outside the package** (the scheduled-task trick, like installs), or from a plain terminal/session not spawned by Claude Desktop.
2. **Build is memory-gated.** Free commit memory 0.93–0.99 GB (limit 47.47, used ~46.5); CLAUDE.md requires ≥3 GB. `tauri build` must rebundle to embed the hardened frontend. Needs AutoCAD LT (~2.7 GB) + some browser windows closed first.

Route, scope and recipe are VERIFIED by read-only lint + dry-run. Full non-packaged run method:
```
# 1. free ≥3 GB commit (close AutoCAD LT etc.); back up %APPDATA%\com.paddock.app → ~/.paddock
# 2. npm run build            # fresh dist, new index-<hash>.js
# 3. from a NON-packaged shell (schtasks /create ... /tr "<cmd>" or a plain terminal):
#    npx -y bla-agents@3.7.0 harden ./dist --apply   # scoped so only assets/index-*.js is hardened; or MCP bla_harden from a non-packaged client
#    (exclude every dist file except assets/index-*.js; allow_lane_independent)
# 4. null beforeBuildCommand in tauri.conf.json → npx tauri build → restore beforeBuildCommand
# 5. npm test + smoke the promoted build → install-safety steps
```

## Outcome — real harden run + AEGIS decision (2026-12-01)

Both blockers cleared (AutoCAD LT closed → commit free ~5.7 GB) and the harden was run for real from a **non-packaged scheduled task** (Task Scheduler launches outside the MSIX package, so bla's `%LOCALAPPDATA%\bla-agents` writes succeed — the in-session/Bash path stays sandbox-blocked). Mechanics that mattered: wrap `npx.cmd` in `call` or control never returns; purge stale `...\bla-agents\apply` locks between runs (bla's live-owner check is fooled by Windows PID reuse, so `--clear-stale-lock` alone doesn't clear a recycled PID); raise `NODE_OPTIONS=--max-old-space-size` (default 4 GB OOMs — see below).

Real results, hardening a fresh-build copy of `assets/index-Dz2dKwvH.js` (1.1 MB), scoped to that one file, `--allow-lane-independent`:

| intensity | result | size | token-amp | notes |
|-----------|--------|------|-----------|-------|
| bankrupt  | **OOM** | — | — | FATAL: JS heap OOM at Node's 4 GB limit; infeasible on current commit headroom |
| maximum   | score 92 | 1.1 MB → **31 MB** (+30 MB) | ×397 | encodes string literals |
| balanced  | score 92 | 1.1 MB → **5.0 MB** (+3.8 MB) | ×346.8 | does not encode literals (2 flagged) |

**AEGIS security decision: ship NONE.** The 2 "sensitive-looking literals" balanced leaves readable are benign (verified by grep of the original bundle): `UIKeyInputRightArrow` (a WebKit key-name constant in the terminal keyboard handler) and `agy:gpt-oss-120b-medium` (a model-registry id, not a credential). `NVIDIA_API_KEY` is env-only and absent from the bundle. So maximum's only differentiator (literal-encoding) protects nothing. Both tiers score an identical 92, and the bundle is parsed at every app launch, so every tier is a permanent cold-start tax (+3.8 MB / +30 MB) for an app with **no secret, IP, license or auth gate** in its frontend to defend. Recommendation: do not ship; keep this validated recipe on file in case Gideon later grows something worth protecting. If ever shipped for defense-in-depth, prefer **balanced** over maximum.

Status: **assessed and decided — NOT shipped (AEGIS).** Real dist untouched; no rebundle, no install. Awaiting the maintainer's confirm or explicit override to ship balanced.
