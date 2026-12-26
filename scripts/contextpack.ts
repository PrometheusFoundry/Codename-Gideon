// npm run context -- "<task text>": prints the context pack for a task. Reads only files the repo already has.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { contextPack, parseFeature, type Feature } from "../src/contextpack.ts";

const root = join(import.meta.dirname, "..");
const read = (p: string) => (existsSync(join(root, p)) ? readFileSync(join(root, p), "utf8") : "");
const dir = "skills/engineering/verification/feature-map/features";
const features = (existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : []).filter((f) => f.endsWith(".md"))
  .map((f) => parseFeature(read(`${dir}/${f}`), `${dir}/${f}`)).filter((f): f is Feature => !!f);
const task = process.argv.slice(2).join(" ").trim();
if (!task) { console.error('usage: npm run context -- "<task text>"'); process.exit(2); }
const { text, sources } = contextPack(task, { features, invariants: read("docs/invariants.md"), patterns: read(".paddock/patterns.md"), bugs: read("docs/known-bugs.md") });
console.log(text || "(no matching context found)");
console.error(`sources: ${sources.join(", ") || "none"}`);
