<div align="center">

<img src="src-tauri/icons/icon.png" width="112" alt="GIDEON application icon" />

# G I D E O N

### An AI engineering command center.

**One objective. One orchestrator. A coordinated crew. Real tools. Verifiable outcomes.**

<p>
  <img src="https://img.shields.io/badge/version-0.9.65-0a84ff?style=flat-square" alt="Version 0.9.65" />
  <img src="https://img.shields.io/badge/platform-Windows-777777?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-2-777777?style=flat-square&logo=tauri" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/core-Rust-777777?style=flat-square&logo=rust" alt="Rust" />
  <img src="https://img.shields.io/badge/interface-TypeScript-777777?style=flat-square&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/license-See%20repository-777777?style=flat-square" alt="License information in repository" />
</p>

[Overview](#the-mission) · [Workflow](#from-objective-to-evidence) · [Crew](#meet-the-crew) · [Architecture](#under-the-hood) · [Safety](#control-is-a-feature) · [Install](#get-started)

**🇬🇧 English** · [🇫🇷 Français](README.fr.md)

</div>

---

<div align="center">

<img src="docs/assets/gideon-hero-animated.svg" width="100%" alt="Animated GIDEON command center with specialist agents connected to the orchestrator" />

<sub>GIDEON at the center. Specialists around the work. You stay in command.</sub>

</div>

## The mission

GIDEON is a local-first desktop workspace for directing AI-assisted engineering work. It brings real command-line tools, specialist agents, project context, model routing, review workflows and persistent knowledge into one operator-focused environment.

It is not another chat window that answers and waits. Give GIDEON an objective. It turns that objective into a plan, delegates bounded work, gathers test and review evidence, and brings the result back for your decision.

| Operating principle | What it means |
|---|---|
| **Plan before execution** | Inspect and edit the proposed task plan before workers start. |
| **One orchestrator** | GIDEON coordinates. Specialist workers execute bounded assignments. |
| **Real tools, not theatre** | Consoles run actual CLIs and shell processes available on your machine. |
| **Evidence over confidence** | A completion message is not proof. Tests and review evidence matter. |
| **Cost-aware model routing** | Select a suitable configured model for the task and policy. |
| **Human authority** | Review, approval and consequential actions remain visible. |
| **Persistent project context** | Decisions, task records, notes and handoffs can outlive a session. |

## From objective to evidence

<div align="center">

<img src="docs/assets/gideon-animation-workflow.svg" width="100%" alt="Animated five-stage workflow: plan, approve, delegate, verify and review" />

</div>

1. **Understand.** GIDEON reads the project context needed to shape the task.
2. **Plan.** It proposes workers, dependencies, task types, model choices, permitted tools and verification commands.
3. **Approve.** You can inspect and edit the plan before execution.
4. **Delegate.** Workers use separate Git worktrees and branches, keeping parallel changes isolated.
5. **Verify.** Tests and reviewer evidence are checked. Failed work can be revised or escalated.
6. **Review.** Inspect diffs, merge, discard or reassign. Merge decisions remain explicit.
7. **Hand off.** GIDEON records context so future work can continue without starting from zero.

The orchestrator supports bounded work periods and can prepare a handoff when work pauses.

## Meet the crew

GIDEON has an illustrated roster of specialist personas. The portraits below are the actual character assets bundled with the application, not generated README mockups.

<div align="center">

<table>
<tr>
<td align="center"><img src="src/assets/crew/gideon.webp" width="88" alt="GIDEON"/><br/><b>GIDEON</b><br/><sub>Chief orchestrator</sub></td>
<td align="center"><img src="src/assets/crew/safo.webp" width="88" alt="SAFO"/><br/><b>SAFO</b><br/><sub>Workflow steward</sub></td>
<td align="center"><img src="src/assets/crew/dispatch.webp" width="88" alt="DISPATCH"/><br/><b>DISPATCH</b><br/><sub>Routing</sub></td>
<td align="center"><img src="src/assets/crew/atlas.webp" width="88" alt="ATLAS"/><br/><b>ATLAS</b><br/><sub>Architecture</sub></td>
<td align="center"><img src="src/assets/crew/forge.webp" width="88" alt="FORGE"/><br/><b>FORGE</b><br/><sub>Implementation</sub></td>
<td align="center"><img src="src/assets/crew/sentinel.webp" width="88" alt="SENTINEL"/><br/><b>SENTINEL</b><br/><sub>QA and testing</sub></td>
</tr>
<tr>
<td align="center"><img src="src/assets/crew/critic.webp" width="88" alt="CRITIC"/><br/><b>CRITIC</b><br/><sub>Adversarial review</sub></td>
<td align="center"><img src="src/assets/crew/aegis.webp" width="88" alt="AEGIS"/><br/><b>AEGIS</b><br/><sub>Security and privacy</sub></td>
<td align="center"><img src="src/assets/crew/sherlock.webp" width="88" alt="SHERLOCK"/><br/><b>SHERLOCK</b><br/><sub>Debugging</sub></td>
<td align="center"><img src="src/assets/crew/scribe.webp" width="88" alt="SCRIBE"/><br/><b>SCRIBE</b><br/><sub>Documentation</sub></td>
<td align="center"><img src="src/assets/crew/phoenix.webp" width="88" alt="PHOENIX"/><br/><b>PHOENIX</b><br/><sub>Recovery</sub></td>
<td align="center"><img src="src/assets/crew/transcriber.webp" width="88" alt="TRANSCRIBER"/><br/><b>TRANSCRIBER</b><br/><sub>Task decomposition</sub></td>
</tr>
<tr>
<td align="center"><img src="src/assets/crew/integrator.webp" width="88" alt="INTEGRATOR"/><br/><b>INTEGRATOR</b><br/><sub>Systems integration</sub></td>
<td align="center"><img src="src/assets/crew/release.webp" width="88" alt="RELEASE"/><br/><b>RELEASE</b><br/><sub>Release and deployment</sub></td>
<td align="center"><img src="src/assets/crew/evolve.webp" width="88" alt="EVOLVE"/><br/><b>EVOLVE</b><br/><sub>Continuous improvement</sub></td>
<td align="center"><img src="src/assets/crew/oracle.webp" width="88" alt="ORACLE"/><br/><b>ORACLE</b><br/><sub>Research and evidence</sub></td>
<td align="center"><img src="src/assets/crew/vector.webp" width="88" alt="VECTOR"/><br/><b>VECTOR</b><br/><sub>Performance</sub></td>
<td align="center"><img src="src/assets/crew/standby.webp" width="88" alt="STANDBY"/><br/><b>STANDBY</b><br/><sub>Unassigned specialist</sub></td>
</tr>
</table>

</div>

**Runtime reality:** the application has 18 illustrated personas, including GIDEON and STANDBY. They are mapped onto a smaller set of executable worker types; they are not 18 independent model processes. The current runtime roster is defined in [src/mission.ts](src/mission.ts), and persona metadata lives in [src/personas.ts](src/personas.ts).

## Inside the command center

### The project board

A persistent workspace built around real consoles and project-level tools.

- Real CLI consoles for tools installed on your machine.
- Project tabs for Overview, Chat, Code, Git, Board, Threads, Tasks, Files, Instructions, Memory, Vault, Workflows and Settings.
- Saved boards, session resume and console scrollback.
- A Mission node for project-level work, with a structured composer for assigning agents and models.
- A typed `@` mention menu for selecting multiple agents and model choices in Chat, the dock and mission composition; saved mentions remain structured tokens rather than plain-text guesses.
- Workflow runs with visible steps, user-only approval points, start/resume controls and a real step runner.
- Quick Open with `Ctrl+Shift+P`.
- A local `gideon` command interface for interacting with the running application.

### Model routing

<div align="center">

<img src="docs/assets/gideon-animation-routing.svg" width="100%" alt="Animated model routing diagram showing configured provider and local-model routes" />

</div>

GIDEON can route work across configured providers and local tools. Provider adapters declare capabilities such as streaming, terminal access, checkpoints and tool use. Routing selects from the caller's approved candidate order based on the capabilities required by the task; it does not silently reach for an unlisted provider.

| Provider / tool | Intended role |
|---|---|
| **Configured providers** | Planning, implementation and review using the models selected in settings. |
| **NVIDIA Build** | Free-tier model route for supported text tasks. |
| **Local models (Unsloth)** | Gideon supports configurable local language models through Unsloth. |
| **Antigravity CLI** | An additional configured command-line route. |

Routing considers task tier, provider availability and configured policy. Free and hybrid modes have explicit boundaries. GIDEON does not silently switch to a paid provider when a free route fails.

### Knowledge that carries forward

<div align="center">

<img src="docs/assets/gideon-animation-memory.svg" width="100%" alt="Animated flow from task outcomes into project memory and the next work-period handoff" />

</div>

- **Obsidian:** Markdown notes, decisions and handoffs.
- **Second-brain memory:** durable project memories with provenance.
- **Graphify:** a knowledge graph for exploring repository relationships.
- **Neural map:** a visual map of project notes and code.
- **Langflow:** a local, project-specific flow workspace.
- **Outcome records:** task results and usage information that can inform future work.

### Voice

- Whisper-based speech-to-text.
- Kokoro text-to-speech.
- Local voice processing by default.
- Stop and interruption controls.

Voice is an interface to the workspace, not a replacement for its permission and approval boundaries.

### Structured mission composition

The mission composer supports typed mentions instead of relying on free-form prompt parsing:

- Type `@` to open a searchable menu of available agents and models.
- Select multiple agent and model mentions in one mission request.
- Keep mentions as structured document tokens when editing and restoring a saved composer.
- Review token state and the execution preview before submitting.
- Use the same composer workflow in Chat, the dock and the mission surface.

A mention does not bypass the agent roster, tool permissions, provider capabilities or mission approval gates.

### Workflow runs

GIDEON now has a workflow definition and execution path:

- Workflow specifications define ordered steps, dependencies, conditional execution, retry limits and failure behaviour.
- Each run stores a snapshot of its specification and step state.
- Steps are checked against the enabled skill registry before a run starts.
- The Workflows surface lists runs and exposes approval for steps that require it.
- The executor drives ready steps, records results and can resume saved runs.
- Verification commands are explicit and require user consent for the exact command list in the current session.

Workflow execution remains bounded by the workflow's configured skills and checks. An agent's own claim is not equivalent to independent verification; steps without a verification command are labelled unverified.

### Run history and recovery

GIDEON records command and event activity in a local append-only run log. The Rust core validates and redacts records and maintains a SHA-256 hash chain. Command receipts support idempotent retries, while effect-start and effect-completion records make interrupted actions visible.

The PHOENIX recovery scan checks for actions that started but did not finish. It does not replay them automatically: unfinished actions are presented for human review, and destructive actions are never retried by the recovery scan. Git workspace checkpoints are stored under hidden Git refs so checkpoint capture does not add commits to the user's working branch.

### Engineering assurance

The Engineering Assurance view reports verification records per project, including the latest verdict, checks that passed or failed, checks not run and evidence-chain status. Evidence is tied to the relevant Git commit and, where available, the working-tree fingerprint so a report can be recognised as stale after code changes.

Assurance is evidence for the orchestrator and operator, not an automatic acceptance decision. A passing record does not replace the required review or human approval.


## The system, mapped

GIDEON is easiest to understand as a control plane over several execution surfaces. The desktop is the operator workspace; the orchestrator owns task coordination; workers perform bounded assignments; tools and providers do the actual work. The diagrams below describe the intended system boundaries, not a claim that every connector is enabled on every machine.

<div align="center">

<img src="docs/assets/gideon-system-map.svg" width="100%" alt="Animated architecture map connecting operator, desktop, orchestrator, workers, execution surfaces and providers" />

<sub>System map · operator → desktop → orchestrator → execution, knowledge and model services</sub>

</div>

### Parallel work without losing control

A single task can be decomposed into independent work units. Where the workflow supports it, workers operate in separate Git worktrees and branches. The integration point is deliberate: parallel output is not automatically trusted or merged.

<div align="center">

<img src="docs/assets/gideon-isolation.svg" width="100%" alt="Three isolated specialist workers using separate Git worktrees before an integration and review gate" />

</div>

### From task request to a reviewed result

<div align="center">

<img src="docs/assets/gideon-agent-lifecycle.svg" width="100%" alt="Animated lifecycle showing plan, approve, execute, verify, review and handoff" />

</div>

### The complete agentic orchestration map

The animated map below brings the architecture together: the operator's objective enters GIDEON; GIDEON dispatches bounded assignments; each specialist runs its own iterative tool-use cycle; work products and findings move between specialist lanes; and the orchestrator evaluates evidence before routing corrections, approving completion or preparing a handoff.

<div align="center">

<img src="docs/assets/gideon-agentic-orchestration.svg" width="100%" alt="Animated GIDEON agentic orchestration diagram showing the outer mission loop, specialist collaboration and feedback, inner agent tool-use loop, and human approval gate" />

<sub>Blue: dispatch and execution · Amber: feedback and correction · Teal: collaboration and tool cycles</sub>

</div>

The animation distinguishes three kinds of flow:
- **Execution:** assignments, tool calls and returned results.
- **Feedback:** failed checks, review findings, diagnosis and revision.
- **Collaboration:** work products passed between implementation, testing, research and integration roles.

### The two loops that make the crew work

GIDEON's architecture has **two nested feedback loops**. The first is the execution loop inside an individual agent. The second is the orchestration loop that coordinates specialists, compares their outputs and decides what happens next.

This distinction follows Anthropic's [Claude Agent SDK: How the agent loop works](https://code.claude.com/docs/en/agent-sdk/agent-loop): an agent evaluates its current context, requests tools, receives tool results and repeats until it can return a final result.

#### 1. The individual agent loop

Each worker invocation is an agentic cycle, not a single prompt-and-response. A worker can inspect files, call tools, interpret their results, change its approach and call more tools before reporting completion.

```mermaid
flowchart TD
    P["Assignment + context"] --> E["Agent evaluates current state"]
    E --> D{"What is needed next?"}
    D -->|Tool call(s)| T["Execute permitted tool calls"]
    T --> R["Return tool results to the agent"]
    R --> E
    D -->|No more tool calls| F["Final result + evidence"]
    F --> G["Report to GIDEON"]
```

The return path from **tool results to evaluation** is the inner loop. It allows a specialist to investigate, test, correct and re-check within its own bounded assignment.

#### 2. The GIDEON orchestration loop

GIDEON runs the outer loop. It owns the objective, assigns work, receives worker results, evaluates evidence and decides whether to accept, revise, investigate further or escalate.

```mermaid
flowchart TD
    U["Operator objective"] --> G["GIDEON: plan and coordinate"]
    G --> W["Dispatch bounded specialist work"]
    W --> A["Workers run their own agent loops"]
    A --> C["GIDEON collects results and evidence"]
    C --> Q{"Are requirements and checks satisfied?"}
    Q -->|No: implementation change| B["Return findings to implementation"]
    B --> W
    Q -->|No: investigate or redesign| X["Route to relevant specialist / revise plan"]
    X --> G
    Q -->|Yes| V["Verification and review gate"]
    V --> H{"Human decision required?"}
    H -->|Approve / merge| DONE["Record outcome and handoff"]
    H -->|Request changes| G
```

#### 3. Specialist collaboration and feedback

The crew is not best represented as a flat list of agents that each run once. Work creates feedback relationships: implementation produces something to test; testing produces findings for implementation; security and adversarial review can challenge the design; debugging can uncover a root cause that requires an architectural decision; integration can expose conflicts that send work back for correction.

```mermaid
flowchart LR
    G["GIDEON\nCoordinator"]
    A["ATLAS\nArchitecture"]
    F["FORGE\nImplementation"]
    S["SENTINEL\nTesting"]
    C["CRITIC / AEGIS\nIndependent review"]
    SH["SHERLOCK\nRoot-cause analysis"]
    I["INTEGRATOR\nIntegration"]

    G --> A
    A -->|Design constraints| F
    F -->|Build / change set| S
    F -->|Change set| C
    S -->|Failures and test evidence| G
    C -->|Findings and risks| G
    G -->|Prioritized corrections| F
    S -->|Failure requiring diagnosis| SH
    SH -->|Root cause| G
    SH -->|Diagnostic findings| A
    A -->|Revised direction| F
    S -->|Verified work| I
    I -->|Conflicts / integration findings| G
    I -->|Integration evidence| G
```

**How to read these connections:** the arrows describe work products, findings, decisions and feedback paths. They do not imply that every persona is an independent process or that every agent can directly invoke every other agent. GIDEON remains the coordination authority; collaboration is routed through assignments, returned results, shared project artifacts and review workflows.

**What is implemented today:** the review pipeline already has a concrete correction loop: the builder's work is reviewed by parallel security, UX, UI and code reviewers; findings can send the work back to the builder for another round, with a bounded number of rounds before approval or human intervention. Worker results and verification status are also gathered by the mission orchestrator. The broader specialist-to-specialist paths above document the collaboration model and should not be mistaken for fully autonomous peer-to-peer messaging.

The stages are intentionally distinct:

- **Plan** defines the outcome, constraints, owners, dependencies and verification.
- **Approve** makes the execution boundary visible before work begins.
- **Execute** delegates only the scoped work that was approved.
- **Verify** runs the checks and gathers evidence.
- **Review** evaluates the diff and the evidence, not just the worker's summary.
- **Handoff** preserves the useful state and unresolved work for the next session.

### The engineering toolchain

<div align="center">

<img src="docs/assets/gideon-toolchain.svg" width="100%" alt="GIDEON engineering toolchain map covering code and shell, Git, model routing, knowledge and voice" />

</div>

This view groups the major surfaces rather than implying they are all one process. GIDEON coordinates them; the local CLI, provider, knowledge store or voice component remains its own tool or service.

## Under the hood

GIDEON is a desktop application built with Tauri 2, Rust and a TypeScript interface.

```mermaid
flowchart TB
    UI["Desktop workspace<br/>TypeScript + Vite"] <--> CORE["Tauri 2 / Rust core"]
    UI <--> ORCH["GIDEON orchestrator"]
    ORCH <--> WORKERS["Specialist workers"]
    WORKERS <--> WT["Git worktrees and branches"]
    CORE <--> PTY["PTY / real CLI sessions"]
    ORCH <--> ROUTER["Model router"]
    ROUTER <--> PROVIDERS["Configured model providers"]
    ROUTER <--> LOCAL["Local models (Unsloth)"]
    UI <--> KNOWLEDGE["Obsidian · memory · Graphify"]
    CORE <--> PROJECT["Local project files"]
```

| Layer | Technology |
|---|---|
| Desktop shell | Tauri 2 |
| Native core | Rust |
| Interface | Vanilla TypeScript + Vite |
| Terminal sessions | `portable-pty` / ConPTY and xterm.js |
| Speech input | Whisper via Hugging Face Transformers |
| Speech output | Kokoro |
| Tests | Node test runner and Rust tests |
| Diagrams | Mermaid |

No React runtime. The interface is composed of focused TypeScript modules.

## Control is a feature

GIDEON coordinates tools that can have meaningful access to your machine and projects. Its boundaries should be understandable.

- Agent permission prompts remain yours to answer.
- Review diffs and test evidence before accepting work.
- New review pipelines default to manual merge approval.
- Provider credentials should never be committed or copied into prompts.
- Free-mode routing does not silently fall back to paid providers.
- A CLI running under your account can access whatever that account is permitted to access.

Read [SECURITY.md](SECURITY.md) for the trust boundaries, known gaps and security notes. This README is not a security certification.


<div align="center">

<img src="docs/assets/gideon-security-boundaries.svg" width="100%" alt="Animated trust-boundary diagram showing operator approvals, GIDEON coordination and external tools and providers" />

<sub>Trust boundary · orchestration does not remove the permissions of the underlying process.</sub>

</div>


## Get started

### Requirements

- Windows 10/11 (primary supported desktop target).
- Node.js and npm.
- Rust toolchain and Tauri 2 prerequisites.
- Git.
- Any CLI tools and provider accounts you choose to connect.

### Clone and run

```bash
git clone https://github.com/PrometheusFoundry/Codename-Gideon.git
cd Codename-Gideon
npm install
npm run tauri dev
```

### Verify and build

```bash
npm run gate
npx tauri build
```

| Command | Purpose |
|---|---|
| `npm test` | TypeScript and Rust test suites |
| `npm run check` | Repository and configured vault checks |
| `npm run gate` | Local pre-release verification gate |
| `npm run perf` | Model latency report |
| `npm run backup` | Full-history Git bundle backup |

See [TESTING.md](TESTING.md) for test coverage and limitations, and [CLAUDE.md](CLAUDE.md) for repository development notes.


## External project references

GIDEON is part of a wider engineering-tooling ecosystem. These public projects from [ChiefGyk3D](https://github.com/ChiefGyk3D) are useful reference points for agent operations, workflow discipline, delivery automation, local inference and observability.

> These are **reference projects**, not bundled GIDEON dependencies. A link here does not mean their code is vendored, installed, or fully integrated into this repository.

| Project | What it contributes as a reference | Relationship to GIDEON |
|---|---|---|
| [Department of Internal Arguments](https://github.com/ChiefGyk3D/department-of-internal-arguments) | Shared agent roles and reusable domain packs across coding assistants. | Reference for separating the orchestrator role from implementer, reviewer, adversarial reviewer and research responsibilities. |
| [Scrum Around and Find Out](https://github.com/ChiefGyk3D/scrum-around-and-find-out) | Board-as-code, agent routing recommendations, explicit work tracking and an operational playbook. | Reference for making work visible, assigning ownership and keeping agent activity tied to tracked tasks. |
| [git-your-ship-together](https://github.com/ChiefGyk3D/git-your-ship-together) | Reusable GitHub Actions workflows, repeatable builds, tests, security scans and release practices. | Reference for consistent repository gates and delivery hygiene around GIDEON and its projects. |
| [FrankenLLM](https://github.com/ChiefGyk3D/FrankenLLM) | A self-hosted multi-model inference setup designed to use separate GPUs and model services. | Reference for local inference infrastructure and provider flexibility; GIDEON's own Ollama route is configured separately. |
| [FAFO — Framework Activity & Flow Observability](https://github.com/ChiefGyk3D/FAFO) | Read-only telemetry across agent sessions, processes, local models and CI runners. | Reference for observability that reports activity without silently controlling, killing or merging work. |

### Principles worth carrying across

- **Role clarity:** define what each worker may do, what it must return and who reviews the result.
- **Visible work:** connect tasks, issues, branches and outcomes instead of allowing hidden agent activity.
- **Repeatable gates:** use the same test and security expectations across repositories.
- **Provider independence:** keep model routing configurable instead of tying the entire system to one inference backend.
- **Observability before automation:** make activity inspectable before adding more autonomous actions.

## Project status

<sub>Repository version at the time of this README update: **0.9.65**. Check [package.json](package.json) for the current version.</sub>

- **Implemented in stages:** desktop board and project workspaces, real CLI consoles, mission orchestration, task management, model routing, free and hybrid modes, review pipeline, voice, memory, Obsidian integration, Graphify, Langflow, CLI and local verification gate.
- **Implemented in stages:** structured multi-agent and model mentions; workflow definitions, run storage, execution and approval UI; append-only run history and command receipts; PHOENIX interrupted-action review; Git-based workspace checkpoints; Engineering Assurance evidence reporting; and provider capability contracts.
- **Guardrail scope:** permission tiers define and test the expected tool level for each roster role, and provider contracts normalise capabilities. These controls complement rather than replace the underlying CLI permissions, command guard, review process or human approval.
- **Partially implemented:** some workflow templates, deeper automation, provider integrations and multi-machine behaviour still require further work and validation.
- **Proposed / experimental:** additional agent runtime roles and macOS packaging experiments.
- **Future direction:** a more expressive 3D GIDEON interface. This is a design direction, not a shipped feature.

For the latest engineering handoff, see [HANDOFF.md](HANDOFF.md). For visual design rules, see [DESIGN.md](DESIGN.md). For the agent contracts, see [AGENTS.md](AGENTS.md).

---

<div align="center">

**GIDEON · An independent orchestration system**

<sub>Plan deliberately. Delegate clearly. Verify everything. Keep the human in command.</sub>

</div>
