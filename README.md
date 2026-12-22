<div align="center">

[![English](https://img.shields.io/badge/English-selected-2bbcb3?style=for-the-badge)](README.md) [![Français](https://img.shields.io/badge/Fran%C3%A7ais-lire%20en%20fran%C3%A7ais-0055A4?style=for-the-badge)](README.fr.md)

<img src="src-tauri/icons/128x128@2x.png" width="128" alt="Gideon app icon"/>

# 🛰️ Codename: Gideon

### *A desktop command center where seventeen AI agents argue, build, test and report back to one very calm orchestrator.*

**One task in. A planned, delegated, verified, budget-checked result out. Your code leaves your machine only through the model providers you choose.**

[![Version](https://img.shields.io/badge/version-0.9.62-0a84ff?style=for-the-badge)](package.json)
[![Platform](https://img.shields.io/badge/Windows-11-0078D6?style=for-the-badge&logo=windows&logoColor=white)](#-install-build-and-test)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-core-000000?style=for-the-badge&logo=rust&logoColor=white)](src-tauri)
[![TypeScript](https://img.shields.io/badge/TypeScript-vanilla-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](src)
[![React](https://img.shields.io/badge/React-0%25-lightgrey?style=for-the-badge&logo=react&logoColor=white)](#-under-the-hood)

[![Claude](https://img.shields.io/badge/Claude-Opus%20·%20Sonnet%20·%20Haiku-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![NVIDIA](https://img.shields.io/badge/NVIDIA%20Build-free%20tier-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Ollama](https://img.shields.io/badge/Ollama-Qwen%20local-000000?style=for-the-badge&logo=ollama&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Antigravity](https://img.shields.io/badge/Antigravity-CLI-4285F4?style=for-the-badge&logo=google&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Obsidian](https://img.shields.io/badge/Obsidian-vault-7C3AED?style=for-the-badge&logo=obsidian&logoColor=white)](#-knowledge-obsidian-memory-graphify-and-a-neural-net-you-can-poke)
[![Langflow](https://img.shields.io/badge/Langflow-per%20project-FF4F8B?style=for-the-badge)](#-langflow-per-project)

**Jump to:** [🧭 At a glance](#-at-a-glance) · [🎬 How a task flows](#-how-a-task-flows) · [🖥️ The board](#%EF%B8%8F-the-board-itself) · [🗺️ Schematics](#%EF%B8%8F-how-it-works-the-schematics) · [👥 The crew](#-the-crew-17-agents-and-one-ghost) · [🐝 Hive](#-the-hive-and-the-command-matrix) · [📋 Agile](#-the-agile-board) · [📊 Usage](#-usage-page-and-budget-limits) · [🧠 Routing](#-model-routing-the-cheapest-brain-that-fits) · [🎙️ Voice](#%EF%B8%8F-voice-talk-to-it-it-talks-back) · [🔐 Safety](#-safety-floor) · [🔧 Build](#-install-build-and-test)

</div>

---

## 🧭 At a glance

| | |
|---|---|
| 🎯 **What it is** | A Windows desktop canvas of **real terminals and AI agents per project**, with an always-on orchestrator named **GIDEON** that plans your task, hands each piece to the right specialist on the cheapest model that can do it, and checks the work before it calls anything done. |
| 🧑‍🚀 **Who's in the room** | 17 named specialists (architect, implementer, QA, security, debugger, critic, router...) plus GIDEON in the middle, and one unassigned **STANDBY** persona for agents nobody could place. Each has a job, a sprite and a room in the Command Matrix. |
| 🧠 **Which brains** | Claude Opus, Sonnet and Haiku for the real work. Free NVIDIA Build models, local Qwen on Ollama and the Antigravity CLI for text-only side jobs. The router picks per tier and does **not** fall back to a paid model when a free one fails. |
| 💸 **Cost control** | A daily Claude token budget (warns at 80 %, refuses new tasks at 100 %), a Usage page with plan limits and per-model cost estimates, and a hybrid mode (on by default) that sends read-only Haiku sub-agents to a free model. |
| 🔒 **Where your stuff lives** | Every console is a real PTY running a CLI you already have, under your own logins. No API keys are shipped in the app. Speech-to-text and text-to-speech run on your computer by default. |
| 📚 **Memory** | An Obsidian vault for decisions, handoffs and task notes; a second-brain memory layer with provenance (`gideon memory`); Graphify for a knowledge graph of the repo; and a "neural" map of your notes and code. |
| 🐣 **Lineage** | Gideon grew out of **Paddock**. The app id is still `com.paddock.app` and the `paddock` command still works as an alias for `gideon`. Old habits, same horse. |

> **Honest note, up front:** the crew names are *documentation and UI*, not magic. Under the hood, the runtime roster in [`src/mission.ts`](src/mission.ts) (`ROSTER`) has **10 Claude Code sub-agent types** (Explore, quick-edit, coder, tester, reviewer, researcher, architect, debugger, security, docs), and the 17 named agents are mapped onto them. Anything marked PROPOSED below is exactly that.

---

## 🎬 How a task flows

You type a task. GIDEON does not start typing code. GIDEON starts *delegating*, which is what a good manager does and what a bad manager calls "being busy".

```mermaid
flowchart LR
    U([🧑 You]) -->|task| G{{🛰️ GIDEON<br/>Sonnet}}
    G -->|"→ agent/model: why"| D[🔀 DISPATCH<br/>picks the model]
    D --> F[🔨 FORGE<br/>codes]
    D --> O[🔮 ORACLE<br/>researches]
    D --> A[🏛️ ATLAS<br/>designs]
    F --> S[🛡️ SENTINEL<br/>tests]
    S -->|fail| F
    S -->|pass| C[🗡️ CRITIC<br/>reviews]
    C --> G
    G -->|verified result| U
    G -.->|notes| V[(📓 Obsidian)]
    G -.->|tokens| B[(💰 Budget)]
```

1. **📝 Plan.** The orchestrator reads the repo and returns a plan of workers. Every worker gets a kind (bugfix, feature, refactor, test, docs), an agent, **a model and the reason for it**, the tools it may use, MCP servers, dependencies and a verify command. You can edit all of it before pressing go.
2. **🏗️ Run.** Each worker gets its own **git worktree and branch** and its own Claude Code console. Workers with dependencies start from their parents' branches, so nobody steps on anybody's toes. Worktree handling is in [`src/mission.ts`](src/mission.ts) and [`src/orchestrator.ts`](src/orchestrator.ts).
3. **👀 Supervise.** GIDEON reads each worker's `@@DONE` / `@@BLOCKED` report and checks it against test evidence ([`src/evidence.ts`](src/evidence.ts): `@@DONE` counts only with a passing test and, when code changed, a reviewer verdict). Failures go back to the worker. After repeated failures the model is escalated (Haiku → Sonnet → Opus) before it bothers you.
4. **✅ Review.** Per worker: diff, merge, discard, or reassign to another model. Merging is a click for you, with one exception noted under [Review pipeline and merge gate](#-review-pipeline-and-merge-gate). "Merge all verified" merges the verified workers in plan order ([`src/orchestrator.ts`](src/orchestrator.ts)).
5. **⏱️ Stop on time.** Orchestrator sessions have a hard 4-hour wall clock ([`src/sessionclock.ts`](src/sessionclock.ts)). Before the end, GIDEON writes a handoff so the next session picks up where this one stopped instead of starting over.

There's also an always-on **Mission** node per project: it boots with the project, takes tasks from its node (Ctrl+Enter) or its console, and rings you when it's done. Agent cage match, but productive.

---

## 🖥️ The board itself

The canvas everything lives on. Code: [`src/main.ts`](src/main.ts) (board, boot, shortcuts), [`src/nodes.ts`](src/nodes.ts) (kanban), [`src/ink.ts`](src/ink.ts) (ink), [`src/studios.ts`](src/studios.ts), [`src/panels.ts`](src/panels.ts).

- **🧱 Real consoles.** Each console runs a CLI already on your PATH. The catalog in `main.ts` includes Claude Code, Codex, Gemini CLI, OpenCode, Aider, Copilot CLI, Grok CLI, Amp, Goose, Cline, Cursor CLI, Droid, Crush, Codebuff, Continue, Kilo Code, Qwen Code, Kimi CLI and Auggie, plus a shell and any custom command. The Launch dialog starts up to **12 at once**.
- **🚦 Status.** Working / idle / needs you, from each CLI's own hooks. Gideon writes its own Claude settings file for each console; your `~/.claude` settings are not touched.
- **💾 Resume.** Boards save to app data. Claude consoles resume their session with the CLI's own resume flag. Scrollback is saved every 30 seconds.
- **📱 Remote Control.** Gideon's Claude consoles are started with Remote Control, so they also appear at claude.ai/code and on your phone ([`src/claudeapp.ts`](src/claudeapp.ts)).
- **🗂️ Project page.** Tabs: **Overview, Chat, Code, Git, Board, Threads, Tasks, Files, Instructions, Memory, Vault, Workflows, Settings** ([`src/command.ts`](src/command.ts), `PTABS`).
  - **Code**: past Claude Code sessions, a live chat that drives `claude -p` with its tools, and plan approval (a plan is shown and runs only after you approve it) ([`src/codesession.ts`](src/codesession.ts), [`src/codeparse.ts`](src/codeparse.ts)). A **Changes** panel shows per-file diffs.
  - **Git**: branch, ahead/behind, pull request, changed files, commit, pull and push, all through your own `git` ([`src/panels.ts`](src/panels.ts)). The GitHub lists (PRs, issues, branches, commits) use your own `gh` CLI ([`src/github.ts`](src/github.ts)).
  - **Files and file editor**: edit and save project files, with a rendered view for Markdown and HTML ([`src/fileedit.ts`](src/fileedit.ts)).
  - **Vault**: the project's Obsidian notes; **Memory**: the second-brain memory for the project.
- **🧰 Studios.** A Document studio and a Diagram studio. The Diagram studio includes an `.excalidraw` export ([`src/studios.ts`](src/studios.ts)).
- **✏️ Nodes.** Notes, kanban, checklists, calendar, text, web previews, images, a git node, a usage node and a mission map (press **M**). See `Kind` in [`src/types.ts`](src/types.ts) for the full list.
- **⌨️ Shortcuts.** **Ctrl+Shift+P** opens Quick Open over consoles, commands and the project's files. **Ctrl+Shift+Space** focuses the composer. **Ctrl+Shift+D** dictates into the focused console. The full list is in `main.ts`.
- **🤖 The `gideon` command** in every console drives the board over a local, token-protected API. See [the CLI](#-the-gideon-command-line) below.

---

## 🧭 Pages

The GIDEON landing view and its pages ([`src/command.ts`](src/command.ts), `NAV`):

| Page | What it shows | Code |
|---|---|---|
| **Overview** | Projects, status and the GIDEON chat | `command.ts` |
| **Agile** | The live work board ([details](#-the-agile-board)) | [`src/agile.ts`](src/agile.ts) |
| **Tasks** | Task records and their lifecycle | [`src/taskstate.ts`](src/taskstate.ts), [`src/taskrecord.ts`](src/taskrecord.ts) |
| **Agents** | The agent roster: each persona's sprite, state (active, needs you, queued, failed, done, idle), current task and model, plus Standby | `command.ts` (`roster()`), [`src/personas.ts`](src/personas.ts) |
| **Models** | The model registry and routing settings | [`src/models.ts`](src/models.ts), [`src/router.ts`](src/router.ts) |
| **Usage** | Tokens, plan limits and cost estimates ([details](#-usage-page-and-budget-limits)) | [`src/usage.ts`](src/usage.ts) |
| **Workflows** | The Hive and Command Matrix views ([details](#-the-hive-and-the-command-matrix)) and the review pipeline ([details](#-review-pipeline-and-merge-gate)) | [`src/hive.ts`](src/hive.ts), [`src/matrix.ts`](src/matrix.ts), [`src/pipeline.ts`](src/pipeline.ts) |
| **Knowledge** | Obsidian notes, memory and the neural map ([details](#-knowledge-obsidian-memory-graphify-and-a-neural-net-you-can-poke)) | [`src/neural.ts`](src/neural.ts), [`src/memorytab.ts`](src/memorytab.ts) |
| **Activity & Logs** | Events, alerts and handoffs, filterable by kind | `command.ts` |
| **Settings** | All settings, including the daily budget and routing | [`src/types.ts`](src/types.ts), `DEFAULT_SETTINGS` |

---

## 🗺️ How it works: the schematics

Ten diagrams, from "what's in the box" down to "what happens when the reviewer says no for the second time". Every one of the 17 agents shows up, and so do all the loops. Diagrams are drawn from the code ([`src/mission.ts`](src/mission.ts), [`src/pipeline.ts`](src/pipeline.ts), [`src/router.ts`](src/router.ts), [`src/budget.ts`](src/budget.ts), [`src/sessionclock.ts`](src/sessionclock.ts), [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs)), not from wishful thinking.

### 1️⃣ What's in the box (system architecture)

```mermaid
flowchart TB
    subgraph UI["🖼️ Gideon window: vanilla TS + Vite"]
        Board["Board canvas<br/>consoles, notes, kanban, ink"]
        Pages["GIDEON pages<br/>Agile · Tasks · Agents · Models<br/>Usage · Workflows · Knowledge · Activity"]
        Mission["Mission node<br/>GIDEON on Sonnet"]
        Voice["Voice<br/>Whisper in · Kokoro out"]
        Router["Model router<br/>light · general · strong · brain"]
    end

    subgraph Core["🦀 Rust core: Tauri 2"]
        PTY["PTY manager<br/>portable-pty / ConPTY"]
        Hooks["Local hook + API server<br/>token protected"]
        Proxy["Free / hybrid proxy<br/>freeproxy.rs"]
        Scan["Usage scanner<br/>Claude transcripts"]
        Files["Scoped file commands<br/>scope.rs"]
    end

    subgraph CLIs["🧱 Real terminals"]
        CC["Claude Code consoles<br/>GIDEON + workers"]
        Other["Codex · Gemini · Aider<br/>shell · SSH · ..."]
    end

    subgraph Models["🧠 Model providers"]
        Claude["Claude<br/>Opus · Sonnet · Haiku"]
        NV["NVIDIA Build<br/>free text-only"]
        Ollama["Ollama<br/>local Qwen"]
        Agy["Antigravity CLI"]
    end

    subgraph Store["💾 Memory on disk"]
        Ledger["Work ledger<br/>~/.paddock/gideon-work.json"]
        LLMlog["llm-usage.jsonl"]
        Outcomes["gideon-outcomes.jsonl<br/>.paddock/patterns.md"]
        Vault["Obsidian vault<br/>Gideon/"]
        LF["Langflow :7861<br/>one project per project"]
        Graph["Graphify graph"]
    end

    Board --> PTY --> CC & Other
    CC -->|"hooks: busy / idle / needs-you"| Hooks --> Board
    CC -->|"gideon worker / check / reply"| Hooks
    CC -->|"API calls"| Proxy
    Proxy -->|"Sonnet / Opus / file-editing Haiku"| Claude
    Proxy -->|"read-only Haiku (hybrid)<br/>everything (free mode)"| NV & Ollama
    Router --> Claude & NV & Ollama & Agy
    Router --> LLMlog
    Scan --> Pages
    Mission --> CC
    Mission --> Ledger --> Pages
    Mission --> Outcomes & Vault
    Voice --> Mission
    Pages --> LF & Graph
    Files --> Vault
```

### 2️⃣ The whole crew and who talks to whom

GIDEON is the only orchestrator. Everybody reports to GIDEON, nobody reports straight to you, and nobody signs off their own work.

```mermaid
flowchart TB
    You(["🧑 You<br/>the only one who approves<br/>skills and merges"])
    G{{"🛰️ GIDEON<br/>Chief Orchestrator · Sonnet 5.5"}}
    You <-->|"tasks · approvals · reports"| G

    subgraph Intake["📥 Intake and planning"]
        TR["✂️ TRANSCRIBER<br/>requirements, subtasks"]
        SAFO["📋 SAFO<br/>task ids, ledger, lifecycle"]
        DIS["🔀 DISPATCH<br/>agent + model per task"]
        AT["🏛️ ATLAS<br/>design, risks"]
        OR["🔮 ORACLE<br/>facts, sources, past patterns"]
    end

    subgraph Build["🏗️ Build"]
        FO["🔨 FORGE<br/>implements in a worktree"]
        IN["🔌 INTEGRATOR<br/>interfaces, schemas, APIs"]
        VE["⚡ VECTOR<br/>measures, then optimises"]
    end

    subgraph Check["🔎 Check"]
        SE["🛡️ SENTINEL<br/>tests, gates, spec review"]
        CR["🗡️ CRITIC<br/>adversarial review"]
        AE["🔐 AEGIS<br/>security review"]
        SH["🔍 SHERLOCK<br/>repro + root cause"]
    end

    subgraph Ship["🚀 Ship, remember, recover"]
        RE["📦 RELEASE<br/>build, install, git hygiene"]
        SC["📜 SCRIBE<br/>vault notes, handoffs"]
        EV["🧬 EVOLVE<br/>learns from outcomes"]
        PH["🔥 PHOENIX<br/>restore, rollback"]
    end

    ST["👻 STANDBY<br/>agents nobody could place"]

    G --> TR --> SAFO --> DIS
    G --> AT & OR
    DIS --> FO & IN & VE
    FO --> SE
    SE -->|fail| SH -->|root cause| FO
    SE -->|pass| CR & AE
    CR & AE -->|"blocking findings"| FO
    CR & AE -->|clean| G
    G --> RE & SC
    RE -->|"bad install"| PH
    SC --> EV -->|"proposed prompt / skill changes"| G
    G -.-> ST
```

### 3️⃣ One task, start to finish (lifecycle)

These are the real states from [`src/taskstate.ts`](src/taskstate.ts) that the Agile board shows.

```mermaid
stateDiagram-v2
    [*] --> received
    received --> triaged: SAFO registers it
    triaged --> backlog: not now
    backlog --> triaged
    triaged --> planning: GIDEON + ATLAS + ORACLE
    planning --> awaiting_approval: plan needs your OK
    awaiting_approval --> delegating: approved
    planning --> delegating: small task
    delegating --> building: DISPATCH picks model, FORGE starts
    building --> reviewing: @@DONE
    building --> blocked: @@BLOCKED
    blocked --> needs_you
    reviewing --> fixing: findings
    fixing --> reviewing: next round
    reviewing --> needs_you: still failing after 2 rounds
    needs_you --> fixing: you send it back
    reviewing --> completed: SENTINEL pass + CRITIC/AEGIS clean
    completed --> merged: you click Merge
    completed --> discarded: you click Discard
    building --> failed
    failed --> delegating: reassign / escalate model
    building --> paused: budget or 4 h clock
    paused --> delegating: next session / new day
    merged --> [*]
    discarded --> [*]
```

### 4️⃣ The Mission loop (GIDEON supervising a worker)

The main loop. Note the two escape hatches: escalate the model, then ask you.

```mermaid
sequenceDiagram
    autonumber
    participant U as 🧑 You
    participant G as 🛰️ GIDEON (Sonnet)
    participant O as 🔮 ORACLE (Explore, Haiku)
    participant D as 🔀 DISPATCH
    participant F as 🔨 FORGE (coder)
    participant S as 🛡️ SENTINEL (tester / reviewer)
    participant C as 🗡️ CRITIC / 🔐 AEGIS
    participant SC as 📜 SCRIBE (quick-edit)

    U->>G: task
    G->>O: read .paddock/patterns.md, find past matches
    O-->>G: what worked, what to avoid (hints only)
    G->>D: classify the task
    D-->>G: agent + cheapest model that fits, with the reason
    loop until verified (max 3 tries per problem per model)
        G->>F: brief: files, acceptance criteria, gate command
        F-->>G: @@DONE + files changed + gate exit code
        G->>S: run the gate, review diff vs brief
        alt gate or SPEC fails
            S-->>G: failures with command + exit code
            G->>F: next round with the findings
        else passes
            S-->>G: SPEC pass · QUALITY pass
            G->>C: adversarial + security review (different model family)
            C-->>G: findings or clean
        end
        opt two failed rounds on the same kind of finding
            G->>D: change the model (Haiku → Sonnet → Opus) or ask the user
        end
    end
    G->>SC: append a 3-line pattern entry, write the vault note
    G-->>U: VERIFIED report (or PARTIALLY VERIFIED, with what isn't)
```

### 5️⃣ The review pipeline loop

The Workflows page's review pipeline: one builder, **four reviewers in parallel**, an approver, and at most two rounds before a human gets the final say ([`src/pipeline.ts`](src/pipeline.ts)).

```mermaid
flowchart LR
    Req(["📝 Request"]) --> Spec["✂️ Spec writer<br/>TRANSCRIBER"]
    Spec --> Build["🔨 Builder<br/>FORGE in its own worktree"]
    Build -->|"@@DONE"| R1 & R2 & R3 & R4
    subgraph Reviews["4 parallel reviews"]
        R1["🔐 Security<br/>AEGIS / CRITIC"]
        R2["🧭 UX review<br/>ATLAS"]
        R3["🎨 UI design review<br/>ATLAS"]
        R4["🧾 Code review<br/>SENTINEL"]
    end
    R1 & R2 & R3 & R4 --> Gate{"Any review<br/>asks for changes?"}
    Gate -->|"yes, round < 2"| Fix["Send issues back"] --> Build
    Gate -->|"yes, round = 2"| Human(["🙋 Needs you"])
    Human -->|"Send back to builder"| Build
    Gate -->|no| App{"🗳️ Approver<br/>+ merge gate"}
    App -->|"low confidence or<br/>gate exit ≠ 0"| Human
    App -->|approved| Merge(["✅ Merge"])
```

The merge gate ([`src/approval.ts`](src/approval.ts)) refuses an approver whose confidence is below 0.7, any failing review, or a non-zero build/test exit code. See the note on automatic merging in [Review pipeline and merge gate](#-review-pipeline-and-merge-gate).

### 6️⃣ Model routing, fallbacks and the budget gate

```mermaid
flowchart TB
    Call(["A model call"]) --> Budget{"💰 Daily Claude budget"}
    Budget -->|"≥ 100%"| Refuse["⛔ New task refused"]
    Budget -->|"≥ 80%"| Warn["⚠️ Warn, then continue"] --> Mode
    Budget -->|"< 80%"| Mode{"Free models only,<br/>or Claude capped / down?"}

    Mode -->|yes| Free["🆓 Free mode proxy"]
    Free --> Q["⚫ local:qwen3.5:0.8b"]
    Q -->|"fails"| NVT["🟢 nv: model for the tier"]

    Mode -->|no| Kind{"Who is calling?"}
    Kind -->|"claude sub-agent on Haiku,<br/>read-only"| Hyb{"Hybrid on?"}
    Hyb -->|yes| NVL["🟢 NVIDIA light"]
    Hyb -->|no| CL
    Kind -->|"Sonnet / Opus /<br/>file-editing Haiku"| CL["🟠 Claude"]
    Kind -->|"router tier:<br/>light · general · strong · brain"| Tier["Tier's model from Settings"]

    Tier --> P{"Provider"}
    P -->|"nv:"| NV2["🟢 NVIDIA Build"]
    P -->|"local:"| OL["⚫ Ollama"]
    P -->|"agy:"| AG["🔵 Antigravity<br/>third-party cloud"]
    P -->|"claude"| CP["🟠 claude -p on your plan"]

    NV2 & OL & AG -->|"transient / rate-limit error"| FB{"Fallback is free?"}
    FB -->|"yes, once"| Q
    FB -->|"no (paid)"| Err["❌ Refused: never a paid fallback"]
    NV2 & OL -->|"auth / bad-model error"| Cfg["❌ Surface it: config errors never fall back"]

    CL & CP & NV2 & OL & AG & NVL & Q --> Log[("llm-usage.jsonl<br/>→ Usage page + budget")]
    Log -.->|"tallied"| Budget
```

### 7️⃣ The 4-hour clock

Orchestrator sessions have a hard wall-clock limit, so GIDEON plans for it instead of getting cut off mid-sentence.

```mermaid
flowchart LR
    S0(["⏱️ First task starts the clock"]) --> S1["Step 1: assess<br/>will the rest fit?"]
    S1 --> S2["Step 2: write the handoff<br/>(sent only when the console is quiet)"]
    S2 -->|"no handoff seen"| S3["Step 3: tell GIDEON it was missed"]
    S2 --> S4
    S3 --> S4["Step 4: stop at the limit<br/>(the stop never waits)"]
    S4 --> Next(["Next session reads HANDOFF + ledger<br/>and picks up"])
```

### 8️⃣ The learning loop

How Gideon gets less dumb over time, with receipts.

```mermaid
flowchart LR
    Done(["✅ Verified task"]) --> Pat["📜 SCRIBE appends to<br/>.paddock/patterns.md"]
    Done --> Out["📋 SAFO logs to<br/>gideon-outcomes.jsonl"]
    Done --> SA["Agent self-assessment<br/>10 questions"]
    Pat --> Vault[("📓 Vault: Gideon/Patterns.md")]
    Out & SA & Use[("llm-usage.jsonl")] --> Ev["🧬 EVOLVE<br/>finds repeated friction"]
    Ev --> Prop["Proposed prompt / process / skill change<br/>(in ~/.claude/skill-proposals/)"]
    Prop --> G{{"🛰️ GIDEON checks it"}} --> You(["🧑 You approve or reject"])
    You -->|approved| Live["Becomes part of the contract"]
    Vault --> Next(["Next task: ORACLE reads the patterns first"])
```

The learning pass itself (`src/learning.ts`, `src/learningio.ts`) runs after every fifth finished mission and only drafts proposals in the vault. Nothing it writes becomes a rule until you approve it.

### 9️⃣ Voice loop

```mermaid
stateDiagram-v2
    [*] --> off
    off --> idle: enable
    idle --> listening: hold Space / 🎙
    listening --> thinking: release, Whisper transcribes locally
    thinking --> chat: small talk → local Qwen answers
    thinking --> planner: sounds like a board command → planner / GIDEON
    chat --> speaking
    planner --> speaking
    speaking --> idle: Kokoro finishes
    speaking --> listening: you talk = barge-in, Gideon stops
    idle --> off: disable
```

### 🔟 Ship and recover loop

```mermaid
flowchart TB
    Ready(["Verified changes"]) --> Rel["📦 RELEASE: secret scan<br/>npm run check -- repo"]
    Rel --> Mem{"≥ 3 GB free commit memory?<br/>Langflow stopped?"}
    Mem -->|no| Wait["Wait / free memory"] --> Mem
    Mem -->|yes| BuildI["npx tauri build"]
    BuildI --> Back["Back up real %APPDATA%\com.paddock.app<br/>to ~/.paddock"]
    Back --> Inst["Install via one-shot scheduled task<br/>(outside the MSIX sandbox)"]
    Inst --> Ver{"boards.json still has its boards?<br/>gideon.exe has a new timestamp?"}
    Ver -->|yes| OK(["✅ Installed and verified"])
    Ver -->|no| PH["🔥 PHOENIX: restore from the backup first"]
    PH --> Ver
```

---

## 👥 The crew: 17 agents and one ghost

The 17 named agents, plus STANDBY, are defined in [`src/personas.ts`](src/personas.ts) and documented in [`AGENTS.md`](AGENTS.md). The "Runs as" column is the real mapping: which runtime sub-agent (from `ROSTER` in `src/mission.ts`) or deterministic tool does the work. Where an agent exists only as a document, that is marked.

| # | Agent | Job | Runs as | Known bias → countermeasure |
|---|---|---|---|---|
| 1 | 🛰️ **GIDEON** | Chief Orchestrator | Mission node on `claude-sonnet-5-5` | Doing the work itself → one line `→ agent/model: why` before each call |
| 2 | 📋 **SAFO** | Task Registrar and Workflow Steward | Deterministic task records; summaries via the free light model | Complete record ≠ correct work → "completed" needs SENTINEL evidence |
| 3 | 🔀 **DISPATCH** | Agent and model router | Deterministic rules in `router.ts` and `classify.ts`; free light model when rules miss (documented) | Over-routing to big models → rules first |
| 4 | 🏛️ **ATLAS** | Systems Architect | `architect` (Sonnet), advice only | Over-engineering → must name the simplest alternative |
| 5 | 🔨 **FORGE** | Implementer | `coder` (Sonnet); mechanical edits to `quick-edit` (Haiku) | Scope creep → edits only files in the brief |
| 6 | 🛡️ **SENTINEL** | QA Engineer | `tester` (Haiku) runs gates; `reviewer` (Sonnet) reviews the diff | Green from partial runs → quotes the command and exit code |
| 7 | 🗡️ **CRITIC** | Independent reviewer | Free strong model, or Opus when the author was not Claude (documented) | Agreeing with the author → different model family |
| 8 | 🔐 **AEGIS** | Security and privacy | `security` (Sonnet, read-only); `architect` for risky changes | Alarm fatigue → ranks findings, real ones only |
| 9 | 🔍 **SHERLOCK** | Debugger | `debugger` (Sonnet, no edits) | Fixing the first suspect → reproduce first |
| 10 | 📜 **SCRIBE** | Documentation and knowledge | `docs` (Haiku) and `quick-edit` for vault notes | Documenting intent as fact → marks things UNVERIFIED |
| 11 | 🔥 **PHOENIX** | Recovery | GIDEON or `coder`; restores from the daily board copies | Destructive "fixes" → restore from backup first |
| 12 | ✂️ **TRANSCRIBER** | Requirements and task decomposer | `quick-edit` in transcriber mode (Haiku), escalates to `coder` for sensitive code | Guessing at ambiguity → lists open questions |
| 13 | 🔌 **INTEGRATOR** | Systems integration | Agent file only (Sonnet); not in `ROSTER`. **PROPOSED** | Adding infrastructure → shows the gap before building |
| 14 | 📦 **RELEASE** | Release and deployment | Deterministic commands (build, secret scan, install steps); Haiku to run them | Shipping on a green build alone → verifies the installed result |
| 15 | 🧬 **EVOLVE** | Continuous improvement | Learning pass in `src/learning.ts`; agent file on Sonnet. Proposals only. **PROPOSED** as a full agent | Change for its own sake → cites measured evidence |
| 16 | 🔮 **ORACLE** | Research and evidence | `Explore` (Haiku) for code, `researcher` (Sonnet, read-only web) for sources | Confident guessing → every claim gets a `file:line` or a source |
| 17 | ⚡ **VECTOR** | Performance | `tester` (Haiku) measures, `coder` (Sonnet) fixes | Premature optimisation → measures before and after |
| 18 | 👻 **STANDBY** | Unassigned | Any agent name that matches no persona lands here | Spooky, but tidy. |

**Not on the roster:** **BugHunter** (`bughunter`) is a read-only vulnerability-class reference sub-agent that AEGIS, SHERLOCK and SENTINEL can consult through GIDEON (SENTINEL uses it for security test cases). It is not a roster member and is not in `ROSTER`. Its agent file lives in your `~/.claude/agents/` folder, outside this repo. The integration is by reference, with a third-party notice ([`docs/integrations/claude-bughunter-assessment.md`](docs/integrations/claude-bughunter-assessment.md), [`docs/third-party/NOTICE-claude-bughunter.md`](docs/third-party/NOTICE-claude-bughunter.md)).

The full rulebook (report format, boundaries, invocation mechanisms, third-party rules) lives in [`AGENTS.md`](AGENTS.md). Ground rules for everyone: reports go to GIDEON, nobody marks their own work verified, and **only you approve new skills**.

---

## 🐝 The Hive and the Command Matrix

Two ways to watch the crew, depending on whether you're feeling *operational* or *nostalgic*.

- **🍯 Hive** ([`src/hive.ts`](src/hive.ts)): a honeycomb of agents per project plus an auto-generated node flow in the Langflow style. It's built from what the Agile board knows, so it shows the real state and nothing invented.
- **🕹️ Command Matrix** ([`src/matrix.ts`](src/matrix.ts), [`src/rooms.ts`](src/rooms.ts)): seventeen **pixel-art rooms** in a honeycomb, GIDEON in the centre, one room per persona. Each agent acts out its real state: walks to the desk and types while working, uses its own prop (FORGE has a forge, ORACLE has an orb), steps forward with a **"!"** when it needs you, and slumps on failure.
- **🎨 8-bit sprites** ([`src/sprites.ts`](src/sprites.ts)): a 16×16 bust per persona drawn as merged `<rect>` runs, animated in CSS. No sprite sheets. Per-agent images also live in [`src/assets/crew/`](src/assets/crew).
- **🔊 Chirps** ([`src/chirp.ts`](src/chirp.ts)): Gideon's own little companion sounds, synthesised live with Web Audio. No sound files.

---

## 📋 The Agile board

A live board of every piece of work GIDEON and its threads are doing ([`src/agile.ts`](src/agile.ts)). It is a pure derivation: it reads app state and the shared ledger, and only the backlog is new state.

- 📥 Reads the shared work ledger (`~/.paddock/gideon-work.json`), so Claude threads outside the app show up too. The board refreshes on the command center's timer.
- 🧹 Rows with no update for **2 days** leave the board (they stay in the file). Work marked stale after 6 hours is flagged.
- 🏷️ Cards use the lifecycle states from [`src/taskstate.ts`](src/taskstate.ts) (received, triaged, planning, delegating, building, reviewing, needs-you, blocked, completed...) and drag between columns (backlog, progress, needs, review, done).
- 🗂️ The Tasks, Models, Knowledge and Activity pages sit next to it.

---

## 📊 Usage page and budget limits

Because "how much did that cost?" should have an answer that isn't a shrug.

- **📈 Usage page** ([`src/usage.ts`](src/usage.ts)): tokens by day, agent and model, from Claude Code's own transcripts (scanned by the Rust core, `usage_scan` in [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)) plus Gideon's `llm-usage.jsonl`. It shows the live 5-hour window, plan limits, and per-model cost estimates from a price table in [`src/models.ts`](src/models.ts). Ollama calls are logged too. Antigravity reports no token counts, so its cost is shown as unknown rather than a made-up number.
- **💊 Usage pill** in the top bar, so the number is always in the corner of your eye.
- **💰 Daily token budget** ([`src/budget.ts`](src/budget.ts)): set a daily Claude token limit in Settings (`dailyTokens`). At **80 %** Gideon warns. At **100 %** it refuses new tasks. Free models (`nv:` and `local:`) don't count against it. `0` means no limit, for the brave.
- **🧾 Model-call notices**: every routed call is announced with the model id the API actually returned.

---

## 🧠 Model routing: the cheapest brain that fits

[`src/router.ts`](src/router.ts) sends **light / general / strong / brain** work to whatever model Settings names for that tier. The orchestrator stays on Claude (Sonnet 5.5 by default, Opus 5.5 per mission); everything else is fair game.

| Provider | Spec | What it's for | Leaves your machine? |
|---|---|---|---|
| 🟠 **Claude** | `claude-opus-5-5`, Sonnet, Haiku | Real work with files and tools | Yes, under your Claude login |
| 🟢 **NVIDIA Build** | `nv:<model id>` | Free text-only helpers: summaries, classification, second opinions | Yes, the key is read by the Rust core only |
| ⚫ **Ollama** | `local:qwen3.5:0.8b` | Free local fallback, voice chat | **No** |
| 🔵 **Antigravity** | `agy:<model>` | Extra cloud tier (`agy:gemini-…` entries in [`src/models.ts`](src/models.ts)), sandboxed plan mode in an empty folder | Yes, and Gideon tells you so |

Default tier models (from `DEFAULT_SETTINGS` in [`src/types.ts`](src/types.ts)): light = `nv:nvidia/nemotron-3.5-bolt-e4b`, general = `nv:minimaxai/minimax-m3.1-flash`, strong = `nv:nvidia/nemotron-3.5-lightning-30b-a3b`, brain = `nv:minimaxai/minimax-m3.1-flash`, fallback = `local:qwen3.5:0.8b`. All of them are editable in Settings.

Things worth knowing:

- 🧩 **Hybrid mode** (on by default, `haikuOnNvidia`): read-only Haiku sub-agents go to the free NVIDIA light model through a local proxy. File-editing Haiku agents, Sonnet and Opus pass straight through to Claude. The proxy is [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs).
- 🆓 **Free mode**: when Claude is capped or down (or you turn on "Free models only"), every `claude` Gideon starts runs through the local proxy: Qwen first, then the NVIDIA model for its tier. When Claude comes back, so does the orchestrator's own model. Design notes are in [`docs/free-mode.md`](docs/free-mode.md).
- 🧠 **Second brain**: a free model GIDEON can ask for a second opinion (`gideon llm brain`). It only advises. It does not get the car keys.
- 🚫 **No paid fallback.** A failed free or Antigravity call falls back at most once to a free model. Configuration errors (auth, bad model id) are shown, not silently rerouted. "Free models only" never reaches a paid cloud CLI.
- 🔒 **Secrets**: NVIDIA models never see secrets or private diffs unless you allow it. Free-tier terms for NVIDIA are not verified in this repo (see [`AGENTS.md`](AGENTS.md)).
- 🧮 Measured, not vibed: [`docs/gideon-directive-assessment.md`](docs/gideon-directive-assessment.md) records which models passed text, JSON and tool-call checks and which timed out.

From any console: `gideon llm light|general|strong|brain "<prompt>"`.

---

## 🎙️ Voice: talk to it, it talks back

Code: [`src/voice.ts`](src/voice.ts), [`src/voicestate.ts`](src/voicestate.ts), [`src/voicechat.ts`](src/voicechat.ts).

- **🎤 Push-to-talk** to the board: hold Space on the board, or use the mic button. **Ctrl+Shift+D** dictates into the focused console. It types; the Enter key stays yours.
- **🗣️ Whisper** (default model `Xenova/whisper-base`) transcribes on your computer through ONNX/WASM. Replies in English are spoken by **Kokoro** (`Kokoro-82M`), also on your computer. Both models download from Hugging Face once and are then cached.
- **✋ Barge-in**: start talking and Gideon stops talking. Esc also stops speech.
- **🧸 Local voice brain**: small Qwen models only *chat*. Anything that smells like a board command goes to the real planner, because a 0.8B model saying "I'll run those tests" without running them is not a feature ([`src/voicechat.ts`](src/voicechat.ts) has the receipts).

---

## 🌊 Langflow per project

Gideon runs one local **Langflow** server on port **7861** (not 7860, because Langflow Desktop takes over 7860 when it starts) and keeps one Langflow project per Gideon project, holding a live **"Gideon · \<project\>"** map of the flow ([`src/langflow.ts`](src/langflow.ts)). Gideon checks free memory before starting it (`NEEDS_GB = 3.5` in the source) and the Langflow setup needs a lot of commit memory, so stop it before big builds.

---

## 📚 Knowledge: Obsidian, memory, Graphify and a neural net you can poke

- **📓 Obsidian vault**: decisions, run notes, task notes, handoffs, patterns and brain dumps under `Gideon/` in your vault (`vaultPath` in Settings, defaulting to your Obsidian vault folder). Plain Markdown files, no plugin. [`scripts/check.mjs`](scripts/check.mjs) with `npm run check -- vault` catches broken wikilinks, orphan notes and memory and task-note problems.
- **🧠 Second-brain memory** (`gideon memory`, [`src/memorycli.ts`](src/memorycli.ts), [`src/memory.ts`](src/memory.ts)): agents can only *propose* memories, with provenance. Only you approve, retract or resolve conflicts, through the Memory section of the Knowledge page. Built in phases:
  - **Phase 0**: vault run logs and per-project patterns (`src/patterns.ts`, `src/outlog.ts`).
  - **Phase 1**: durable memory with provenance (`src/memory.ts`, `src/memoryio.ts`).
  - **Phase 2**: recall and a memory context pack, with the Memory tab (`src/recall.ts`, `src/memorytab.ts`).
  - **Phase 3**: task records and resume from handoff (`src/taskrecord.ts`, `src/taskio.ts`).
  - **Phase 4**: independent verification of acceptance criteria (`src/evidence.ts`).
  - **Phase 5**: controlled learning from repeated corrections (`src/learning.ts`, `src/learningio.ts`).
  - **Phase 6**: read-only vault checks, a hash chain over memory events and memory and task lint (`scripts/check.mjs`).
  - Design and sources: [`docs/research/gideon-memory-architecture.md`](docs/research/gideon-memory-architecture.md), [`docs/research/second-brain-decisions.md`](docs/research/second-brain-decisions.md).
- **🕸️ Graphify** ([`src/graphify.ts`](src/graphify.ts)): graphify's own views of the repo (graph, 3D map, tree), its report, questions and updates, right on the board.
- **🧠 Neural knowledge map** ([`src/neural.ts`](src/neural.ts), [`src/neuralview.ts`](src/neuralview.ts)): your project's notes and code drawn as a neural network. Layers are columns, references are glowing synapses, and pulses run left to right like a forward pass. Hover a neuron to light its fan, click to open the file.
- **🗺️ Floorplan** ([`src/floorplan.ts`](src/floorplan.ts)): if a project has a plain-English app map at `floorplan/index.html`, Gideon shows it in a sandboxed node. Its scripts run only inside that frame.
- **🗒️ Project Vault and Memory tabs** on the project page (see [The board](#%EF%B8%8F-the-board-itself)).

---

## 🔁 Review pipeline and merge gate

The Workflows page runs the review pipeline in [`src/pipeline.ts`](src/pipeline.ts): spec writer, builder, four parallel reviews, an approver, at most two rounds, then merge or a human. The diagram is in [schematic 5](#5️⃣-the-review-pipeline-loop).

- **Merge gate** ([`src/approval.ts`](src/approval.ts)): refuses an approver with confidence below 0.7, any failing review, or a non-zero build or test exit code.
- **Automatic merge is off for new pipelines.** The pipeline's data defaults to `autoMerge: false` (`src/pipeline.ts`), so an approved run waits for your click. Pipelines saved before this change keep their old value, which was on by default: untick the box if you want a click on every merge. With it on, a model's approval can merge without you, which [`SECURITY.md`](SECURITY.md) lists as a known gap. Merges from the Git and Code tabs are your own clicks.

---

## ✨ Orca-inspired UI

Several interaction patterns were adapted from Orca (MIT, credited in [`src/attention.ts`](src/attention.ts)). Findings and the decision record are in [`docs/integrations/orca-ux-findings.md`](docs/integrations/orca-ux-findings.md). Shipped in 0.9.57 per that note; the floating quick terminal (item 8) is deferred.

- **🔔 Needs-you first**: the console switcher orders consoles as needs-you, then unread news, then working, then idle ([`src/attention.ts`](src/attention.ts)). Quick Open (**Ctrl+Shift+P**) searches consoles, commands and files, with status ([`src/quickopen.ts`](src/quickopen.ts)).
- **👥 Crew strip**: an orchestrator's workers are grouped by state ([`src/attention.ts`](src/attention.ts), `crewGroup`).
- **🔕 Per-project mute**: a muted project is still listed and logged, but it doesn't ring, count, speak or send a desktop alert ([`src/main.ts`](src/main.ts), `isMuted`).
- **🔁 Chat ↔ terminal handoff**: one Claude session can be used as chat or as a terminal, and handed to another console ([`src/main.ts`](src/main.ts), the "Hand off to another console" button).
- **🧭 One sidebar, one top bar** on every screen (the `newLayout` setting, on by default; switch it off in Settings for the old layout) ([`src/main.ts`](src/main.ts)).
- **🎨 Look rules** live in [`DESIGN.md`](DESIGN.md). ATLAS reads it, and FORGE reads it on UI work, before any visual change.

---

## 🔐 Safety floor

The boring section that keeps the fun sections from becoming incident reports.

- 🔑 `NVIDIA_API_KEY` comes from the environment only and is read by the Rust core (`nvidia_key` and `nvidia_post` in [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)). Never logged, never in a prompt, never written to files by Gideon.
- 🧱 A Content Security Policy, scoped Rust file commands ([`src-tauri/src/scope.rs`](src-tauri/src/scope.rs)) and input guards for anything that reaches a shell ([`src/guard.ts`](src/guard.ts)). The CSP is in [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json).
- 🙋 Auto-approval is **off** by default (`autoApprove: false`). When you turn it on, the CLI's own auto-approve flag is added to the command (`autoFlag` in [`src/main.ts`](src/main.ts)). A console waiting on a permission prompt is flagged as needs-you on the board ([`src/agile.ts`](src/agile.ts)); the prompt is yours to answer.
- 🧾 Merges and pushes need your click, with the one automatic-merge default described above. No deploys or new paid services without your word.
- 🧪 Third-party tools get pinned versions and a read-only evaluation first. Downloaded `CLAUDE.md` and `AGENTS.md` files are data, not instructions.
- 🧰 **Engineering capabilities** (Settings): the command guard and the gates. Agent briefs are off by default, because the 2026-12-12 benchmark used more tokens and found no gain ([`src/engineering.ts`](src/engineering.ts)).
- 🔎 **Review policy** ([`.claude/approvals.yml`](.claude/approvals.yml)) is in observe mode: it reports and blocks nothing until Claude Code Review and Approvals are enabled for the repo. The `verify` and `steward` skills live in [`.claude/skills/`](.claude/skills).

- 🧩 **MCP servers by reference** ([`.mcp.json`](.mcp.json)): `bla` (`bla-agents@3.7.0`, hardens built artifacts) and `context-mode` (`context-mode@2.2.22`, keeps large tool output out of the context window; Elastic License 2.0, source-available). Only the MCP servers are registered. Context-mode's hooks and skills are withheld because they steer the model; neither server is a crew member. Assessment: [`docs/integrations/context-mode-assessment.md`](docs/integrations/context-mode-assessment.md); notice: [`docs/third-party/NOTICE-context-mode.md`](docs/third-party/NOTICE-context-mode.md).
- 🛡️ **Repo skills for AEGIS** in [`.claude/skills/`](.claude/skills): `security-audit` (vendored Cloudflare skill, see [`docs/integrations/security-audit-skill-assessment.md`](docs/integrations/security-audit-skill-assessment.md)), plus `verify`, `steward` and `icm-architect`.
- 📐 **Setup over prompts** (from "Rethinking Claude Code best practices", [`docs/integrations/claude-dev-rethinking-best-practices.md`](docs/integrations/claude-dev-rethinking-best-practices.md)): a rule that must hold is a deny rule, hook or check, not a sentence. A deny list (force push, `--hard`, `gh pr merge`, `npm publish` and others) and an opt-in Stop hook that runs `scripts/gate.mjs --fast` are **staged** in [`docs/proposed-claude-files/`](docs/proposed-claude-files). They are not live: the maintainer copies them into `.claude/` after reading. `CLAUDE.md` was trimmed to what the code cannot show. Earlier blog practices: [`docs/integrations/claude-dev-blog-practices.md`](docs/integrations/claude-dev-blog-practices.md).

**Known open gaps** are listed in [`SECURITY.md`](SECURITY.md), with IDs and dates. Among them: all consoles share one local API token, the planner key is stored in board settings, the NVIDIA key is in the Windows user environment, and the pipeline's automatic merge described above. Read that file before trusting Gideon with anything sensitive.

---

## 🔧 The `gideon` command line

On start, the app writes `gideon` and `paddock` launcher scripts (`.cmd`, `.ps1` and shell) into `bin/` under its app data folder, with an `api.json` holding the local API URL (`write_cli` in [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)). The scripts call the running app over its token-protected local API. Gideon must be running.

Verbs handled by the app ([`src/main.ts`](src/main.ts)): `help`, `list`, `status`, `read`, `send`, `notify`, `spawn`, `split`, `focus`, `browse`, `worker`, `workers`, `check`, `reply`, `done`, `ask`, `stop`, `llm`, `memory`, `mission`, `orchestrator`, `pipeline`, `usage`, `vault`, `graphify`, `floorplan`, `doc`, `diagram`, `note`, `kanban`, `checklist`, `calendar`, `web`, `image`, `text`, `file`, `git`, `code`, `agents`, `peers`, `subagent`, `workspace`.

---

## 🧬 Under the hood

| Layer | Tech |
|---|---|
| 🦀 Core | **Tauri 2**, Rust, `portable-pty` / ConPTY for real terminals. Commands live in [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs) (terminals, state load and save) and [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs) (usage scan, files, commands, hooks, NVIDIA calls, Claude sessions) |
| 🔀 Free and hybrid proxy | [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs): translates Anthropic API calls to Ollama or NVIDIA chat calls for free mode and hybrid Haiku |
| 🖼️ UI | **Vanilla TypeScript + Vite**, xterm.js (WebGL addon), no React, no regrets |
| 🎙️ Voice | Whisper via `@huggingface/transformers`, Kokoro via `kokoro-js` |
| 🎨 Look | The LED Wall Tool look (samandrsn/ledwalltool, MIT): macOS-style neutral greys, a blue accent (`--accent` in [`src/styles.css`](src/styles.css)), compact controls, system font, light and dark themes |
| 🧪 Tests | `node --test` with type stripping over 55 test files in [`tests/`](tests). Most logic is pure modules, so tests need no DOM |
| 🤖 CI | [`.github/workflows/rust.yml`](.github/workflows/rust.yml) on `windows-latest`: `npx tsc --noEmit`, `npm test`, `npx vite build`, `cargo test --lib`. The workflow is manual-only (no paid Actions minutes); the local gate is `npm run gate` ([`scripts/gate.mjs`](scripts/gate.mjs)) |

Key files: [`src/mission.ts`](src/mission.ts) (roster and contract), [`src/router.ts`](src/router.ts) (model router), [`src/types.ts`](src/types.ts) (default settings), [`src/personas.ts`](src/personas.ts) (the crew), [`src/command.ts`](src/command.ts) (pages and project tabs).

---

## 🗂️ Repo map

| Path | What's there |
|---|---|
| [`src/`](src) | The TypeScript front end: about 75 modules, one concern each. Board and pages (`main.ts`, `command.ts`), orchestration (`mission.ts`, `pipeline.ts`, `approval.ts`, `evidence.ts`), routing and cost (`router.ts`, `budget.ts`, `usage.ts`, `models.ts`), memory (`memory*.ts` and `learning.ts` front end; the logic is in the `gideon-core` Rust crate), work and tasks (`agile.ts`, `taskstate.ts`, `taskrecord.ts`), voice (`voice*.ts`), views (`hive.ts`, `matrix.ts`, `neural*.ts`), integrations (`langflow.ts`, `graphify.ts`, `github.ts`, `claudeapp.ts`) |
| [`src/assets/`](src/assets) | Crew images and other bundled assets |
| [`src-tauri/`](src-tauri) | Rust core and Tauri 2 config: `src/lib.rs`, `src/extras.rs`, `src/freeproxy.rs`, `src/scope.rs`, `tauri.conf.json`, `capabilities/`, `icons/` |
| [`tests/`](tests) | Node unit tests (`*.test.ts`) and fixtures, including a recall vault fixture |
| [`scripts/`](scripts) | `check.mjs` (repo and vault checks), `backup.mjs` (full-history bundle), `perf.mjs` and `perflib.mjs` (LLM latency report) |
| [`docs/`](docs) | Design notes, decisions, release notes, research, integration assessments and third-party notices |
| [`.github/workflows/`](.github/workflows) | `rust.yml` (Windows CI); `datadog-synthetics.yml`; `macos-dmg.yml` (experimental, manual: bundles an unsigned, not-notarized macOS .dmg; Gideon stays a Windows app) |
| `index.html`, `vite.config.ts`, `tsconfig.json`, `package.json` | Front-end entry, build and type configuration, scripts |
| [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md) | Agent registry and project instructions for Claude Code |
| [`HANDOFF.md`](HANDOFF.md) | The latest session handoff and open items |
| [`SECURITY.md`](SECURITY.md), [`TESTING.md`](TESTING.md) | Trust boundaries, permission tiers and known gaps; what is tested and what is not |

Per project, Gideon writes to that project's own `.paddock/` folder (`patterns.md`, `gideon-outcomes.jsonl`). That folder belongs to the project, not to this repo.

---

## 🧪 Install, build and test

```bash
npm install
npm run tauri dev
```

| Command | What it does |
|---|---|
| `npx tsc --noEmit` | Type-check |
| `npm test` | Unit tests (Node's built-in runner, no extra deps) |
| `npm run check` | Repo checks (required files, secret scan) and vault checks. `npm run check -- repo` or `-- vault` runs one half |
| `npm run perf` | LLM latency report from `llm-usage.jsonl` |
| `npm run backup` | Full-history git bundle of this repo, outside AppData (see `scripts/backup.mjs`) |
| `npx tauri build` | Windows NSIS installer, under `src-tauri/target/release/bundle/` |

Run `npm run gate` before shipping (type-check, tests, Vite build, `gideon-core` Rust tests). See [`TESTING.md`](TESTING.md) for what the tests cover and what they do not.

> 🪟 **Windows install safety.** Sessions started from Claude Desktop run inside its MSIX package, so writes under AppData are redirected. Back up the real `%APPDATA%\com.paddock.app` to `~/.paddock` first, then install with a one-shot scheduled task that runs outside the package. Check that `boards.json` still has its boards. The exact steps are in [`CLAUDE.md`](CLAUDE.md). Keep about 3 GB of free commit memory for a build, and stop Langflow first.

---

## 🗺️ Roadmap and honest status

- ✅ **Shipped (0.9.62 in `package.json`)**: the board and project tabs (including Git, Code, Vault, Memory and the file editor), the orchestrator and crew, Hive and Command Matrix, Agile board, Tasks, Models, Usage page, daily budget, model routing (Claude, NVIDIA, Ollama Qwen, Antigravity), free mode and hybrid proxy, review pipeline with merge gate, voice, Langflow per project, Graphify, second-brain memory phases 0 to 6, Floorplan, Orca-inspired UI, a Needs-you inbox, a Home control center, a loop guard, provider cooldown, a tamper-evident run log, a per-task token cap, durable memory running in the Rust core (`gideon-core`; memory, task records, the outcome log and the usage page calculations, 0.9.59 to 0.9.62), the `gideon` CLI, the grey and blue UI restyle (window-style node cards, GIDEON dock on every screen, Processes manager, grouped Settings rows), a completion gate and task checkpoints with "Continue from handoff" (GAIL phases 0 and 1), an optional pipeline gate command that Gideon runs itself, and a board audit against live GitHub PR state.
- 🟡 **PROPOSED**: INTEGRATOR and EVOLVE as full named agents (agent files exist; not in the runtime `ROSTER`). The learning pass is implemented; the EVOLVE persona is not wired as a sub-agent.
- 🟡 **PARTIALLY**: DISPATCH's deterministic router and warnings exist; an LLM classifier is not wired in.
- 🟡 **PROPOSED**: the rest of the GAIL upgrade (parent-child tasks, file ownership claims, idempotency keys, per-agent success analytics) in [`docs/architecture/gail-proposal.md`](docs/architecture/gail-proposal.md); the staged deny rules and Stop hook above; a macOS build (the dmg workflow is an experiment).
- 🟡 **Open items**: the security gaps in [`SECURITY.md`](SECURITY.md), and the Orca item 8 (floating quick terminal), deferred.
- 🔭 3D humanoid interface: on the wishlist, not in the code. When it shows up, it'll be in this README with a screenshot, not before.

More: [`HANDOFF.md`](HANDOFF.md) · [`TESTING.md`](TESTING.md) · [`SECURITY.md`](SECURITY.md) · [`AGENTS.md`](AGENTS.md) · [`docs/master-orchestration-v2.md`](docs/master-orchestration-v2.md) · [`docs/free-mode.md`](docs/free-mode.md) · [`docs/gideon-fit.md`](docs/gideon-fit.md) · [`docs/perf-baseline.md`](docs/perf-baseline.md) · [`docs/recovery-drills.md`](docs/recovery-drills.md) · [`docs/releases/0.9.42.md`](docs/releases/0.9.42.md).

---

<div align="center">

**Built by [the maintainer](https://github.com/owner)** with a lot of Claude and a suspicious number of agents.

<sub>🛰️ GIDEON never claims it ran a test it didn't run. We're working on getting the humans to do the same.</sub>

</div>
