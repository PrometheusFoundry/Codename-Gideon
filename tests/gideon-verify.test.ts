// Tests for the feature-map validator (skills/engineering/verification/lib/mapcheck.mjs). Run: node --test --experimental-strip-types tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
// @ts-ignore plain .mjs without types
import { parseFeature, checkMap, lockDrift, SECTIONS } from "../skills/engineering/verification/lib/mapcheck.mjs";

const body = SECTIONS.map((s: string) => `## ${s}\n\ncontent for ${s}\n`).join("\n");
const file = (h: Record<string, string>, b = body) => `---\n${Object.entries(h).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${b}`;
const good = { id: "a", name: "A", files: "src/a.ts", tests: "tests/a.test.ts", verify: "node scripts/gea.mjs test", nav: "boards" };

test("parseFeature reads a complete file", () => {
  const r = parseFeature(file(good), "a.md");
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.feature.files, ["src/a.ts"]);
  assert.deepEqual(r.feature.nav, ["boards"]);
});
test("parseFeature flags a missing header, field, section and an empty section", () => {
  assert.match(parseFeature("# no header", "x.md").errors[0], /no header block/);
  assert.ok(parseFeature(file({ id: "a", name: "A", files: "src/a.ts" }), "x.md").errors.some((e: string) => /missing "verify"/.test(e)));
  assert.ok(parseFeature(file(good, body.replace("## Gotchas", "## Other")), "x.md").errors.some((e: string) => /missing section "Gotchas"/.test(e)));
  assert.ok(parseFeature(file(good, body.replace("content for Purpose", "")), "x.md").errors.some((e: string) => /"Purpose" is empty/.test(e)));
});

const ft = (o: object = {}) => ({ ...parseFeature(file(good), "a.md").feature, ...o });
const base = (o: object = {}) => ({ features: [ft()], srcFiles: ["src/a.ts"], exists: () => true, navIds: ["boards"], unmapped: {}, ...o });
const fails = (r: any[]) => r.filter((x) => x.level === "FAIL").map((x) => x.message);

test("checkMap passes a consistent map", () => assert.deepEqual(checkMap(base()), []));
test("scenario D: a new source module with no feature is flagged", () => {
  const r = fails(checkMap(base({ srcFiles: ["src/a.ts", "src/new.ts"] })));
  assert.deepEqual(r, ["source module is not in any feature: src/new.ts"]);
});
test("an unmapped module is allowed only with a reason, and a stale entry is flagged", () => {
  assert.deepEqual(fails(checkMap(base({ srcFiles: ["src/a.ts", "src/b.ts"], unmapped: { "src/b.ts": "generated" } }))), []);
  assert.match(fails(checkMap(base({ unmapped: { "src/gone.ts": "x" }, exists: (p: string) => p !== "src/gone.ts" })))[0], /no longer exists/);
});
test("a removed module leaves an invalid reference", () => {
  assert.match(fails(checkMap(base({ exists: (p: string) => p !== "src/a.ts" })))[0], /does not exist: src\/a.ts/);
});
test("nav items with no feature, and features naming a removed nav item, fail", () => {
  assert.match(fails(checkMap(base({ navIds: ["boards", "tasks"] })))[0], /"tasks" has no feature/);
  assert.match(fails(checkMap(base({ navIds: [] })))[0], /no longer exists/);
});
test("verify must be a runnable command; duplicate ids fail", () => {
  assert.match(fails(checkMap(base({ features: [ft({ verify: "check it by hand" })] })))[0], /not a runnable command/);
  assert.ok(fails(checkMap(base({ features: [ft(), ft({ files: [] })] }))).some((m: string) => /duplicate feature id/.test(m)));
});
test("lockDrift reports changed, new and removed files as warnings", () => {
  const r = lockDrift({ "a": "1", "b": "2", "c": "3" }, { "a": "1", "b": "9", "d": "4" });
  assert.deepEqual(r.map((x: any) => x.message.split(":")[0]), ["changed since the last map review (check the feature text still matches)", "new mapped file since the last map review", "removed since the last map review"]);
  assert.ok(r.every((x: any) => x.level === "WARN"));
});
test("the real feature map of this repository is valid", () => {
  const out = execFileSync(process.execPath, ["skills/engineering/verification/gideon-verify.mjs", "map", "check", "--json"], { encoding: "utf8" });
  assert.equal(JSON.parse(out).status, "PASS");
});
