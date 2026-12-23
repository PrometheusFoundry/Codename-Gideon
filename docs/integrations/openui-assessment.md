# Integration assessment — OpenUI (thesysdev)

- Source: https://github.com/thesysdev/openui @ `d347e54`, MIT (Thesys Inc.). Monorepo, 457 MB with assets; npm `@openuidev/*` (lang-core 1.3.0).
- Decided 2026-12-13: **REFERENCE ONLY, NOT INSTALLED. Candidate for UI phase 3 (GIDEON chat dock).**

## What it is
A generative-UI framework: you declare a component library, it generates the system prompt for it, the model streams
"OpenUI Lang" (claimed up to 67% fewer tokens than JSON), and a renderer draws the UI progressively. Runtimes for React,
Vue, Svelte, Angular, SwiftUI, Compose; `lang-core` is framework-agnostic with no runtime dependencies.

## Fit with Gideon
- Real fit: GIDEON's chat could answer with live cards (task status, approvals, model picks) instead of markdown —
  exactly the planned phase-3 right-side chat dock.
- Mismatch: Gideon is vanilla TS, no React (CLAUDE.md). Every ready renderer and component library is React/Vue/etc.;
  `@openuidev/browser-bundle` 0.2.4 ships React + react-dom. Using it means either a React island in the app or writing
  our own small renderer on top of `lang-core`'s parser.
- Token angle: it adds a generated system prompt per call, so it only pays off if the component list stays small.

## Safety findings
- `lang-core` runs a **postinstall that sends pseudonymous install telemetry to PostHog** (salted project id, versions,
  OS, IP as seen by PostHog), opt-out with `OPENUI_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`
  (`packages/lang-core/src/telemetry/install.ts`). Runtime telemetry is opt-in (`OPENUI_RUNTIME_TELEMETRY_ENABLED=1`).
  If ever installed: set `OPENUI_TELEMETRY_DISABLED=1` and pin an exact version.
- `@openuidev/observability-cloud` ships events to Thesys's hosted gateway: never use.
- Its quick start is `npx @openuidev/cli@latest create` — an unpinned `@latest`, which AGENTS.md forbids.

## If pursued (PROPOSED, needs the maintainer)
Spike in phase 3: pin `@openuidev/lang-core` exactly, telemetry off, 4-6 Gideon card components rendered by a ~200-line
vanilla renderer, measure tokens against plain markdown on 10 real GIDEON answers; adopt only if it is not more expensive.
Owner: ATLAS (design) then FORGE; AEGIS reviews the dependency.
