# Decisions

| ID | Decision | Reason |
|---|---|---|
| F-1 | Take concepts, not code | Stack mismatch (Elixir/Go/Postgres); Apache-2.0 would permit reuse but nothing fits |
| F-2 | Reject CRM, funnel, social, finance, multi-tenancy, Postgres/Redis | Not Gideon's purpose; infrastructure cost |
| F-3 | First unit is the skill contract, not context packages | Source check found `recall.rs` already gives bounded cited recall; the contract gap is real and cheap |
| F-4 | New contract fields are optional | Existing skills must keep working (invariant: no silent removal) |
| F-5 | Contract skills default to draft | Mirrors FounderOS: nothing executes before a person enables it |
| F-6 | Obsidian remains the only knowledge store | No second source of truth |
| F-7 | T3 Code is out of scope here | The maintainer moved it to its own thread |
| F-8 | No separate agent ledger; derive agent history and the timeline from `gideon-outcomes.jsonl` | The outcomes log already records role, model, verdict, tokens and mission in a hash chain. A second store would be a second source of truth. Roadmap units 3 and 5 become one derived view; no Rust change, no backup or install needed |
