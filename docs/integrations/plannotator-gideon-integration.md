# Gideon × Plannotator

## Integration Architecture and Implementation Specification

**Status:** Proposed, pending Gideon architecture review\
**Repository:** `ahmedibnmubeen-ops/Codename-Gideon`\
**Upstream project:** `backnotprop/plannotator`\
**Integration type:** Local-first human-review subsystem\
**Implementation owner:** Gideon orchestrator and delegated specialist agents\
**Merge authority:** User approval through Gideon's existing approval pipeline

---

# 1. Executive objective

Integrate Plannotator into Gideon as the visual human-review and feedback layer for AI-assisted engineering work.

The purpose is to give the user a consistent interface for reviewing what Gideon and its specialist agents intend to do, examining the code they produce, annotating problems, requesting revisions, and approving work before it progresses.

This integration must make Gideon more capable without replacing its existing architecture.

Plannotator should provide the review experience. Gideon must remain responsible for orchestration, task ownership, model selection, agent coordination, memory, execution, and final approval.

## 1.1 Desired outcome

The user should be able to:

1. Ask Gideon to work on a project.
2. Receive a structured implementation plan.
3. Open that plan in Plannotator.
4. Add comments, annotations, corrections, and requests.
5. Return the annotated plan to Gideon.
6. Have Gideon route feedback to the appropriate specialist agent.
7. Review the revised plan.
8. Approve the plan before implementation begins.
9. Review the resulting code changes visually.
10. Add line-level feedback to the code review.
11. Send the feedback to the originating agent.
12. Approve the completed work through Gideon's approval pipeline.
13. Preserve the approved plan, decisions, and review history through MNEMOS and Obsidian.

The experience should feel like one coherent Gideon workflow, not two unrelated applications.

---

# 2. Architecture principles

The integration must respect the following principles.

### 2.1 Gideon remains the orchestrator

Plannotator must not become a second Gideon.

Gideon retains ownership of:

- User interaction and command interpretation.
- Mission planning and task decomposition.
- Specialist agent selection and delegation.
- Model routing and cost management.
- Task state and execution lifecycle.
- Worktree assignment and isolation.
- Agent-to-agent communication.
- Human approval requirements.
- Final code integration and merge decisions.
- Memory and knowledge management.

Plannotator provides:

- Visual plan presentation.
- Plan annotations.
- Plan approval and rejection.
- Plan revision feedback.
- Visual code-diff review.
- File and line-level annotations.
- Review feedback export.
- Document annotation where supported.

### 2.2 No duplicate orchestration

Do not create another agent manager, scheduler, task database, or model router.

Do not allow Plannotator's agent-launching functionality to bypass Gideon's agent registry, model policy, task locks, or approval pipeline.

The Plannotator Inbox must not independently launch Gideon-managed specialist agents during the initial implementation.

### 2.3 Human approval remains authoritative

An annotation is not approval.

A completed visual review is not approval.

An agent's assertion that work is complete is not approval.

Only Gideon's existing approval authority can authorize the next protected stage.

No automatic merging, deployment, publication, destructive operation, or production change may occur because Plannotator reports an approved review.

### 2.4 Local-first and private by default

The integration must work locally without requiring a hosted Plannotator workspace or external collaboration service.

External sharing must be disabled by default:

`PLANNOTATOR_SHARE=disabled`

Do not transmit source code, plans, customer information, project documents, or Obsidian content to an external service without explicit user authorization.

### 2.5 Preserve existing project boundaries

Every review must be associated with a specific Gideon task, project, agent, and worktree.

A review from one task must never accidentally modify another task's instructions or worktree.

---

# 3. Existing Gideon architecture to preserve

The repository has previously been reviewed and the following architectural areas identified. Gideon's implementation agents must inspect the current branch and verify exact signatures before changing anything.

| Existing area          | Responsibility                                       | Integration requirement                                          |
| ---------------------- | ---------------------------------------------------- | ---------------------------------------------------------------- |
| `src/orchestrator.ts`  | Task planning, worker delegation, isolated worktrees | Initiate review sessions and receive review results              |
| `src/mission.ts`       | Main orchestration and specialist agents             | Include review gates in mission execution                        |
| `src/pipeline.ts`      | Build, security, UX, UI and code-review stages       | Add visual review at appropriate pipeline stages                 |
| `src/approval.ts`      | Final approval and merge decision                    | Remain the authoritative approval gate                           |
| `src/taskstate.ts`     | Task lifecycle, including `awaiting_approval`        | Reuse existing lifecycle rather than creating a parallel one     |
| `src/agents.ts`        | Agent, plugin, skill and MCP discovery               | Identify the originating agent and supported review capabilities |
| `src-tauri/`           | Desktop application and Rust backend                 | Manage local Plannotator process lifecycle                       |
| `docs/gap-analysis.md` | Existing architecture gaps                           | Reconcile the known missing inline-diff-feedback capability      |

The implementation must also inspect:

- `package.json`
- Existing Tauri configuration
- Rust command and event definitions
- Existing database or persistence layer
- Agent configuration and prompt definitions
- Current task-state transitions
- Existing worktree creation and cleanup
- Existing Obsidian and MNEMOS integration
- Existing event logging and error reporting

Do not assume the previous audit reflects the current repository state. Revalidate everything before implementation.

---

# 4. Proposed system architecture

## 4.1 Logical architecture

```
                         USER
                           |
                           v
                 GIDEON DESKTOP UI
                           |
                           v
                  GIDEON ORCHESTRATOR
                           |
              +------------+------------+
              |                         |
              v                         v
       TASK MANAGEMENT            AGENT ROUTER
              |                         |
              |                  +------+------+
              |                  |             |
              |                  v             v
              |              SPECIALIST A  SPECIALIST B
              |                  |             |
              +------------------+-------------+
                                 |
                                 v
                         PLAN SUBMISSION
                                 |
                                 v
                      GIDEON REVIEW ADAPTER
                                 |
                                 v
                         PLANNOTATOR
                     +-----------+-----------+
                     |                       |
                     v                       v
                PLAN REVIEW              CODE REVIEW
                     |                       |
                     +-----------+-----------+
                                 |
                                 v
                       REVIEW RESULT ADAPTER
                                 |
                                 v
                        GIDEON ORCHESTRATOR
                                 |
                  +--------------+--------------+
                  |                             |
                  v                             v
             AGENT FEEDBACK               APPROVAL GATE
                  |                             |
                  v                             v
           PLAN / CODE REVISION          USER AUTHORIZATION
                                                |
                                                v
                                         FINAL PIPELINE
                                                |
                                                v
                                      MNEMOS / OBSIDIAN
```

## 4.2 Component responsibilities

### Gideon Review Adapter

Create a dedicated integration boundary between Gideon and Plannotator.

Suggested module location:

`src/integrations/plannotator/`

Suggested responsibilities:

- Detect Plannotator installation and version.
- Start and stop the local review process when required.
- Prepare review-session metadata.
- Submit plans and review inputs using verified upstream interfaces.
- Receive review results.
- Normalize annotations into Gideon's internal format.
- Associate feedback with the correct task and agent.
- Validate task ownership and worktree identity.
- Report process and communication errors.
- Maintain review-session lifecycle.
- Prevent duplicate or stale review submissions.

The adapter must not own task orchestration or final approval.

### Plannotator process

Plannotator should initially run as a managed local process, separate from the Tauri Rust process.

Do not embed the complete Plannotator application into Gideon's Rust backend.

The adapter should communicate using supported upstream interfaces. Before implementation, inspect the actual CLI, hooks, endpoints, and event contracts.

Do not assume that undocumented internal HTTP endpoints constitute a stable public API.

If the required integration cannot be achieved through supported interfaces, document the limitation and propose a narrow, version-pinned compatibility adapter rather than silently depending on undocumented behavior.

### Gideon desktop interface

The Tauri application should expose the review workflow through Gideon's existing interface.

Possible actions:

- Review plan.
- Open code review.
- View review status.
- Return to task.
- Send feedback to agent.
- Approve plan.
- Reject plan.
- Request revisions.

Plannotator may open in the user's browser or supported editor. The initial implementation should prioritize reliability over forcing every screen into an embedded webview.

---

# 5. Review lifecycle

## 5.1 Plan review

The intended workflow:

1. Gideon receives a task.
2. Gideon creates a mission and delegates planning.
3. The responsible agent generates a structured plan.
4. Gideon validates that the plan is complete.
5. Gideon creates a review session.
6. Plannotator presents the plan.
7. The user annotates, approves, or rejects it.
8. Gideon receives the result.
9. Gideon validates the result against the original task and review session.
10. If feedback exists, Gideon routes it to the originating agent.
11. The agent revises the plan.
12. A new review revision is presented.
13. Once approved, Gideon records the approval and permits implementation.

### Plan states

Reuse the existing task lifecycle wherever possible.

The following are proposed review-session states, not a replacement task state machine:

- `not_started`
- `preparing`
- `awaiting_review`
- `feedback_received`
- `revision_requested`
- `approved`
- `rejected`
- `cancelled`
- `failed`
- `expired`

The implementation must map these to the existing Gideon task lifecycle without creating conflicting state transitions.

### Plan approval rules

An approved plan must include:

- Task ID.
- Project ID.
- Review session ID.
- Plan revision ID.
- Originating agent ID.
- Worktree ID or equivalent context.
- Approval timestamp.
- Reviewer identity.
- Approved content hash.
- Relevant approval metadata.

If the plan changes after approval, its content hash changes and approval must be invalidated.

An agent must not silently modify an approved plan and continue execution.

## 5.2 Code review

After an implementation stage:

1. The agent completes its assigned work.
2. Gideon runs the required build and verification steps.
3. Gideon identifies the correct task worktree.
4. The adapter opens a Plannotator code review.
5. The user reviews the diff.
6. The user annotates relevant lines or files.
7. Gideon receives the feedback.
8. Gideon routes it to the responsible agent.
9. The agent revises the code.
10. Gideon reruns relevant checks.
11. A new diff is presented.
12. The final approval gate determines whether the work can proceed.

### Code-review safeguards

- Review only the assigned worktree.
- Never default to the user's unrelated working directory.
- Preserve the original diff and review revision.
- Track comments by file and line context.
- Detect stale comments when the underlying diff changes.
- Do not apply suggested code changes without agent validation.
- Do not treat an `LGTM` message as permission to merge.
- Preserve the existing approval and merge workflow.

## 5.3 Document annotation

Investigate Plannotator's annotation capabilities for Markdown and other supported document formats.

Potential use cases:

- Agent implementation plans.
- Technical specifications.
- Architecture decisions.
- Project documentation.
- Agent handoff files.
- Operational procedures.

Do not assume every format is supported equally. Verify the current upstream capabilities and define a supported-format matrix before implementation.

---

# 6. Review-session data model

Create an internal Gideon representation independent of Plannotator's UI-specific data structures.

Suggested TypeScript model:

```
export type ReviewType =
  | "plan"
  | "code"
  | "document";

export type ReviewStatus =
  | "preparing"
  | "awaiting_review"
  | "feedback_received"
  | "revision_requested"
  | "approved"
  | "rejected"
  | "cancelled"
  | "failed"
  | "expired";

export interface ReviewSession {
  id: string;
  taskId: string;
  projectId: string;

  type: ReviewType;
  status: ReviewStatus;

  originatingAgentId: string;
  orchestratorId: string;

  worktreeId?: string;
  worktreePath?: string;

  revision: number;
  contentHash: string;

  createdAt: string;
  updatedAt: string;
  completedAt?: string;

  upstream: {
    name: "plannotator";
    version: string;
    sessionReference?: string;
  };

  approval?: {
    approved: boolean;
    reviewerId: string;
    approvedAt: string;
    approvedContentHash: string;
  };
}
```

Suggested feedback representation:

```
export interface ReviewFeedback {
  id: string;
  reviewSessionId: string;

  taskId: string;
  projectId: string;

  originatingAgentId: string;

  revision: number;
  type: "comment" | "suggestion" | "question" | "rejection";

  message: string;

  filePath?: string;
  lineStart?: number;
  lineEnd?: number;

  createdAt: string;

  status:
    | "received"
    | "assigned"
    | "in_progress"
    | "resolved"
    | "dismissed";
}
```

These are proposed internal contracts. Agents must adapt them to the repository's existing types, validation conventions, and persistence system rather than introducing unnecessary duplication.

---

# 7. Agent feedback routing

The review adapter must identify the agent responsible for the reviewed work.

Feedback routing should follow this priority:

1. Exact originating agent.
2. Existing task owner.
3. Specialist responsible for the affected subsystem.
4. Gideon orchestrator when ownership is ambiguous.

Gideon must not broadcast every annotation to every agent.

For example:

- UI annotation → UI specialist.
- Rust backend annotation → Rust/backend specialist.
- Security annotation → security specialist.
- Documentation annotation → documentation specialist.
- Architecture-level feedback → Gideon orchestrator.

The orchestrator remains the only component responsible for communicating the consolidated result to the user.

## 7.1 Feedback handoff

Every handoff must include:

- Original task description.
- Approved plan revision.
- Review-session ID.
- Annotation text.
- File and line references where available.
- Relevant diff context.
- Agent identity.
- Worktree identity.
- Required action.
- Expected verification.
- Whether the feedback is blocking.

Agents must return a structured resolution report.

The report should identify:

- Feedback item.
- Action taken.
- Files changed.
- Tests executed.
- Remaining concerns.
- Whether the feedback is fully resolved.

---

# 8. Multi-orchestrator compatibility

Gideon's architecture must preserve the possibility of multiple authorized orchestrators working with the same specialist-agent ecosystem.

Plannotator must not become the task coordinator for these orchestrators.

The integration must use Gideon's existing task ownership and locking mechanisms.

Required behavior:

- A review session belongs to one task.
- A task has one active execution owner at a time unless the existing architecture explicitly supports otherwise.
- Two orchestrators cannot independently authorize conflicting changes to the same worktree.
- Review feedback is returned to the owning task.
- Ownership transfers must be explicit and logged.
- A stale orchestrator cannot approve or modify a review session after losing ownership.
- A review can be viewed by another authorized orchestrator without transferring execution ownership.

If the current repository does not yet have sufficient ownership controls, document this as a prerequisite rather than implementing a competing locking system inside Plannotator.

---

# 9. MNEMOS and Obsidian integration

MNEMOS remains Gideon's knowledge intelligence and memory specialist.

Plannotator should not independently become Gideon's long-term memory system.

## 9.1 What should be preserved

After an approved review, MNEMOS may receive:

- Approved plan.
- Important annotations.
- Final decisions.
- Architecture choices.
- Resolved technical questions.
- Review outcome.
- Links to relevant code or documentation.
- Implementation lessons.

## 9.2 What should not be stored automatically

Do not automatically preserve:

- Every transient comment.
- Unapproved plans as established decisions.
- Rejected proposals as current architecture.
- Sensitive project content without authorization.
- Duplicate copies of existing knowledge.
- Temporary debugging details with no lasting value.

## 9.3 Obsidian structure

Proposed structure, subject to the existing vault conventions:

```
Gideon/
  Projects/
    <Project>/
      Reviews/
        Plans/
        Code Reviews/
        Decisions/
```

Suggested metadata:

```
---
source: gideon
integration: plannotator
task_id: "<task-id>"
project_id: "<project-id>"
review_id: "<review-id>"
review_type: "plan"
status: "approved"
originating_agent: "<agent-id>"
approved_at: "<timestamp>"
---
```

MNEMOS should decide what becomes permanent knowledge and ensure backlinks, deduplication, and consistency with the existing vault.

SCRIBE or the repository's existing documentation specialist remains responsible for formal documentation.

---

# 10. Tauri and Windows integration

Gideon is a Windows desktop application. Windows support is therefore a release requirement, not an optional enhancement.

Plannotator currently documents a Windows PowerShell installation path. Its upstream development documentation describes a Bun server and a separate Node.js server for the Pi extension. Its current release history also documents Windows-specific Inbox and process-launch fixes.

Do not assume that these facts make every upstream feature automatically compatible with Gideon's Tauri lifecycle.

## 10.1 Proposed process model

Use a managed external process initially.

The Tauri backend should:

- Detect whether Plannotator is installed.
- Verify its version.
- Start the required process.
- Capture process ID and exit status.
- Capture diagnostic output without logging sensitive content.
- Open the review URL or supported browser surface.
- Detect process failure.
- Stop only processes owned by Gideon.
- Clean up temporary files and session resources.

## 10.2 Windows requirements

Test:

- Windows PowerShell installation.
- Executable discovery.
- Paths containing spaces.
- Paths containing apostrophes.
- User profile paths.
- Worktree paths.
- Browser launch.
- Port allocation.
- Firewall behavior.
- Process termination.
- Application restart.
- Recovery after an interrupted review.
- Multiple concurrent review sessions.

Do not assume that a Unix shell script or `pkill`-based lifecycle can be used on Windows.

Use Rust process-management APIs or an existing Gideon process-management abstraction.

## 10.3 Sidecar decision

Investigate three options:

A. User-installed Plannotator binary managed by Gideon.

B. Version-pinned Plannotator binary bundled as a Tauri sidecar.

C. A Gideon-managed local runtime using upstream packages.

Evaluate licensing, updates, binary size, security, runtime dependencies, and Windows compatibility.

Recommendation: begin with option A to establish a stable integration. Consider option B only after licensing, packaging, and update behavior are validated.

Do not bundle or fork the full application before demonstrating a concrete requirement that cannot be satisfied through the supported upstream interfaces.

---

# 11. Security and privacy

This integration will review source code, plans, and potentially client-sensitive operational information.

Security is a core requirement.

### Required defaults

- Local-only operation.
- External sharing disabled.
- No automatic upload of review content.
- No automatic public links.
- No automatic GitHub or GitLab posting.
- No automatic merge.
- No automatic deployment.
- No arbitrary command execution from annotations.
- No unrestricted filesystem access.
- No unrestricted access to other task worktrees.

### IPC and session validation

Every review event must be validated against:

- Review-session ID.
- Task ID.
- Project ID.
- Orchestrator ownership.
- Worktree ownership.
- Expected content hash.
- Current session state.

Reject:

- Unknown review IDs.
- Expired sessions.
- Duplicate results.
- Stale revisions.
- Cross-task feedback.
- Invalid file paths.
- Unexpected state transitions.

### Network boundaries

Plannotator's own installation and update workflows may contact external services. The implementation must document those network boundaries.

Gideon must not silently enable optional hosted collaboration.

The exact behavior of `PLANNOTATOR_SHARE=disabled` must be verified against the pinned upstream version and covered by an integration test.

### Dependency and license management

The upstream repository identifies MIT and Apache-2.0 licenses.

Before bundling, copying, modifying, or redistributing any upstream component:

- Inspect both license files.
- Identify the exact components being reused.
- Preserve required notices.
- Record the upstream version and commit.
- Generate or update the applicable dependency inventory.
- Review transitive dependencies.
- Document modifications if a fork is required.

Do not assume that the upstream repository's overall licensing automatically resolves every dependency or asset licensing question.

---

# 12. Versioning and update strategy

The integration must pin an explicit Plannotator version.

Do not install `latest` silently during Gideon startup.

Store:

- Installed version.
- Supported version range.
- Installation method.
- Upstream commit or release identifier.
- Last compatibility check.
- Integration status.

An update must be deliberate and reversible.

If the installed version is incompatible:

1. Disable the affected integration feature.
2. Preserve Gideon task execution and other functionality.
3. Report the compatibility problem.
4. Offer a controlled update or rollback.
5. Never silently corrupt an active review session.

---

# 13. Error handling and recovery

The integration must handle:

- Plannotator not installed.
- Unsupported version.
- Process startup failure.
- Browser launch failure.
- Port already occupied.
- User closes the review window.
- Gideon exits during a review.
- Plannotator exits unexpectedly.
- Invalid or incomplete review result.
- Stale annotations.
- Worktree deleted before review completion.
- Task cancelled during review.
- Orchestrator ownership transferred.
- Windows process termination failure.
- Obsidian vault unavailable.

A failure in Plannotator must not crash Gideon or corrupt the task state.

If the review service becomes unavailable, Gideon should preserve the review artifact and provide a controlled retry or fallback to its existing approval interface.

---

# 14. Observability and audit trail

Record lifecycle events, not unnecessary sensitive content.

Suggested events:

- `plannotator.detected`
- `plannotator.started`
- `plannotator.start_failed`
- `review.created`
- `review.opened`
- `review.feedback_received`
- `review.revision_requested`
- `review.approved`
- `review.rejected`
- `review.expired`
- `review.cancelled`
- `review.failed`
- `review.completed`
- `review.feedback_routed`
- `review.feedback_resolved`

Each event should include the relevant IDs, timestamps, status, and safe diagnostic metadata.

Do not log full client documents, API keys, authentication material, or unrestricted source-code contents.

---

# 15. Explicit non-goals

The first integration must not:

- Replace Gideon's orchestrator.
- Replace the specialist-agent framework.
- Replace Gideon's model routing.
- Replace the task database.
- Replace the worktree isolation model.
- Replace the final approval gate.
- Introduce another autonomous agent scheduler.
- Introduce a hosted SaaS dependency.
- Make Obsidian mandatory for review.
- Force the user to use a particular browser.
- Automatically merge code.
- Automatically publish or deploy.
- Change unrelated Gideon functionality.

---

# 16. Implementation decision gates

Before implementation, Gideon's agents must answer these questions.

1. Which Plannotator integration interface is the most stable for a custom orchestrator?
2. Can Gideon submit plans and receive structured review results through supported interfaces without impersonating another agent?
3. What is the exact contract for plan approval and rejection?
4. What is the exact contract for code-review annotations and feedback?
5. Which features require the Bun runtime?
6. Which features can operate through the standalone binary?
7. What Windows-specific limitations remain?
8. Can multiple review sessions be isolated safely?
9. How should Plannotator sessions be correlated with Gideon task and worktree IDs?
10. Can the existing Tauri application manage the process reliably?
11. Which review artifacts should MNEMOS preserve?
12. Does the existing task lifecycle require any extension?
13. Which upstream components, if any, need to be bundled or forked?
14. What is the smallest viable first release?

Do not proceed with an architectural assumption when the upstream interface has not been verified.

---

# 17. Definition of success

The integration is successful when:

- Gideon can open a plan review for a real task.
- The user can annotate the plan.
- Gideon receives the feedback reliably.
- Feedback reaches the correct agent.
- The revised plan can be reviewed again.
- Approval permits the appropriate next task transition.
- Gideon can open a code review for the correct worktree.
- Code annotations return to the responsible agent.
- Final approval remains under Gideon's control.
- Review history survives application restart.
- Windows process lifecycle works reliably.
- No external sharing occurs by default.
- MNEMOS can preserve approved decisions without duplicating the vault.
- Existing Gideon workflows continue to pass their regression tests.

**The final objective is not merely to add Plannotator to Gideon. It is to make human review a first-class, traceable, controlled part of Gideon's agent execution lifecycle.**
