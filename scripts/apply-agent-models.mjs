// Pins the `model:` line of each named agent file in ~/.claude/agents to the ids in
// docs/integrations/agent-models-2026-12-26.md, updated 2027-01-01 to the 5.5 defaults. Dry run by default; --apply backs up first.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CLAUDE_DEFAULTS } from "../src/models.ts"; // one table of ids (Node 24 strips the types)

const S = CLAUDE_DEFAULTS.sonnet, H = CLAUDE_DEFAULTS.haiku; // production models are 5.5; 5.6 is a policy escalation only (src/modelpolicy.ts)
export const AGENT_MODELS = {
  atlas: S, muse: S, forge: S, sherlock: S, critic: S,
  aegis: S, integrator: S, evolve: S, vector: S,
  phoenix: S, bughunter: S,
  oracle: H, sentinel: H, scribe: H, safo: H,
  dispatch: H, transcriber: H, release: H,
};

const apply = process.argv.includes("--apply");
const dir = join(homedir(), ".claude", "agents");
const backup = join(homedir(), ".paddock", `agents-backup-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}`);
let changed = 0;
for (const [name, model] of Object.entries(AGENT_MODELS)) {
  const file = join(dir, `${name}.md`);
  if (!existsSync(file)) { console.log(`${name}: file missing, skipped`); continue; }
  const src = readFileSync(file, "utf8");
  const next = src.replace(/^model:\s*\S+\s*$/m, `model: ${model}`);
  if (next === src) { console.log(`${name}: already ${model}`); continue; }
  changed++;
  console.log(`${name}: ${/^model:\s*(\S+)/m.exec(src)?.[1]} -> ${model}`);
  if (apply) { mkdirSync(backup, { recursive: true }); copyFileSync(file, join(backup, `${name}.md`)); writeFileSync(file, next); }
}
console.log(apply ? `applied ${changed}; backups in ${backup}` : `dry run: ${changed} file(s) would change. Re-run with --apply.`);
