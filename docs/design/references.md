# Design references (on demand only)

For ATLAS when a UI question needs an outside pattern. Gideon's own rules are in `/DESIGN.md`; these are inspiration,
never a look to copy (no logos, brand fonts or signature colours).

- Local copy: `<external-reference-directory>/awesome-design-md/design-md/<site>\DESIGN.md`
  (VoltAgent/awesome-design-md @ `f263c87`, MIT, 134 sites; outside the source tree, not loaded by anything).
- Online: `https://raw.githubusercontent.com/VoltAgent/awesome-design-md/f263c87/design-md/<site>/DESIGN.md`.

## Token rule
Each file is 20-45 KB (about 6-11k tokens). Read at most one per task, and only the section you need
(`grep -n '^## ' <file>` first, then read that range: usually `## Components` or `## Do's and Don'ts`).

## Closest to Gideon (dark, dense, command-first tools)
| Site | Size | Look at it for |
|---|---|---|
| `raycast` | 41 KB | command palette, list + preview panel, keyboard hints |
| `linear.app` | 24 KB | dense lists, status colours, quiet chrome |
| `warp` | 24 KB | terminal blocks next to AI chat |
| `cursor` | 22 KB | code + agent side panel |
| `opencode.ai` | 33 KB | terminal-first agent UI |
| `superhuman` | 22 KB | speed cues, shortcut-led flows |
| `claude` | 34 KB | chat surface (Gideon must match the Claude desktop layout from screenshots, not by copying) |
| `vercel` | 41 KB | dark neutral greys, typography scale |
