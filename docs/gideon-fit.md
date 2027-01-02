# Gideon spec vs Paddock

How the Codex "Gideon command centre" spec maps onto what Paddock already does, and what I'd add.

## Already in Paddock

| Gideon asks for | Paddock today |
|---|---|
| Claude Code as lead orchestrator that delegates | Mission node: Claude Code on Sonnet, sub-agents per task (`src/mission.ts` ROSTER) |
| Cheapest model that fits, escalate only when justified | Mission picks Haiku/Sonnet/Opus/Fable per step; Team run escalates Haiku → Sonnet → Opus on a failed verify |
| Independent QA, builder never approves itself | Team run's verify command; the new Review pipeline (4 reviewers + approver, max 2 rounds) |
| No two agents editing the same files | Every worker and the pipeline builder get their own git worktree and branch |
| Persistent state, safe resume | `boards.json` + 14 daily copies in `%USERPROFILE%\.paddock`, scrollback, `claude --resume` per console |
| Voice, push-to-talk by default, local | Whisper STT on this machine, Kokoro TTS, Space to talk |
| Markdown / Obsidian / Graphify | Markdown vault node (`[[links]]`, graph), Graphify node |
| Local models, no surprise paid APIs | local model server models in the pipeline, spawn menu and planner; no API keys anywhere |
| User approval for consequential actions | Merges only on click (or the approver, as your diagram asked), never pushed; auto-approve off by default |
| Usage visibility | Token meter per mission, Usage node from local logs (no invented costs) |

## Worth adding (small, fits Paddock)

1. **Session clock on the Mission node**: record start; at 3h the orchestrator is told to assess; at 3h15 it must write `HANDOFF.md`; at 3h45 Paddock stops its workers. Visible as a timer chip.
2. **Feasibility line in the orchestrator contract**: "if this won't fit in the session, say so before building."
3. **Run log per task**: each Mission task and pipeline run written to `.paddock/runs/<id>.md` (who, model, files, verdicts, outcome).
4. **Limits in Settings**: max concurrent workers, max retries/escalations per task.

## Not worth it now

- **Humanoid 3D avatar**: big, GPU cost on a RAM-starved machine. A 2D status orb driven by real task states is a cheap first step if you want a "presence".
- **PipeVoice**: Paddock already has local push-to-talk; swapping needs a reason.
- **Langflow**: a heavy Python service that duplicates the canvas and the pipeline node.
- **12 policy docs**: duplicates README/HANDOFF; one `docs/policy.md` would do.
- **Rename to Gideon**: the spec talks about an existing dashboard and Jarvis references, which isn't Paddock.
