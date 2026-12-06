// Writes the frozen TS-vs-Rust parity fixture for the memory event chain. Run: npm run parity:gen
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hashOf, eventLine, verifyChain } from "../../src/memory.ts";

const out = new URL("../fixtures/parity/memory/chain.json", import.meta.url);

const hashIn = [
  "", "a", "hello world", "héllo wörld ✓", "😀 emoji 👩‍👩‍👧", "اردو زبان کا متن", "a b c", "\u007f", "\u0000\u0001\u001f\t\n",
  'say "hi" \\ back', "x".repeat(1000),
];

// JSON text lines; the generator parses and stringifies them with real JSON.
const stringifyIn = [
  '""', '"ascii"', '"héllo wörld ✓"', '"😀"', '"اردو"', '"a b c"', '"\u007f"',
  '"\\u0000\\u0001\\u0008\\u000b\\u000c\\u001f\\n\\r\\t"', '"q\\"b\\\\s\\/"', '"\\ud83d\\ude00"',
  '{"z":1,"a":{"y":[1,2,{"b":null,"a":true}],"x":false},"m":[]}', '{"b":1,"2":"two","a":2,"1":"one","01":"x"}', '{}', '[]', '[[],{},[[]]]',
  "0", "-0", "1", "-1", "1.5", "1e21", "1e-7", "123456789012345680000", "1e20", "0.000001", "0.0000001", "123456789.123456789",
  "5e-324", "1.7976931348623157e308", "9007199254740993", "-1.5e-10", "100", "1E3", "0.30000000000000004",
  "null", "true", "false", '{"a":1,"a":2,"b":3}',
  "-1e21", "1e300", "-1e300", "18446744073709551615",
  '{"4294967294":"a","4294967295":"b","-1":"c","1.0":"d","00":"e","0":"f"}',
  '{"s":1,"2":"two","t":2,"1":"one"}',
  '[{"b":1,"1":2,"a":3,"0":4},{"x":{"z":0,"10":1,"9":2}}]',
  '{"o":{"y":1,"3":2,"2":3},"a":[{"5":1,"k":2,"4":3}]}',
  '"\\u2028\\u2029\\u007f\\u001f\\u0000"',
];
// Known divergences: serde_json cannot hold these, so Rust must fail closed (parse error) instead of guessing.
const rustFails = ["1e400" /* JS: Infinity, stringifies as null */, '"\\ud800"' /* lone surrogate */];

const chain: string[] = [];
let prev = "00000000";
for (const [op, id, subject] of [["add", "mem-20261206-aaaaaa", "subject one ✓"], ["verify", "mem-20261206-aaaaaa", "subject one ✓"], ["retract", "mem-20261206-bbbbbb", "اردو"]] as const) {
  const e = eventLine({ at: "2026-12-06T10:00:00.000Z", op, id, subject, by: "forge", prev, note: 'n "q"' } as any);
  chain.push(JSON.stringify(e)); prev = e.hash;
}
const parsed = chain.map((l) => JSON.parse(l));
const edited = [...chain]; edited[1] = chain[1].replace("forge", "forgx");
const badPrev = [...chain]; badPrev[2] = JSON.stringify(eventLine({ ...(({ hash, ...r }) => r)(parsed[2]), prev: "deadbeef" }));
const verifyIn: string[][] = [
  [], chain, chain.slice(0, 2), chain.slice(1), edited, badPrev,
  [chain[0], "{not json", chain[2]], [chain[0], "[1,2]"], ["null"], ['"str"'], ['{"hash":1,"prev":"x"}'], ['{"hash":"x","prev":2}'], ['{"prev":"x"}'],
  [chain[0], chain[0]],
];

const fixture = {
  hash: hashIn.map((s) => ({ in: s, out: hashOf(s) })),
  stringify: [...stringifyIn.map((s) => ({ in: s, out: JSON.stringify(JSON.parse(s)) })), ...rustFails.map((s) => ({ in: s, out: JSON.stringify(JSON.parse(s)), rustFails: true }))],
  verify: verifyIn.map((lines) => { const r = verifyChain(lines); return { lines, ok: r.ok, badAt: r.badAt ?? null }; }),
};
mkdirSync(fileURLToPath(new URL(".", out)), { recursive: true });
writeFileSync(out, JSON.stringify(fixture, null, 1) + "\n");
console.log(`wrote ${fixture.hash.length} hash, ${fixture.stringify.length} stringify, ${fixture.verify.length} verify cases`);
