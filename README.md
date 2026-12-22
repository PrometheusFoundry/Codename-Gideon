<div align="center">

<a href="README.md">EN</a> · <a href="README.fr.md">FR</a>

<img src="src-tauri/icons/128x128@2x.png" width="104" alt="GIDEON application icon" />

# G I D E O N

### The command center for getting serious work done with AI.

**One objective. One orchestrator. A coordinated crew of specialist agents. Verifiable work, visible decisions, and a human in control.**

<p>
  <img src="https://img.shields.io/badge/version-0.9.62-e8604d?style=flat-square" alt="Version 0.9.62" />
  <img src="https://img.shields.io/badge/platform-Windows-777777?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/desktop-Tauri%202-777777?style=flat-square&logo=tauri" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/core-Rust-777777?style=flat-square&logo=rust" alt="Rust" />
  <img src="https://img.shields.io/badge/interface-TypeScript-777777?style=flat-square&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/status-active%20development-e8604d?style=flat-square" alt="Active development" />
</p>

[Architecture](#architecture) · [How it works](#the-workflow) · [Capabilities](#inside-gideon) · [Agent crew](#the-crew) · [Safety](#control-and-safety) · [Install](#get-started)

</div>

---

<div align="center">
  <img src="docs/assets/gideon-command-center.svg" width="100%" alt="Conceptual GIDEON command-center architecture illustration" />
  <sub>Concept illustration of the orchestration model, not an application screenshot.</sub>
</div>

## The idea

GIDEON is a local-first desktop workspace for directing AI-assisted engineering work. It brings real command-line sessions, specialist agents, project context, model routing, review workflows and persistent knowledge into one operator-focused environment.

It is not designed around a chat window that simply answers and waits. GIDEON is designed to take an objective, turn it into an executable plan, coordinate the work, collect evidence and bring the result back for review.

| Principle | What it means |
|---|---|
| **Plan before execution** | Work is decomposed into tasks with dependencies, tools, models and verification steps. You can inspect and edit the plan first. |
| **One orchestrator** | GIDEON is the operator-facing coordinator. Specialist workers execute bounded assignments and report back. |
| **Real tools** | Consoles run actual CLIs and shell processes, not simulated terminal output. |
| **Evidence over confidence** | Completion is checked against test results, review outcomes and task requirements. |
| **Cost-aware routing** | Models are selected by task tier, availability and configured constraints. |
| **Human authority** | Approval, merge and other consequential actions remain visible and controlled. |
| **Persistent context** | Projects, task records, handoffs and knowledge can survive beyond a single session. |

## The workflow

A task moves through a controlled loop:

```mermaid
flowchart TD
    A["Your objective"] --> B["GIDEON plans"]
    B --> C["You inspect and approve the plan"]
    C --> D["Workers execute in isolated worktrees"]
    D --> E["Tests and independent review"]
    E --> F{"Evidence passes?"}
    F -->|No| G["Revise, retry or escalate"]
    G --> D
    F -->|Yes| H["Review changes and decide"]
    H --> I["Merge / deliver / hand off"]
    I --> J["Record outcomes and project knowledge"]
```

1. **Understand.** GIDEON inspects the project and gathers relevant context.
2. **Plan.** It proposes workers, task types, dependencies, model choices, permitted tools and verification commands.
3. **Delegate.** Workers receive isolated Git worktrees and branches. Dependent work can build on upstream branches.
4. **Verify.** Tests and reviewer evidence are checked. A worker saying it is finished is not, by itself, proof of completion.
5. **Review.** Inspect diffs, merge, discard or reassign work. Automatic merge is disabled for newly created review pipelines by default.
6. **Continue.** Session handoffs preserve the current state when work needs to resume later.

The orchestrator has a four-hour session clock and can prepare a handoff before the session ends.

## Inside GIDEON

### The command board

A project-oriented workspace built around live consoles and a persistent board.

- Real terminal sessions for installed command-line tools.
- Project workspaces with Overview, Chat, Code, Git, Board, Threads, Tasks, Files, Instructions, Memory, Vault, Workflows and Settings.
- Console status, session resume, saved scrollback and notifications.
- Quick Open with `Ctrl+Shift+P`.
- A local `gideon` command interface for interacting with the running application.

### Orchestration and agents

- A central GIDEON orchestrator.
- A documented set of 17 named specialist personas.
- Runtime mapping onto 10 Claude Code sub-agent types. The personas are not 17 independent model runtimes.
- Parallel workers, task dependencies, isolated worktrees and branch-aware handoffs.
- Retry and escalation paths, task checkpoints and completion evidence.

### Work management

- Agile board and task lifecycle.
- Mission node for project-level work.
- Review pipeline with spec, implementation, parallel reviews and approval.
- Task records, handoffs and outcome history.
- Git and GitHub visibility through the tools configured on your machine.

### Model routing

GIDEON supports a mix of configured providers and local tools:

| Provider / tool | Role |
|---|---|
| **Claude** | Primary planning, implementation and review models (Opus, Sonnet and Haiku, subject to configuration). |
| **NVIDIA Build** | Free-tier model route for supported text tasks. |
| **Ollama** | Local Qwen models and local inference. |
| **Antigravity CLI** | An additional configured CLI route. |

The router exposes light, general, strong and second-opinion paths. Free mode and hybrid mode have explicit routing rules; they are not a promise that every task can be completed by a free model. GIDEON does not silently switch to a paid provider when a free route fails.

### Knowledge and memory

- **Obsidian:** project notes, decisions, run logs and handoffs in a Markdown vault.
- **Second-brain memory:** durable memories with provenance, review and user-controlled approval.
- **Graphify:** repository knowledge graph and project exploration.
- **Neural map:** a visual map of project notes and code relationships.
- **Langflow:** a local project-specific flow workspace.

### Voice

- Push-to-talk and microphone input.
- Local Whisper transcription through ONNX/WASM.
- Local Kokoro speech output.
- Barge-in and stop controls.
- Voice chat is separated from privileged board commands; a small local chat model cannot independently authorize or execute a board action.

## The crew

GIDEON is the only operator-facing orchestrator. Specialist personas have distinct responsibilities, including:

| Specialist | Focus |
|---|---|
| **ATLAS** | Architecture, system structure and technical direction |
| **FORGE** | Implementation and code changes |
| **ORACLE** | Research and technical investigation |
| **SENTINEL** | Tests, verification and quality checks |
| **CRITIC** | Independent review and challenge |
| **DISPATCH** | Work classification and routing |

The full roster, persona contracts and runtime mapping live in [AGENTS.md](AGENTS.md), [src/personas.ts](src/personas.ts) and [src/mission.ts](src/mission.ts).

## Architecture

GIDEON is a desktop application with a TypeScript interface and a Rust/Tauri core.

```mermaid
flowchart LR
    UI["Desktop UI<br/>TypeScript + Vite"] <--> CORE["Tauri 2<br/>Rust core"]
    CORE <--> PTY["PTY / real CLI sessions"]
    CORE <--> LOCAL["Local project files"]
    UI <--> ORCH["Orchestrator + workers"]
    ORCH <--> ROUTER["Model router"]
    ROUTER <--> CLOUD["Configured model providers"]
    ROUTER <--> OLLAMA["Ollama / local models"]
    UI <--> VAULT["Obsidian + project memory"]
```

| Layer | Technology |
|---|---|
| Desktop shell | Tauri 2 |
| Native core | Rust |
| Interface | TypeScript, Vite and vanilla DOM |
| Terminal | `portable-pty` / ConPTY and xterm.js |
| Voice input | Whisper via Hugging Face Transformers |
| Voice output | Kokoro |
| Diagrams | Mermaid |
| Tests | Node test runner and Rust tests |

No React runtime. The interface is intentionally built from focused TypeScript modules.

## Control and safety

GIDEON can work with powerful local tools and remote model providers. That makes explicit boundaries essential.

- **Approval is off by default.** Agent permission prompts remain yours to answer.
- **Review is visible.** Diffs and review outcomes are available before you accept changes.
- **Merge is controlled.** New pipelines default to manual merge approval.
- **Secrets are treated separately.** Provider credentials are not intended to be placed in prompts or committed files.
- **Free-mode boundaries are explicit.** A failed free route does not silently become a paid route.
- **Local execution is not risk-free.** A CLI running under your account can access whatever that account is permitted to access.

Read [SECURITY.md](SECURITY.md) before connecting sensitive projects. It documents known gaps and trust boundaries; this README is not a security certification.

## Get started

### Requirements

- Windows 10/11 (primary supported desktop target).
- Node.js and npm.
- Rust toolchain and the Tauri 2 prerequisites.
- Git.
- The CLI tools and provider accounts you choose to connect.

### Run in development

```bash
git clone https://github.com/PrometheusFoundry/Codename-Gideon.git
cd Codename-Gideon
npm install
npm run tauri dev
```

### Build and verify

```bash
npm run gate
npx tauri build
```

Useful commands:

| Command | Purpose |
|---|---|
| `npm test` | TypeScript and Rust test suites |
| `npm run check` | Repository and configured vault checks |
| `npm run gate` | Local pre-release verification gate |
| `npm run perf` | Model latency report |
| `npm run backup` | Full-history Git bundle backup |

See [TESTING.md](TESTING.md) for test coverage and limitations, and [CLAUDE.md](CLAUDE.md) for the detailed development and installation notes.

## Project status

<sub>Current repository version: **0.9.62**. Features below reflect the checked-in implementation and documentation, not a promise that every provider or integration is configured on every machine.</sub>

- **Implemented:** desktop board, project workspaces, real CLI consoles, orchestration, task management, model routing, free and hybrid modes, review pipeline, voice, memory, Obsidian integration, Graphify, Langflow, CLI and local verification gate.
- **Partially implemented:** some routing and workflow improvements remain deterministic or require manual configuration.
- **Proposed / experimental:** further GAIL workflow capabilities, additional agent runtime roles and a macOS packaging experiment.
- **Future direction:** a more expressive 3D GIDEON interface. It is a design direction, not a shipped feature.

For the current engineering state, open [HANDOFF.md](HANDOFF.md). For design decisions, see [DESIGN.md](DESIGN.md). For architecture and implementation detail, browse [docs/](docs/).

---

<div align="center">

**GIDEON is built by Moe.**

<sub>Plan deliberately. Delegate clearly. Verify everything. Keep the human in command.</sub>

</div>
