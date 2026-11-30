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
