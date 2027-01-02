# Benchmark results

Result: **success rules NOT MET.** In two runs of the same eight-task set (bug fix, feature, refactor, security review, UI change, parallel task, handoff and resume, PR review), the agent briefs used more tokens and cost more than no briefs, with no gain in score. The briefs are therefore off by default (setting `engineeringLayer`).

Per-run token and cost tables are machine-specific and are not recorded in the repository. Reproduce with `node scripts/bench/run.mjs --label before`, then `--label after --layer`, from a normal terminal (the script refuses to run inside a Claude session).
