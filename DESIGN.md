# DESIGN.md — how Gideon looks and feels

Read by ATLAS (and FORGE on UI work) before any visual change. `AGENTS.md` says how Gideon is built; this file says
how it should look. Source of truth for values is `src/styles.css` `:root`; if this file and the CSS disagree, the CSS
wins and this file is fixed. Format follows the DESIGN.md convention (VoltAgent/awesome-design-md); content is Gideon's own.

## Overview
A dark, quiet command center for a live operator: grey grounds, tone-separated cards, one coral accent used sparingly,
status colours that mean one thing each. Dense but calm; nothing moves unless something changed. Palette lineage:
client OS (`tknl-os/src/shared_tokens.html`). Light theme exists (`:root[data-theme="light"]`), warm off-white.

## Colors (dark)
| Role | Token | Value | Rule |
|---|---|---|---|
| Ground | `--bg` | `#161618` | app background |
| Surfaces | `--panel` / `--panel-2` / `--panel-3` | `#1f1f22` / `#29292d` / `#333338` | raise by tone, not by border |
| Terminal | `--term` | `#111113` | xterm wells |
| Lines | `--line` / `--line-2` | white 8% / 14% | hairlines only |
| Text | `--ink` / `--ink-soft` / `--muted` / `--dim` | `#f5f5f5` / `#c4c4c8` / `#9a9aa2` / `#7c7c85` | four steps, no more |
| Accent | `--accent` | `#e8604d` coral | primary button and selection only (the maintainer's choice, 2026-12) |
| Working | `--work` | `#2bbcb3` teal | only for "working" |
| Ready | `--ok` | `#6db86d` | idle / ready |
| Needs you | `--needs` | `#e8b048` gold | attention, approvals |
| Error | `--bad` | `#d94545` | exited, errors |
| Link | `--info` | `#5a8fd4` | links |

Never add a colour outside these tokens. Light theme keeps the same roles with darker accents (contrast >= 4.5:1).

## Typography
- Sans: Geist (fallback Inter, Segoe UI). Mono: JetBrains Mono, for terminals, ids, models, paths.
- Base 13px / 1.4. Common steps: 11, 12, 12.5, 13, 15, 18px. Headings stay small; weight (600) does the work.

## Layout
- One top bar `#bar` (42px, glass, blur 8px) and one sidebar `#shell` (collapsible, resizable) on every screen,
  behind the `newLayout` setting (`body.nl`).
- Nav order comes from `src/nav.ts` only (sidebar, palette and keys 1-9 share it). Command palette: Ctrl+Shift+P.

## Shape and depth
- Radii: card 20px, well 14px, input 12px, pill 999px, small buttons 7px.
- Cards separate by tone (`--card`), not borders. Shadows only on floating things (menus, nodes): `0 10px 30px rgba(0,0,0,.35)`.

## Motion
- Default duration `--dur` 0.15s; opacity and border-color transitions. Gold "nudge" pulse marks needs-you.
- `prefers-reduced-motion` turns all animation off. No decorative loops on idle screens.

## Components
- Buttons: transparent with hairline; `.primary` = coral fill, white text, 600. Focus ring 2px coral.
- Status dot: one of work / ok / needs / bad; needs gets a soft gold halo.
- Crew art (pixel personas, `src/personas.ts`) stays; it is identity, not decoration.

## Do / Don't
- Do: reuse tokens; one primary action per view; show real state or say "unknown".
- Don't: teal for anything but working; coral for decoration; new fonts; borders to separate cards;
  copy another brand's look, logo or fonts (reference DESIGN.md files are for patterns only, see `docs/design/references.md`).
