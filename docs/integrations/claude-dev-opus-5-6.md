# Opus 5.6 and 5.6-era habits (2026-12-26)

Sources, read 2026-12-26:
- claude.dev, "Getting the most out of Opus 5.6" (2026-12-21): https://claude.dev/blog/getting-the-most-out-of-opus-5-6/
- claude.dev, "Rethinking Claude Code best practices" (2026-12-16): https://claude.dev/blog/rethinking-claude-code-best-practices/
- Product Compass, Opus 5.6 and Sonnet 5.6 guide (2026-12-22): https://www.productcompass.pm/p/claude-opus-5-6-guide. Only the free part was read (benchmarks, sections 1 and 2, step 1). Steps 2 to 7 are paywalled and were not read or bypassed.

Backup before this change: `~/.paddock/appdata-20261226-pre-blogs/` (app data and `.paddock` state). Earlier practices from the claude.dev posts are in `claude-dev-blog-practices.md`; the default orchestrator decision is in `model-layout-2026-12.md`.

## Changed
| Change | Source | Evidence class |
|---|---|---|
| `claude-opus-5-6` is a selectable orchestrator (label, model row, price row in TS and Rust, parity fixture). Not the default. | Opus 5.6 post: same price as 5.5 | Price is the post's claim; recheck the pricing page |
| Contract "Habits for 5.6 models": goal and score briefing, test depth, independent thinking, review rounds for visual work, progress updates, images as files. The brief template's "Do" now means outcome plus required steps only. | Opus 5.6 post | Anthropic's A/B runs and recommended text; not re-measured in Gideon |

## Not changed, and why
- **Default orchestrator stays Sonnet 5.5** (user decision 2026-12-13, bench-backed). No 5.6 bench exists in Gideon, so moving the default to Opus or Sonnet 5.6 is unsupported. Run `scripts/bench/run.mjs` with the 5.6 models first.
- **Effort stays `medium`.** Product Compass uses xhigh for Opus 5.6; Anthropic says start at medium and retest, since levels do not map across models. Unmeasured either way.
- **Sonnet 5.6 not added.** No price is published in the sources read, and prices are never guessed here.
- **Fable for leading agents.** Anthropic still prefers it for big teams; Product Compass disagrees on cost. the maintainer's call.
- **Third-party delegation skills, API settings (max_tokens, compaction budget, 1-hour cache), auto mode, deny rules, sandbox, `/doctor prompt-audit`.** Either not applicable (Gideon drives the CLI), or settings that need the maintainer's approval. Native Windows has no sandbox.
- Auto-compact: Gideon sets none; both sources say leave the default.

## Not verified
No benchmark was run for this change.
