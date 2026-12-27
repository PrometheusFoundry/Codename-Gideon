# Skill drafting and workflow scheduling (investigation, 2026-12-27)

Status: PROPOSED. Nothing here is built. Source read at main after PR 134; not tried in the app.

## Automatic skill drafts from repeated runs

What exists:
- `src/learning.ts` groups repeated corrections and failures into memory rule proposals. The user approves each one.
- Workflow run files (`.paddock/workflows/runs/*.json`) keep the step list and each step's result.
- The outcomes log keeps agent, model and verdict. It keeps no tool or step sequence.

Finding: the only repeated trace Gideon can trust today is a workflow run. A repeated free-form mission leaves no step list to draft from.

Smallest useful step, when wanted:
1. Find a workflow spec with at least 3 `done` runs and no skill of the same name.
2. Write a draft `SKILL.md` to `~/.claude/skill-proposals/`, never to a skills folder. Use the step texts and `verify` commands. No model call.
3. Show it beside the memory proposals. The user approves or rejects it.

Risks: step results are agent text, so they must not enter a draft. Step texts and commands can hold secrets, so redact them.

## Workflow scheduling and templates

What exists:
- Automations (`src/main.ts`, `runAutomation`) already run a prompt on a schedule, read-only, while Gideon is open.
- Workflows (`src/workflow*.ts`) have Start, Approve and Resume, but no schedule and no templates.

Proposal:
- Scheduling: reuse the Automation timer. Add an optional workflow name to an automation. A scheduled run stops at every approval step and never approves it.
- Templates: ship a few `*.workflow.json` files that "New workflow" copies. No template engine.
- Do not add a second timer or a background service. Running with the window closed belongs to the multi-machine plan.

Open choice before building: a workflow step can change files, but automations today are read-only. A scheduled workflow needs the owner's OK for that.
