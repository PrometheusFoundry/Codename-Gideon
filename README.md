<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="128" alt="Gideon app icon"/>

# 🛰️ Codename: Gideon

### *A desktop command center where seventeen AI agents argue, build, test and report back to one very calm orchestrator.*

**One task in. A planned, delegated, verified, budget-checked result out. Your code never leaves your machine unless you say so.**

[![Version](https://img.shields.io/badge/version-0.9.48-2bbcb3?style=for-the-badge)](package.json)
[![Platform](https://img.shields.io/badge/Windows-11-0078D6?style=for-the-badge&logo=windows&logoColor=white)](#-install-and-build)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-core-000000?style=for-the-badge&logo=rust&logoColor=white)](src-tauri)
[![TypeScript](https://img.shields.io/badge/TypeScript-vanilla-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](src)
[![React](https://img.shields.io/badge/React-0%25-lightgrey?style=for-the-badge&logo=react&logoColor=white)](#-under-the-hood)

[![Claude](https://img.shields.io/badge/Claude-Opus%20·%20Sonnet%20·%20Haiku-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![NVIDIA](https://img.shields.io/badge/NVIDIA%20Build-free%20tier-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Ollama](https://img.shields.io/badge/Ollama-Qwen%20local-000000?style=for-the-badge&logo=ollama&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Antigravity](https://img.shields.io/badge/Antigravity-CLI-4285F4?style=for-the-badge&logo=google&logoColor=white)](#-model-routing-the-cheapest-brain-that-fits)
[![Obsidian](https://img.shields.io/badge/Obsidian-vault-7C3AED?style=for-the-badge&logo=obsidian&logoColor=white)](#-knowledge-obsidian-graphify-and-a-neural-net-you-can-poke)
[![Langflow](https://img.shields.io/badge/Langflow-per%20project-FF4F8B?style=for-the-badge)](#-langflow-per-project)

**Jump to:** [🧭 At a glance](#-at-a-glance) · [🎬 How a task flows](#-how-a-task-flows) · [🗺️ Schematics](#%EF%B8%8F-how-it-works-the-schematics) · [👥 The crew](#-the-crew-17-agents-and-one-ghost) · [🐝 Hive](#-the-hive-and-the-command-matrix) · [📋 Agile](#-the-agile-board) · [📊 Usage](#-usage-page-and-budget-limits) · [🧠 Routing](#-model-routing-the-cheapest-brain-that-fits) · [🎙️ Voice](#%EF%B8%8F-voice-talk-to-it-it-talks-back) · [🔧 Build](#-install-and-build)

</div>

---

## 🧭 At a glance

| | |
|---|---|
| 🎯 **What it is** | A Windows desktop canvas of **real terminals and AI agents per project**, with an always-on orchestrator named **GIDEON** that plans your task, hands each piece to the right specialist on the cheapest model that can do it, and checks the work before it calls anything done. |
| 🧑‍🚀 **Who's in the room** | 17 named specialists (architect, implementer, QA, security, debugger, critic, router...) plus GIDEON in the middle. Each has a job, a model, a personality and an 8-bit portrait. |
| 🧠 **Which brains** | Claude Opus, Sonnet and Haiku for the real work. Free NVIDIA Build models, local Qwen on Ollama and the Antigravity CLI for text-only side jobs. A router picks per tier and **never** falls back to something paid behind your back. |
| 💸 **Cost control** | A daily Claude token budget (warns at 80 %, refuses new tasks at 100 %), a Usage page with plan limits and per-model cost, and a hybrid mode that quietly sends read-only Haiku sub-agents to a free model. |
| 🔒 **Where your stuff lives** | Every console is a real PTY running a CLI you already have, under your own logins. No API keys baked in. Speech is transcribed and spoken on your own machine. |
| 📚 **Memory** | An Obsidian vault for decisions and handoffs, Graphify for a knowledge graph of the repo, and a "neural" map of your notes and code that pulses like a forward pass. |
| 🐣 **Lineage** | Gideon grew out of **Paddock**. The app id is still `com.paddock.app` and the `paddock` command still works as an alias for `gideon`. Old habits, same horse. |

> **Honest note, up front:** the crew names are *documentation and UI*, not magic. Under the hood they map onto a real roster of Claude Code sub-agents in [`src/mission.ts`](src/mission.ts). If a feature below says PROPOSED, it means exactly that.

---

## 🎬 How a task flows

You type a task. GIDEON does not start typing code. GIDEON starts *delegating*, which is what a good manager does and what a bad manager calls "being busy".

```mermaid
flowchart LR
    U([🧑 You]) -->|task| G{{🛰️ GIDEON<br/>Opus}}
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
2. **🏗️ Run.** Each worker gets its own **git worktree and branch** and its own Claude Code console. Workers with dependencies start from their parents' branches, so nobody steps on anybody's toes.
3. **👀 Supervise.** GIDEON reads each worker's `@@DONE` / `@@BLOCKED` report, runs the verify command, sends failures back, and **escalates the model** (Haiku → Sonnet → Opus) before bothering you.
4. **✅ Review.** Per worker: diff, merge (only when *you* click), discard, or reassign to another model. "Merge all verified" merges in plan order. Click a line in a diff, leave a comment, send it back.
5. **⏱️ Stop on time.** Sessions have a hard 4-hour wall clock. Before the end, GIDEON writes a handoff so the next session picks up where this one stopped instead of starting over.

There's also an always-on **Mission** node per project: it boots with the project, takes tasks from its node (Ctrl+Enter) or its console, and rings you when it's done. And a **Compare** mode runs the same task for several contenders in their own worktrees so you can keep the best diff. Agent cage match, but productive.

---

## 🗺️ How it works: the schematics

Ten diagrams, from "what's in the box" down to "what happens when the reviewer says no for the second time". Every one of the 17 agents shows up, and so do all the loops. Diagrams are drawn from the code ([`src/mission.ts`](src/mission.ts), [`src/pipeline.ts`](src/pipeline.ts), [`src/router.ts`](src/router.ts), [`src/budget.ts`](src/budget.ts), [`src/sessionclock.ts`](src/sessionclock.ts), [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs)), not from wishful thinking.

### 1️⃣ What's in the box (system architecture)

```mermaid
flowchart TB
    subgraph UI["🖼️ Gideon window: vanilla TS + Vite"]
        Board["Board canvas<br/>consoles, notes, kanban, ink"]
        Pages["GIDEON pages<br/>Hive · Matrix · Agile · Tasks<br/>Models · Usage · Knowledge · Activity"]
        Mission["Mission node<br/>GIDEON on Opus"]
        Voice["Voice<br/>Whisper in · Kokoro out"]
        Router["Model router<br/>light · general · strong · brain"]
    end

    subgraph Core["🦀 Rust core: Tauri 2"]
        PTY["PTY manager<br/>portable-pty / ConPTY"]
        Hooks["Local hook + API server<br/>token protected"]
        Proxy["Free / hybrid proxy<br/>freeproxy.rs"]
        Scan["Usage scanner<br/>Claude transcripts"]
        Files["Scoped file commands"]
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
        Outcomes["gideon-outcomes.jsonl<br/>patterns.md"]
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
    You(["🧑 You<br/>the only one who merges,<br/>pushes or approves skills"])
    G{{"🛰️ GIDEON<br/>Chief Orchestrator · Opus 5.5"}}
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
    participant G as 🛰️ GIDEON (Opus)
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

The Team run's review pipeline: one builder, **four reviewers in parallel**, an approver, and at most two rounds before a human gets the final say.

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

The merge gate ([`src/approval.ts`](src/approval.ts)) refuses an approver whose confidence is below 0.7, any failing review, or a non-zero build/test exit code.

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
    P -->|"agy:"| AG["🔵 Antigravity<br/>sandboxed, empty folder"]
    P -->|"claude"| CP["🟠 claude -p on your plan"]

    NV2 & OL & AG -->|"transient / rate-limit error"| FB{"Fallback is free?"}
    FB -->|"yes, once"| Q
    FB -->|"no (paid)"| Err["❌ Refused: never a paid fallback"]
    NV2 & OL -->|"auth / bad-model error"| Cfg["❌ Surface it: config errors never fall back"]

    CL & CP & NV2 & OL & AG & NVL & Q --> Log[("llm-usage.jsonl<br/>→ Usage page + budget")]
    Log -.->|"tallied"| Budget
```

### 7️⃣ The 4-hour clock

Claude sessions have a hard wall-clock limit, so GIDEON plans for it instead of getting cut off mid-sentence.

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

Every agent, sub-agent type, pipeline stage and Claude thread maps onto one of these personas ([`src/personas.ts`](src/personas.ts)). Each one has a known bias written down next to the countermeasure, because pretending your agents have no flaws is how you get flaws.

| # | Agent | Job | Runs on | Known bias → countermeasure |
|---|---|---|---|---|
| 1 | 🛰️ **GIDEON** | Chief Orchestrator | Opus 5.5 | Doing the work itself → writes `→ agent/model: why` before every call |
| 2 | 📋 **SAFO** | Workflow Steward | Haiku | Complete record ≠ correct work → "done" needs SENTINEL evidence |
| 3 | 🔀 **DISPATCH** | Router | Haiku + rules | Over-routing to big models → deterministic tiers first |
| 4 | 🏛️ **ATLAS** | Systems Architect | Opus | Over-engineering → must name the simplest alternative |
| 5 | 🔨 **FORGE** | Implementer | Sonnet | Scope creep → edits only files in the brief |
| 6 | 🛡️ **SENTINEL** | QA Engineer | Haiku / Sonnet | Green from partial runs → quotes the command and exit code |
| 7 | 🗡️ **CRITIC** | Adversarial Reviewer | Opus / NVIDIA strong | Agreeing with the author → different model family |
| 8 | 🔐 **AEGIS** | Security & Privacy | Opus / Sonnet | Alarm fatigue → ranks by severity, real findings only |
| 9 | 🔍 **SHERLOCK** | Debugger | Sonnet | Fixing the first suspect → reproduce first |
| 10 | 📜 **SCRIBE** | Documentation | Haiku | Documenting intent as fact → marks things UNVERIFIED |
| 11 | 🔥 **PHOENIX** | Recovery | Sonnet | Destructive "fixes" → restore from backup first |
| 12 | ✂️ **TRANSCRIBER** | Task Decomposer | Haiku | Guessing at ambiguity → lists open questions |
| 13 | 🔌 **INTEGRATOR** | Systems Integration | Sonnet | Adding infrastructure → shows the gap before building |
| 14 | 📦 **RELEASE** | Release & Deployment | Haiku | Shipping on a green build alone → verifies the installed result |
| 15 | 🧬 **EVOLVE** | Continuous Improvement | Sonnet | Change for its own sake → cites measured evidence |
| 16 | 🔮 **ORACLE** | Research & Evidence | Haiku (Explore) | Confident guessing → every claim gets a `file:line` or a source |
| 17 | ⚡ **VECTOR** | Performance | Sonnet | Premature optimisation → measures before and after |
| 18 | 👻 **STANDBY** | Unassigned | — | Agents Gideon can't place yet land here. Spooky, but tidy. |

The full rulebook (report format, boundaries, invocation mechanisms, third-party rules) lives in [`AGENTS.md`](AGENTS.md). Ground rules for everyone: reports go to GIDEON, nobody marks their own work verified, and **only you approve new skills**.

---

## 🐝 The Hive and the Command Matrix

Two ways to watch the crew, depending on whether you're feeling *operational* or *nostalgic*.

- **🍯 Hive** ([`src/hive.ts`](src/hive.ts)): a honeycomb of agents per project plus an auto-generated node flow in the Langflow style. It's built purely from what the Agile board knows, so it shows exactly the real state and nothing invented.
- **🕹️ Command Matrix** ([`src/matrix.ts`](src/matrix.ts), [`src/rooms.ts`](src/rooms.ts)): seventeen **pixel-art rooms** in a honeycomb, GIDEON in the centre. Each agent acts out its real state: walks to the desk and types while working, uses its own prop (FORGE has a forge, ORACLE has an orb), steps forward with a **"!"** when it needs you, and slumps dramatically on failure. Relatable.
- **🎨 8-bit portraits** ([`src/sprites.ts`](src/sprites.ts)): a 16×16 bust per persona that bobs, blinks and "types" in pure CSS. No sprite sheets, just merged `<rect>` runs.
- **🔊 Chirps** ([`src/chirp.ts`](src/chirp.ts)): Gideon's own little companion sounds, synthesised live with Web Audio. No sound files, nothing borrowed. A "hi-hi!" is two happy hops up, the second one higher. You're welcome.

---

## 📋 The Agile board

A live board of every piece of work GIDEON and its threads are doing ([`src/agile.ts`](src/agile.ts)).

- 📥 Reads the shared work ledger (`~/.paddock/gideon-work.json`) and **re-reads it every 5 seconds**, so Claude threads outside the app show up too.
- 🧹 Rows with no update for **2 days** quietly leave the board instead of haunting it forever.
- 🏷️ Cards carry the v2.0 lifecycle states (received, triaged, planning, delegating, building, reviewing, needs-you, blocked, completed...) and drag to any column.
- 🗂️ Next to it: **Tasks**, **Models**, **Knowledge** and **Activity** pages, plus a small backlog that's the only new state the board owns.

---

## 📊 Usage page and budget limits

Because "how much did that cost?" should have an answer that isn't a shrug.

- **📈 Usage page** ([`src/usage.ts`](src/usage.ts)): tokens by day, agent and model, from Claude Code's own transcripts (scanned by the Rust core) plus Gideon's `llm-usage.jsonl`. Shows the live **5-hour window**, your plan's rate limits, and per-model cost estimates. Ollama calls are logged too. Antigravity reports no token counts, so its cost shows as *unknown* rather than a made-up number.
- **💊 Usage pill** in the top bar, so the number is always in the corner of your eye.
- **💰 Daily token budget** ([`src/budget.ts`](src/budget.ts)): set a daily Claude token limit in Settings. At **80 %** Gideon warns you. At **100 %** it refuses new tasks. Free models don't count against it. `0` means no limit, for the brave.
- **🧾 Model-call notices**: every routed call is announced, with the model id the API actually returned.

---

## 🧠 Model routing: the cheapest brain that fits

[`src/router.ts`](src/router.ts) sends **light / general / strong** work to whatever model Settings names for that tier. The orchestrator stays on Claude Opus; everything else is fair game.

| Provider | Spec | What it's for | Leaves your machine? |
|---|---|---|---|
| 🟠 **Claude** | `claude-opus-5-5`, Sonnet, Haiku | Real work with files and tools | Yes, under your Claude login |
| 🟢 **NVIDIA Build** | `nv:<model id>` | Free text-only helpers: summaries, classification, second opinions | Yes, key read by the Rust core only |
| ⚫ **Ollama** | `local:qwen3.5:0.8b` | Free local fallback, voice chat | **No** |
| 🔵 **Antigravity** | `agy:<model>` | Extra cloud tier, sandboxed plan mode in an empty folder | Yes, and Gideon tells you so |

Things worth knowing:

- 🧩 **Hybrid mode** (on by default, switchable): read-only Haiku sub-agents go to the free NVIDIA light model through a local proxy. File-editing Haiku agents, Sonnet and Opus pass straight through to Claude.
- 🆓 **Free mode**: when Claude is capped or down (or you flip "Free models only"), every `claude` Gideon starts runs through a local proxy: Qwen first, then the NVIDIA model for its tier. When Claude comes back, so does Opus.
- 🧠 **Second brain**: a free model GIDEON can ask for a second opinion. It only advises. It does not get the car keys.
- 🚫 **No paid fallback, ever.** "Free models only" can never reach a paid cloud CLI, and NVIDIA models never see your secrets or private diffs unless you allow it.
- 🧮 Measured, not vibed: the model matrix in [`docs/gideon-directive-assessment.md`](docs/gideon-directive-assessment.md) records which models passed text, JSON and tool-call checks and which timed out.

From any console: `gideon llm light|general|strong|brain "<prompt>"`.

---

## 🎙️ Voice: talk to it, it talks back

- **🎤 Push-to-talk** to the board (hold Space in the composer, or 🎙), and **Ctrl+Shift+D** to dictate into the focused console. It types; the Enter key stays yours.
- **🗣️ Whisper** transcribes on your computer. **Kokoro** (~90 MB, downloaded once) speaks replies with a small neural voice, also on your computer.
- **✋ Barge-in**: start talking and Gideon stops talking. Better manners than most meetings.
- **🧸 Local voice brain**: small Qwen models only *chat*. Anything that smells like a board command goes to the real planner, because a 0.8B model saying "I'll run those tests" without running them is not a feature ([`src/voicechat.ts`](src/voicechat.ts) has the receipts).

---

## 🌊 Langflow per project

Gideon runs one local **Langflow** server (on port **7861**, because Langflow Desktop kills whatever sits on 7860 when it starts) and keeps one Langflow project per Gideon project, holding a live **"Gideon · \<project\>"** map of the flow ([`src/langflow.ts`](src/langflow.ts)). Heads-up: it wants about 2.5 GB of commit memory, so stop it before big builds.

---

## 📚 Knowledge: Obsidian, Graphify and a neural net you can poke

- **📓 Obsidian vault**: decisions, run notes, task notes, handoffs and patterns under `Gideon/` in your vault. Plain Markdown files, no plugin, with `npm run check -- vault` catching broken links and orphans.
- **🕸️ Graphify** ([`src/graphify.ts`](src/graphify.ts)): graphify's own views of the repo (graph, 3D map, tree), its report, questions and updates, right on the board.
- **🧠 Neural knowledge map** ([`src/neuralview.ts`](src/neuralview.ts)): your project's notes and code drawn as a neural network. Layers are columns, references are glowing synapses, and pulses run left to right like a forward pass. Hover a neuron to light its fan, click to open the file.
- **🗺️ Floorplan**: if a project has a plain-English app map, Gideon shows it in a sandboxed board node and never runs its scripts.

---

## 🖥️ The board itself

The canvas everything lives on.

- **🧱 Real consoles**: Claude Code, Codex, Gemini CLI, OpenCode, Aider, Copilot CLI, Grok, Amp, Goose, Cline, Cursor CLI, Qwen Code, Kimi, a plain shell, SSH (with tmux), or any custom command. Up to 12 at once.
- **🚦 Status**: working / idle / needs you, from each CLI's own hooks. Your `~/.claude` is untouched.
- **💾 Resume**: boards autosave; Claude consoles resume the exact session. Scrollback is saved every 30 s.
- **📱 Remote Control**: Gideon's Claude consoles also show up at claude.ai/code and on your phone.
- **🗂️ Project page**: a **Code** tab (past Claude Code sessions plus a live chat with plan approval), a **Git** tab, a file editor and a Changes panel.
- **🧰 Studios**: Code, Markdown vault, Document (README, architecture, changelog → PDF or `.md`) and Diagram (Mermaid → PNG or `.excalidraw`).
- **✏️ Ink, notes, kanban, calendar, checklists, web previews** with an inspector, images you can mark up, and a **mission map** (press M) of every node.
- **⌨️ Command palette** (Ctrl+Shift+P) and a command bar (Ctrl+Shift+Space): `spawn 2 claude`, `tell team api: run the tests`, `resume all`, `tidy`...
- **🤖 The `gideon` command** in every console drives the board over a local, token-protected API: `list | status | read | send | notify | spawn | split | focus | browse | worker | check | reply | done | ask`.

---

## 🔐 Safety floor

The boring section that keeps the fun sections from becoming incident reports.

- 🔑 `NVIDIA_API_KEY` comes from the environment only and is read by the Rust core. Never logged, never in a prompt.
- 🧱 CSP, scoped Rust file commands and input guards for anything that reaches a shell ([`src/guard.ts`](src/guard.ts)).
- 🙋 Gideon never types into a Claude permission prompt. That one's yours.
- 🧾 Merges only when you click. No pushes, deploys or new paid services without your word.
- 🧪 Third-party tools get pinned versions and a read-only evaluation first. Downloaded `CLAUDE.md`/`AGENTS.md` files are data, not instructions.

Details and known gaps: [`SECURITY.md`](SECURITY.md).

---

## 🔧 Install and build

```bash
npm install
npm run tauri dev
```

| Command | What it does |
|---|---|
| `npx tsc --noEmit` | Type-check |
| `npm test` | Unit tests (Node's built-in runner, no extra deps) |
| `npm run check` | Repo and vault checks, including a secret scan |
| `npm run perf` | Performance report |
| `npm run backup` | Back up app data |
| `npx tauri build` | Windows installer in `src-tauri/target/release/bundle/nsis/` |

> 🪟 **Windows quirk:** sessions started from Claude Desktop run inside its MSIX package, so writes under AppData get redirected. Install with the scheduled-task steps in [`CLAUDE.md`](CLAUDE.md), and keep ~3 GB of free commit memory for a build. App data lives in `%APPDATA%\com.paddock.app`, backups in `~/.paddock`.

---

## 🧬 Under the hood

| Layer | Tech |
|---|---|
| 🦀 Core | **Tauri 2**, Rust, `portable-pty` / ConPTY for real terminals |
| 🖼️ UI | **Vanilla TypeScript + Vite**, xterm.js (WebGL), no React, no regrets |
| 🎙️ Voice | Whisper via `@huggingface/transformers`, Kokoro via `kokoro-js` |
| 🎨 Look | TKNL OS palette, Geist and JetBrains Mono, light and dark themes |
| 🧪 Tests | `node --test` with type stripping; most logic is pure modules so tests need no DOM |

Key files: [`src/mission.ts`](src/mission.ts) (roster and contract), [`src/router.ts`](src/router.ts) (model router), [`src/types.ts`](src/types.ts) (default settings), [`src/personas.ts`](src/personas.ts) (the crew).

---

## 🗺️ Roadmap and honest status

- ✅ Orchestrator, crew, hive, Matrix, Agile board, Usage page, budget, routing (Claude / NVIDIA / Qwen / Antigravity), voice, Langflow, Graphify: **shipped in 0.9.48**.
- 🟡 INTEGRATOR and EVOLVE: agent files exist, not yet in the runtime roster (**PROPOSED**).
- 🟡 DISPATCH: deterministic router and warnings exist; an LLM classifier is not wired yet.
- 🔭 3D humanoid interface: on the wishlist, not in the code. When it shows up, it'll be in this README with a screenshot, not before.

More: [`HANDOFF.md`](HANDOFF.md) · [`TESTING.md`](TESTING.md) · [`docs/master-orchestration-v2.md`](docs/master-orchestration-v2.md) · [`docs/free-mode.md`](docs/free-mode.md).

---

<div align="center">

**Built by [Mubeen](https://github.com/ahmedibnmubeen-ops)** with a lot of Claude and a suspicious number of agents.

<sub>🛰️ GIDEON never claims it ran a test it didn't run. We're working on getting the humans to do the same.</sub>

</div>
