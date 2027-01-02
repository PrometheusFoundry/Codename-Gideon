# Claude model routing policy (2027-01-01)

Gideon runs on Opus 5.5 and Sonnet 5.5. Opus 5.6 and Sonnet 5.6 are a controlled escalation, never an automatic upgrade.

## Where things live

| What | Where |
|---|---|
| Model ids, defaults, roles, alias pinning | `src/models.ts` (`CLAUDE_DEFAULTS`, `CLAUDE_ESCALATION`, `CLAUDE_ROLES`, `pinModel`) |
| Escalation rules, safeguard check, dispatch audit, records, statistics | `src/modelpolicy.ts` (pure, tested in `tests/modelpolicy.test.ts`) |
| Settings | Settings, "Model routing (Claude)". Keys: `claudeOpus`, `claudeSonnet`, `allowOpus56`, `allowSonnet56`, `escThreshold`, `escMaxAttempts`, `escBudgetUsd` |
| Log rows | outcomes log, kind `routing` (Rust validator: `gideon-core/src/outcomes.rs`) |
| Where you see it | Activity panel, "Model routing" tab; Command Matrix page, "Model routing" card |

## Flow

1. A task starts on its assigned 5.5 model. Bare aliases (`opus`, `sonnet`, `haiku`) are pinned to the 5.5 ids, because an alias means "latest" to the Claude CLI.
2. After a failure, find the cause. Instructions, context or tooling: retry on the same model with that fixed. If the failures continue, the task is flagged for review, not escalated.
3. Capability is the limit (diagnosed, or the failure threshold is reached): Haiku goes to Sonnet 5.5, Sonnet 5.5 goes to Opus 5.5.
4. 5.6 only if: the family's switch is on in Settings, Opus 5.5 already failed the threshold (or Sonnet needs visual or spatial reasoning), escalations used are under the limit, and the estimated task spend is under the budget. The Agent call says `ESCALATE: <evidence>` at the start of its description.
5. The next unrelated task starts from its own 5.5 assignment again. Nothing is promoted permanently.

## Safeguards

A provider refusal or a redirect to a 5.5 model is recorded (flag `safeguard`) and shown for review. Nothing retries the request on another model. Availability errors (model not found, rate limit, outage) are a separate class and are logged as provider errors.

## What this cannot do

- Claude Code gives Gideon no way to veto a sub-agent's model. The orchestrator passes the model on each Agent call. Gideon pins what it launches and audits what it sees: an unapproved 5.6 or a missing `ESCALATE:` reason produces a warning, a notification and a log row.
- Safeguard detection reads the stop reason and known wording. It cannot see what the provider did not say.
- Cost figures are API-equivalent estimates from token counts, not a bill.
- Model access cannot be proven from source. Use "Test models" in Settings on the signed-in machine.
