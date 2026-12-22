<div align="center">

[![English](https://img.shields.io/badge/English-read%20in%20English-2bbcb3?style=for-the-badge)](README.md) [![Français](https://img.shields.io/badge/Fran%C3%A7ais-s%C3%A9lectionn%C3%A9-0055A4?style=for-the-badge)](README.fr.md)

<img src="src-tauri/icons/128x128@2x.png" width="128" alt="Icône de l'application Gideon"/>

# 🛰️ Nom de code : Gideon

### *Un centre de commande de bureau où dix-sept agents IA discutent, construisent, testent et rendent compte à un chef d'orchestre très calme.*

**Une tâche en entrée. Un résultat planifié, délégué, vérifié et contrôlé en budget en sortie. Votre code ne quitte votre machine que par les fournisseurs de modèles que vous choisissez.**

[![Version](https://img.shields.io/badge/version-0.9.62-0a84ff?style=for-the-badge)](package.json)
[![Platform](https://img.shields.io/badge/Windows-11-0078D6?style=for-the-badge&logo=windows&logoColor=white)](#-installation-compilation-et-tests)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app)
[![Rust](https://img.shields.io/badge/Rust-core-000000?style=for-the-badge&logo=rust&logoColor=white)](src-tauri)
[![TypeScript](https://img.shields.io/badge/TypeScript-vanilla-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](src)
[![React](https://img.shields.io/badge/React-0%25-lightgrey?style=for-the-badge&logo=react&logoColor=white)](#-sous-le-capot)

[![Claude](https://img.shields.io/badge/Claude-Opus%20·%20Sonnet%20·%20Haiku-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](#-routage-des-modèles-le-cerveau-le-moins-cher-qui-convient)
[![NVIDIA](https://img.shields.io/badge/NVIDIA%20Build-free%20tier-76B900?style=for-the-badge&logo=nvidia&logoColor=white)](#-routage-des-modèles-le-cerveau-le-moins-cher-qui-convient)
[![Ollama](https://img.shields.io/badge/Ollama-Qwen%20local-000000?style=for-the-badge&logo=ollama&logoColor=white)](#-routage-des-modèles-le-cerveau-le-moins-cher-qui-convient)
[![Antigravity](https://img.shields.io/badge/Antigravity-CLI-4285F4?style=for-the-badge&logo=google&logoColor=white)](#-routage-des-modèles-le-cerveau-le-moins-cher-qui-convient)
[![Obsidian](https://img.shields.io/badge/Obsidian-vault-7C3AED?style=for-the-badge&logo=obsidian&logoColor=white)](#-connaissances-obsidian-mémoire-graphify-et-un-réseau-neuronal-à-explorer)
[![Langflow](https://img.shields.io/badge/Langflow-per%20project-FF4F8B?style=for-the-badge)](#-langflow-par-projet)

**Aller à :** [🧭 En un coup d'œil](#-en-un-coup-dœil) · [🎬 Comment une tâche circule](#-comment-une-tâche-circule) · [🖥️ Le tableau](#%EF%B8%8F-le-tableau-lui-même) · [🗺️ Schémas](#%EF%B8%8F-fonctionnement-en-schémas) · [👥 L'équipage](#-léquipage-17-agents-et-un-fantôme) · [🐝 Ruche](#-la-ruche-et-la-matrice-de-commandement) · [📋 Agile](#-le-tableau-agile) · [📊 Usage](#-page-dusage-et-limites-budgétaires) · [🧠 Routage](#-routage-des-modèles-le-cerveau-le-moins-cher-qui-convient) · [🎙️ Voix](#%EF%B8%8F-voix-parlez-lui-il-vous-répond) · [🔐 Sécurité](#-le-socle-de-sécurité) · [🔧 Compilation](#-installation-compilation-et-tests)

</div>

---

## 🧭 En un coup d'œil

| | |
|---|---|
| 🎯 **Ce que c'est** | Un canevas de bureau Windows avec **de vrais terminaux et des agents IA par projet**, avec un orchestrateur toujours actif nommé **GIDEON** qui planifie votre tâche, confie chaque morceau au bon spécialiste sur le modèle le moins cher capable de le faire, et vérifie le travail avant de déclarer quoi que ce soit terminé. |
| 🧑‍🚀 **Qui est dans la salle** | 17 spécialistes nommés (architecte, implémenteur, QA, sécurité, débogueur, critique, routeur...) plus GIDEON au centre, et une persona **STANDBY** sans affectation pour les agents que personne n'a pu placer. Chacun a un rôle, un sprite et une pièce dans la Matrice de commandement. |
| 🧠 **Quels cerveaux** | Claude Opus, Sonnet et Haiku pour le vrai travail. NVIDIA Build gratuit, Qwen local sur Ollama et l'Antigravity CLI pour les petites tâches en texte seul. Le routeur choisit par niveau et ne revient **pas** à un modèle payant quand un modèle gratuit échoue. |
| 💸 **Maîtrise des coûts** | Un budget quotidien de tokens Claude (alerte à 80 %, refuse les nouvelles tâches à 100 %), une page Usage avec les limites du forfait et des estimations de coût par modèle, et un mode hybride (activé par défaut) qui envoie les sous-agents Haiku en lecture seule vers un modèle gratuit. |
| 🔒 **Où vivent vos données** | Chaque console est un vrai PTY qui exécute une CLI que vous avez déjà, avec vos propres connexions. Aucune clé API n'est livrée dans l'application. La reconnaissance vocale et la synthèse vocale tournent sur votre ordinateur par défaut. |
| 📚 **Mémoire** | Un coffre Obsidian pour les décisions, les passations et les notes de tâches ; une couche de mémoire « second cerveau » avec provenance (`gideon memory`) ; Graphify pour un graphe de connaissances du dépôt ; et une carte « neuronale » de vos notes et de votre code. |
| 🐣 **Lignée** | Gideon est né de **Paddock**. L'identifiant de l'application reste `com.paddock.app` et la commande `paddock` fonctionne toujours comme alias de `gideon`. Vieilles habitudes, même cheval. |

> **Note honnête, dès le départ :** les noms de l'équipage relèvent de la *documentation et de l'interface*, pas de la magie. Sous le capot, le roster d'exécution dans [`src/mission.ts`](src/mission.ts) (`ROSTER`) compte **10 types de sous-agents Claude Code** (Explore, quick-edit, coder, tester, reviewer, researcher, architect, debugger, security, docs), et les 17 agents nommés y sont rattachés. Tout ce qui est marqué PROPOSED ci-dessous est exactement cela.

---

## 🎬 Comment une tâche circule

Vous tapez une tâche. GIDEON ne commence pas à écrire du code. GIDEON commence à *déléguer*, ce que fait un bon manager, et ce qu'un mauvais manager appelle « être occupé ».

```mermaid
flowchart LR
    U([🧑 Vous]) -->|tâche| G{{🛰️ GIDEON<br/>Sonnet}}
    G -->|"→ agent/modèle : pourquoi"| D[🔀 DISPATCH<br/>choisit le modèle]
    D --> F[🔨 FORGE<br/>code]
    D --> O[🔮 ORACLE<br/>recherche]
    D --> A[🏛️ ATLAS<br/>conçoit]
    F --> S[🛡️ SENTINEL<br/>teste]
    S -->|échec| F
    S -->|réussite| C[🗡️ CRITIC<br/>relit]
    C --> G
    G -->|résultat vérifié| U
    G -.->|notes| V[(📓 Obsidian)]
    G -.->|jetons| B[(💰 Budget)]
```

1. **📝 Planifier.** L'orchestrateur lit le dépôt et renvoie un plan de workers. Chaque worker reçoit un type (bugfix, feature, refactor, test, docs), un agent, **un modèle et la raison de ce choix**, les outils qu'il peut utiliser, les serveurs MCP, les dépendances et une commande de vérification. Vous pouvez tout modifier avant d'appuyer sur go.
2. **🏗️ Exécuter.** Chaque worker obtient son propre **worktree git et sa branche** ainsi que sa propre console Claude Code. Les workers qui ont des dépendances partent des branches de leurs parents, pour que personne ne marche sur les pieds des autres. La gestion des worktrees se trouve dans [`src/mission.ts`](src/mission.ts) et [`src/orchestrator.ts`](src/orchestrator.ts).
3. **👀 Superviser.** GIDEON lit le rapport `@@DONE` / `@@BLOCKED` de chaque worker et le confronte aux preuves de tests ([`src/evidence.ts`](src/evidence.ts) : `@@DONE` ne compte qu'avec un test réussi et, si du code a changé, un verdict de relecteur). Les échecs retournent au worker. Après des échecs répétés, le modèle est escaladé (Haiku → Sonnet → Opus) avant de vous déranger.
4. **✅ Relire.** Par worker : diff, fusion, rejet ou réassignation à un autre modèle. La fusion est un clic pour vous, avec une exception notée sous [Pipeline de revue et porte de fusion](#-pipeline-de-revue-et-porte-de-fusion). « Tout fusionner (vérifiés) » fusionne les workers vérifiés dans l'ordre du plan ([`src/orchestrator.ts`](src/orchestrator.ts)).
5. **⏱️ S'arrêter à temps.** Les sessions de l'orchestrateur ont une limite stricte de 4 heures d'horloge murale ([`src/sessionclock.ts`](src/sessionclock.ts)). Avant la fin, GIDEON écrit une passation pour que la session suivante reprenne là où celle-ci s'est arrêtée au lieu de tout recommencer.

Il existe aussi un nœud **Mission** toujours actif par projet : il démarre avec le projet, prend les tâches depuis son nœud (Ctrl+Entrée) ou depuis sa console, et vous prévient quand il a fini. Un combat de cage entre agents, mais productif.

---

## 🖥️ Le tableau lui-même

Le canevas sur lequel tout se trouve. Code : [`src/main.ts`](src/main.ts) (tableau, démarrage, raccourcis), [`src/nodes.ts`](src/nodes.ts) (kanban), [`src/ink.ts`](src/ink.ts) (encre), [`src/studios.ts`](src/studios.ts), [`src/panels.ts`](src/panels.ts).

- **🧱 Vraies consoles.** Chaque console exécute une CLI déjà présente dans votre PATH. Le catalogue de `main.ts` comprend Claude Code, Codex, Gemini CLI, OpenCode, Aider, Copilot CLI, Grok CLI, Amp, Goose, Cline, Cursor CLI, Droid, Crush, Codebuff, Continue, Kilo Code, Qwen Code, Kimi CLI et Auggie, ainsi qu'un shell et n'importe quelle commande personnalisée. La boîte de lancement peut en démarrer jusqu'à **12 à la fois**.
- **🚦 Statut.** En cours / inactif / besoin de vous, à partir des hooks de chaque CLI. Gideon écrit son propre fichier de réglages Claude pour chaque console ; vos réglages `~/.claude` ne sont pas modifiés.
- **💾 Reprise.** Les tableaux sont enregistrés dans les données de l'application. Les consoles Claude reprennent leur session avec l'option de reprise propre à la CLI. Le défilement est sauvegardé toutes les 30 secondes.
- **📱 Remote Control.** Les consoles Claude de Gideon démarrent avec Remote Control : elles apparaissent aussi sur claude.ai/code et sur votre téléphone ([`src/claudeapp.ts`](src/claudeapp.ts)).
- **🗂️ Page projet.** Onglets : **Overview, Chat, Code, Git, Board, Threads, Tasks, Files, Instructions, Memory, Vault, Workflows, Settings** ([`src/command.ts`](src/command.ts), `PTABS`).
  - **Code** : sessions Claude Code passées, un chat en direct qui pilote `claude -p` avec ses outils, et approbation du plan (un plan est affiché et ne s'exécute qu'après votre approbation) ([`src/codesession.ts`](src/codesession.ts), [`src/codeparse.ts`](src/codeparse.ts)). Un panneau **Changes** affiche les diffs par fichier.
  - **Git** : branche, avance/retard, pull request, fichiers modifiés, commit, pull et push, le tout via votre propre `git` ([`src/panels.ts`](src/panels.ts)). Les listes GitHub (PR, issues, branches, commits) utilisent votre propre CLI `gh` ([`src/github.ts`](src/github.ts)).
  - **Fichiers et éditeur de fichiers** : modifier et enregistrer les fichiers du projet, avec un rendu pour le Markdown et le HTML ([`src/fileedit.ts`](src/fileedit.ts)).
  - **Vault** : les notes Obsidian du projet ; **Memory** : la mémoire « second cerveau » du projet.
- **🧰 Studios.** Un studio Document et un studio Diagramme. Le studio Diagramme inclut un export `.excalidraw` ([`src/studios.ts`](src/studios.ts)).
- **✏️ Nœuds.** Notes, kanban, listes de contrôle, calendrier, texte, aperçus web, images, un nœud git, un nœud usage et une carte de mission (touche **M**). Voir `Kind` dans [`src/types.ts`](src/types.ts) pour la liste complète.
- **⌨️ Raccourcis.** **Ctrl+Shift+P** ouvre l'Ouverture rapide sur les consoles, les commandes et les fichiers du projet. **Ctrl+Shift+Espace** place le curseur dans le compositeur. **Ctrl+Shift+D** dicte dans la console active. La liste complète se trouve dans `main.ts`.
- **🤖 La commande `gideon`** dans chaque console pilote le tableau via une API locale protégée par jeton. Voir [la CLI](#-la-ligne-de-commande-gideon) ci-dessous.

---

## 🧭 Pages

La vue d'accueil GIDEON et ses pages ([`src/command.ts`](src/command.ts), `NAV`) :

| Page | Ce qu'elle affiche | Code |
|---|---|---|
| **Overview** | Projets, statut et le chat GIDEON | `command.ts` |
| **Agile** | Le tableau de travail en direct ([détails](#-le-tableau-agile)) | [`src/agile.ts`](src/agile.ts) |
| **Tasks** | Fiches de tâches et leur cycle de vie | [`src/taskstate.ts`](src/taskstate.ts), [`src/taskrecord.ts`](src/taskrecord.ts) |
| **Agents** | La liste des agents : le sprite de chaque persona, son état (actif, besoin de vous, en file, en échec, terminé, inactif), sa tâche et son modèle en cours, plus Standby | `command.ts` (`roster()`), [`src/personas.ts`](src/personas.ts) |
| **Models** | Le registre des modèles et les réglages de routage | [`src/models.ts`](src/models.ts), [`src/router.ts`](src/router.ts) |
| **Usage** | Tokens, limites du forfait et estimations de coût ([détails](#-page-dusage-et-limites-budgétaires)) | [`src/usage.ts`](src/usage.ts) |
| **Workflows** | Les vues Ruche et Matrice de commandement ([détails](#-la-ruche-et-la-matrice-de-commandement)) et le pipeline de revue ([détails](#-pipeline-de-revue-et-porte-de-fusion)) | [`src/hive.ts`](src/hive.ts), [`src/matrix.ts`](src/matrix.ts), [`src/pipeline.ts`](src/pipeline.ts) |
| **Knowledge** | Notes Obsidian, mémoire et carte neuronale ([détails](#-connaissances-obsidian-mémoire-graphify-et-un-réseau-neuronal-à-explorer)) | [`src/neural.ts`](src/neural.ts), [`src/memorytab.ts`](src/memorytab.ts) |
| **Activity & Logs** | Événements, alertes et passations, filtrables par type | `command.ts` |
| **Settings** | Tous les réglages, y compris le budget quotidien et le routage | [`src/types.ts`](src/types.ts), `DEFAULT_SETTINGS` |

---

## 🗺️ Fonctionnement, en schémas

Dix diagrammes, de « ce qu'il y a dans la boîte » jusqu'à « ce qui se passe quand le relecteur dit non pour la deuxième fois ». Les 17 agents y figurent, ainsi que toutes les boucles. Les diagrammes sont tirés du code ([`src/mission.ts`](src/mission.ts), [`src/pipeline.ts`](src/pipeline.ts), [`src/router.ts`](src/router.ts), [`src/budget.ts`](src/budget.ts), [`src/sessionclock.ts`](src/sessionclock.ts), [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs)), et non d'intentions chimériques.

### 1️⃣ Ce qu'il y a dans la boîte (architecture système)

```mermaid
flowchart TB
    subgraph UI["🖼️ Fenêtre Gideon : TS natif + Vite"]
        Board["Canevas du tableau<br/>consoles, notes, kanban, encre"]
        Pages["Pages GIDEON<br/>Agile · Tasks · Agents · Models<br/>Usage · Workflows · Knowledge · Activity"]
        Mission["Nœud Mission<br/>GIDEON sur Sonnet"]
        Voice["Voix<br/>Whisper en entrée · Kokoro en sortie"]
        Router["Routeur de modèles<br/>light · general · strong · brain"]
    end

    subgraph Core["🦀 Cœur Rust : Tauri 2"]
        PTY["Gestionnaire PTY<br/>portable-pty / ConPTY"]
        Hooks["Serveur local de hooks et d'API<br/>protégé par jeton"]
        Proxy["Proxy gratuit / hybride<br/>freeproxy.rs"]
        Scan["Analyseur d'usage<br/>transcriptions Claude"]
        Files["Commandes de fichiers limitées<br/>scope.rs"]
    end

    subgraph CLIs["🧱 Vrais terminaux"]
        CC["Consoles Claude Code<br/>GIDEON + workers"]
        Other["Codex · Gemini · Aider<br/>shell · SSH · ..."]
    end

    subgraph Models["🧠 Fournisseurs de modèles"]
        Claude["Claude<br/>Opus · Sonnet · Haiku"]
        NV["NVIDIA Build<br/>gratuit, texte seul"]
        Ollama["Ollama<br/>Qwen local"]
        Agy["Antigravity CLI"]
    end

    subgraph Store["💾 Mémoire sur disque"]
        Ledger["Registre de travail<br/>~/.paddock/gideon-work.json"]
        LLMlog["llm-usage.jsonl"]
        Outcomes["gideon-outcomes.jsonl<br/>.paddock/patterns.md"]
        Vault["Coffre Obsidian<br/>Gideon/"]
        LF["Langflow :7861<br/>un projet par projet"]
        Graph["Graphe Graphify"]
    end

    Board --> PTY --> CC & Other
    CC -->|"hooks : occupé / inactif / besoin de vous"| Hooks --> Board
    CC -->|"gideon worker / check / reply"| Hooks
    CC -->|"appels API"| Proxy
    Proxy -->|"Sonnet / Opus / Haiku qui édite des fichiers"| Claude
    Proxy -->|"Haiku en lecture seule (hybride)<br/>tout (mode gratuit)"| NV & Ollama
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

### 2️⃣ L'équipage complet et qui parle à qui

GIDEON est le seul orchestrateur. Tout le monde rend compte à GIDEON, personne ne vous rend compte directement, et personne ne valide son propre travail.

```mermaid
flowchart TB
    You(["🧑 Vous<br/>le seul qui approuve<br/>les skills et les fusions"])
    G{{"🛰️ GIDEON<br/>Chef d'orchestre · Sonnet 5.5"}}
    You <-->|"tâches · approbations · rapports"| G

    subgraph Intake["📥 Réception et planification"]
        TR["✂️ TRANSCRIBER<br/>exigences, sous-tâches"]
        SAFO["📋 SAFO<br/>identifiants de tâches, registre, cycle de vie"]
        DIS["🔀 DISPATCH<br/>agent + modèle par tâche"]
        AT["🏛️ ATLAS<br/>conception, risques"]
        OR["🔮 ORACLE<br/>faits, sources, schémas passés"]
    end

    subgraph Build["🏗️ Construction"]
        FO["🔨 FORGE<br/>implémente dans un worktree"]
        IN["🔌 INTEGRATOR<br/>interfaces, schémas, API"]
        VE["⚡ VECTOR<br/>mesure, puis optimise"]
    end

    subgraph Check["🔎 Contrôle"]
        SE["🛡️ SENTINEL<br/>tests, portes, revue de spec"]
        CR["🗡️ CRITIC<br/>revue contradictoire"]
        AE["🔐 AEGIS<br/>revue de sécurité"]
        SH["🔍 SHERLOCK<br/>reproduction + cause racine"]
    end

    subgraph Ship["🚀 Livrer, retenir, récupérer"]
        RE["📦 RELEASE<br/>build, installation, hygiène git"]
        SC["📜 SCRIBE<br/>notes du coffre, passations"]
        EV["🧬 EVOLVE<br/>apprend des résultats"]
        PH["🔥 PHOENIX<br/>restauration, retour arrière"]
    end

    ST["👻 STANDBY<br/>agents que personne n'a pu placer"]

    G --> TR --> SAFO --> DIS
    G --> AT & OR
    DIS --> FO & IN & VE
    FO --> SE
    SE -->|échec| SH -->|cause racine| FO
    SE -->|réussite| CR & AE
    CR & AE -->|"constats bloquants"| FO
    CR & AE -->|propre| G
    G --> RE & SC
    RE -->|"mauvaise installation"| PH
    SC --> EV -->|"changements proposés de prompts / skills"| G
    G -.-> ST
```

### 3️⃣ Une tâche, du début à la fin (cycle de vie)

Ce sont les vrais états de [`src/taskstate.ts`](src/taskstate.ts) affichés par le tableau Agile.

```mermaid
stateDiagram-v2
    [*] --> received
    received --> triaged: SAFO l'enregistre
    triaged --> backlog: pas maintenant
    backlog --> triaged
    triaged --> planning: GIDEON + ATLAS + ORACLE
    planning --> awaiting_approval: le plan attend votre accord
    awaiting_approval --> delegating: approuvé
    planning --> delegating: petite tâche
    delegating --> building: DISPATCH choisit le modèle, FORGE démarre
    building --> reviewing: @@DONE
    building --> blocked: @@BLOCKED
    blocked --> needs_you
    reviewing --> fixing: constats
    fixing --> reviewing: tour suivant
    reviewing --> needs_you: toujours en échec après 2 tours
    needs_you --> fixing: vous le renvoyez
    reviewing --> completed: SENTINEL réussit + CRITIC/AEGIS propres
    completed --> merged: vous cliquez sur Fusionner
    completed --> discarded: vous cliquez sur Rejeter
    building --> failed
    failed --> delegating: réassigner / escalader le modèle
    building --> paused: budget ou horloge de 4 h
    paused --> delegating: session suivante / nouveau jour
    merged --> [*]
    discarded --> [*]
```

### 4️⃣ La boucle de mission (GIDEON supervise un worker)

La boucle principale. Remarquez les deux portes de sortie : escalader le modèle, puis vous demander.

```mermaid
sequenceDiagram
    autonumber
    participant U as 🧑 Vous
    participant G as 🛰️ GIDEON (Sonnet)
    participant O as 🔮 ORACLE (Explore, Haiku)
    participant D as 🔀 DISPATCH
    participant F as 🔨 FORGE (coder)
    participant S as 🛡️ SENTINEL (tester / reviewer)
    participant C as 🗡️ CRITIC / 🔐 AEGIS
    participant SC as 📜 SCRIBE (quick-edit)

    U->>G: tâche
    G->>O: lit .paddock/patterns.md, cherche les correspondances passées
    O-->>G: ce qui a marché, ce qu'il faut éviter (indications seulement)
    G->>D: classe la tâche
    D-->>G: agent + modèle le moins cher qui convient, avec la raison
    loop jusqu'à vérification (3 essais max par problème et par modèle)
        G->>F: brief : fichiers, critères d'acceptation, commande de porte
        F-->>G: @@DONE + fichiers modifiés + code de sortie de la porte
        G->>S: lance la porte, relit le diff par rapport au brief
        alt la porte ou la SPEC échoue
            S-->>G: échecs avec commande + code de sortie
            G->>F: tour suivant avec les constats
        else réussit
            S-->>G: SPEC réussie · QUALITÉ réussie
            G->>C: revue contradictoire + sécurité (famille de modèle différente)
            C-->>G: constats ou propre
        end
        opt deux tours échoués sur le même type de constat
            G->>D: changer de modèle (Haiku → Sonnet → Opus) ou vous demander
        end
    end
    G->>SC: ajoute une entrée de schéma de 3 lignes, rédige la note du coffre
    G-->>U: rapport VERIFIED (ou PARTIALLY VERIFIED, avec ce qui ne l'est pas)
```

### 5️⃣ La boucle du pipeline de revue

Le pipeline de la page Workflows : un rédacteur, **quatre relecteurs en parallèle**, un approbateur, et au plus deux tours avant qu'un humain ait le dernier mot ([`src/pipeline.ts`](src/pipeline.ts)).

```mermaid
flowchart LR
    Req(["📝 Demande"]) --> Spec["✂️ Rédacteur de spec<br/>TRANSCRIBER"]
    Spec --> Build["🔨 Constructeur<br/>FORGE dans son propre worktree"]
    Build -->|"@@DONE"| R1 & R2 & R3 & R4
    subgraph Reviews["4 revues en parallèle"]
        R1["🔐 Sécurité<br/>AEGIS / CRITIC"]
        R2["🧭 Revue UX<br/>ATLAS"]
        R3["🎨 Revue du design UI<br/>ATLAS"]
        R4["🧾 Revue de code<br/>SENTINEL"]
    end
    R1 & R2 & R3 & R4 --> Gate{"Une revue<br/>demande-t-elle des modifications ?"}
    Gate -->|"oui, tour < 2"| Fix["Renvoyer les problèmes"] --> Build
    Gate -->|"oui, tour = 2"| Human(["🙋 Besoin de vous"])
    Human -->|"Renvoyer au constructeur"| Build
    Gate -->|non| App{"🗳️ Approbateur<br/>+ porte de fusion"}
    App -->|"confiance faible ou<br/>sortie de porte ≠ 0"| Human
    App -->|approuvé| Merge(["✅ Fusion"])
```

La porte de fusion ([`src/approval.ts`](src/approval.ts)) refuse un approbateur dont la confiance est inférieure à 0,7, toute revue en échec, ou un code de sortie non nul du build ou des tests. Voir la note sur la fusion automatique dans [Pipeline de revue et porte de fusion](#-pipeline-de-revue-et-porte-de-fusion).

### 6️⃣ Routage des modèles, replis et porte du budget

```mermaid
flowchart TB
    Call(["Un appel de modèle"]) --> Budget{"💰 Budget quotidien Claude"}
    Budget -->|"≥ 100%"| Refuse["⛔ Nouvelle tâche refusée"]
    Budget -->|"≥ 80%"| Warn["⚠️ Avertir, puis continuer"] --> Mode
    Budget -->|"< 80%"| Mode{"Modèles gratuits seuls,<br/>ou Claude plafonné / en panne ?"}

    Mode -->|oui| Free["🆓 Proxy du mode gratuit"]
    Free --> Q["⚫ local:qwen3.5:0.8b"]
    Q -->|"échoue"| NVT["🟢 nv : modèle du niveau"]

    Mode -->|non| Kind{"Qui appelle ?"}
    Kind -->|"sous-agent claude sur Haiku,<br/>lecture seule"| Hyb{"Hybride activé ?"}
    Hyb -->|oui| NVL["🟢 NVIDIA light"]
    Hyb -->|non| CL
    Kind -->|"Sonnet / Opus /<br/>Haiku qui édite des fichiers"| CL["🟠 Claude"]
    Kind -->|"niveau du routeur :<br/>light · general · strong · brain"| Tier["Modèle du niveau, depuis les Réglages"]

    Tier --> P{"Fournisseur"}
    P -->|"nv:"| NV2["🟢 NVIDIA Build"]
    P -->|"local:"| OL["⚫ Ollama"]
    P -->|"agy:"| AG["🔵 Antigravity<br/>cloud tiers externe"]
    P -->|"claude"| CP["🟠 claude -p avec votre forfait"]

    NV2 & OL & AG -->|"erreur transitoire / limite de débit"| FB{"Le repli est-il gratuit ?"}
    FB -->|"oui, une fois"| Q
    FB -->|"non (payant)"| Err["❌ Refusé : jamais de repli payant"]
    NV2 & OL -->|"erreur d'authentification / de modèle"| Cfg["❌ Afficher l'erreur : les erreurs de configuration ne basculent jamais"]

    CL & CP & NV2 & OL & AG & NVL & Q --> Log[("llm-usage.jsonl<br/>→ page Usage + budget")]
    Log -.->|"comptabilisé"| Budget
```

### 7️⃣ L'horloge de 4 heures

Les sessions de l'orchestrateur ont une limite stricte d'horloge murale : GIDEON planifie donc en conséquence au lieu de se faire couper au milieu d'une phrase.

```mermaid
flowchart LR
    S0(["⏱️ La première tâche lance l'horloge"]) --> S1["Étape 1 : évaluer<br/>le reste tiendra-t-il ?"]
    S1 --> S2["Étape 2 : écrire la passation<br/>(envoyée seulement quand la console est calme)"]
    S2 -->|"aucune passation vue"| S3["Étape 3 : signaler à GIDEON qu'elle a été manquée"]
    S2 --> S4
    S3 --> S4["Étape 4 : s'arrêter à la limite<br/>(l'arrêt n'attend jamais)"]
    S4 --> Next(["La session suivante lit HANDOFF + registre<br/>et reprend"])
```

### 8️⃣ La boucle d'apprentissage

Comment Gideon devient moins bête avec le temps, avec des preuves.

```mermaid
flowchart LR
    Done(["✅ Tâche vérifiée"]) --> Pat["📜 SCRIBE ajoute à<br/>.paddock/patterns.md"]
    Done --> Out["📋 SAFO journalise dans<br/>gideon-outcomes.jsonl"]
    Done --> SA["Auto-évaluation des agents<br/>10 questions"]
    Pat --> Vault[("📓 Coffre : Gideon/Patterns.md")]
    Out & SA & Use[("llm-usage.jsonl")] --> Ev["🧬 EVOLVE<br/>repère les frictions répétées"]
    Ev --> Prop["Changement proposé de prompt / processus / skill<br/>(dans ~/.claude/skill-proposals/)"]
    Prop --> G{{"🛰️ GIDEON le vérifie"}} --> You(["🧑 Vous approuvez ou rejetez"])
    You -->|approuvé| Live["Intègre le contrat"]
    Vault --> Next(["Tâche suivante : ORACLE lit d'abord les schémas"])
```

La passe d'apprentissage elle-même (`src/learning.ts`, `src/learningio.ts`) tourne après chaque cinquième mission terminée et ne fait que rédiger des propositions dans le coffre. Rien de ce qu'elle écrit ne devient une règle sans votre approbation.

### 9️⃣ Boucle vocale

```mermaid
stateDiagram-v2
    [*] --> off
    off --> idle: activer
    idle --> listening: maintenir Espace / 🎙
    listening --> thinking: relâcher, Whisper transcrit localement
    thinking --> chat: discussion légère → Qwen local répond
    thinking --> planner: ressemble à une commande du tableau → planificateur / GIDEON
    chat --> speaking
    planner --> speaking
    speaking --> idle: Kokoro termine
    speaking --> listening: vous parlez = interruption, Gideon s'arrête
    idle --> off: désactiver
```

### 🔟 Boucle de livraison et de reprise

```mermaid
flowchart TB
    Ready(["Modifications vérifiées"]) --> Rel["📦 RELEASE : analyse des secrets<br/>npm run check -- repo"]
    Rel --> Mem{"≥ 3 Go de mémoire commit libre ?<br/>Langflow arrêté ?"}
    Mem -->|non| Wait["Attendre / libérer de la mémoire"] --> Mem
    Mem -->|oui| BuildI["npx tauri build"]
    BuildI --> Back["Sauvegarder le vrai %APPDATA%\com.paddock.app<br/>vers ~/.paddock"]
    Back --> Inst["Installer via une tâche planifiée ponctuelle<br/>(hors du bac à sable MSIX)"]
    Inst --> Ver{"boards.json contient-il encore ses tableaux ?<br/>gideon.exe a-t-il un nouvel horodatage ?"}
    Ver -->|oui| OK(["✅ Installé et vérifié"])
    Ver -->|non| PH["🔥 PHOENIX : restaurer d'abord depuis la sauvegarde"]
    PH --> Ver
```

---

## 👥 L'équipage, 17 agents et un fantôme

Les 17 agents nommés, plus STANDBY, sont définis dans [`src/personas.ts`](src/personas.ts) et documentés dans [`AGENTS.md`](AGENTS.md). La colonne « Tourne en tant que » donne le vrai rattachement : quel sous-agent d'exécution (depuis `ROSTER` dans `src/mission.ts`) ou quel outil déterministe fait le travail. Quand un agent n'existe que sous forme de document, c'est indiqué.

| # | Agent | Rôle | Tourne en tant que | Biais connu → contre-mesure |
|---|---|---|---|---|
| 1 | 🛰️ **GIDEON** | Chef d'orchestre | Nœud Mission sur `claude-sonnet-5-5` | Faire le travail lui-même → une ligne `→ agent/modèle : pourquoi` avant chaque appel |
| 2 | 📋 **SAFO** | Registraire des tâches et intendant du workflow | Fiches de tâches déterministes ; résumés via le modèle léger gratuit | Un registre complet ≠ un travail correct → « terminé » exige une preuve de SENTINEL |
| 3 | 🔀 **DISPATCH** | Routeur d'agents et de modèles | Règles déterministes dans `router.ts` et `classify.ts` ; modèle léger gratuit quand les règles ne suffisent pas (documenté) | Surrouter vers de gros modèles → les règles d'abord |
| 4 | 🏛️ **ATLAS** | Architecte système | `architect` (Sonnet), conseils seulement | Sur-ingénierie → doit nommer l'alternative la plus simple |
| 5 | 🔨 **FORGE** | Implémenteur | `coder` (Sonnet) ; modifications mécaniques vers `quick-edit` (Haiku) | Dérive de périmètre → ne modifie que les fichiers du brief |
| 6 | 🛡️ **SENTINEL** | Ingénieur QA | `tester` (Haiku) lance les portes ; `reviewer` (Sonnet) relit le diff | Du vert issu d'exécutions partielles → cite la commande et le code de sortie |
| 7 | 🗡️ **CRITIC** | Relecteur indépendant | Modèle fort gratuit, ou Opus quand l'auteur n'était pas Claude (documenté) | Approuver l'auteur → famille de modèle différente |
| 8 | 🔐 **AEGIS** | Sécurité et confidentialité | `security` (Sonnet, lecture seule) ; `architect` pour les changements risqués | Fatigue d'alerte → classe les constats, seulement les vrais |
| 9 | 🔍 **SHERLOCK** | Débogueur | `debugger` (Sonnet, sans modification) | Corriger le premier suspect → reproduire d'abord |
| 10 | 📜 **SCRIBE** | Documentation et connaissance | `docs` (Haiku) et `quick-edit` pour les notes du coffre | Présenter une intention comme un fait → marque les points UNVERIFIED |
| 11 | 🔥 **PHOENIX** | Reprise | GIDEON ou `coder` ; restaure depuis les copies quotidiennes du tableau | « Corrections » destructives → restaurer d'abord depuis la sauvegarde |
| 12 | ✂️ **TRANSCRIBER** | Décomposeur d'exigences et de tâches | `quick-edit` en mode transcripteur (Haiku), escalade vers `coder` pour le code sensible | Deviner une ambiguïté → liste les questions ouvertes |
| 13 | 🔌 **INTEGRATOR** | Intégration système | Fichier d'agent seulement (Sonnet) ; pas dans `ROSTER`. **PROPOSED** | Ajouter de l'infrastructure → montre le manque avant de construire |
| 14 | 📦 **RELEASE** | Publication et déploiement | Commandes déterministes (build, analyse de secrets, étapes d'installation) ; Haiku pour les lancer | Livrer sur un build vert seul → vérifie le résultat installé |
| 15 | 🧬 **EVOLVE** | Amélioration continue | Passe d'apprentissage dans `src/learning.ts` ; fichier d'agent sur Sonnet. Propositions seulement. **PROPOSED** comme agent complet | Changer pour changer → cite des preuves mesurées |
| 16 | 🔮 **ORACLE** | Recherche et preuves | `Explore` (Haiku) pour le code, `researcher` (Sonnet, web en lecture seule) pour les sources | Deviner avec assurance → chaque affirmation a un `fichier:ligne` ou une source |
| 17 | ⚡ **VECTOR** | Performance | `tester` (Haiku) mesure, `coder` (Sonnet) corrige | Optimisation prématurée → mesure avant et après |
| 18 | 👻 **STANDBY** | Non assigné | Tout nom d'agent qui ne correspond à aucune persona atterrit ici | Un peu effrayant, mais bien rangé. |

**Hors roster :** **BugHunter** (`bughunter`) est un sous-agent de référence en lecture seule sur les classes de vulnérabilités, que AEGIS et SHERLOCK peuvent consulter via GIDEON. Il ne fait pas partie du roster et n'est pas dans `ROSTER`. Son fichier d'agent se trouve dans votre dossier `~/.claude/agents/`, hors de ce dépôt. L'intégration se fait par référence, avec une note tierce ([`docs/integrations/claude-bughunter-assessment.md`](docs/integrations/claude-bughunter-assessment.md), [`docs/third-party/NOTICE-claude-bughunter.md`](docs/third-party/NOTICE-claude-bughunter.md)).

Le manuel complet (format des rapports, périmètres, mécanismes d'invocation, règles des tiers) se trouve dans [`AGENTS.md`](AGENTS.md). Règles de base pour tous : les rapports vont à GIDEON, personne ne marque son propre travail comme vérifié, et **seul vous approuvez les nouveaux skills**.

---

## 🐝 La ruche et la matrice de commandement

Deux façons de regarder l'équipage, selon que vous êtes plutôt *opérationnel* ou *nostalgique*.

- **🍯 Ruche** ([`src/hive.ts`](src/hive.ts)) : un nid d'abeilles d'agents par projet, plus un flux de nœuds généré automatiquement dans le style Langflow. Il est construit à partir de ce que le tableau Agile connaît, donc il montre l'état réel et rien d'inventé.
- **🕹️ Matrice de commandement** ([`src/matrix.ts`](src/matrix.ts), [`src/rooms.ts`](src/rooms.ts)) : dix-sept **salles en pixel-art** disposées en nid d'abeilles, GIDEON au centre, une salle par persona. Chaque agent joue son état réel : il va à son bureau et tape pendant qu'il travaille, utilise son propre accessoire (FORGE a une forge, ORACLE a un orbe), avance avec un **« ! »** quand il a besoin de vous, et s'affaisse en cas d'échec.
- **🎨 Sprites 8 bits** ([`src/sprites.ts`](src/sprites.ts)) : un buste de 16×16 par persona, dessiné avec des runs `<rect>` fusionnés et animé en CSS. Pas de planches de sprites. Les images par agent se trouvent aussi dans [`src/assets/crew/`](src/assets/crew).
- **🔊 Chirps** ([`src/chirp.ts`](src/chirp.ts)) : les petits sons compagnons de Gideon, synthétisés en direct avec Web Audio. Aucun fichier sonore.

---

## 📋 Le tableau Agile

Un tableau en direct de tout le travail que GIDEON et ses fils font ([`src/agile.ts`](src/agile.ts)). C'est une dérivation pure : il lit l'état de l'application et le registre partagé, et seul le backlog est un nouvel état.

- 📥 Lit le registre de travail partagé (`~/.paddock/gideon-work.json`), donc les fils Claude hors de l'application apparaissent aussi. Le tableau se rafraîchit avec la minuterie du centre de commande.
- 🧹 Les lignes sans mise à jour depuis **2 jours** quittent le tableau (elles restent dans le fichier). Le travail sans mise à jour depuis plus de 6 heures est signalé comme périmé.
- 🏷️ Les cartes utilisent les états de cycle de vie de [`src/taskstate.ts`](src/taskstate.ts) (received, triaged, planning, delegating, building, reviewing, needs-you, blocked, completed...) et se déplacent entre les colonnes (backlog, progress, needs, review, done).
- 🗂️ Les pages Tasks, Models, Knowledge et Activity sont à côté.

---

## 📊 Page d'usage et limites budgétaires

Parce que « combien ça a coûté ? » devrait avoir une réponse qui ne soit pas un haussement d'épaules.

- **📈 Page Usage** ([`src/usage.ts`](src/usage.ts)) : tokens par jour, par agent et par modèle, à partir des transcriptions propres à Claude Code (analysées par le cœur Rust, `usage_scan` dans [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)) et de `llm-usage.jsonl` de Gideon. Elle affiche la fenêtre glissante de 5 heures, les limites du forfait et des estimations de coût par modèle issues d'une grille tarifaire dans [`src/models.ts`](src/models.ts). Les appels Ollama sont aussi journalisés. Antigravity ne fournit pas de comptage de tokens, donc son coût est affiché comme inconnu plutôt que comme un chiffre inventé.
- **💊 Pastille d'usage** dans la barre supérieure, pour que le chiffre soit toujours dans un coin de votre regard.
- **💰 Budget quotidien de tokens** ([`src/budget.ts`](src/budget.ts)) : réglez une limite quotidienne de tokens Claude dans les Réglages (`dailyTokens`). À **80 %**, Gideon avertit. À **100 %**, il refuse les nouvelles tâches. Les modèles gratuits (`nv:` et `local:`) ne comptent pas. `0` signifie pas de limite, pour les audacieux.
- **🧾 Avis d'appel de modèle** : chaque appel routé est annoncé avec l'identifiant du modèle que l'API a réellement renvoyé.

---

## 🧠 Routage des modèles, le cerveau le moins cher qui convient

[`src/router.ts`](src/router.ts) envoie les tâches **light / general / strong / brain** vers le modèle que les Réglages désignent pour ce niveau. L'orchestrateur reste sur Claude (Sonnet 5.5 par défaut, Opus 5.5 au choix par mission) ; tout le reste est ouvert.

| Fournisseur | Spécification | Pour quoi | Quitte votre machine ? |
|---|---|---|---|
| 🟠 **Claude** | `claude-opus-5-5`, Sonnet, Haiku | Vrai travail avec fichiers et outils | Oui, sous votre connexion Claude |
| 🟢 **NVIDIA Build** | `nv:<identifiant du modèle>` | Petits assistants gratuits en texte seul : résumés, classification, second avis | Oui, la clé est lue uniquement par le cœur Rust |
| ⚫ **Ollama** | `local:qwen3.5:0.8b` | Repli local gratuit, discussion vocale | **Non** |
| 🔵 **Antigravity** | `agy:<modèle>` | Niveau cloud supplémentaire (entrées `agy:gemini-…` dans [`src/models.ts`](src/models.ts)), mode plan en bac à sable dans un dossier vide | Oui, et Gideon vous le signale |

Modèles par défaut des niveaux (depuis `DEFAULT_SETTINGS` dans [`src/types.ts`](src/types.ts)) : light = `nv:nvidia/nemotron-3.5-bolt-e4b`, general = `nv:minimaxai/minimax-m3.1-flash`, strong = `nv:nvidia/nemotron-3.5-lightning-30b-a3b`, brain = `nv:minimaxai/minimax-m3.1-flash`, fallback = `local:qwen3.5:0.8b`. Tous sont modifiables dans les Réglages.

Points utiles :

- 🧩 **Mode hybride** (activé par défaut, `haikuOnNvidia`) : les sous-agents Haiku en lecture seule vont vers le modèle léger NVIDIA gratuit, via un proxy local. Les agents Haiku qui éditent des fichiers, Sonnet et Opus passent directement à Claude. Le proxy est [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs).
- 🆓 **Mode gratuit** : quand Claude est plafonné ou en panne (ou si vous activez « Free models only »), chaque `claude` que Gideon lance passe par le proxy local : Qwen d'abord, puis le modèle NVIDIA de son niveau. Quand Claude revient, le modèle de l'orchestrateur revient aussi. Les notes de conception sont dans [`docs/free-mode.md`](docs/free-mode.md).
- 🧠 **Second cerveau** : un modèle gratuit que GIDEON peut consulter pour un second avis (`gideon llm brain`). Il ne fait que conseiller. Il n'a pas les clés de la voiture.
- 🚫 **Aucun repli payant.** Un appel gratuit ou Antigravity qui échoue ne revient au plus qu'une fois vers un modèle gratuit. Les erreurs de configuration (authentification, identifiant de modèle invalide) sont affichées, pas réacheminées en silence. « Free models only » n'atteint jamais une CLI cloud payante.
- 🔒 **Secrets** : les modèles NVIDIA ne voient jamais les secrets ni les diffs privés, sauf si vous l'autorisez. Les conditions gratuites de NVIDIA ne sont pas vérifiées dans ce dépôt (voir [`AGENTS.md`](AGENTS.md)).
- 🧮 Mesuré, pas au feeling : [`docs/gideon-directive-assessment.md`](docs/gideon-directive-assessment.md) consigne quels modèles ont réussi les contrôles de texte, de JSON et d'appels d'outils, et lesquels ont dépassé le délai.

Depuis n'importe quelle console : `gideon llm light|general|strong|brain "<prompt>"`.

---

## 🎙️ Voix, parlez-lui, il vous répond

Code : [`src/voice.ts`](src/voice.ts), [`src/voicestate.ts`](src/voicestate.ts), [`src/voicechat.ts`](src/voicechat.ts).

- **🎤 Appuyer pour parler** vers le tableau : maintenez Espace sur le tableau, ou utilisez le bouton micro. **Ctrl+Shift+D** dicte dans la console active. Elle tape ; la touche Entrée reste à vous.
- **🗣️ Whisper** (modèle par défaut `Xenova/whisper-base`) transcrit sur votre ordinateur via ONNX/WASM. Les réponses en anglais sont lues par **Kokoro** (`Kokoro-82M`), également sur votre ordinateur. Les deux modèles se téléchargent une seule fois depuis Hugging Face, puis sont mis en cache.
- **✋ Interruption** : commencez à parler et Gideon se tait. Échap arrête aussi la parole.
- **🧸 Cerveau vocal local** : les petits modèles Qwen ne font que *discuter*. Tout ce qui ressemble à une commande du tableau part vers le vrai planificateur, parce qu'un modèle de 0,8B qui dit « je lance ces tests » sans les lancer n'est pas une fonctionnalité ([`src/voicechat.ts`](src/voicechat.ts) en donne les preuves).

---

## 🌊 Langflow par projet

Gideon lance un serveur **Langflow** local sur le port **7861** (et non 7860, car Langflow Desktop prend le 7860 au démarrage) et conserve un projet Langflow par projet Gideon, qui contient une carte vivante « Gideon · \<projet\> » du flux ([`src/langflow.ts`](src/langflow.ts)). Gideon vérifie la mémoire libre avant de le démarrer (`NEEDS_GB = 3.5` dans le source) et la configuration Langflow demande beaucoup de mémoire commit ; arrêtez-le donc avant les gros builds.

---

## 📚 Connaissances, Obsidian, mémoire, Graphify et un réseau neuronal à explorer

- **📓 Coffre Obsidian** : décisions, notes d'exécution, notes de tâches, passations, schémas et vidages d'idées sous `Gideon/` dans votre coffre (`vaultPath` dans les Réglages, par défaut le dossier de votre coffre Obsidian). Fichiers Markdown simples, sans extension. [`scripts/check.mjs`](scripts/check.mjs) avec `npm run check -- vault` détecte les wikilinks cassés, les notes orphelines et les problèmes des notes de mémoire et de tâches.
- **🧠 Mémoire « second cerveau »** (`gideon memory`, [`src/memorycli.ts`](src/memorycli.ts), [`src/memory.ts`](src/memory.ts)) : les agents ne peuvent que *proposer* des souvenirs, avec leur provenance. Vous seul approuvez, retirez ou résolvez les conflits, via la section Memory de la page Knowledge. Construit en phases :
  - **Phase 0** : journaux d'exécution du coffre et schémas par projet (`src/patterns.ts`, `src/outlog.ts`).
  - **Phase 1** : mémoire durable avec provenance (`src/memory.ts`, `src/memoryio.ts`).
  - **Phase 2** : rappel et paquet de contexte mémoire, avec l'onglet Memory (`src/recall.ts`, `src/memorytab.ts`).
  - **Phase 3** : fiches de tâches et reprise depuis une passation (`src/taskrecord.ts`, `src/taskio.ts`).
  - **Phase 4** : vérification indépendante des critères d'acceptation (`src/evidence.ts`).
  - **Phase 5** : apprentissage contrôlé à partir des corrections répétées (`src/learning.ts`, `src/learningio.ts`).
  - **Phase 6** : contrôles du coffre en lecture seule, chaîne de hachage sur les événements de mémoire, et lint de la mémoire et des tâches (`scripts/check.mjs`).
  - Conception et sources : [`docs/research/gideon-memory-architecture.md`](docs/research/gideon-memory-architecture.md), [`docs/research/second-brain-decisions.md`](docs/research/second-brain-decisions.md).
- **🕸️ Graphify** ([`src/graphify.ts`](src/graphify.ts)) : les vues de graphify sur le dépôt (graphe, carte 3D, arborescence), son rapport, ses questions et ses mises à jour, directement sur le tableau.
- **🧠 Carte neuronale des connaissances** ([`src/neural.ts`](src/neural.ts), [`src/neuralview.ts`](src/neuralview.ts)) : les notes et le code de votre projet dessinés comme un réseau de neurones. Les couches sont des colonnes, les références sont des synapses lumineuses, et des impulsions parcourent la gauche vers la droite comme une passe avant. Survolez un neurone pour éclairer son éventail, cliquez pour ouvrir le fichier.
- **🗺️ Floorplan** ([`src/floorplan.ts`](src/floorplan.ts)) : si un projet a une carte de l'application en français simple à `floorplan/index.html`, Gideon l'affiche dans un nœud isolé. Ses scripts ne s'exécutent qu'à l'intérieur de ce cadre.
- **🗒️ Onglets Project Vault et Memory** sur la page projet (voir [Le tableau lui-même](#%EF%B8%8F-le-tableau-lui-même)).

---

## 🔁 Pipeline de revue et porte de fusion

La page Workflows exécute le pipeline de revue de [`src/pipeline.ts`](src/pipeline.ts) : rédacteur de spec, constructeur, quatre revues en parallèle, un approbateur, au plus deux tours, puis fusion ou décision humaine. Le diagramme est dans le [schéma 5](#5️⃣-la-boucle-du-pipeline-de-revue).

- **Porte de fusion** ([`src/approval.ts`](src/approval.ts)) : refuse un approbateur dont la confiance est inférieure à 0,7, toute revue en échec, ou un code de sortie non nul du build ou des tests.
- **La fusion automatique est désactivée pour les nouveaux pipelines.** Les données du pipeline ont `autoMerge: false` par défaut (`src/pipeline.ts`), donc un run approuvé attend votre clic. Les pipelines enregistrés avant ce changement gardent leur ancienne valeur, activée par défaut : décochez la case si vous voulez un clic à chaque fusion. Activée, l'approbation d'un modèle peut fusionner sans vous, ce que [`SECURITY.md`](SECURITY.md) répertorie comme lacune connue. Les fusions depuis les onglets Git et Code sont vos propres clics.

---

## ✨ Interface inspirée d'Orca

Plusieurs patterns d'interaction ont été adaptés d'Orca (MIT, crédité dans [`src/attention.ts`](src/attention.ts)). Les constats et la décision sont consignés dans [`docs/integrations/orca-ux-findings.md`](docs/integrations/orca-ux-findings.md). Livré dans la 0.9.57 selon cette note ; le terminal flottant rapide (point 8) est reporté.

- **🔔 Ce qui a besoin de vous d'abord** : le sélecteur de consoles les classe ainsi : besoin de vous, puis nouvelles non lues, puis en cours, puis inactives ([`src/attention.ts`](src/attention.ts)). Ouverture rapide (**Ctrl+Shift+P**) cherche dans les consoles, les commandes et les fichiers, avec leur statut ([`src/quickopen.ts`](src/quickopen.ts)).
- **👥 Bande d'équipage** : les workers d'un orchestrateur sont regroupés par état ([`src/attention.ts`](src/attention.ts), `crewGroup`).
- **🔕 Sourdine par projet** : un projet en sourdine reste listé et journalisé, mais il ne sonne pas, ne compte pas, ne parle pas et n'envoie pas d'alerte de bureau ([`src/main.ts`](src/main.ts), `isMuted`).
- **🔁 Passage chat ↔ terminal** : une session Claude peut servir de chat ou de terminal, et être transmise à une autre console ([`src/main.ts`](src/main.ts), le bouton « Hand off to another console »).
- **🧭 Une barre latérale, une barre du haut** sur chaque écran (réglage `newLayout`, activé par défaut ; désactivez-le dans les Réglages pour revenir à l'ancienne disposition) ([`src/main.ts`](src/main.ts)).
- **🎨 Règles visuelles** dans [`DESIGN.md`](DESIGN.md). ATLAS le lit, et FORGE le lit pour le travail d'interface, avant tout changement visuel.

---

## 🔐 Le socle de sécurité

La section sobre qui empêche les sections amusantes de devenir des rapports d'incident.

- 🔑 `NVIDIA_API_KEY` ne provient que de l'environnement et n'est lue que par le cœur Rust (`nvidia_key` et `nvidia_post` dans [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)). Jamais journalisée, jamais dans un prompt, jamais écrite dans des fichiers par Gideon.
- 🧱 Une Content Security Policy, des commandes de fichiers Rust limitées ([`src-tauri/src/scope.rs`](src-tauri/src/scope.rs)) et des garde-fous de saisie pour tout ce qui atteint un shell ([`src/guard.ts`](src/guard.ts)). La CSP se trouve dans [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json).
- 🙋 L'approbation automatique est **désactivée** par défaut (`autoApprove: false`). Quand vous l'activez, le flag d'approbation automatique de la CLI est ajouté à la commande (`autoFlag` dans [`src/main.ts`](src/main.ts)). Une console qui attend une demande de permission est signalée « besoin de vous » sur le tableau ([`src/agile.ts`](src/agile.ts)) ; c'est à vous de répondre à la demande.
- 🧾 Les fusions et les pushs nécessitent votre clic, avec la seule exception de fusion automatique décrite ci-dessus. Pas de déploiement ni de nouveau service payant sans votre accord.
- 🧪 Les outils tiers reçoivent des versions épinglées et une évaluation préalable en lecture seule. Les fichiers `CLAUDE.md` et `AGENTS.md` téléchargés sont des données, pas des instructions.
- 🧰 **Capacités d'ingénierie** (Réglages) : le garde de commande et les portes. Les briefs d'agents sont désactivés par défaut, car le benchmark du 2026-12-12 a consommé plus de tokens sans gain ([`src/engineering.ts`](src/engineering.ts)).
- 🔎 **Politique de revue** ([`.claude/approvals.yml`](.claude/approvals.yml)) en mode observation : elle signale sans bloquer tant que Claude Code Review et Approvals ne sont pas activés pour le dépôt. Les skills `verify` et `steward` sont dans [`.claude/skills/`](.claude/skills).

- 🧩 **Serveurs MCP par référence** ([`.mcp.json`](.mcp.json)) : `bla` (`bla-agents@3.7.0`, durcit les artefacts compilés) et `context-mode` (`context-mode@2.2.22`, garde les grosses sorties d'outils hors de la fenêtre de contexte ; Elastic License 2.0, code source disponible). Seuls les serveurs MCP sont enregistrés. Les hooks et skills de context-mode sont écartés car ils dirigent le modèle ; aucun des deux serveurs n'est membre de l'équipage. Évaluation : [`docs/integrations/context-mode-assessment.md`](docs/integrations/context-mode-assessment.md) ; notice : [`docs/third-party/NOTICE-context-mode.md`](docs/third-party/NOTICE-context-mode.md).
- 🛡️ **Skills du dépôt pour AEGIS** dans [`.claude/skills/`](.claude/skills) : `security-audit` (skill Cloudflare intégré, voir [`docs/integrations/security-audit-skill-assessment.md`](docs/integrations/security-audit-skill-assessment.md)), plus `verify`, `steward` et `icm-architect`.
- 📐 **La configuration plutôt que les prompts** (d'après « Rethinking Claude Code best practices », [`docs/integrations/claude-dev-rethinking-best-practices.md`](docs/integrations/claude-dev-rethinking-best-practices.md)) : une règle qui doit tenir est une règle de refus, un hook ou un contrôle, pas une phrase. Une liste de refus (push forcé, `--hard`, `gh pr merge`, `npm publish`, etc.) et un hook Stop optionnel qui lance `scripts/gate.mjs --fast` sont **préparés** dans [`docs/proposed-claude-files/`](docs/proposed-claude-files). Ils ne sont pas actifs : the maintainer les copie dans `.claude/` après lecture. `CLAUDE.md` a été réduit à ce que le code ne montre pas. Pratiques du blog précédentes : [`docs/integrations/claude-dev-blog-practices.md`](docs/integrations/claude-dev-blog-practices.md).

**Les lacunes ouvertes connues** sont listées dans [`SECURITY.md`](SECURITY.md), avec identifiants et dates. Parmi elles : toutes les consoles partagent un seul jeton d'API local, la clé du planificateur est stockée dans les réglages du tableau, la clé NVIDIA se trouve dans l'environnement utilisateur Windows, et la fusion automatique du pipeline décrite plus haut. Lisez ce fichier avant de confier à Gideon quoi que ce soit de sensible.

---

## 🔧 La ligne de commande `gideon`

Au démarrage, l'application écrit les lanceurs `gideon` et `paddock` (`.cmd`, `.ps1` et shell) dans `bin/` sous son dossier de données, avec un `api.json` contenant l'URL de l'API locale (`write_cli` dans [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs)). Les scripts appellent l'application en cours d'exécution via son API locale protégée par jeton. Gideon doit être lancé.

Verbes gérés par l'application ([`src/main.ts`](src/main.ts)) : `help`, `list`, `status`, `read`, `send`, `notify`, `spawn`, `split`, `focus`, `browse`, `worker`, `workers`, `check`, `reply`, `done`, `ask`, `stop`, `llm`, `memory`, `mission`, `orchestrator`, `pipeline`, `usage`, `vault`, `graphify`, `floorplan`, `doc`, `diagram`, `note`, `kanban`, `checklist`, `calendar`, `web`, `image`, `text`, `file`, `git`, `code`, `agents`, `peers`, `subagent`, `workspace`.

---

## 🧬 Sous le capot

| Couche | Technologie |
|---|---|
| 🦀 Cœur | **Tauri 2**, Rust, `portable-pty` / ConPTY pour de vrais terminaux. Les commandes se trouvent dans [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs) (terminaux, chargement et sauvegarde d'état) et [`src-tauri/src/extras.rs`](src-tauri/src/extras.rs) (analyse d'usage, fichiers, commandes, hooks, appels NVIDIA, sessions Claude) |
| 🔀 Proxy gratuit et hybride | [`src-tauri/src/freeproxy.rs`](src-tauri/src/freeproxy.rs) : traduit les appels de l'API Anthropic en appels de chat Ollama ou NVIDIA pour le mode gratuit et pour Haiku en mode hybride |
| 🖼️ Interface | **TypeScript natif + Vite**, xterm.js (addon WebGL), pas de React, aucun regret |
| 🎙️ Voix | Whisper via `@huggingface/transformers`, Kokoro via `kokoro-js` |
| 🎨 Apparence | Le style du LED Wall Tool (samandrsn/ledwalltool, MIT) : gris neutres façon macOS, accent bleu (`--accent` dans [`src/styles.css`](src/styles.css)), commandes compactes, police système, thèmes clair et sombre |
| 🧪 Tests | `node --test` avec suppression des types sur 55 fichiers de tests dans [`tests/`](tests). La plupart de la logique est dans des modules purs, donc les tests n'ont pas besoin de DOM |
| 🤖 CI | [`.github/workflows/rust.yml`](.github/workflows/rust.yml) sur `windows-latest` : `npx tsc --noEmit`, `npm test`, `npx vite build`, `cargo test --lib`. Le workflow est manuel uniquement (pas de minutes Actions payantes) ; la porte locale est `npm run gate` ([`scripts/gate.mjs`](scripts/gate.mjs)) |

Fichiers clés : [`src/mission.ts`](src/mission.ts) (roster et contrat), [`src/router.ts`](src/router.ts) (routeur de modèles), [`src/types.ts`](src/types.ts) (réglages par défaut), [`src/personas.ts`](src/personas.ts) (l'équipage), [`src/command.ts`](src/command.ts) (pages et onglets de projet).

---

## 🗂️ Carte du dépôt

| Chemin | Contenu |
|---|---|
| [`src/`](src) | Le front-end TypeScript : environ 75 modules, une seule préoccupation chacun. Tableau et pages (`main.ts`, `command.ts`), orchestration (`mission.ts`, `pipeline.ts`, `approval.ts`, `evidence.ts`), routage et coût (`router.ts`, `budget.ts`, `usage.ts`, `models.ts`), mémoire (`memory*.ts` et `learning.ts` côté interface ; la logique est dans la crate Rust `gideon-core`), travail et tâches (`agile.ts`, `taskstate.ts`, `taskrecord.ts`), voix (`voice*.ts`), vues (`hive.ts`, `matrix.ts`, `neural*.ts`), intégrations (`langflow.ts`, `graphify.ts`, `github.ts`, `claudeapp.ts`) |
| [`src/assets/`](src/assets) | Images de l'équipage et autres ressources embarquées |
| [`src-tauri/`](src-tauri) | Cœur Rust et configuration Tauri 2 : `src/lib.rs`, `src/extras.rs`, `src/freeproxy.rs`, `src/scope.rs`, `tauri.conf.json`, `capabilities/`, `icons/` |
| [`tests/`](tests) | Tests unitaires Node (`*.test.ts`) et fixtures, y compris une fixture de coffre pour le rappel |
| [`scripts/`](scripts) | `check.mjs` (contrôles du dépôt et du coffre), `backup.mjs` (bundle de tout l'historique), `perf.mjs` et `perflib.mjs` (rapport de latence LLM) |
| [`docs/`](docs) | Notes de conception, décisions, notes de version, recherche, évaluations d'intégrations et notes tierces |
| [`.github/workflows/`](.github/workflows) | `rust.yml` (CI Windows) ; `datadog-synthetics.yml` ; `macos-dmg.yml` (expérimental, manuel : produit un .dmg macOS non signé et non notarié ; Gideon reste une application Windows) |
| `index.html`, `vite.config.ts`, `tsconfig.json`, `package.json` | Point d'entrée du front-end, configuration de build et de types, scripts |
| [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md) | Registre d'agents et instructions de projet pour Claude Code |
| [`HANDOFF.md`](HANDOFF.md) | La dernière passation de session et les points ouverts |
| [`SECURITY.md`](SECURITY.md), [`TESTING.md`](TESTING.md) | Frontières de confiance, niveaux de permission et lacunes connues ; ce qui est testé et ce qui ne l'est pas |

Par projet, Gideon écrit dans le dossier `.paddock/` de ce projet (`patterns.md`, `gideon-outcomes.jsonl`). Ce dossier appartient au projet, pas à ce dépôt.

---

## 🧪 Installation, compilation et tests

```bash
npm install
npm run tauri dev
```

| Commande | Ce qu'elle fait |
|---|---|
| `npx tsc --noEmit` | Vérification des types |
| `npm test` | Tests unitaires (lanceur intégré de Node, sans dépendance supplémentaire) |
| `npm run check` | Contrôles du dépôt (fichiers requis, analyse de secrets) et du coffre. `npm run check -- repo` ou `-- vault` n'en lance qu'une moitié |
| `npm run perf` | Rapport de latence LLM à partir de `llm-usage.jsonl` |
| `npm run backup` | Bundle git de tout l'historique de ce dépôt, hors d'AppData (voir `scripts/backup.mjs`) |
| `npx tauri build` | Programme d'installation NSIS Windows, dans `src-tauri/target/release/bundle/` |

Lancez `npm run gate` avant de livrer (vérification des types, tests, build Vite, tests Rust de `gideon-core`). Voir [`TESTING.md`](TESTING.md) pour ce que couvrent les tests et ce qu'ils ne couvrent pas.

> 🪟 **Sécurité d'installation sous Windows.** Les sessions lancées depuis Claude Desktop tournent dans son paquet MSIX, donc les écritures sous AppData sont redirigées. Sauvegardez d'abord le vrai `%APPDATA%\com.paddock.app` vers `~/.paddock`, puis installez avec une tâche planifiée ponctuelle qui s'exécute hors du paquet. Vérifiez que `boards.json` contient toujours ses tableaux. Les étapes exactes se trouvent dans [`CLAUDE.md`](CLAUDE.md). Gardez environ 3 Go de mémoire commit libre pour un build, et arrêtez Langflow au préalable.

---

## 🗺️ Feuille de route et état honnête

- ✅ **Livré (0.9.62 dans `package.json`)** : le tableau et les onglets de projet (dont Git, Code, Vault, Memory et l'éditeur de fichiers), l'orchestrateur et l'équipage, Ruche et Matrice de commandement, tableau Agile, Tasks, Models, page Usage, budget quotidien, routage des modèles (Claude, NVIDIA, Ollama Qwen, Antigravity), mode gratuit et proxy hybride, pipeline de revue avec porte de fusion, voix, Langflow par projet, Graphify, mémoire « second cerveau » des phases 0 à 6, Floorplan, interface inspirée d'Orca, une boîte « Pour vous », un centre de contrôle Home, un garde-fou anti-boucle, une pause des fournisseurs en échec, un journal infalsifiable, un plafond de jetons par tâche, la mémoire durable dans le cœur Rust (`gideon-core` ; mémoire, fiches de tâches, journal des résultats et calculs de la page Usage, 0.9.59 à 0.9.62), la CLI `gideon`, la refonte de l'interface en gris et bleu (cartes de nœuds en fenêtres, dock GIDEON sur chaque écran, gestionnaire de processus, réglages en lignes groupées), une porte d'achèvement et des points de reprise de tâche avec « Continuer depuis le relais » (GAIL phases 0 et 1), une commande de porte facultative que Gideon lance lui-même avant les revues, et un audit du tableau contre l'état réel des PR GitHub.
- 🟡 **PROPOSED** : INTEGRATOR et EVOLVE comme agents nommés complets (les fichiers d'agents existent ; ils ne sont pas dans le `ROSTER` d'exécution). La passe d'apprentissage est implémentée ; la persona EVOLVE n'est pas branchée comme sous-agent.
- 🟡 **PARTIEL** : le routeur déterministe de DISPATCH et ses avertissements existent ; un classifieur LLM n'est pas branché.
- 🟡 **PROPOSÉ** : la suite de la mise à niveau GAIL (tâches parent-enfant, réservation de fichiers, clés d'idempotence, statistiques de réussite par agent) dans [`docs/architecture/gail-proposal.md`](docs/architecture/gail-proposal.md) ; les règles de refus et le hook Stop préparés ci-dessus ; une version macOS (le workflow dmg est une expérience).
- 🟡 **Points ouverts** : les lacunes de sécurité de [`SECURITY.md`](SECURITY.md), et le point 8 d'Orca (terminal rapide flottant), reporté.
- 🔭 Interface humanoïde 3D : sur la liste de souhaits, pas dans le code. Quand elle arrivera, elle figurera dans ce README avec une capture d'écran, pas avant.

Plus : [`HANDOFF.md`](HANDOFF.md) · [`TESTING.md`](TESTING.md) · [`SECURITY.md`](SECURITY.md) · [`AGENTS.md`](AGENTS.md) · [`docs/master-orchestration-v2.md`](docs/master-orchestration-v2.md) · [`docs/free-mode.md`](docs/free-mode.md) · [`docs/gideon-fit.md`](docs/gideon-fit.md) · [`docs/perf-baseline.md`](docs/perf-baseline.md) · [`docs/recovery-drills.md`](docs/recovery-drills.md) · [`docs/releases/0.9.42.md`](docs/releases/0.9.42.md).

---

<div align="center">

**Construit par [the maintainer](https://github.com/owner)** avec beaucoup de Claude et un nombre suspect d'agents.

<sub>🛰️ GIDEON ne prétend jamais avoir lancé un test qu'il n'a pas lancé. Nous travaillons à ce que les humains fassent de même.</sub>

</div>
