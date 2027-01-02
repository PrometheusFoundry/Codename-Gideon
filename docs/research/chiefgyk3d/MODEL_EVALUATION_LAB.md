# Model evaluation lab

Status: module built and tested (`src/modeleval.ts`, `tests/modeleval.test.ts`); NOT wired into the app and NOT run against any real model. Idea source: Agent IM (Apache-2.0), studied as reference, nothing copied.

## What Agent IM does
A chat window where each "buddy" is bound to one model through an outside router, with a per-session spend cap and per-model output caps. It is for choosing a model by hand. It is not a harness, has no scoring, and depends on an outside router and key, so Gideon does not adopt it. The lesson kept: same fixed prompts for every model, with spend and output caps.

## What was built
- Ten built-in, synthetic cases across seven categories: coding, reasoning, instruction following, context retention, tool use, structured output, error recovery. Each has a token cap and a deterministic grader (a pure function of the reply). Latency, tokens and cost are recorded per result. "Task completion quality" is taken from real missions (below), not from a fixed prompt.
- `planRun(candidates, options)`: decides what to test. It never invents a model: unavailable models, escalation models (Opus 5.6 and Sonnet 5.6, off by default by policy) and, unless explicitly allowed for this run, outside providers are skipped with a reason. Offline mode keeps local models and drops outside ones. Low memory holds local models back.
- `gradeReply`: a missing or empty reply is score 0 and an error, never dropped from the average.
- `summarize`: per model and category; `complete` only when every case has a result.
- `dispatchHint(summaries, category)`: advice for DISPATCH, only from complete runs, never an escalation model, and it says "benchmark only".
- `compareToReal(summaries, modelCells)`: benchmark score next to the real verified-task rate from the GIC model stats. Where they differ by 0.3 or more it says which way. The two are never merged into one number.

## Constraints kept
- No automatic change to model assignments: the lab only advises.
- No private data leaves the machine: prompts are built in and a test checks they hold no paths, emails, keys or project names.
- No key handling: the lab never sees a key; the caller sends prompts through the provider registry.
- Offline local evaluation stays possible: a local model needs no network.
- The existing Claude Agent SDK and local model integration are untouched. Gideon supports configurable local language models through Unsloth.
- Hardware: local models are run one at a time and skipped on low memory.

## Limits
- Ten short cases are a smoke test, not a benchmark. They cannot rank close models, and coding is graded by predicting output, not by running code.
- Whether a model is "available" is the caller's probe result; the lab trusts it.
- Not run live. A runner command and the Models page view are the next steps (`docs/research/ylove/INTEGRATION_ROADMAP.md`).
