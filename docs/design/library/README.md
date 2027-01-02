# Design reference library

Plain Markdown, searched by MUSE *before* any outside research and updated *after*. No second knowledge base:
Obsidian sync and Graphify pick these files up like the other docs.

| File | What it holds |
|---|---|
| `resources.md` | repos and sites worth knowing: class (adopt / adapt / reference / reject), date checked |
| `licences.md` | source, licence, attribution and commercial-use status per item that is used or copied |
| `decisions.md` | adopted / adapted / rejected, and why (append-only, dated) |
| `observatory.md` | categorised catalogue of sites, studios and libraries MUSE studies (supplied, to be verified on use) |
| `muse-memory.md` | MUSE's persistent memory: stated preferences, mood references, approved and rejected directions |
| `registry.json` | reference repositories MUSE watches weekly (`npm run design:refwatch`) |
| `components.md` | Gideon's own component catalogue and which outside idea each one came from |
| `motion.md` | motion tokens and approved patterns |
| `references/` | one short note per visual reference: why it works, what not to copy. Link, or a screenshot only if the licence allows |

Rules: public repo, so no personal data, paths, machine specs or session links. Distinguish verified facts (with date) from
unchecked ones. Never copy another product's identity; record principles. Nothing is copied into the repo until its licence
line is in `licences.md` (and a NOTICE in `docs/third-party/` when required).
