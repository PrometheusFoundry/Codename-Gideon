// The blocking subset of src/cmdguard.ts must agree with the Rust port (src-tauri/gideon-core/src/cmdguard.rs) on the shared vectors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkCommand } from "../src/cmdguard.ts";

const cases: { cmd: string; block: boolean }[] = JSON.parse(readFileSync(new URL("./fixtures/parity/cmdguard/block.json", import.meta.url), "utf8"));
// The four blocking cases: recursive-delete, force-push, `git reset --hard`, `git clean -f`.
const blocks = (cmd: string) => checkCommand(cmd).some((f) => f.rule === "recursive-delete" || f.rule === "force-push" || /^git (reset --hard|clean -f)/.test(f.detail));
for (const c of cases) test(`${c.block ? "blocks" : "allows"}: ${JSON.stringify(c.cmd)}`, () => assert.equal(blocks(c.cmd), c.block));
