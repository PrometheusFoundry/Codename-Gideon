// MUSE's weekly reference watch: the same runner as scripts/refwatch.mjs, pointed at the design registry.
// Usage: npm run design:refwatch -- status | run | prompt --json | registry list|add|remove
// Separate registry, reports and state, so it never mixes with the ChiefGyk3D list. Clones stay outside the tree (see refwatch.mjs).
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
env.GIDEON_REFWATCH_REGISTRY ??= join(root, "docs", "design", "library", "registry.json");
env.GIDEON_REFWATCH_REPORTS ??= join(root, "docs", "design", "library", "weekly");
env.GIDEON_REFWATCH_DIR ??= join(homedir(), ".paddock", "refwatch-design");
env.GIDEON_REFERENCE_DIR ??= join(homedir(), ".paddock", "reference");
const r = spawnSync(process.execPath, [join(root, "scripts", "refwatch.mjs"), ...process.argv.slice(2)], { stdio: "inherit", env });
process.exit(r.status ?? 1);
