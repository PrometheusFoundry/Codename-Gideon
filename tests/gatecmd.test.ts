import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGate, gateFailText, gateNext } from "../src/gatecmd.ts";

test("parseGate: empty means no gate; a plain command splits on spaces", () => {
  assert.equal(parseGate("   "), null);
  assert.deepEqual(parseGate(" cargo test  --lib "), { program: "cargo", args: ["test", "--lib"] });
});
test("parseGate: npm-style shims get .cmd on Windows only", () => {
  assert.deepEqual(parseGate("npm run gate -- --fast"), { program: "npm.cmd", args: ["run", "gate", "--", "--fast"] });
  assert.deepEqual(parseGate("npx tsc --noEmit", false), { program: "npx", args: ["tsc", "--noEmit"] });
});
test("parseGate: shell syntax is refused, never passed on", () => {
  for (const bad of ["npm test && rm -rf x", "npm test | tee log", "npm test > out", "echo $HOME", "echo %PATH%", 'npm test "x"', "a;b", "x\ny"])
    assert.ok("error" in (parseGate(bad) as object), bad);
});
test("gateFailText: names the command and exit code, keeps only the output tail", () => {
  const out = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
  const t = gateFailText("npm test", 1, out, 5);
  assert.match(t, /`npm test`.*exited 1/); assert.match(t, /line 99/); assert.doesNotMatch(t, /line 94\b/); assert.match(t, /@@DONE/);
  assert.match(gateFailText("npm test", null, ""), /could not start[\s\S]*\(no output\)/);
});
test("parseGate: every shell character is refused on its own", () => {
  for (const ch of ["&", "|", ";", "<", ">", "`", '"', "'", "$", "%", "^", "(", ")", "\r", "\n"]) assert.ok("error" in (parseGate(`npm test x${ch}y`) as object), JSON.stringify(ch));
});
test("gateNext: exit 0 reviews; a failure fixes until the round cap, then a person; could-not-start counts as a failure", () => {
  assert.equal(gateNext(0, 1, 2), "review");
  assert.equal(gateNext(1, 0, 2), "fix");
  assert.equal(gateNext(1, 1, 2), "human");
  assert.equal(gateNext(null, 0, 2), "fix");
  assert.equal(gateNext(-1, 0, 1), "human");
});
