#!/usr/bin/env node
// The one registry of outside repositories Gideon studies (docs/research/registry.json) and its weekly maintenance.
//   node scripts/research-registry.mjs check            validate the registry and report each local clone (read-only)
//   node scripts/research-registry.mjs update [--apply]  fetch upstream and fast-forward CLEAN clones; without --apply it only reports what would change
// Rules: clones are reference material in external/research/<group>/<id> (never committed, never pushed). A clone with local changes is left alone.
// Only `git fetch` and `git merge --ff-only` run, with hooks off, submodules off and the ext:: transport off. No script from a clone is ever run.
// The weekly job calls `update --apply`, then a person or Claude reviews the printed change list: this never edits Gideon's code.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const load = () => JSON.parse(readFileSync(join(root, "docs/research/registry.json"), "utf8")).repos;
const SAFE = ["-c", "core.hooksPath=/dev/null", "-c", "protocol.ext.allow=never", "-c", "protocol.file.allow=never", "-c", "submodule.recurse=false", "-c", "core.fsmonitor=false", "-c", "core.pager=cat"];
const git = (dir, ...a) => execFileSync("git", [...SAFE, "-C", dir, ...a], { encoding: "utf8", timeout: 120000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();

/** Problems with the registry file itself. Empty means it is sound. */
export function validate(repos) {
  const p = [], seen = new Set();
  if (!Array.isArray(repos) || !repos.length) return ["registry is empty"];
  for (const r of repos) {
    if (!r.id || !/^[\w.-]+$/.test(r.id)) p.push(`bad id: ${JSON.stringify(r.id)}`);
    if (seen.has(`${r.group}/${r.id}`)) p.push(`duplicate: ${r.group}/${r.id}`); seen.add(`${r.group}/${r.id}`);
    if (!/^[a-z0-9-]+$/.test(r.group ?? "")) p.push(`${r.id}: bad group`);
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(r.url ?? "")) p.push(`${r.id}: url must be a plain https github.com repository address`);
    if (r.reviewedCommit && !/^[0-9a-f]{40}$/.test(r.reviewedCommit)) p.push(`${r.id}: reviewedCommit is not a full hash`);
  }
  return p;
}
const dirOf = (r) => join(root, "external/research", r.group, r.id);

function state(r) {
  const d = dirOf(r);
  if (!existsSync(join(d, ".git"))) return { present: false };
  try { return { present: true, head: git(d, "rev-parse", "HEAD"), dirty: git(d, "status", "--porcelain").length > 0 }; } catch (e) { return { present: true, error: String(e.message).split("\n")[0] }; }
}

function run(mode, apply) {
  const repos = load(), problems = validate(repos);
  console.log(`registry: ${repos.length} repositories (${[...new Set(repos.map((r) => r.group))].map((g) => `${g} ${repos.filter((r) => r.group === g).length}`).join(", ")})`);
  for (const p of problems) console.log(`  PROBLEM ${p}`);
  if (problems.length) return 1;
  for (const r of repos) {
    const s = state(r), tag = `${r.group}/${r.id}`;
    if (!s.present) { console.log(`  ${tag}: not cloned`); continue; }
    if (s.error) { console.log(`  ${tag}: cannot read (${s.error})`); continue; }
    if (mode === "check") { console.log(`  ${tag}: ${s.head.slice(0, 10)}${s.dirty ? "  LOCAL CHANGES" : ""}${r.reviewedCommit && r.reviewedCommit !== s.head ? "  (differs from reviewed commit)" : ""}`); continue; }
    if (s.dirty) { console.log(`  ${tag}: local changes, left alone`); continue; }
    try {
      const d = dirOf(r), before = s.head;
      git(d, "fetch", "--quiet", "--no-tags", "--no-recurse-submodules", "origin");
      const remote = git(d, "rev-parse", "FETCH_HEAD");
      if (remote === before) { console.log(`  ${tag}: up to date ${before.slice(0, 10)}`); continue; }
      const log = git(d, "log", "--oneline", "-n", "15", `${before}..FETCH_HEAD`).split("\n").filter(Boolean);
      console.log(`  ${tag}: ${before.slice(0, 10)} -> ${remote.slice(0, 10)}  ${log.length}+ new commit(s)${apply ? "" : "  (dry run)"}`);
      for (const l of log) console.log(`      ${l.slice(0, 120)}`);
      if (apply) git(d, "merge", "--ff-only", "--quiet", "FETCH_HEAD");
    } catch (e) { console.log(`  ${tag}: update failed (${String(e.message).split("\n")[0]}), clone untouched`); }
  }
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2];
  if (mode !== "check" && mode !== "update") { console.error("usage: research-registry.mjs check | update [--apply]"); process.exit(2); }
  process.exit(run(mode, process.argv.includes("--apply")));
}
