# Model routing impact

Status: VERIFIED by tests and code review. The running app has not been checked.

- The engineering layer does not choose models. It does not change `src/router.ts`, `src/classify.ts` or the models in `ROSTER`. No brief names a model, and a test enforces this.
- Brief selection, gates, the guard, and the plan and handoff checks make no model calls.
- All benchmark runs used the same two models, Sonnet and Haiku.
- A brief can have an indirect effect: it names a sub-agent, so GIDEON may dispatch more of them. Two benchmark tasks used two or three sub-agents instead of none. This is one reason why the briefs are off by default. See [BENCHMARK_RESULTS](BENCHMARK_RESULTS.md).
- The `tier` field in each manifest is information only. Nothing reads it to route work.
