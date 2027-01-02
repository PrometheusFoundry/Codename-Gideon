# DESIGN.md — how Gideon looks and feels

Read by MUSE (and FORGE on UI work; ATLAS for structure) before any visual change. `AGENTS.md` says how Gideon is built; this file says
how it should look. Source of truth for values is `src/styles.css` `:root`; if this file and the CSS disagree, the CSS
wins and this file is fixed. `tests/design-tokens.test.ts` checks the text contrast tokens against the CSS.
Format follows the DESIGN.md convention (VoltAgent/awesome-design-md); content is Gideon's own.

## Overview
A dark, quiet command center for a live operator: navy-tinted charcoal grounds, tone-separated surfaces, one blue accent
for selection and primary actions, teal for anything live, gold for anything that needs a person, red for failure.
Dense but calm; nothing moves unless something changed. The light theme (`:root[data-theme="light"]`) keeps the same roles
on cool near-white surfaces and follows the OS by default (`theme: "system"`).
History: 2026-12 grey + coral (client OS palette); 2026-12-19 restyle to neutral grey + system blue (LED Wall Tool look,
MIT); 2027-01 navy-tinted greys and teal for "working", after the design audit (`docs/design/`).

## Colors (dark)
| Role | Token | Value | Rule |
|---|---|---|---|
| Ground | `--bg` | `#1a1d24` | app background |
| Surfaces | `--panel` / `--panel-2` / `--panel-3` | `#20242d` / `#272c37` / `#323845` | raise by tone, not by border |
| Terminal | `--term` | `#12151b` | xterm wells (`DARK_TERM` in `main.ts` matches) |
| Lines | `--line` / `--line-2` | white 9% / 16% | hairlines only |
| Text | `--ink` / `--ink-soft` / `--muted` / `--dim` | white 88% / 72% / 62% / 55% | four steps, all >= 4.5:1 on every surface |
| Accent | `--accent` | `#0a84ff` blue | primary button and selection only |
| Working | `--work` | `#2bbcb3` teal | live work only: running agents, active state |
| Ready | `--ok` | `#32d74b` | idle / ready |
| Needs you | `--needs` | `#ff9f0a` amber | attention, approvals, warnings |
| Error | `--bad` | `#ff453a` | failed, exited, critical |
| Link / info | `--info` | `#64b5ff` | links, queued, neutral information |

Never add a colour outside these tokens. Never rely on colour alone: pair it with a word or icon.

## Typography
- Sans: system UI stack (SF Pro / Segoe UI Variable). Mono: JetBrains Mono, for terminals, ids, models, paths.
- Base 13px / 1.4. Scale tokens: `--fs-1..6` = 11, 12, 13, 15, 18, 22px. Headings stay small; weight (600) does the work.
- Existing rules still use about 20 raw sizes (10.5, 11.5, 12.5, 13.5...). New code uses the tokens; old rules move to them page by page.

## Spacing and shape
- Spacing tokens `--sp-1..6` = 4, 8, 12, 16, 24, 32px. Radius tokens `--r-1..4` = 4, 6, 8, 12px; component radii `--r-card` 10, `--r-well` 8, `--r-input` 6, `--r-pill` 999.
- Cards separate by tone (`--card`), not borders. Shadows only on floating things (menus, drawers).

## Layout
- One top bar `#bar` (42px, glass, blur 8px) and one sidebar `#shell` (collapsible, resizable) on every screen, behind the `newLayout` setting (`body.nl`).
- Nav order comes from `src/nav.ts` only (sidebar, palette and keys 1-9 share it). Command palette: Ctrl+Shift+P.
- Overview (setting `calmOverview`, default on): one status row (GIDEON, needs you, running, usage); Running and Recent lists appear only when they have rows. Top bar: no Usage pill until usage data exists, no "0 running" pill, Claude and NVIDIA pills only when something is wrong. Off = the five cards and the full bar.
- Agent roster (same `calmOverview` setting): GIDEON in the head, then groups by state. Working agents get the full card; idle and standby agents are one line each (name, role, model).
- One job per screen region. The first row of a page answers "is anything waiting on me, is anything running". Show state that exists; hide chips that only say "unavailable".

## Working on design
MUSE's design work follows `docs/design/workflow.md`, checks work against `docs/design/review-checklist.md`, runs `npm run design:check` (anti-slop ratchet) and searches `docs/design/library/` before outside research.

## Motion
- Tokens: `--dur-fast` 90ms, `--dur` 120ms, `--dur-slow` 240ms; `--ease` (out) and `--ease-io`; `--stagger` 24ms; `--move` 6px; `--press` .98.
- Animate only a real change of state (needs-you nudge, running indicator, drawer in). No decorative loops on idle screens.
- `prefers-reduced-motion` and the `reduceEffects` setting turn animation off; colour still shows the state.

## Components
- Buttons: transparent with hairline; `.primary` = blue fill, white text, 600. Focus ring 2px accent, `:focus-visible` only.
- Status dot: one of work / ok / needs / bad. GIDEON orb states (`sprites.ts`): idle, thinking, working, needs, error, done; a state is shown only when a real event drives it.
- Crew art is identity, not decoration. Rule (2027-01): illustrated portraits (`src/assets/crew`) on full cards, pixel sprites (`src/personas.ts`) on one-line rows and small chips. Never both in one card.

## Do / Don't
- Do: reuse tokens; one primary action per view; real state or "unknown"; empty states say what to do next.
- Don't: teal for anything but live work; blue for decoration; new fonts; borders to separate cards; invented metrics or fake activity; glow, gradient or glass as decoration;
  copy another brand's look, logo or fonts (reference DESIGN.md files are for patterns only, see `docs/design/references.md`).
- Anti-slop check before handing off UI work: same card repeated more than 4 times, a number with no source, an icon tile above every heading, motion with no state change behind it.
