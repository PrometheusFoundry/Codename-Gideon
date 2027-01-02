<div align="center">

<img src="src-tauri/icons/icon.png" width="112" alt="Icône de l’application GIDEON" />

# G I D E O N

### Un centre de commande pour l’ingénierie assistée par l’IA.

**Un objectif. Un orchestrateur. Une équipe coordonnée. De vrais outils. Des résultats vérifiables.**

<p>
  <img src="https://img.shields.io/badge/version-0.9.62-0a84ff?style=flat-square" alt="Version 0.9.62" />
  <img src="https://img.shields.io/badge/platform-Windows-777777?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-2-777777?style=flat-square&logo=tauri" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/core-Rust-777777?style=flat-square&logo=rust" alt="Rust" />
  <img src="https://img.shields.io/badge/interface-TypeScript-777777?style=flat-square&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/license-See%20repository-777777?style=flat-square" alt="Informations sur la licence dans le dépôt" />
</p>

[La mission](#la-mission) · [Le flux de travail](#de-lobjectif-aux-preuves) · [L’équipe](#rencontrez-léquipe) · [Architecture](#sous-le-capot) · [Sécurité](#le-contrôle-est-une-fonctionnalité) · [Installation](#démarrage)

[🇬🇧 English](README.md) · **🇫🇷 Français**

</div>

---

<div align="center">

<img src="docs/assets/gideon-hero-animated.svg" width="100%" alt="Centre de commande GIDEON animé, avec des agents spécialisés reliés à l’orchestrateur" />

<sub>GIDEON au centre. Les spécialistes autour du travail. Vous gardez le contrôle.</sub>

</div>

## La mission

GIDEON est un environnement de travail de bureau, local avant tout, conçu pour diriger des tâches d’ingénierie assistées par l’intelligence artificielle. Il rassemble de véritables outils en ligne de commande, des agents spécialisés, le contexte des projets, le routage des modèles, les processus de révision et une mémoire persistante dans une interface pensée pour la personne qui pilote le travail.

Ce n’est pas une autre fenêtre de clavardage qui répond puis attend. Donnez un objectif à GIDEON. Il le transforme en plan, délègue des tâches bien délimitées, recueille les résultats des tests et des révisions, puis vous présente le résultat pour décision.

| Principe de fonctionnement | Ce que cela signifie |
|---|---|
| **Planifier avant d’exécuter** | Examiner et modifier le plan proposé avant le démarrage des agents. |
| **Un seul orchestrateur** | GIDEON coordonne. Les agents spécialisés exécutent des mandats délimités. |
| **De vrais outils, pas de mise en scène** | Les consoles exécutent les véritables interfaces CLI et les processus shell disponibles sur votre machine. |
| **Des preuves plutôt que de simples affirmations** | Un message annonçant la fin du travail ne constitue pas une preuve. Les tests et les résultats de révision comptent. |
| **Routage des modèles selon les coûts** | Choisir un modèle configuré et adapté à la tâche ainsi qu’aux règles établies. |
| **Autorité humaine** | La révision, l’approbation et les actions importantes restent visibles. |
| **Contexte de projet persistant** | Les décisions, tâches, notes et transferts de travail peuvent survivre à une session. |

## De l’objectif aux preuves

<div align="center">

<img src="docs/assets/gideon-animation-workflow.svg" width="100%" alt="Flux de travail animé : planifier, approuver, déléguer, vérifier et réviser" />

</div>

1. **Comprendre.** GIDEON consulte le contexte du projet nécessaire pour définir la tâche.
2. **Planifier.** Il propose les agents, les dépendances, les types de tâches, les modèles, les outils autorisés et les commandes de vérification.
3. **Approuver.** Vous pouvez examiner et modifier le plan avant l’exécution.
4. **Déléguer.** Les agents utilisent des worktrees et des branches Git distincts afin d’isoler les modifications effectuées en parallèle.
5. **Vérifier.** Les tests et les résultats des réviseurs sont examinés. Un travail qui échoue peut être corrigé ou transmis à un niveau supérieur.
6. **Réviser.** Examinez les différences, fusionnez, abandonnez ou réattribuez le travail. Les décisions de fusion restent explicites.
7. **Transférer.** GIDEON consigne le contexte afin que le travail puisse reprendre plus tard sans repartir de zéro.

L’orchestrateur prend en charge des périodes de travail délimitées et peut préparer un transfert de contexte lorsque le travail est interrompu.

## Rencontrez l’équipe

GIDEON possède un répertoire illustré de personnages spécialisés. Les portraits ci-dessous sont les véritables ressources graphiques intégrées à l’application, et non des maquettes créées spécialement pour le README.

<div align="center">

<table>
<tr>
<td align="center"><img src="src/assets/crew/gideon.webp" width="88" alt="GIDEON"/><br/><b>GIDEON</b><br/><sub>Orchestrateur principal</sub></td>
<td align="center"><img src="src/assets/crew/safo.webp" width="88" alt="SAFO"/><br/><b>SAFO</b><br/><sub>Responsable des flux de travail</sub></td>
<td align="center"><img src="src/assets/crew/dispatch.webp" width="88" alt="DISPATCH"/><br/><b>DISPATCH</b><br/><sub>Routage</sub></td>
<td align="center"><img src="src/assets/crew/atlas.webp" width="88" alt="ATLAS"/><br/><b>ATLAS</b><br/><sub>Architecture</sub></td>
<td align="center"><img src="src/assets/crew/forge.webp" width="88" alt="FORGE"/><br/><b>FORGE</b><br/><sub>Implémentation</sub></td>
<td align="center"><img src="src/assets/crew/sentinel.webp" width="88" alt="SENTINEL"/><br/><b>SENTINEL</b><br/><sub>Assurance qualité et tests</sub></td>
</tr>
<tr>
<td align="center"><img src="src/assets/crew/critic.webp" width="88" alt="CRITIC"/><br/><b>CRITIC</b><br/><sub>Révision contradictoire</sub></td>
<td align="center"><img src="src/assets/crew/aegis.webp" width="88" alt="AEGIS"/><br/><b>AEGIS</b><br/><sub>Sécurité et confidentialité</sub></td>
<td align="center"><img src="src/assets/crew/sherlock.webp" width="88" alt="SHERLOCK"/><br/><b>SHERLOCK</b><br/><sub>Débogage</sub></td>
<td align="center"><img src="src/assets/crew/scribe.webp" width="88" alt="SCRIBE"/><br/><b>SCRIBE</b><br/><sub>Documentation</sub></td>
<td align="center"><img src="src/assets/crew/phoenix.webp" width="88" alt="PHOENIX"/><br/><b>PHOENIX</b><br/><sub>Récupération</sub></td>
<td align="center"><img src="src/assets/crew/transcriber.webp" width="88" alt="TRANSCRIBER"/><br/><b>TRANSCRIBER</b><br/><sub>Décomposition des tâches</sub></td>
</tr>
<tr>
<td align="center"><img src="src/assets/crew/integrator.webp" width="88" alt="INTEGRATOR"/><br/><b>INTEGRATOR</b><br/><sub>Intégration des systèmes</sub></td>
<td align="center"><img src="src/assets/crew/release.webp" width="88" alt="RELEASE"/><br/><b>RELEASE</b><br/><sub>Livraison et déploiement</sub></td>
<td align="center"><img src="src/assets/crew/evolve.webp" width="88" alt="EVOLVE"/><br/><b>EVOLVE</b><br/><sub>Amélioration continue</sub></td>
<td align="center"><img src="src/assets/crew/oracle.webp" width="88" alt="ORACLE"/><br/><b>ORACLE</b><br/><sub>Recherche et preuves</sub></td>
<td align="center"><img src="src/assets/crew/vector.webp" width="88" alt="VECTOR"/><br/><b>VECTOR</b><br/><sub>Performance</sub></td>
<td align="center"><img src="src/assets/crew/standby.webp" width="88" alt="STANDBY"/><br/><b>STANDBY</b><br/><sub>Spécialiste non assigné</sub></td>
</tr>
</table>

</div>

**Réalité du moteur d’exécution :** l’application comprend 18 personnages illustrés, dont GIDEON et STANDBY. Ils sont associés à un ensemble plus restreint de types d’agents exécutables; il ne s’agit pas de 18 processus de modèles indépendants. La liste des agents utilisée à l’exécution est définie dans [src/mission.ts](src/mission.ts), et les métadonnées des personnages se trouvent dans [src/personas.ts](src/personas.ts).

## À l’intérieur du centre de commande

### Le tableau de projet

Un espace de travail persistant organisé autour de vraies consoles et d’outils propres à chaque projet.

- Des consoles CLI réelles pour les outils installés sur votre machine.
- Des onglets de projet : Overview, Chat, Code, Git, Board, Threads, Tasks, Files, Instructions, Memory, Vault, Workflows et Settings.
- Des tableaux enregistrés, la reprise de session et l’historique de défilement des consoles.
- Un nœud Mission pour le travail à l’échelle du projet.
- Quick Open avec le raccourci `Ctrl+Shift+P`.
- Une interface de commande locale `gideon` pour interagir avec l’application en cours d’exécution.

### Routage des modèles

<div align="center">

<img src="docs/assets/gideon-animation-routing.svg" width="100%" alt="Diagramme animé du routage des modèles entre les fournisseurs configurés et les modèles locaux" />

</div>

GIDEON peut répartir le travail entre les fournisseurs configurés et les outils locaux :

| Fournisseur / outil | Rôle prévu |
|---|---|
| **Fournisseurs configurés** | Planification, implémentation et révision avec les modèles sélectionnés dans les paramètres. |
| **NVIDIA Build** | Route de modèles offerte dans le cadre de l’offre gratuite, pour les tâches textuelles prises en charge. |
| **Modèles locaux (Unsloth)** | Gideon prend en charge des modèles de langage locaux configurables via Unsloth. |
| **Antigravity CLI** | Une route supplémentaire par ligne de commande, si elle est configurée. |

Le routage tient compte du niveau de la tâche, de la disponibilité du fournisseur et des règles configurées. Les modes gratuit et hybride ont des limites explicites. GIDEON ne bascule pas silencieusement vers un fournisseur payant lorsqu’une route gratuite échoue.

### Une mémoire qui se transmet

<div align="center">

<img src="docs/assets/gideon-animation-memory.svg" width="100%" alt="Flux animé des résultats de tâches vers la mémoire du projet et le transfert vers la prochaine période de travail" />

</div>

- **Obsidian :** notes Markdown, décisions et transferts de contexte.
- **Mémoire à long terme :** souvenirs de projet durables, avec leur provenance.
- **Graphify :** graphe de connaissances permettant d’explorer les relations dans le dépôt.
- **Carte neuronale :** représentation visuelle des notes et du code du projet.
- **Langflow :** environnement de flux local propre au projet.
- **Registres de résultats :** résultats des tâches et données d’utilisation pouvant orienter les travaux futurs.

### Voix

- Reconnaissance vocale en texte basée sur Whisper.
- Synthèse vocale avec Kokoro.
- Traitement vocal local par défaut.
- Commandes d’arrêt et d’interruption.

La voix est une interface vers l’espace de travail, pas un remplacement des limites d’autorisation et d’approbation.

## Cartographie du système

GIDEON se comprend plus facilement comme un plan de contrôle qui supervise plusieurs environnements d’exécution. L’application de bureau est l’espace de travail de l’opérateur; l’orchestrateur coordonne les tâches; les agents exécutent des mandats délimités; les outils et les fournisseurs réalisent le travail. Les diagrammes ci-dessous décrivent les frontières prévues du système. Ils ne signifient pas que chaque connecteur est activé sur toutes les machines.

<div align="center">

<img src="docs/assets/gideon-system-map.svg" width="100%" alt="Carte animée de l’architecture reliant l’opérateur, l’application de bureau, l’orchestrateur, les agents, les environnements d’exécution et les fournisseurs" />

<sub>Carte du système · opérateur → application de bureau → orchestrateur → exécution, connaissances et services de modèles</sub>

</div>

### Travail en parallèle sans perdre le contrôle

Une seule tâche peut être décomposée en unités de travail indépendantes. Lorsque le flux le permet, les agents travaillent dans des worktrees et des branches Git distincts. Le point d’intégration est volontaire : les résultats produits en parallèle ne sont ni automatiquement considérés comme fiables ni fusionnés sans contrôle.

<div align="center">

<img src="docs/assets/gideon-isolation.svg" width="100%" alt="Trois agents spécialisés isolés dans des worktrees Git distincts avant une étape d’intégration et de révision" />

</div>

### De la demande à un résultat révisé

<div align="center">

<img src="docs/assets/gideon-agent-lifecycle.svg" width="100%" alt="Cycle de vie animé : planifier, approuver, exécuter, vérifier, réviser et transférer" />

</div>

### Carte complète de l’orchestration agentique

La carte animée ci-dessous rassemble l’architecture : l’objectif de l’opérateur est transmis à GIDEON; GIDEON distribue des mandats délimités; chaque spécialiste exécute son propre cycle itératif d’utilisation d’outils; les livrables et les constats circulent entre les différentes voies de travail; enfin, l’orchestrateur évalue les preuves avant de demander des corrections, d’approuver la fin du travail ou de préparer un transfert.

<div align="center">

<img src="docs/assets/gideon-agentic-orchestration.svg" width="100%" alt="Diagramme animé de l’orchestration agentique de GIDEON : boucle de mission externe, collaboration et rétroaction entre spécialistes, boucle interne d’utilisation des outils et étape d’approbation humaine" />

<sub>Bleu : distribution et exécution · Ambre : rétroaction et correction · Turquoise : collaboration et cycles d’utilisation des outils</sub>

</div>

L’animation distingue trois types de circulation :

- **Exécution :** mandats, appels d’outils et résultats retournés.
- **Rétroaction :** vérifications échouées, constats de révision, diagnostic et corrections.
- **Collaboration :** livrables transmis entre les rôles d’implémentation, de test, de recherche et d’intégration.

### Les deux boucles qui font fonctionner l’équipe

L’architecture de GIDEON comporte **deux boucles de rétroaction imbriquées**. La première est la boucle d’exécution à l’intérieur d’un agent. La seconde est la boucle d’orchestration qui coordonne les spécialistes, compare leurs résultats et décide de la suite.

Cette distinction s’inspire de la documentation d’Anthropic : [Claude Agent SDK : fonctionnement de la boucle d’agent](https://code.claude.com/docs/en/agent-sdk/agent-loop). Un agent évalue son contexte actuel, demande l’utilisation d’outils, reçoit leurs résultats et recommence jusqu’à pouvoir fournir un résultat final.

#### 1. La boucle individuelle d’un agent

Chaque invocation d’un agent est un cycle agentique, et non un simple échange question-réponse. Un agent peut examiner des fichiers, appeler des outils, interpréter les résultats, modifier son approche et utiliser d’autres outils avant de déclarer sa tâche terminée.

```mermaid
flowchart TD
    P["Mandat + contexte"] --> E["L’agent évalue l’état actuel"]
    E --> D{"Quelle est la prochaine étape?"}
    D -->|Appel(s) d’outil| T["Exécuter les outils autorisés"]
    T --> R["Retourner les résultats à l’agent"]
    R --> E
    D -->|Aucun autre outil requis| F["Résultat final + preuves"]
    F --> G["Transmettre le rapport à GIDEON"]
```

Le retour des **résultats des outils vers l’évaluation** constitue la boucle interne. Il permet à un spécialiste d’enquêter, de tester, de corriger et de vérifier à nouveau dans le cadre de son mandat.

#### 2. La boucle d’orchestration de GIDEON

GIDEON exécute la boucle externe. Il est responsable de l’objectif, attribue le travail, reçoit les résultats des agents, évalue les preuves et décide s’il faut accepter, corriger, approfondir l’enquête ou faire remonter le problème.

```mermaid
flowchart TD
    U["Objectif de l’opérateur"] --> G["GIDEON : planifier et coordonner"]
    G --> W["Distribuer les mandats spécialisés"]
    W --> A["Les agents exécutent leurs propres boucles"]
    A --> C["GIDEON rassemble résultats et preuves"]
    C --> Q{"Les exigences et vérifications sont-elles satisfaites?"}
    Q -->|Non : modification de l’implémentation| B["Renvoyer les constats à l’implémentation"]
    B --> W
    Q -->|Non : enquête ou refonte| X["Faire appel au spécialiste pertinent / réviser le plan"]
    X --> G
    Q -->|Oui| V["Étape de vérification et de révision"]
    V --> H{"Une décision humaine est-elle requise?"}
    H -->|Approuver / fusionner| DONE["Consigner le résultat et préparer le transfert"]
    H -->|Demander des modifications| G
```

#### 3. Collaboration et rétroaction entre spécialistes

L’équipe ne se résume pas à une liste d’agents qui exécutent chacun une seule tâche. Le travail crée des relations de rétroaction : l’implémentation produit un résultat à tester; les tests génèrent des constats à transmettre à l’implémentation; la sécurité et la révision contradictoire peuvent remettre la conception en question; le débogage peut révéler une cause fondamentale nécessitant une décision architecturale; l’intégration peut exposer des conflits qui exigent des corrections.

```mermaid
flowchart LR
    G["GIDEON\nCoordination"]
    A["ATLAS\nArchitecture"]
    F["FORGE\nImplémentation"]
    S["SENTINEL\nTests"]
    C["CRITIC / AEGIS\nRévision indépendante"]
    SH["SHERLOCK\nAnalyse de la cause fondamentale"]
    I["INTEGRATOR\nIntégration"]

    G --> A
    A -->|Contraintes de conception| F
    F -->|Livrable / modifications| S
    F -->|Modifications| C
    S -->|Échecs et preuves de test| G
    C -->|Constats et risques| G
    G -->|Corrections prioritaires| F
    S -->|Échec nécessitant un diagnostic| SH
    SH -->|Cause fondamentale| G
    SH -->|Constats de diagnostic| A
    A -->|Orientation révisée| F
    S -->|Travail vérifié| I
    I -->|Conflits / constats d’intégration| G
    I -->|Preuves d’intégration| G
```

**Comment lire ces liens :** les flèches représentent des livrables, des constats, des décisions et des chemins de rétroaction. Elles ne signifient pas que chaque personnage est un processus indépendant ni que chaque agent peut appeler directement tous les autres. GIDEON demeure l’autorité de coordination; la collaboration passe par les mandats, les résultats retournés, les artefacts de projet partagés et les processus de révision.

**Ce qui est déjà implémenté :** le processus de révision comprend déjà une boucle de correction concrète. Le travail du constructeur est examiné en parallèle par des réviseurs spécialisés en sécurité, en expérience utilisateur, en interface et en code. Les constats peuvent renvoyer le travail au constructeur pour un autre cycle, dans une limite définie avant l’approbation ou l’intervention humaine. L’orchestrateur de mission rassemble également les résultats des agents et l’état des vérifications. Les chemins plus larges entre spécialistes présentés ci-dessus décrivent le modèle de collaboration; ils ne doivent pas être interprétés comme une messagerie autonome entre agents entièrement opérationnelle.

Les étapes restent volontairement distinctes :

- **Planifier** définit le résultat attendu, les contraintes, les responsables, les dépendances et les vérifications.
- **Approuver** rend visible la limite d’autorisation avant le début du travail.
- **Exécuter** délègue uniquement le travail délimité qui a été approuvé.
- **Vérifier** lance les contrôles et rassemble les preuves.
- **Réviser** évalue les modifications et les preuves, pas seulement le résumé de l’agent.
- **Transférer** préserve l’état utile et le travail non résolu pour la prochaine session.

### La chaîne d’outils d’ingénierie

<div align="center">

<img src="docs/assets/gideon-toolchain.svg" width="100%" alt="Carte de la chaîne d’outils GIDEON : code et shell, Git, routage des modèles, connaissances et voix" />

</div>

Cette vue regroupe les principaux environnements sans laisser entendre qu’ils constituent un seul processus. GIDEON les coordonne; la CLI locale, le fournisseur, le dépôt de connaissances ou le composant vocal demeure un outil ou un service distinct.

## Sous le capot

GIDEON est une application de bureau construite avec Tauri 2, Rust et une interface TypeScript.

```mermaid
flowchart TB
    UI["Espace de travail de bureau<br/>TypeScript + Vite"] <--> CORE["Noyau Tauri 2 / Rust"]
    UI <--> ORCH["Orchestrateur GIDEON"]
    ORCH <--> WORKERS["Agents spécialisés"]
    WORKERS <--> WT["Worktrees et branches Git"]
    CORE <--> PTY["PTY / véritables sessions CLI"]
    ORCH <--> ROUTER["Routeur de modèles"]
    ROUTER <--> PROVIDERS["Fournisseurs de modèles configurés"]
    ROUTER <--> LOCAL["Modèles locaux (Unsloth)"]
    UI <--> KNOWLEDGE["Obsidian · mémoire · Graphify"]
    CORE <--> PROJECT["Fichiers de projet locaux"]
```

| Couche | Technologie |
|---|---|
| Enveloppe de bureau | Tauri 2 |
| Noyau natif | Rust |
| Interface | TypeScript sans framework + Vite |
| Sessions de terminal | `portable-pty` / ConPTY et xterm.js |
| Entrée vocale | Whisper via Hugging Face Transformers |
| Sortie vocale | Kokoro |
| Tests | Exécuteur de tests Node et tests Rust |
| Diagrammes | Mermaid |

Aucun environnement d’exécution React. L’interface est composée de modules TypeScript ciblés.

## Le contrôle est une fonctionnalité

GIDEON coordonne des outils qui peuvent avoir un accès important à votre machine et à vos projets. Les limites doivent être compréhensibles.

- Les demandes d’autorisation des agents restent sous votre contrôle.
- Examinez les différences et les preuves de test avant d’accepter le travail.
- Les nouveaux processus de révision utilisent par défaut une approbation manuelle des fusions.
- Les identifiants des fournisseurs ne doivent jamais être versés au dépôt ni copiés dans les invites.
- Le routage en mode gratuit ne bascule pas silencieusement vers des fournisseurs payants.
- Une CLI exécutée sous votre compte peut accéder à tout ce que ce compte est autorisé à consulter ou à modifier.

Consultez [SECURITY.md](SECURITY.md) pour connaître les limites de confiance, les lacunes connues et les notes de sécurité. Ce README ne constitue pas une certification de sécurité.

<div align="center">

<img src="docs/assets/gideon-security-boundaries.svg" width="100%" alt="Diagramme animé des limites de confiance entre les approbations de l’opérateur, la coordination de GIDEON et les outils et fournisseurs externes" />

<sub>Limite de confiance · l’orchestration ne modifie pas les autorisations du processus sous-jacent.</sub>

</div>

## Démarrage

### Prérequis

- Windows 10/11 (principale plateforme de bureau prise en charge).
- Node.js et npm.
- Chaîne d’outils Rust et prérequis de Tauri 2.
- Git.
- Les outils CLI et les comptes fournisseurs que vous choisissez de connecter.

### Cloner et lancer

```bash
git clone https://github.com/PrometheusFoundry/Codename-Gideon.git
cd Codename-Gideon
npm install
npm run tauri dev
```

### Vérifier et compiler

```bash
npm run gate
npx tauri build
```

| Commande | Utilité |
|---|---|
| `npm test` | Suites de tests TypeScript et Rust |
| `npm run check` | Vérifications du dépôt et des coffres configurés |
| `npm run gate` | Porte de vérification locale avant livraison |
| `npm run perf` | Rapport de latence des modèles |
| `npm run backup` | Sauvegarde Git sous forme de bundle avec historique complet |

Consultez [TESTING.md](TESTING.md) pour connaître la couverture et les limites des tests, et [CLAUDE.md](CLAUDE.md) pour les notes de développement du dépôt.

## Références de projets externes

GIDEON fait partie d’un écosystème plus large d’outils d’ingénierie. Ces projets publics de [ChiefGyk3D](https://github.com/ChiefGyk3D) constituent des références utiles pour les opérations agentiques, la discipline des flux de travail, l’automatisation de la livraison, l’inférence locale et l’observabilité.

> Il s’agit de **projets de référence**, et non de dépendances intégrées à GIDEON. Leur présence dans cette liste ne signifie pas que leur code est inclus, installé ou entièrement intégré à ce dépôt.

| Projet | Apport comme référence | Lien avec GIDEON |
|---|---|---|
| [Department of Internal Arguments](https://github.com/ChiefGyk3D/department-of-internal-arguments) | Rôles d’agents partagés et ensembles de compétences réutilisables pour les assistants de programmation. | Référence pour séparer le rôle de l’orchestrateur de ceux de l’implémenteur, du réviseur, du réviseur contradictoire et de la recherche. |
| [Scrum Around and Find Out](https://github.com/ChiefGyk3D/scrum-around-and-find-out) | Tableau de suivi sous forme de code, recommandations de routage des agents, suivi explicite du travail et guide opérationnel. | Référence pour rendre le travail visible, attribuer les responsabilités et relier l’activité des agents aux tâches suivies. |
| [git-your-ship-together](https://github.com/ChiefGyk3D/git-your-ship-together) | Flux de travail GitHub Actions réutilisables, compilations reproductibles, tests, analyses de sécurité et pratiques de livraison. | Référence pour uniformiser les contrôles du dépôt et les pratiques de livraison dans GIDEON et ses projets. |
| [FrankenLLM](https://github.com/ChiefGyk3D/FrankenLLM) | Configuration d’inférence multi-modèle auto-hébergée conçue pour utiliser plusieurs GPU et services de modèles. | Référence pour l’infrastructure d’inférence locale et la flexibilité des fournisseurs; la route Ollama de GIDEON est configurée séparément. |
| [FAFO — Framework Activity & Flow Observability](https://github.com/ChiefGyk3D/FAFO) | Télémétrie en lecture seule sur les sessions d’agents, les processus, les modèles locaux et les exécuteurs CI. | Référence pour une observabilité qui rapporte l’activité sans contrôler, arrêter ou fusionner silencieusement le travail. |

### Principes à retenir

- **Clarté des rôles :** définir ce que chaque agent peut faire, ce qu’il doit retourner et qui révise le résultat.
- **Travail visible :** relier les tâches, les problèmes, les branches et les résultats plutôt que de laisser l’activité des agents devenir invisible.
- **Contrôles reproductibles :** appliquer les mêmes attentes en matière de tests et de sécurité dans tous les dépôts.
- **Indépendance des fournisseurs :** garder le routage des modèles configurable plutôt que de lier tout le système à un seul moteur d’inférence.
- **Observabilité avant automatisation :** rendre l’activité vérifiable avant d’ajouter davantage d’actions autonomes.

## État du projet

<sub>Version du dépôt au moment de la mise à jour de ce README : **0.9.62**. Consultez [package.json](package.json) pour connaître la version actuelle.</sub>

- **Implémenté :** tableau de bureau, espaces de travail de projet, véritables consoles CLI, orchestration, gestion des tâches, routage des modèles, modes gratuit et hybride, processus de révision, voix, mémoire, intégration Obsidian, Graphify, Langflow, CLI et porte de vérification locale.
- **Partiellement implémenté :** certaines améliorations de routage et de flux de travail demeurent déterministes ou nécessitent une configuration manuelle.
- **Proposé / expérimental :** capacités supplémentaires de flux de travail GAIL, rôles additionnels pour le moteur d’agents et expérimentations d’empaquetage pour macOS.
- **Orientation future :** une interface GIDEON 3D plus expressive. Il s’agit d’une orientation de conception, et non d’une fonctionnalité livrée.

Pour le transfert technique le plus récent, consultez [HANDOFF.md](HANDOFF.md). Pour les règles de conception visuelle, consultez [DESIGN.md](DESIGN.md). Pour les contrats des agents, consultez [AGENTS.md](AGENTS.md).

---

<div align="center">

**GIDEON · Un système d’orchestration indépendant**

<sub>Planifier avec méthode. Déléguer clairement. Tout vérifier. Garder l’humain aux commandes.</sub>

</div>
