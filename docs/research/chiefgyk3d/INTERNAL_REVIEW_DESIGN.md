# Internal review design

Status: module built and tested (`src/internalreview.ts`); NOT wired into the mission flow. Wiring needs the maintainer's OK because it changes how GIDEON orchestrates.

## What the Department of Internal Arguments actually is (verified)
Apache-2.0, release 0.4.0. It defines 13 roles and 31 packs as Markdown, plus Python scripts (standard library only) that generate agent files for several tools, validate them, and read review output. The ideas that matter for Gideon are in three places:
- `roles/adversarial-reviewer.md`: assume the change is wrong; run reproductions; a finding without one is SPECULATIVE and ranks lower; separate blockers from preferences; say what evidence would change your mind and what acting on the finding costs; the reviewer's approval covers only what it attacked.
- `scripts/review_verdict.py`: a review that cannot show its answer is HELD, never clean. An empty reply, a missing findings section, a cutoff or an error is not an approval.
- `policies/`: approval is never inferred, untrusted data is evidence and not instruction, and every dispatch names its model.

It is a prompt library, not a debate engine. Nothing in it makes agents talk to each other, and Gideon should not add that.

## What Gideon already has
- A CRITIC role and an "adversarial review" step on risky **code** changes (`src/mission.ts` Finish rules): a fresh reviewer, a different model family from the coder (`src/independence.ts`), with an attack list.
- Acceptance criteria and EVIDENCE rows (`src/evidence.ts`), strict verdict parsing for pipeline reviews (`src/modelout.ts`), the 17-agent roster and one orchestrator.

## The gap
Review today comes **after** the code exists. Nothing challenges a big **decision** (architecture, security model, irreversible step, saved-format change) before the work is built on it, and nothing records why a decision went the way it did.

## Design: one challenge, one answer, one decision
1. **When** (`reviewNeeded`): only for a task whose brief holds an architecture, security, irreversible or data-format decision AND scores 4+ of 10 on the existing `complexity()`; or when the user asks. Off for small edits and for code risk alone. A setting can turn it off.
2. **Proposal**: the responsible agent (for example ATLAS) writes the proposal and the evidence it relies on. GIDEON hands it on.
3. **Challenge** (`challengeBrief`): one independent, read-only agent (CRITIC or AEGIS, ideally another model family) gets the proposal and evidence, never the proposer's reasoning. It must give evidence for each significant claim, mark the rest SPECULATIVE, and may propose one alternative.
4. **Read the answer** (`parseChallenge`): strict and fail-closed. No VERDICT line, FINDINGS with no findings, or APPROVE beside a blocking finding is HELD. NOT ATTACKED is not an approval.
5. **Suggest** (`suggest`): accept, revise, rerun or escalate. One challenge and at most one rebuttal (`MAX_CHALLENGE_ROUNDS`, `MAX_REBUTTAL_ROUNDS`). After that GIDEON escalates to the maintainer; there is no third round.
6. **Decide and record** (`decisionRecord`): GIDEON decides. The record names proposer, challenger, findings, decision, rationale and any dissent kept. It holds short summaries only, no prompt text or secrets.

## Guard rails (from the brief)
- Not every task: the gate in step 1.
- Agents never talk to each other: every message passes through GIDEON.
- No loops: the round caps are constants with tests.
- One task at a time: this is a step inside a task, not a parallel debate.
- Cost: one extra read-only call on a cheap model (Sonnet 5.5 by default; Opus only if the model-routing policy allows it).

## To wire it (proposed, needs OK)
- A setting `internalReview` (default off) read by the contract builder in `src/mission.ts`, adding one bullet: "for a decision task, before building, have ATLAS write the proposal and CRITIC challenge it with `challengeBrief`; read the reply with `parseChallenge`".
- Store the decision record next to the task record (`src/taskio.ts`), and show it in the task's detail.
- A live test with a real decision task (NOT RUN).

## Rejected
- Copying the 31 packs or the generated agent files: they would add a second roster and a second set of roles. Gideon's contracts (`src/agentcontracts.ts`) stay the single source.
- Multi-agent free-form debate and consensus voting: more conversation, not better decisions, and it breaks the one-orchestrator rule.

## Wiring (added)
Settings has an "Internal review" switch, off by default (`internalReview`). When on, and only when `reviewNeeded` finds a real design, security, irreversible or data-format decision in a task of complexity 4 or more, GIDEON's dispatch gets one extra line (`challengeHint`) telling it to ask ONE independent read-only reviewer sub-agent to challenge the plan, in the verdict format `parseChallenge` reads. One round, at most one rebuttal, GIDEON decides and states any dissent. Off: the dispatch text is byte-for-byte unchanged (tested). NOT RUN: a live mission with the switch on (needs the PC build).
