# Gideon × Plannotator

## Implementation Checklist and Agent Execution Instructions

**Purpose:** Give Gideon's orchestrator a concrete implementation roadmap after reviewing the architecture specification.

**Rule:** Review the proposal first. Do not immediately start modifying the repository.

---

# 1. Mandatory first step: repository assessment

The orchestrator must inspect the current repository and establish the actual implementation baseline.

### Repository inspection

- Read the repository's `AGENTS.md`, `CLAUDE.md`, and applicable agent instructions.
- Read the project README.
- Inspect `package.json` and all relevant scripts.
- Inspect the Tauri configuration.
- Inspect the Rust backend.
- Inspect `src/orchestrator.ts`.
- Inspect `src/mission.ts`.
- Inspect `src/pipeline.ts`.
- Inspect `src/approval.ts`.
- Inspect `src/taskstate.ts`.
- Inspect `src/agents.ts`.
- Inspect existing persistence and event systems.
- Inspect existing worktree isolation.
- Inspect MNEMOS and Obsidian integration.
- Inspect `docs/gap-analysis.md`.
- Identify existing tests and test commands.

### Upstream assessment

- Inspect the official Plannotator repository.
- Record the exact release and commit selected for evaluation.
- Inspect the upstream README.
- Inspect its CLI commands.
- Inspect its agent hooks and supported integrations.
- Inspect its plan-review result contract.
- Inspect its code-review result contract.
- Inspect its local server architecture.
- Inspect its Inbox architecture.
- Inspect its Windows installer.
- Inspect its process-management behavior.
- Inspect its security model.
- Inspect its license files.
- Inspect its dependency and build requirements.
- Identify which features require Bun.
- Identify which features can use the standalone binary.

### Deliverable

Produce:

`docs/integrations/plannotator-assessment.md`

The assessment must distinguish verified facts, assumptions, blockers, and recommendations.

---

# 2. Architecture review

Before implementation, Gideon must map the proposal against the current codebase.

- Confirm the current task lifecycle.
- Confirm how `awaiting_approval` is used.
- Confirm the existing approval authority.
- Confirm task and project identity conventions.
- Confirm agent identity conventions.
- Confirm worktree identity and ownership.
- Confirm multi-orchestrator locking.
- Confirm Tauri-to-TypeScript communication.
- Confirm persistent state conventions.
- Confirm existing logging and error handling.
- Confirm Obsidian vault conventions.
- Confirm MNEMOS responsibilities.

Produce:

`docs/integrations/plannotator-integration-decision.md`

This document must identify:

1. What can be reused.
2. What must be extended.
3. What must be newly implemented.
4. What must not be duplicated.
5. What is blocked by upstream limitations.
6. What requires user approval.

---

# 3. Proposed specialist delegation

Gideon remains the sole orchestrator.

Delegate work only after the repository assessment establishes the actual agent capabilities and available models.

Suggested responsibility allocation:

| Responsibility                                 | Agent role                        |
| ---------------------------------------------- | --------------------------------- |
| Overall architecture and integration decisions | Gideon orchestrator               |
| Plannotator upstream assessment                | Research specialist               |
| TypeScript adapter and contracts               | Backend specialist                |
| Rust process management                        | Rust/Tauri specialist             |
| Review experience inside Gideon                | UI specialist                     |
| Security and IPC validation                    | Security specialist               |
| Tests and regression coverage                  | QA specialist                     |
| Obsidian and knowledge workflow                | MNEMOS                            |
| Formal documentation                           | SCRIBE / documentation specialist |

Do not create new permanent agents solely for this project if the current roster already covers the responsibilities.

### Delegation rules

- Every task has an owner.
- Every task has a defined worktree.
- Every task has acceptance criteria.
- Every agent receives only the context it needs.
- Agents return structured handoff reports.
- Gideon consolidates decisions.
- Conflicting changes are resolved before integration.
- No agent independently approves its own final work.

---

# 4. Phase 1: integration foundation

### Goal

Establish a safe, testable boundary between Gideon and Plannotator.

### Tasks

- Create `src/integrations/plannotator/`.
- Create the adapter entry point.
- Define internal review-session types.
- Define normalized feedback types.
- Define upstream version compatibility.
- Define process lifecycle interfaces.
- Define review-session persistence.
- Define error categories.
- Define structured lifecycle events.
- Define feature detection.
- Add configuration for enabling/disabling integration.
- Add a health check.
- Add an installation/version diagnostic.

### Suggested module structure

```
src/
  integrations/
    plannotator/
      index.ts
      adapter.ts
      client.ts
      process-manager.ts
      capabilities.ts
      compatibility.ts
      sessions.ts
      feedback.ts
      validation.ts
      types.ts
      errors.ts
      events.ts
      config.ts
      __tests__/
```

This is a proposed structure, not a mandate. Follow existing repository conventions if equivalent abstractions already exist.

### Acceptance criteria

- Gideon detects whether Plannotator is installed.
- Gideon identifies its version.
- Gideon can report compatibility.
- Gideon can start and stop a managed process.
- Process failures do not crash the application.
- No review content is transmitted externally.
- Existing tests continue passing.

---

# 5. Phase 2: plan review

### Goal

Allow the user to visually review and annotate an agent's implementation plan.

### Tasks

- Identify the correct point in mission execution to create a review.
- Validate the plan before submission.
- Create a unique review-session ID.
- Associate the session with task, project, agent, and orchestrator.
- Capture the plan revision and content hash.
- Open Plannotator through a verified supported interface.
- Receive the review result.
- Validate the result against the active session.
- Normalize annotations.
- Route feedback to the originating agent.
- Support plan revision.
- Support repeated review cycles.
- Invalidate approval if the plan changes.
- Record the final approved revision.

### Acceptance criteria

- A real Gideon task can create a plan review.
- The user can annotate and reject the plan.
- Gideon receives the feedback.
- The correct agent receives the feedback.
- The agent can revise the plan.
- Gideon can present the revised plan.
- Approval applies only to the exact approved content hash.
- No implementation begins before the required approval.

---

# 6. Phase 3: code review

### Goal

Allow the user to inspect agent-produced changes visually and return line-level feedback.

### Tasks

- Identify the task's exact worktree.
- Verify worktree ownership.
- Capture the correct diff.
- Preserve the review revision.
- Launch Plannotator code review.
- Receive annotations.
- Validate referenced files and line ranges.
- Detect stale annotations.
- Route feedback to the responsible agent.
- Track feedback resolution.
- Rerun affected tests.
- Generate a new review after revisions.
- Connect the final review to Gideon's approval pipeline.

### Acceptance criteria

- The review only contains changes from the intended worktree.
- Line annotations are associated with the correct files.
- Feedback returns to the responsible agent.
- Stale feedback cannot silently apply to unrelated code.
- The final review does not bypass approval.
- No automatic merge occurs.

---

# 7. Phase 4: Gideon UI

### Goal

Make the integration discoverable and manageable from Gideon's desktop interface.

### Tasks

- Add Plannotator integration status.
- Add installation/version information.
- Add review-session status.
- Add an action to open plan review.
- Add an action to open code review.
- Add an action to return to the task.
- Display pending feedback.
- Display revision history.
- Display approval status.
- Display process errors.
- Add a controlled retry action.
- Add settings for the integration.
- Respect Gideon's existing design system.

Do not duplicate the complete Plannotator UI inside Gideon unless a later technical assessment demonstrates that embedding is necessary.

### Acceptance criteria

The user can understand the state of a review without having to inspect logs or manually manage background processes.

---

# 8. Phase 5: MNEMOS and Obsidian

### Goal

Preserve useful review decisions without turning every annotation into permanent memory.

### Tasks

- Define the review-completion event sent to MNEMOS.
- Identify approved plans.
- Identify durable architecture decisions.
- Identify resolved technical questions.
- Define Obsidian metadata.
- Reuse existing vault structure.
- Add backlinks where appropriate.
- Detect duplicates.
- Detect conflicting decisions.
- Preserve rejected plans as historical records only when useful.
- Prevent unapproved content from becoming established knowledge.

### Acceptance criteria

- Approved decisions can be retrieved later.
- Knowledge links to the correct project and task.
- Duplicate notes are not created unnecessarily.
- MNEMOS remains responsible for knowledge organization.
- Obsidian failure does not prevent review completion.

---

# 9. Phase 6: Windows and Tauri reliability

### Goal

Make the integration reliable on the actual Gideon desktop platform.

### Tasks

- Implement process discovery.
- Implement process startup.
- Implement process health checks.
- Implement graceful shutdown.
- Track process ownership.
- Handle application restarts.
- Handle interrupted sessions.
- Handle browser launch failures.
- Handle occupied ports.
- Test paths with spaces.
- Test paths with apostrophes.
- Test worktrees outside the user profile.
- Verify firewall behavior.
- Verify no unwanted console windows appear.
- Verify no orphaned processes remain.
- Document installation and recovery.

### Acceptance criteria

A user can start, complete, cancel, and recover a review on Windows without manually killing background processes or repairing task state.

---

# 10. Phase 7: security and compatibility

### Tasks

- Validate all IPC inputs.
- Validate review-session ownership.
- Validate task ownership.
- Validate worktree ownership.
- Reject expired sessions.
- Reject duplicate results.
- Reject stale revisions.
- Reject invalid file paths.
- Disable external sharing by default.
- Verify `PLANNOTATOR_SHARE=disabled`.
- Review dependency licensing.
- Preserve upstream license notices.
- Pin the upstream version.
- Document network behavior.
- Add security tests.
- Add update/rollback behavior.

### Acceptance criteria

The integration cannot use a review result to modify a different task, worktree, or project, and cannot silently expose private project information.

---

# 11. Testing strategy

Every test must protect a meaningful behavior.

## Unit tests

- Version parsing.
- Compatibility detection.
- Review-session creation.
- Content-hash validation.
- State transitions.
- Feedback normalization.
- Feedback ownership.
- Duplicate-result rejection.
- Stale-session rejection.
- Worktree validation.
- Error normalization.

## Integration tests

- Plannotator installation detection.
- Process startup and shutdown.
- Plan submission.
- Review-result reception.
- Feedback routing.
- Code-review creation.
- Worktree isolation.
- Session recovery.
- MNEMOS event delivery.
- Obsidian failure handling.

## End-to-end tests

- Create a Gideon task.
- Generate a plan.
- Open plan review.
- Reject the plan with annotations.
- Route feedback to the agent.
- Generate a revised plan.
- Approve the revised plan.
- Execute the approved plan.
- Open code review.
- Annotate a code change.
- Route feedback to the correct agent.
- Resolve feedback.
- Run verification.
- Complete final approval.
- Confirm the knowledge handoff.

## Windows tests

- Fresh installation.
- Existing installation.
- Missing installation.
- Unsupported version.
- Browser unavailable.
- Port conflict.
- Application restart.
- Process crash.
- Interrupted review.
- Multiple review sessions.
- Clean shutdown.

## Regression tests

- Existing mission execution.
- Existing agent delegation.
- Existing model routing.
- Existing task-state transitions.
- Existing approval pipeline.
- Existing worktree isolation.
- Existing Tauri commands.
- Existing memory operations.
- Existing Obsidian workflow.

---

# 12. Required implementation order

Do not implement all phases in one large change.

Recommended sequence:

1. Repository assessment.
2. Architecture decision.
3. Integration contracts.
4. Process manager.
5. Plan-review MVP.
6. Feedback routing.
7. Code-review MVP.
8. Gideon UI integration.
9. MNEMOS and Obsidian integration.
10. Windows hardening.
11. Security review.
12. Full regression and end-to-end testing.

Each phase must produce a reviewable deliverable and pass its acceptance criteria before the next phase begins.

---

# 13. Orchestrator instructions

Gideon, treat this document as an engineering proposal, not permission to immediately modify every part of the repository.

Your responsibilities:

1. Review the specification.
2. Inspect the actual repository.
3. Verify upstream Plannotator behavior.
4. Identify mismatches between this proposal and the existing architecture.
5. Produce the architecture assessment.
6. Present unresolved decisions to the user.
7. Recommend the smallest safe implementation.
8. Delegate implementation to appropriate specialists.
9. Keep work isolated by task and worktree.
10. Review all agent outputs.
11. Run the required tests.
12. Preserve the existing approval gate.
13. Report implementation status and outstanding risks.

### Model and cost policy

Use the model-routing configuration already established in Gideon.

Do not use the most expensive model for every subtask.

Use research-capable models for upstream investigation, appropriate coding models for implementation, and an independent review model for final verification where available.

Do not launch duplicate agents to perform the same investigation.

### User communication policy

Only Gideon communicates consolidated progress and decisions to the user.

Specialist agents report to Gideon.

Do not ask the user to resolve implementation details that can be established through repository inspection or upstream documentation.

Ask the user only when a genuine product or security decision is required.

---

# 14. Final completion report

When implementation is complete, Gideon must provide:

- Implemented features.
- Architecture changes.
- Files added.
- Files modified.
- Upstream Plannotator version.
- Installation method.
- Windows compatibility results.
- Security review results.
- Test commands and outcomes.
- Known limitations.
- Remaining risks.
- Documentation links.
- Rollback instructions.

The implementation must not be marked complete merely because Plannotator opens successfully.

It is complete only when plan review, feedback routing, code review, task ownership, approval, recovery, and regression requirements have been demonstrated.

---

# 15. Final instruction

**Gideon must integrate Plannotator into its existing architecture, not rebuild Gideon around Plannotator.**

Plannotator is the visual review surface.

Gideon is the intelligence, orchestration, execution, and approval system.

The user remains the final authority.
