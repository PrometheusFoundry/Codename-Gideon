// Pins the `model:` line of each named agent file in ~/.claude/agents to the ids in
// docs/integrations/agent-models-2026-12-26.md. Dry run by default; --apply backs up first.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const AGENT_MODELS = {
  atlas: "claude-sonnet-5-6", forge: "claude-sonnet-5-5", sherlock: "claude-sonnet-5-5", critic: "claude-sonnet-5-6",
  aegis: "claude-sonnet-5-5", integrator: "claude-sonnet-5-6", evolve: "claude-sonnet-5-6", vector: "claude-sonnet-5-6",
  phoenix: "claude-sonnet-5-6", bughunter: "claude-sonnet-5-6",
  oracle: "claude-haiku-5-5", sentinel: "claude-haiku-5-5", scribe: "claude-haiku-5-5", safo: "claude-haiku-5-5",
  dispatch: "claude-haiku-5-5", transcriber: "claude-haiku-5-5", release: "claude-haiku-5-5",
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
