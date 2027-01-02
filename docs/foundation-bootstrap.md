# Foundation bootstrap — Paddock (GIDEON)

2026-10-24. First-run assessment under the Universal Claude Code Foundation. Labels follow the Foundation.

## Delegation test (GIDEON on Opus 5.5, in Paddock 0.9.5)

Evidence: GIDEON's Claude Code transcript and its sub-agent transcripts in `~/.claude/projects/C--Users-m-ahmed-paddock/`, plus `%APPDATA%\com.paddock.app\llm-usage.jsonl`.

| Step | Agent | Model actually used | Status | Evidence |
|---|---|---|---|---|
| Orchestrate | GIDEON | claude-opus-5-5 | VERIFIED | every main-thread message in the transcript is claude-opus-5-5; console banner "Opus 5.5" |
| Count .ts files | Explore | claude-haiku-5-5 | VERIFIED | 18 files; main.ts 3334, orchestrator.ts 647, mission.ts 577 lines. GIDEON re-ran `find … wc -l` itself to check |
| Explain askTier fallback | coder | claude-sonnet-5-5 | VERIFIED | answer matches `src/router.ts`: fallback only for external models, runs once, its error propagates |
| Typecheck | tester | claude-haiku-5-5 | BLOCKED | its `npx tsc --noEmit` is waiting on a Claude Code permission prompt in the GIDEON console: the Mission allows only `Bash(paddock:*)` without asking |
| Classify a commit | `paddock llm light` | nvidia/nemotron-3.5-lightning-30b-a3b | VERIFIED | returned `fix` in 6.1 s; logged in llm-usage.jsonl with token usage |

Integration status: PARTIALLY VERIFIED. Opus delegated to Haiku, Sonnet and NVIDIA and checked two results against the files; the run cannot finish until the tester's command prompt is answered.

## Capabilities

| Item | Status | Notes |
|---|---|---|
| Claude Code 2.1.310, `claude-opus-5-5` | VERIFIED | `opus` alias resolves to the same model |
| Mission orchestrator = Opus 5.5 (GIDEON) | VERIFIED | default in 0.9.5; Sonnet chats restart on Opus once |
| Haiku / Sonnet sub-agents | VERIFIED | claude-haiku-5-5, claude-sonnet-5-5 in transcripts |
| NVIDIA free endpoints (key in Rust core only) | VERIFIED | lightning, super-vl, gpt-oss-20b answer; deepseek-v4.1-flash and glm-5.3-flash timed out (60 s, twice) |
| Local local model server | VERIFIED earlier | qwen3.5:2b is the router's free fallback |
| `paddock` CLI from agents' Git Bash | VERIFIED (fixed in 0.9.5) | it needed python3 (only a Store stub here); now Node |
| Obsidian vault | VERIFIED | `C:\Users\user\Documents\Obsidian Vault\Gideon\` (7 notes); direct file writes, no plugin |
| Graphify | PARTIALLY VERIFIED | skill installed; graph exists for client OS only, none for Paddock |
| Named skills | VERIFIED | using-superpowers, brainstorming, writing-plans, test-driven-development, systematic-debugging, verify, review, unslop in ~/.claude/skills; xlsx as a plugin skill |
| Skill approval boundary | NOT ENFORCED | Claude Code auto-loads every folder in ~/.claude/skills (313 entries) and enabled plugins; nothing stops an agent writing there. 0.9.5 tells GIDEON to draft skills in ~/.claude/skill-proposals/ instead (instruction only) |
| AGENTS.md | VERIFIED | repo root `AGENTS.md` (12 agents mapped to real invocation) |
| Project CLAUDE.md | VERIFIED | repo root `CLAUDE.md` |
| Global Foundation | VERIFIED | `~/.claude/FOUNDATION.md`, imported by `~/.claude/CLAUDE.md` (approved 2026-10-24) |
| Git | note | repo has no commits; everything is untracked |

## Smallest changes to apply the Foundation

1. Foundation in `~/.claude/FOUNDATION.md`, imported by `~/.claude/CLAUDE.md`. APPROVED by the user; VERIFIED (a fresh session lists the 12 agents).
2. `AGENTS.md` and `CLAUDE.md` at the repo root. APPROVED, done.
3. Mission sub-agents run read-only checks (tsc, npm test, npm run build, git diff/status/log) without a prompt. APPROVED, in 0.9.6.
4. Enforce the skill boundary with a PreToolUse hook that blocks Write/Edit into `~/.claude/skills` and `.claude/skills`. AWAITING USER APPROVAL (global config).
5. Build a Graphify graph for Paddock. PROPOSED.

## Still open from earlier

- Review pipeline end-to-end test on a throwaway repo: NOT RUN.
- Builds and installs used the data-safe procedure; backups in `%USERPROFILE%\.paddock\`.
