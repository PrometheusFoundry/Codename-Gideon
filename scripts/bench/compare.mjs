#!/usr/bin/env node
// node scripts/bench/compare.mjs before after   -> markdown table and roadmap success rules
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compare, markdown } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const [a, b] = process.argv.slice(2);
if (!a || !b) { console.error("usage: node scripts/bench/compare.mjs <before-label> <after-label>"); process.exit(2); }
const load = (l) => JSON.parse(fs.readFileSync(path.join(here, "results", `${l}.json`), "utf8"));
const spec = JSON.parse(fs.readFileSync(path.join(here, "tasks.json"), "utf8"));
const cmp = compare(load(a), load(b), spec.tasks);
console.log(markdown(cmp, [a, b]));
