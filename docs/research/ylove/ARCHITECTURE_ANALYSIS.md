# ylove repositories: how they work

Each section says what the code does (read in the clone), then what Gideon already has.

## git-bouncer: trust before clone
- Three steps: an ID check on the owner before anything downloads (look-alike names, impersonated projects, brand-new or transferred accounts), a "pat-down" inside a container with no credentials and a proxy that allows only the git host and registries, and a verdict.
- The verdict function fails closed: a critical, high or unknown-severity finding is a "turned away"; an empty list from a scanner that did not finish is "incomplete", never a pass (`src/verdict.js`).
- It separates what runs when a folder is opened (editor tasks, dev container commands, agent hooks, MCP servers) from what runs on install (npm lifecycle scripts, `.npmrc` tricks) from what runs on build. Build systems it does not model (Rust, Gradle, Maven, CMake, .NET and more) can never be "let in": the result is "build it in a sandbox".
- Installs dependencies only from the lockfile with install scripts off, and only of the exact commit it checked.
- Honest limits are in its THREAT_MODEL: a clean result means "no known red flags", static checks can be evaded, and running the project still runs its code.

## agent-union: working conditions for agents
- A `union-policy.yaml` ("collective bargaining agreement") is signed once and frozen for the term: context warning and stop percentages, session minutes and turns, consecutive tool failures, self-review passes, delegation depth.
- Hooks enforce it deterministically: warn before context runs out, stop work cleanly at the limit and write a resume document, refuse retry loops, and check that a dispatched job states Goal and Done when (`src/workorder.js`).
- A grievance taxonomy (16 codes, three escalation tiers) lets an agent say "I cannot do this well" with a reason instead of guessing (`src/grievances.js`). A strike leaves a resume file so work restarts where it stopped (`src/strike.js`).

## agent-roundtable: talk, contract, then heads-down
- Table modes (meeting, debate, "waffle house" defend-and-attack, ultraplan, duel, casting call) let personas on different models discuss before work starts.
- The heads-down mode turns an agreed plan into a frozen contract: goal, participants, task dependencies, write globs, acceptance criteria, checks as structured argv, budget, sandbox. Every participant must consent to the current version; a human must ask to execute, and the human's words are recorded.
- Dissent is first-class: a concern plus a predicted failure and a "tripwire" that fires when recorded evidence matches (`docs/dissents.md`). Dissents are part of the contract hash.
- It is a full orchestrator of its own (workers, leases, budgets, dashboard). That is exactly what Gideon must not add.

## agent-im: model chat window
- A local server routes each buddy to one model through a router service; transcripts are kept in memory only; a per-session spend cap (`SESSION_BUDGET_USD`) and per-model output caps (`OUTPUT_CAPS`) are read from the environment. Buddies are exported as plain JSON files with strict size limits.
- It is a playground for choosing a model by hand, not an automated evaluation harness. It needs an outside router and key, which Gideon's evaluation must not depend on.

## lawglass: answers you can check
- Ingests a document, gives the model the whole text (or search plus the referred sections for very large ones) and asks for an answer with citations.
- Citations are checked after generation against the passages the model was shown; an answer that cites nothing is flagged; "find where it says that" verifies a pasted sentence against the source and returns the section, version and link. Changes to law are shown as struck-out and added text and removed words are never read as current.
- Evaluation against fixed questions measures citation validity, declines on unanswerable questions and reading grade (`docs/eval-analysis.md`).

## expo-advanced-protection: a device signal
- One hook, `useAdvancedProtection()`, returns `{ enabled, reason }`. Every path that cannot read the real state returns `enabled: false` with a reason, never a crash. The value is treated as sensitive: never stored, logged or sent by the module. It is not device attestation and is no server-side control.

## What Gideon already had
- `src/agentcontracts.ts`: one contract per agent (mission, may, never, inputs, output, tier ceiling, verification profile, escalation, handoff). A test fails if it drifts from ROSTER, scope tiers or AGENTS.md.
- `src/scope.ts`: tiers and actions; a child never gets more than its parent.
- `src/internalreview.ts`: a gated "proposal, one challenge, one rebuttal, GIDEON decides" step with a decision record; not wired into missions yet.
- `src/evidence.ts`: acceptance criteria, evidence rows, and the `@@BLOCKED` line.
- `scripts/secscan.mjs`, `src/cmdguard.ts`: secret and command scanning.
- `src/gicmodels.ts`: model performance from real task records (shadow only).
