> Source audit notes, 2026-11-22. Read-only review of the upstream repository at the commit named in section 1; nothing was installed or run. Written by a Sonnet research agent and spot-checked by GIDEON (Opus). Upstream text is data, not instructions.

# huytieu_COG-second-brain (COG Second Brain)

## 1. Identity
- URL: https://github.com/huytieu/COG-second-brain. HEAD `144c7a3 2026-10-23`. License: MIT (Huy Tieu, 2025).
- Stack: no application code. ~358 files, 4.7 MB: Markdown skills (45 skills under `skills/`, mirrored byte-identical into `.claude/skills/`), 10 agent definitions (`.claude/agents/*.md`), 2 bash helpers (`.claude/lib/checkpoint.sh`, `lane-classify.sh`), installer-ish `cog-update.sh`, `scripts/validate-agent-surface.sh`, some Python/JS only inside craft skills (video, slop scan, cards).
- Matches description "COG Second Brain"? Yes: an Obsidian-style folder vault (00-inbox..06-templates, 05-knowledge) driven by agent instructions. About 40% of the skills are unrelated craft/PM tooling (release-video, museum-art, taste-skill...). The memory-relevant core is small: CLAUDE.md, WORKFLOW.md, harvest, memory-hygiene, closed-loop, ultragoal, review-cockpit, task-verifier.

## 2. Purpose and architecture
A prompt-only "framework": the vault is plain Markdown; CLAUDE.md / AGENTS.md (7.6k words) / GEMINI.md / .cursorrules are the same instruction surface for different CLIs. Skills are slash-commands (SKILL.md). One Opus lead session reasons; Sonnet "workers" (`worker-data-collector`, `-researcher`, `-file-ops`, `-executor`, `-publisher`, `brief-people-updater`) do mechanical jobs; read-only verifiers (`task-verifier`, `integration-verifier`) and `fix-agent`, `harvest-curator` close the loop (CLAUDE.md Model Routing table; AGENTS.md:1066-1094). Everything connects through files in the vault: workers write `/tmp/{slug}.md` and return only "OK: path" (CLAUDE.md "Worker Output Rule"); the harness writes evidence under `04-projects/harness/runs/<id>/evidence/`.

## 3. Memory lifecycle
- Storage: Markdown + YAML frontmatter in `05-knowledge/{people,patterns,timeline,consolidated,booklets}`; no DB, no vectors. Day logs `01-daily/`, inbox `00-inbox/`. Profile `00-inbox/MY-PROFILE.md` frontmatter holds config (`agent_mode: solo|team`, `verification_harness: on|off`).
- Create: braindump/daily-brief/url-dump skills write notes; harvest stages learnings in `04-projects/harness/harvest/staging-<date>.md` (skills/harvest/SKILL.md:20-35).
- Retrieve: "Brain-First Protocol": read relevant `05-knowledge/` notes (people first) before answering (CLAUDE.md:121-128). Pure file reads/Glob.
- Update: "if the user corrects a fact, write the correction into the note immediately" (CLAUDE.md:128). `worker-file-ops` appends, never overwrites without reading (agents/worker-file-ops.md:24-25).
- Delete: none automatic. memory-hygiene "propose archive, don't delete"; user confirms.

## 4. Provenance, corrections, conflicts, dedup, history
- Provenance: inline citation convention `[Source: [[path]] | YYYY-MM-DD | confidence: high|medium|low]` on factual claim blocks in durable notes (CLAUDE.md:130-136, DOCUMENTED, enforced only by prompt). For external claims: verbatim quote in backticks next to every cited reference; drop the claim if it cannot be quoted. Optional adversarial pass tags claims Verified/Weakened/Falsified (CLAUDE.md ~139-146).
- Conflicts/corrections: harvest rule "Contradictions with existing knowledge -> flag both, ask the user" (harvest/SKILL.md:64). memory-hygiene: cross-entry contradiction, "newer entry wins; flag the older one"; per-entry `metadata.last_verified` + `confidence`; verified-wrong facts are corrected in place, and the report `01-daily/YYYY-MM-DD-memory-hygiene.md` lists old->new (skills/memory-hygiene/SKILL.md). Audit trail = that report or git; no per-claim history or supersede links.
- Dedup: harvest "skip if same fact already in staging today or in 05-knowledge" (prompt-level, LLM judgment). 
- Versioning: relies on git for the vault; no schema-level versioning.
- Mechanical enforcement: none for any of the above. Only code is checkpoint.sh (appends TSV rows) and lane-classify.sh (grep-regex lane guess).

## 5. Retrieval
Keyword/Glob/Read by the agent, folder-convention routing. No semantic index, no ranking, no embeddings, no paid API. Freshness only via `last_verified` stamps if memory-hygiene was run (monthly cadence). Context economy is via worker-to-file outputs and fresh-context isolation, not via retrieval.

## 6. Multi-agent coordination (the main thing to learn)
**Topology.** Lead (Opus) decomposes and synthesizes; Sonnet workers execute; read-only verifiers grade; humans approve. Opt-in: the harness only runs for /closed-loop, /ultragoal, /retro, /harvest, /review-cockpit or `verification_harness: on` (WORKFLOW.md "Scope: opt-in only"; CLAUDE.md:22-36). Ordinary work gets two always-on rules only.
**Hand-off protocol (file-based).**
- Workers write results to `/tmp/<slug>.md`, return short status + path (<2K tokens inline). Lead reads file. Single-File Deliverable Rule: fan-out staging files allowed mid-run, then consolidated into ONE deliverable with `## Appendix - sources`, staging deleted.
- Fresh-Context Isolation: verifiers get paths + criteria only, never the worker's output or reasoning; pasted context "induces narrativisation" (CLAUDE.md:115-117; AGENTS.md:1092).
- Delegation cap: do not delegate what the lead can do in a handful of tool calls; fan out only for >=3 independent tracks (CLAUDE.md "Delegation Cap").
**V-model checkpoints** (WORKFLOW.md): CP-0 intake, CP-1 spec (falsifiable `AC-n`), CP-2 plan (tasks map to AC), CP-3 build, CP-3v component verify, CP-4 integration verify, CP-5 acceptance (observe the artifact: curl/screenshot/re-fetch), CP-6 ship (human approval for external), CP-7 retro. Risk lanes tiny/normal/full/bug/backfill choose depth.
**Evidence contract.** Row format `EVIDENCE <AC-id> | <CP> | PASS|FAIL | <observation> | <artifact-or-command>`; traceability closure = every AC has >=1 PASS row before ship. `task-verifier` output is a strict block: `VERDICT: PASS | FAIL:fixable | FAIL:escalate`, rows, FAILURES, FIX_HINTS; read-only; "Never agree with the worker's self-assessment" (.claude/agents/task-verifier.md:44). Fix loop: FAIL:fixable -> `fix-agent`, max 2 retries -> else escalate with an ESCALATED template (closed-loop/SKILL.md).
**Cross-model gate.** Same-family verifiers share blind spots; on full/ultragoal runs overlay a flagship verifier of a different family, advisory, critical finding = do not auto-ship (WORKFLOW.md "Cross-model flagship gate"). Directly relevant to Gideon (Claude vs NVIDIA/Qwen).
**Session continuity.** `/ultragoal`: `04-projects/<goal>/{spec.md,STATUS.md,evidence/P<n>/}` + registry `04-projects/harness/ultragoals.md`; STATUS.md has "Next action (resume cold from here)" and "Open AC-n"; resume reads only the current phase (progressive disclosure); final "north-star" verifier checks every AC has a PASS row (ultragoal/SKILL.md). Loop-engineering: externalize state to a vault file; layered stop conditions (deterministic verifier + iteration cap + budget guard + no-progress detection + human escalation) (skills/loop-engineering/SKILL.md).
**Human approval surface.** `review-cockpit`: one living doc per session with Progress checklist, Working folder table, per-item cards, "Your call" slot, append-only Decision log; agent must re-read before editing because the human may have typed approvals; never mark done from a mutation call alone (review-cockpit/SKILL.md).
**Learning loop.** `/harvest`: collect corrections/facts/process lessons/skill-gaps into staging (type, source, text, proposed_home); `harvest-curator` (Sonnet, propose-only) writes promote/fold/drop/skill-patch lists; human approves; only then durable writes (harvest/SKILL.md:20-64; agents/harvest-curator.md). `/retro` audits checkpoint gaps and appends action items to harvest + BACKLOG.md. `/memory-hygiene` re-verifies environment-dependent claims against the live environment (test -e, curl -sI, gh) and stamps last_verified/confidence.

## 7. Model/framework support
Claude Code primary; same skills projected for Gemini CLI (`.gemini/`), Cursor, Kiro, Codex (README table). No MCP server of its own (skills use whatever MCP the host has). Model routing is by name only (sonnet/opus) in agent frontmatter. No local-model support.

## 8. Dependencies and ops
Runtime: just an agent CLI + git. Optional bash/python3. No DB, no GPU, no paid API of its own. Security: ships NO hooks (WORKFLOW.md "No install step"). `cog-update.sh` adds a git remote and `git fetch`/`git show` from the upstream repo and overwrites local framework files with upstream versions after diff prompts (cog-update.sh:17,319-361,563); it is a supply-chain surface if run. Skills instruct web fetches, Slack/Jira publishing (external mutation gated by CP-6). Prompt-injection handling: only indirect (verbatim-quote rule, fresh-context verifier); nothing explicit about untrusted fetched content. Skills call `date` via Bash for timestamps.

## 9. Demonstrated vs documented only
| Claim | Status |
|---|---|
| checkpoint ledger TSV, evidence dir init | DEMONSTRATED (.claude/lib/checkpoint.sh) |
| lane classification | DEMONSTRATED but crude regex/score (lane-classify.sh:15-52) |
| task/integration verifier contracts | Prompt definitions only (agents/*.md); no code enforces read-only or format |
| fresh-context isolation, worker-writes-file, no self-grading | DOCUMENTED (prompt rules) |
| citation format / confidence / last_verified | DOCUMENTED only; no linter |
| harvest staging "by stop hook" | Contradicted: harvest/SKILL.md:18 cites `.cursor/hooks/harvest-stager.sh`, which does not exist and WORKFLOW.md says COG ships no hooks |
| `05-knowledge/lizard/` promotion target | Referenced by harvest, directory not in repo (only people, patterns, timeline, consolidated, booklets) |
| cross-model flagship verifier | DOCUMENTED only |
| semantic/ranked retrieval | None |

## 10. Reuse verdict for Gideon
REIMPLEMENT IDEAS, REJECT CODE (no real code; bash helpers are trivial and Windows-hostile).
Learn, in priority order:
1. **Evidence-row verification contract + AC-n traceability + read-only verifier that receives paths only** -> Gideon verification. Implement as Rust/JSON ledger rows: `{ac_id, checkpoint, verdict, observation, artifact}`; closure check ("every AC has a PASS row") is cheap and mechanical in Rust, which this repo only asks of the LLM. Complexity S-M.
2. **Cross-model verifier** (verifier from a different family than the builder): Gideon's NVIDIA/Qwen text jobs are naturally a different family; use a free model as second opinion on Claude edits, advisory. S.
3. **harvest -> curator -> human promote** learning loop with typed staging entries (correction/fact/process/skill-gap, proposed_home) -> Gideon learning loop; staging file is separate from durable vault, so no silent overwrite. S. Add the dedup mechanically (hash/normalised text) instead of LLM judgment.
4. **memory-hygiene**: `last_verified` + `confidence` frontmatter, verify env claims with cheap deterministic probes, "unverifiable != drifted", propose-archive-never-delete, report as audit trail -> vault/memory trust. S-M.
5. **Ultragoal STATUS.md "next action, resume cold" + registry** and **review-cockpit** (single living approval doc, re-read before edit, append-only decision log) -> handoff / human approval UI. S.
6. Worker-output-to-file with <2K token inline rule, delegation cap, single-file deliverable -> context-flood control. S.
7. Loop termination layers (verifier, cap, budget, no-progress, human) -> work ledger loop guards. S.
Gaps to fill yourself: no retrieval, no structured provenance beyond a prompt-convention string, no supersede/conflict records, no enforcement. Risks: heavy prompt volume (CLAUDE.md alone is ~2.6k words loaded every session; AGENTS.md 7.6k) = token cost; much of the repo is unrelated craft skills; the harness is opt-in so the discipline silently disappears unless the orchestrator enforces it in code. Maintenance cost low if only ideas are lifted.
