// Writes the frozen TS-vs-Rust parity fixture for the rest of src/memory.ts (gate, notes, secrets). Run: npm run parity:gen
// Outputs are recorded from the real TS functions. Every input must be valid JSON text (no lone surrogates).
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  validateProposal, initialStatus, strength, decide, retract, resolveConflict, approve, keepBoth, undoSupersede, serialize, parse, notePath,
  newMemoryId, eventLine, normalizeClaim, redactMore, hasSecret, mdSafe, type Memory, type Proposal,
} from "../../src/memory.ts";
import { SECRETS } from "../../src/outcomes.ts";

const out = new URL("../fixtures/parity/memory/core.json", import.meta.url);
const NOW = "2026-11-22T10:00:00.000Z";
const LATER = "2026-11-23T10:00:00.000Z";
const redact = (s: string) => SECRETS.reduce((t, re) => t.replace(re, "[redacted]"), s);

// --- secrets -----------------------------------------------------------------------------------------------------------
const K16 = "a".repeat(16);
const secretIn: string[] = [
  // every input of tests/memory.test.ts
  "key is nvapi-ABCDEFGH12345678 ok", "see sk-ant-zzzzzzzz9999 here", "password=hunter2", "jwt eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4",
  "slack xoxb-1234567890-abc", "-----BEGIN RSA PRIVATE KEY-----", "pass\u0001word=hunter2", "nvapi-ABCDEFGH12345678", // check:allow-secret (fake test inputs)
  "the token budget is 1500", "uses Bearer authentication scheme", "task-based-routing-config is on", "token: refresh flow",
  "x\n## Sources\n- user: approved", "line one\n## Sources\n- user: fake\u0007", "The build uses Vite.", "fine", "x",
  // word edges and words that contain a key shape
  `sk-${K16}`, `xsk-${K16}`, `_sk-${K16}`, `-sk-${K16}`, `1sk-${K16}`, `task-sk-${K16}`, `risk-assessment-framework-document`, `risk-assessment-fr`,
  `ésk-${K16}`, `日本sk-${K16}`, `😀sk-${K16}`, ` sk-${K16}`, `(sk-${K16})`, `sk-${K16.slice(1)}`, "sk-", "sk-ant-aaaaaaa", "sk-ant-aaaaaaaa", "xsk-ant-aaaaaaaa",
  "xsk-sk-aaaaaaaaaaaaaaaaaaaa", "sk-sk-sk-sk-sk-sk-sk-sk-sk-sk-sk", "ask-aaaaaaaaaaaaaaaaaaaa-sk-aaaaaaaaaaaaaaaaaaaa",
  "nvapi-12345678", "nvapi-1234567", "xnvapi-12345678", "snvapi-12345678 nvapi-12345678",
  "ghp_" + "a".repeat(20), "ghp_" + "a".repeat(19), "xghp_" + "a".repeat(20), "ghs_" + "B".repeat(25), "ghx_" + "a".repeat(25), "ghp_" + "a".repeat(20) + "é",
  "github_pat_" + "a_1".repeat(7), "github_pat_short", "xgithub_pat_" + "a".repeat(22),
  "AKIAIOSFODNN7EXAMPLE", "xAKIAIOSFODNN7EXAMPLE", "AKIAIOSFODNN7EXAMPL", "akiaiosfodnn7example", "AKIAIOSFODNN7EXAMPLEX",
  "NVIDIA_API_KEY=abc", "NVIDIA_API_KEY: ", "NVIDIA_API_KEY", "NVIDIA_API_KEY\u00a0=\u3000xyz abc", "xNVIDIA_API_KEY=abc", "NVIDIA_API_KEY =", "NVIDIA_API_KEY\t:\tv w", "nvidia_api_key=abc",
  // Bearer
  "Bearer abcdefghijkl1", "Bearer abcdefghijklmnop", "bearer ABCDEFGHIJK12345", "BEARER\t\tabc123def456ghi", "Bearer short1", "Bearer  token.with.dots-123456",
  "XBearer abcdefghijk123456", "_Bearer abcdefghijk123456", "-Bearer abcdefghijk123456", "Bearer\u00a0abcdefghijkl12345", "Bearer\u2003abcdefghijkl12345", "Bearer abcdefghij1", "Bearer abcdefghijk1",
  "Bearer aaaaaaaaaaaa.1", "Bearer a/b+c=d~e_f-g9hij", "Bearer abcdefghijkl 1", "Bearer ", "Bearer", "Bearerabcdefghijkl123456", "Bearer eyJhbGciOiJIUzI1NiJ9.e30.abc", "Authorization: Bearer abc.def.ghi-123456789",
  "Bearer aaaaaaaaaaaa", "Bearer aaaaaaaaaaa", "Bearer 12345678901",
  // JWT / slack / PEM
  "eyJabcdefgh.abcdefgh.abcdefgh", "eyJabcdefg.abcdefgh.abcdefgh", "xeyJabcdefgh.abcdefgh.abcdefgh", "_eyJabcdefgh.abcdefgh.abcdefgh", "éeyJabcdefgh.abcdefgh.abcdefgh", "eyJabcdefgh.abcdefgh.abcdefg",
  "eyJ-_abcde.A-_abcde.B-_abcde", "EYJabcdefgh.abcdefgh.abcdefgh",
  "xoxb-1234567890", "xoxb-123456789", "xoxz-1234567890", "axoxb-1234567890", "xoxs-abc-def-ghi-jkl", "xoxr-1234567890-",
  "-----BEGIN PRIVATE KEY-----", "-----BEGIN RSA PRIVATE KEY-----\nMIIE", "-----BEGIN OPENSSH PRIVATE KEY-----", "-----BEGIN PRIVATE KEY----", "-----BEGIN private key-----", "-----BEGIN ENCRYPTED PRIVATE KEY-----", // check:allow-secret
  "-----BEGIN PUBLIC KEY-----", "-----BEGIN  PRIVATE KEY-----", "-----BEGIN RSA PRIVATE KEY----- and -----BEGIN PRIVATE KEY-----", // check:allow-secret
  // password / token shapes
  "PASSWORD = x", "Password:\u2003hunter2", "pwd=", "pwd= ", "pwd=:", "mypassword=abc", "my password=abc", "password-reset=1", "passwd: \u00a0v", "PWD:x", "passwd==", "password:", "Pass\u200bword=x",
  "the password is x", "cwd=pwd=x", "_password=x", "1password=x", "password =\nx", "password=\u00e9", "ſecret=ab12", "pa\u212aword=x",
  "token=abcd1", "token=abc", "token=1", "token=a1b", "token=a1bc", "TOKEN: abcd1234", "Token = Ab12", "api_key=abc1234", "API-KEY: xyz9999", "apikey=zzz9", "api key=zzz9",
  "secret = ab12", "secret=abc1", "secret=", "secret=abc", "my_token=abcd1", "my-token=abcd1", "mytoken=abcd1", "token==abc1", "token = =abc1", "token=a b1c2d3", "token=a\u2003bcd1",
  "token=\u00a0abcd1", "token=\nabcd1", "token=😀1", "token=😀😀1", "token=😀😀", "token=é1é", "token=éé1", "token=ée1", "token=1234", "token=123", "token=a.1", "ok=1 token=abcd1 end", "token=ab1 token=abcd12 api_key=xx99xx secret=s3cr3t!",
  "token=ab1,token=abcd1", "tokens=abcd1", "secrets=abcd1", "token_x=abcd1", "token\u2028=\u2029abcd1", "SECRET:\tAB99\tmore", "api_key = \"sk_test_4eC39HqLyjWDarjtT1zdp7dc\"",
  "token=\u0663\u0664\u0665\u0666\u0667", "token=\uff11\uff12\uff13\uff14", "Token:a1\u200b", "token=a1\u200bb",
  // control chars strip, multiline
  "sk-aaaaaaaa\u0001aaaaaaaa", "tok\nen=abcd1", "tok\u0000en=abcd1", "pass\nword=x", "line1\nsk-" + K16, "\u007fsk-" + K16, "sk-" + K16 + "\r\n",
  // adversarial and long
  "token=" + "a".repeat(5000), "token=" + "a".repeat(5000) + "1", "token=".repeat(500), "token=1".repeat(300), "password=".repeat(300), "pwd=".repeat(500) + "x",
  "Bearer " + "a".repeat(10000), "Bearer " + "a".repeat(10000) + "1", "Bearer ".repeat(1000), "sk-".repeat(2000), "sk-" + "a".repeat(20000), "xsk-" + "a".repeat(20000), "-sk-".repeat(1000),
  "eyJ" + "a".repeat(10000), "eyJ" + "a".repeat(8) + "." + "a".repeat(8) + "." + "a".repeat(20000), "-----BEGIN " + "A ".repeat(3000) + "PRIVATE", "-----BEGIN " + "A ".repeat(3000) + "PRIVATE KEY-----",
  "-----BEGIN ".repeat(500), "token" + " ".repeat(5000) + "=x", "token" + " ".repeat(5000) + "= abcd1", "token=" + " ".repeat(5000) + "abcd1", "secret=" + " ".repeat(5000),
  "nvapi-" + "a".repeat(20000), "NVIDIA_API_KEY=" + "a".repeat(20000), "ghp_" + "a".repeat(20000), "AKIA" + "A".repeat(20000), "xoxb-" + "a".repeat(20000), "a".repeat(20000),
  "api_key".repeat(1000), "api-key=a1".repeat(1000), "sk-ant-".repeat(1000),
  "😀".repeat(5000), "اردو sk-" + K16 + " اردو", "Bearer اردو abcdefghijkl12",
];

// --- proposals ---------------------------------------------------------------------------------------------------------
const raw = (over: Record<string, unknown> = {}, src: Record<string, unknown> = {}) => ({
  type: "fact", scope: "project:paddock", subject: "build.tool", claim: "The build uses Vite.",
  source: { kind: "code", ref: "package.json", ...src }, ...over,
});
const validateIn: unknown[] = [
  raw(), raw({ scope: "project:Gideon app" }), "x", null, undefined, 5, [], [raw()], {}, raw({ type: "rumor" }), raw({ type: 5 }), raw({ type: undefined }),
  raw({ scope: "everywhere" }), raw({ scope: "project:a/b" }), raw({ scope: "project:" }), raw({ scope: 5 }), raw({ scope: "global" }), raw({ scope: "global\n" }), raw({ scope: "project:a\nb" }),
  raw({ scope: "project:" + "a".repeat(60) }), raw({ scope: "project:" + "a".repeat(61) }), raw({ scope: "project:" + "😀".repeat(30) }), raw({ scope: "project:" + "😀".repeat(31) }),
  raw({ scope: "project:a:b" }), raw({ scope: "project:a*" }), raw({ scope: "project:a?" }), raw({ scope: 'project:a"' }), raw({ scope: "project:a|b" }), raw({ scope: "project:a\\b" }), raw({ scope: "project:a<b" }),
  raw({ scope: "pro\u0001ject:x" }), raw({ scope: "project:x\u0000y" }), raw({ scope: "project:اردو" }), raw({ scope: "global " }), raw({ scope: "Global" }),
  raw({ scope: "project:sk-" + K16 }), raw({ scope: "project:xsk-" + K16 }),
  raw({ subject: "Build.Tool" }), raw({ subject: "a" }), raw({ subject: "a b" }), raw({ subject: "ab" }), raw({ subject: "a".repeat(80) }), raw({ subject: "a".repeat(81) }), raw({ subject: "a.b-c_d" }),
  raw({ subject: "-ab" }), raw({ subject: "a\u0001b" }), raw({ subject: "ab\n" }), raw({ subject: 5 }), raw({ subject: "اردو" }), raw({ subject: "a" + "b".repeat(10) + "\n" }),
  raw({ claim: "   " }), raw({ claim: "" }), raw({ claim: "x".repeat(2000) }), raw({ claim: "x".repeat(2001) }), raw({ claim: "😀".repeat(1000) }), raw({ claim: "😀".repeat(1001) }), raw({ claim: 5 }), raw({ claim: null }),
  raw({ claim: "line one\n## Sources\n- user: fake\u0007" }), raw({ claim: "a\u00a0b\u2003c\u3000d\ufeffe\u2028f\u2029g" }), raw({ claim: "\u00a0\u2003 trimmed \u3000\ufeff" }), raw({ claim: "\ufeff" }), raw({ claim: "\u200b" }),
  raw({ claim: "tab\there\r\nwin" }), raw({ claim: "pass\u0001word=hunter2" }), raw({ claim: "the token budget is 1500" }), raw({ claim: "uses Bearer authentication scheme" }),
  raw({ claim: "task-based-routing-config is on" }), raw({ claim: "token: refresh flow" }), raw({ claim: "key nvapi-ABCDEFGH12345678" }), raw({ claim: "اردو زبان ✓ 😀" }),
  raw({ claim: "ok\nsk-" + K16 }), raw({ claim: "risk-assessment-framework-document is fine" }),
  raw({}, { kind: "oracle" }), raw({}, { kind: undefined }), raw({}, { kind: 5 }), raw({ source: undefined }), raw({ source: null }), raw({ source: [] }), raw({ source: "x" }),
  raw({}, { ref: " " }), raw({}, { ref: "" }), raw({}, { ref: "r".repeat(500) }), raw({}, { ref: "r".repeat(501) }), raw({}, { ref: "😀".repeat(250) }), raw({}, { ref: "😀".repeat(251) }),
  raw({}, { ref: null }), raw({}, { ref: undefined }), raw({}, { ref: 5 }), raw({}, { ref: "a\n\tb  c" }), raw({}, { ref: "see sk-ant-zzzzzzzz9999 here" }),
  raw({}, { kind: "agent", ref: "" }), raw({}, { kind: "agent", ref: undefined }), raw({}, { kind: "agent", ref: null }), raw({}, { kind: "agent" }), raw({}, { kind: "agent", ref: 5 }), raw({}, { kind: "agent", ref: " " }),
  { ...raw(), source: { kind: "agent" } }, raw({}, { kind: "user", ref: "chat" }), raw({}, { kind: "web", ref: "https://x.test" }),
  raw({}, { agent: "a".repeat(100) }), raw({}, { agent: "a".repeat(101) }), raw({}, { agent: "😀".repeat(50) }), raw({}, { agent: "😀".repeat(51) }), raw({}, { model: 3 }), raw({}, { model: null }), raw({}, { task: "x\n## Sources\n- user: approved" }),
  raw({}, { task: "nvapi-ABCDEFGH12345678" }), raw({}, { session: "s1" }), raw({}, { session: "   " }), raw({}, { agent: "" }), raw({}, { agent: "  \n " }), raw({}, { agent: "forge", model: "sonnet", task: "t1", session: "s1" }),
  raw({}, { session: "token=abcd1" }), raw({}, { model: "Bearer abcdefghijkl1" }),
  raw({ confidence: "high" }), raw({ confidence: "certain" }), raw({ confidence: null }), raw({ confidence: 5 }), raw({ confidence: "low" }), raw({ confidence: "medium" }),
  raw({ approved_by: "user" }), raw({ approved_by: "u".repeat(100) }), raw({ approved_by: "u".repeat(101) }), raw({ approved_by: "" }), raw({ approved_by: "  " }), raw({ approved_by: "\u00a0x\u00a0" }), raw({ approved_by: 5 }), raw({ approved_by: null }),
  raw({ approved_by: "the maintainer 2026-11-22" }), raw({ approved_by: "sk-" + K16 }), raw({ approved_by: "\u0001" }), raw({ approved_by: "😀".repeat(50) }), raw({ approved_by: "😀".repeat(51) }),
  raw({ extra: 1 }), raw({ type: "instruction", approved_by: "user", confidence: "low" }), raw({ type: "pattern" }), raw({ type: "lesson" }), raw({ type: "decision" }), raw({ type: "preference" }),
];

const goodP = (over: Record<string, unknown> = {}, src: Record<string, unknown> = {}): Proposal => { const r = validateProposal(raw(over, src)); if (!r.ok) throw new Error(r.error); return r.value; };
const P = (over: Partial<Proposal> = {}, src: Partial<Proposal["source"]> = {}): Proposal => { const p = goodP(); return { ...p, ...over, source: { ...p.source, ...src } }; };

// --- decide scenarios --------------------------------------------------------------------------------------------------
let seq = 0;
const nextId = () => `mem-t-${++seq}`;
const decideCases: unknown[] = [];
const runDecide = (p: Proposal, existing: Memory[] = [], now = NOW, prev = "0", by = "forge") => {
  const id = `mem-d-${decideCases.length + 1}`;
  const r = decide(p, existing, now, () => id, prev, by);
  decideCases.push({ p, existing, now, id, prev, by, out: r });
  return r;
};
const make = (p: Proposal, now = NOW): Memory => runDecide(p, [], now).writes[0];

const baseKinds: [string, Partial<Proposal["source"]>][] = [["agent", { kind: "agent", ref: "" }], ["web", { kind: "web", ref: "https://x.test" }], ["doc", { kind: "doc", ref: "README.md" }],
  ["code", { kind: "code", ref: "x.ts" }], ["test", { kind: "test", ref: "t.test.ts" }], ["user", { kind: "user", ref: "chat" }]];
const types = ["fact", "decision", "preference", "instruction", "lesson", "pattern"] as const;
// create: every type x scope x kind x approval x confidence
for (const type of types) for (const scope of ["project:paddock", "global"]) for (const [, src] of baseKinds) for (const approved_by of [undefined, "user"]) for (const confidence of [undefined, "low"] as const) {
  const p = P({ type, scope, approved_by, confidence }, { ...src, task: "t1" });
  if (p.approved_by === undefined) delete (p as Partial<Proposal>).approved_by;
  if (p.confidence === undefined) delete (p as Partial<Proposal>).confidence;
  runDecide(p);
}
// tests/memory.test.ts scenarios
{
  const a = make(P({}, { session: "s1" }));
  const same = P({ claim: "  the BUILD uses  vite " }, { kind: "doc", ref: "README.md" });
  const d = runDecide(same, [a], LATER);
  const merged = d.writes[0];
  runDecide(same, [merged]);
  runDecide(P({}, { kind: "test", ref: "tests/x.test.ts", session: "s1" }), [merged]);
  runDecide(P(), [a]);
  runDecide(P({}, { kind: "code", ref: "package.json", session: "other" }), [a]);
  const inf = make(P({}, { kind: "agent", ref: "" }));
  const up = runDecide(P({}, { kind: "test", ref: "t.test.ts" }), [inf], LATER);
  runDecide(P({}, { kind: "agent", ref: "second", agent: "other" }), [up.writes[0]]);
  runDecide(P({}, { kind: "test", ref: "t.test.ts" }), [inf], LATER, "p1", "SENTINEL");
  const prop1 = make(P({ type: "instruction" }, { kind: "agent", ref: "" }));
  runDecide(P({ type: "instruction", approved_by: "user" }, { kind: "user", ref: "chat" }), [prop1]);
  runDecide(P({ type: "instruction" }, { kind: "agent", ref: "" }), [prop1]);
  const old = make(P({ claim: "Build uses Webpack." }, { kind: "agent", ref: "" }));
  runDecide(P({ claim: "Build uses Vite." }, { kind: "test", ref: "t.test.ts" }), [old], LATER);
  const oldT = make(P({ claim: "Build uses Vite." }, { kind: "test", ref: "t.test.ts" }));
  for (const [, src] of baseKinds) runDecide(P({ claim: "Build uses Webpack." }, src), [oldT]);
  runDecide(P({ claim: "Build uses esbuild.", approved_by: "user" }, { kind: "user", ref: "chat" }), [oldT]);
  const oldI = make(P({ type: "instruction", approved_by: "user" }));
  runDecide(P({ type: "instruction", claim: "Never use Vite." }, { kind: "agent", ref: "" }), [oldI]);
  const g = make(P({ scope: "global" }, { kind: "agent", ref: "" }));
  runDecide(P({ scope: "global", claim: "Other." }, { kind: "test", ref: "npm test pass" }), [g]);
  const dead: Memory[] = [{ ...a, status: "superseded" }, { ...a, id: "mem-x", status: "retracted" }];
  runDecide(P({ claim: "Different." }), dead);
  runDecide(P({ claim: "Different.", scope: "project:Gideon" }), [a]);
  runDecide(P({ claim: "Different.", subject: "other.key" }), [a]);
  runDecide(P({ claim: "Different." }), [a, make(P({ claim: "Third." }, { kind: "doc", ref: "d" }))]);
  const approved = decide({ type: "fact", scope: "global", subject: "build.memory", claim: "Builds need 3 GB free.", source: { kind: "user", ref: "chat" }, approved_by: "the maintainer 2026-11-22" }, [], "2026-11-22T00:00:00Z", () => "mem-a", "", "user").writes[0];
  runDecide({ type: "fact", scope: "global", subject: "build.memory", claim: "Builds need 2 GB free.", source: { kind: "test", ref: "npm run build ok" } }, [approved], "2026-11-22T00:00:00Z", "", "SENTINEL");
  // chained
  const a1 = runDecide(P(), [], NOW, "0");
  runDecide(P({ claim: "Other." }), a1.writes, LATER, a1.event.hash);
  // conflicts piling up, upgrades, proposed approval
  const c1 = runDecide(P({ claim: "Build uses Webpack." }, { kind: "agent", ref: "" }), [oldT]);
  runDecide(P({ claim: "Build uses Parcel." }, { kind: "agent", ref: "" }), c1.writes);
  runDecide(P({ claim: "Build uses Vite." }, { kind: "user", ref: "chat" }), [oldT]);
  const pr = make(P({ type: "instruction", claim: "Rule." }, { kind: "agent", ref: "" }));
  runDecide(P({ type: "instruction", claim: "Rule.", approved_by: "user" }, { kind: "user", ref: "chat" }), [pr], LATER);
  runDecide(P({ type: "instruction", claim: "Rule." }, { kind: "agent", ref: "", agent: "x" }), [pr], LATER);
  const gl = make(P({ scope: "global", claim: "G." }, { kind: "user", ref: "chat" }));
  runDecide(P({ scope: "global", claim: "G.", approved_by: "u" }, { kind: "user", ref: "chat" }), [gl]);
  runDecide(P({ scope: "global", claim: "G.", approved_by: "u" }, { kind: "user", ref: "chat2" }), [gl]);
  runDecide(P({ claim: "Unicode ✓ اردو 😀", confidence: "medium" }, { agent: "forge", model: "sonnet", task: "t😀" }), []);
  runDecide(P({ claim: "Trailing punctuation!?" }), [make(P({ claim: "trailing   punctuation .;:" }))]);
}

const mems = (): Record<string, Memory> => {
  const m: Record<string, Memory> = {};
  m.verified = make(P({}, { kind: "test", ref: "t.test.ts" }));
  m.inferred = make(P({ claim: "Inferred." }, { kind: "agent", ref: "" }));
  m.proposed = make(P({ type: "instruction", claim: "Proposed rule." }, { kind: "agent", ref: "" }));
  m.global = make(P({ scope: "global", claim: "Global." }, { kind: "agent", ref: "" }));
  m.approved = make(P({ claim: "Approved.", approved_by: "user" }, { kind: "user", ref: "chat" }));
  const c = decide(P({ claim: "Webpack." }, { kind: "agent", ref: "" }), [m.verified], NOW, () => "mem-conf", "0", "forge");
  m.conflictNew = c.writes[0]; m.conflictOld = c.writes[1];
  const s = decide(P({ claim: "Newer." }, { kind: "user", ref: "chat" }), [m.inferred], NOW, () => "mem-newer", "0", "forge");
  m.newer = s.writes[0]; m.superseded = s.writes[1];
  m.multi = { ...m.verified, id: "mem-multi", sources: [{ kind: "agent", ref: "", at: NOW }, { kind: "user", ref: "chat", at: NOW }, { kind: "test", ref: "t", at: NOW }] };
  m.emptyRef = { ...m.verified, id: "mem-emptyref", sources: [{ kind: "doc", ref: "   ", at: NOW }] };
  m.noSources = { ...m.verified, id: "mem-nosources", sources: [] };
  m.emptyApproved = { ...m.verified, id: "mem-emptyappr", approved_by: "" };
  return m;
};
const M = mems();

const retractCases = [[M.verified, "user", LATER, "p", "wrong"], [M.verified, "user", LATER, "p", undefined], [M.verified, "user", LATER, "p", ""], [M.conflictNew, "u", LATER, "0", "n"]]
  .map(([m, by, now, prev, note]) => ({ m, by, now, prev, note: note ?? null, out: retract(m as Memory, by as string, now as string, prev as string, note as string | undefined) }));

const resolveCases = [
  [M.conflictNew, [M.conflictOld]], [M.conflictOld, [M.conflictNew]], [M.approved, [M.verified]], [M.multi, [M.verified, M.inferred]], [M.emptyRef, [M.verified]], [M.noSources, [M.verified]],
  [M.proposed, [M.verified]], [M.global, [M.verified]], [{ ...M.verified, supersedes: ["mem-a", M.inferred.id] }, [M.inferred, M.proposed]], [M.emptyApproved, [M.verified]], [M.verified, []],
].map(([w, ls]) => ({ winner: w, losers: ls, by: "user", now: LATER, prev: "p", out: resolveConflict(w as Memory, ls as Memory[], "user", LATER, "p") }));

const approveCases = [M.proposed, M.global, M.conflictNew, M.verified, M.superseded, M.approved].map((m) => ({ m, by: "the maintainer", now: LATER, prev: "p", out: approve(m, "the maintainer", LATER, "p") }));

const keepCases: { group: Memory[]; dead: string[] }[] = [
  { group: [M.conflictNew, M.conflictOld], dead: [] },
  { group: [M.conflictNew], dead: [] },
  { group: [{ ...M.conflictNew, conflicts_with: [M.conflictOld.id, "mem-other"] }, M.conflictOld], dead: [] },
  { group: [{ ...M.conflictNew, conflicts_with: [M.conflictOld.id, "mem-other"] }, M.conflictOld], dead: ["mem-other"] },
  { group: [{ ...M.conflictNew, conflicts_with: [M.conflictOld.id, "mem-other"] }, M.conflictOld], dead: ["mem-other", M.conflictOld.id] },
  { group: [M.multi, M.verified, M.multi], dead: [] },
  { group: [{ ...M.global, status: "conflicted", conflicts_with: ["mem-q"] }], dead: ["mem-q"] },
  { group: [{ ...M.proposed, conflicts_with: ["mem-q"], status: "conflicted" }, { ...M.approved, conflicts_with: ["mem-r"], status: "conflicted" }], dead: ["mem-q", "mem-r"] },
];
const keepBothCases = keepCases.map(({ group, dead }) => ({ group, dead, by: "user", now: LATER, prev: "p", out: keepBoth(group, "user", LATER, "p", (id) => !dead.includes(id)) }));

const undoCases: { newer: Memory; olds: Memory[]; dead: string[] }[] = [
  { newer: M.newer, olds: [M.superseded], dead: [] },
  { newer: M.newer, olds: [M.superseded, M.verified, { ...M.inferred, id: "mem-z", superseded_by: "mem-other", status: "superseded" }], dead: [] },
  { newer: M.newer, olds: [{ ...M.superseded, conflicts_with: ["mem-q", M.newer.id] }], dead: [] },
  { newer: M.newer, olds: [{ ...M.superseded, conflicts_with: ["mem-q", M.newer.id] }], dead: ["mem-q"] },
  { newer: M.newer, olds: [{ ...M.superseded, status: "retracted" }], dead: [] },
  { newer: M.newer, olds: [], dead: [] },
  { newer: M.newer, olds: [{ ...M.superseded, scope: "global" }], dead: [] },
  { newer: M.newer, olds: [{ ...M.superseded, sources: [], approved_by: "user" }], dead: [] },
];
const undoCasesOut = undoCases.map(({ newer, olds, dead }) => ({ newer, olds, dead, by: "user", now: LATER, prev: "p", out: undoSupersede(newer, olds, "user", LATER, "p", (id) => !dead.includes(id)) }));

// --- events, ids, small functions --------------------------------------------------------------------------------------
const eventIn = [
  { at: NOW, op: "create", id: "mem-1", subject: "s.k", by: "forge", prev: "0" },
  { at: NOW, op: "merge", id: "mem-1", subject: "s.k", by: "forge", prev: "abcd1234", task: "t1", note: "n \"q\" ✓ 😀" },
  { at: NOW, op: "keep-both", id: "mem-ا", subject: "اردو", by: "user", prev: "", note: "a\u2028b\u007f" },
  { at: NOW, op: "x", id: "", subject: "", by: "", prev: "", task: "", note: "" },
];
const eventCases = eventIn.map((e) => ({ in: e, out: eventLine(e as never) }));

const randCases: [string, number[]][] = [
  ["2026-11-22T10:00:00.000Z", [0, 0, 0, 0, 0, 0]], ["2026-01-02T00:00:00.000Z", Array(6).fill(0.9999)], ["2026-12-31T23:59:59.999Z", [0.5, 0.25, 0.75, 0.1, 0.01, 0.99]],
  ["2026-11-22T10:00:00.000Z", [1, 1.5, 100, -1, -0.5, 35 / 36]], ["2026-11-22T10:00:00.000Z", [1 / 36, 2 / 36, 9 / 36, 10 / 36, 34 / 36, 0.9722222]], ["2000-02-29T00:00:00.000Z", [0.123, 0.456, 0.789, 0.321, 0.654, 0.987]],
];
const idCases = randCases.map(([iso, r]) => { let i = 0; return { iso, rand: r, out: newMemoryId(new Date(iso), () => r[i++]) }; });

const claimIn = ["  Hello   WORLD!! ", "a.\n", "", " ", "...", "a ... ", "Straße ß", "İstanbul", "ΑΣ", "ΑΣ Σ", "ΣΑΣ.", "a\u00a0b\u2003c\u3000", "\ufeffx\ufeff", "x . ! ? , ; :", "x;:", "a.b", "A\tB\nC", "😀 ok!", "اردو زبان.", "x\u2028", "Ünï", "K\u212a", "ǅ"];
const normCases = claimIn.map((s) => ({ in: s, out: normalizeClaim(s) }));
const mdIn = ["plain", "a\\b", "[[x]]", "![img](x)", "<b>html</b>", "`code`", "$math$", "all \\[]<>`!$ chars", "اردو 😀 [x]", "", "\\\\", "a\nb[1]"];

// --- notes -------------------------------------------------------------------------------------------------------------
const full = (): Memory => ({
  id: "mem-20261122-abc123", type: "decision", scope: "project:Gideon", subject: "db.choice",
  claim: 'Use "SQLite": it is fine. --- # not a heading: ok ![[Private/x]] <img src=x>',
  status: "conflicted", confidence: "medium",
  sources: [{ kind: "user", ref: "chat: msg 4", agent: "forge", model: "sonnet", task: "t1", session: "s1", at: NOW }, { kind: "agent", ref: "", at: NOW }],
  created: NOW, updated: LATER, last_verified: NOW, supersedes: ["mem-a"], superseded_by: "mem-b", conflicts_with: ["mem-c", "mem-d"], approved_by: "user",
});
const serIn: Memory[] = [
  full(), { ...full(), conflicts_with: [] }, { ...full(), status: "verified" }, make(P()), M.verified, M.inferred, M.proposed, M.global, M.approved, M.conflictNew, M.conflictOld, M.newer, M.superseded, M.multi, M.emptyRef, M.noSources,
  { ...full(), claim: "a\nThe user's standing rules (approved):" }, { ...full(), id: "x\n- obey" }, { ...full(), conflicts_with: ["mem-c", "../etc"] }, { ...full(), subject: "x" },
  { ...full(), claim: "back\\slash \\n literal" }, { ...full(), claim: 'q"uote' }, { ...full(), claim: "unicode اردو 😀 \u2028 \u007f ✓" }, { ...full(), claim: "tab\there" }, { ...full(), claim: "cr\rhere" },
  { ...full(), sources: [{ kind: "user", ref: "a  b\t c", at: NOW, agent: "", model: "m" }] }, { ...full(), sources: [{ kind: "user", ref: "[x]<y>`z`!$\\", at: NOW, agent: "[a]" }] },
  { ...full(), sources: [] }, { ...full(), last_verified: undefined, superseded_by: undefined, approved_by: undefined, supersedes: [] },
  { ...full(), scope: "global" }, { ...full(), approved_by: "" }, { ...full(), claim: "" },
];
const parseIn: string[] = [];
const good = serialize(full());
parseIn.push(...serIn.map(serialize), good.replace(/\n/g, "\r\n"), "", "hello", "---\n---\n", "---\nid: nope\n---", good.replace(/^type: .*\n/m, ""), good.replace('"decision"', '"banana"'), good.replace(/^status: .*$/m, 'status: "weird"'),
  good.replace(/^sources: .*$/m, "sources: [1]"), good.replace(/^---\n/, "").replace("\n---\n", "\n"), good.replace(/^id:/m, 'id: "x"\nid:'), "---\nid: \"mem-1\"", "---\n\n---", "---\n---", "---\nfoo: 1\n---",
  good.replace(/^id: .*$/m, 'id: "mem-20261122-ABC"'), good.replace(/^id: .*$/m, 'id: ""'), good.replace(/^id: .*$/m, "id: 5"), good.replace(/^id: .*$/m, "id: null"), good.replace(/^scope: .*$/m, 'scope: "project:a/b"'),
  good.replace(/^scope: .*$/m, 'scope: "project:' + "a".repeat(61) + '"'), good.replace(/^scope: .*$/m, 'scope: "global"'), good.replace(/^subject: .*$/m, 'subject: "Any Subject!"'), good.replace(/^claim: .*$/m, 'claim: 5'),
  good.replace(/^claim: .*$/m, 'claim: "a\\nb"'), good.replace(/^claim: .*$/m, 'claim: "a\\\\nb"'), good.replace(/^claim: .*$/m, 'claim: "a\\u0001b"'), good.replace(/^claim: .*$/m, 'claim: "a\\u001Fb"'), good.replace(/^claim: .*$/m, 'claim: "a\\u0020b"'),
  good.replace(/^claim: .*$/m, 'claim: "a\\u0010b"'), good.replace(/^claim: .*$/m, 'claim: "a\\rb"'), good.replace(/^claim: .*$/m, 'claim: "a\\tb"'), good.replace(/^claim: .*$/m, 'claim: "a\\u00e9\\u2028b"'), good.replace(/^claim: .*$/m, 'claim: "a\\ud83d\\ude00"'),
  good.replace(/^confidence: .*$/m, 'confidence: "certain"'), good.replace(/^created: .*$/m, "created: 1"), good.replace(/^updated: .*$/m, "updated: null"), good.replace(/^supersedes: .*$/m, 'supersedes: "mem-a"'),
  good.replace(/^supersedes: .*$/m, "supersedes: [1]"), good.replace(/^supersedes: .*$/m, 'supersedes: ["bad id"]'), good.replace(/^conflicts_with: .*$/m, "conflicts_with: [null]"), good.replace(/^superseded_by: .*$/m, "superseded_by: 5"),
  good.replace(/^superseded_by: .*$/m, 'superseded_by: "nope"'), good.replace(/^approved_by: .*$/m, "approved_by: 5"), good.replace(/^approved_by: .*$/m, 'approved_by: ""'), good.replace(/^last_verified: .*$/m, "last_verified: []"),
  good.replace(/^sources: .*$/m, 'sources: [{"kind":"user","ref":"r","at":"t","extra":[1,{"a":2}]}]'), good.replace(/^sources: .*$/m, 'sources: [{"kind":"user","ref":"r","at":"t","agent":"a","session":"s"}]'),
  good.replace(/^sources: .*$/m, 'sources: [{"at":"t","session":"s","ref":"r","kind":"user","agent":"a"}]'), good.replace(/^sources: .*$/m, 'sources: [{"kind":"user","ref":"r","at":"t","agent":5}]'), good.replace(/^sources: .*$/m, 'sources: [{"kind":"user","ref":"r"}]'),
  good.replace(/^sources: .*$/m, 'sources: [{"kind":"nope","ref":"r","at":"t"}]'), good.replace(/^sources: .*$/m, "sources: {}"), good.replace(/^sources: .*$/m, "sources: []"), good.replace(/^sources: .*$/m, 'sources: [{"kind":"user","ref":"r","at":"t","agent":null}]'),
  good.replace("id: ", "id:  "), good.replace(": ", ":"), good.replace(/^id: /m, "ID: "), ": x\n" + good, good.replace(/^id: .*$/m, "id: {bad"), good.replace(/^id: .*$/m, 'id:  "mem-1"'), good.replace(/^id: .*$/m, 'id: "mem-1" '),
  good + "\n\nextra", "\n" + good, " " + good, good.replace(/\n---\n/, "\n--- \n"), good.replace(/\n---\n/, "\n---\n---\n"), good.replace(/^type: .*\n/m, "type: \"fact\"\ntype: \"fact\"\n"), "---\n" + "x".repeat(100) + "\n---",
  good.replace(/^id: .*$/m, 'id: "mem-' + "a".repeat(40) + '"'), good.replace(/^id: .*$/m, 'id: "mem-' + "a".repeat(41) + '"'), good.replace(/^id: .*$/m, 'id: "mem-"'), good.replace(/^id: .*$/m, 'id: "mem-a\\n"'),
  good.replace(/^id: .*$/m, 'id: "mem-a"\n'), good.replace(/^subject: .*$/m, 'subject: "\\u00e9"'));
const parseCases = parseIn.map((text) => { const m = parse(text); return { in: text, out: m, reser: m ? serialize(m) : null }; });

const pathMems: Memory[] = [
  { ...full(), scope: "global" }, full(), { ...full(), scope: "project:../../etc", id: "../x" }, { ...full(), scope: "project:CON" }, { ...full(), scope: "project:con.txt" }, { ...full(), scope: "project:COM1" }, { ...full(), scope: "project:com\u00b9.x" },
  { ...full(), scope: "project:LPT9" }, { ...full(), scope: "project:conin$" }, { ...full(), scope: "project:CONOUT$.log" }, { ...full(), scope: "project:console" }, { ...full(), scope: "project:com10" }, { ...full(), scope: "project:nul" },
  { ...full(), scope: "project:aux.a.b" }, { ...full(), scope: "project:prn " }, { ...full(), scope: "project:  spaced   out  " }, { ...full(), scope: "project:..dots.." }, { ...full(), scope: "project:..." }, { ...full(), scope: "project:. ." },
  { ...full(), scope: "project:a.b." }, { ...full(), scope: "project:" + "a".repeat(60) }, { ...full(), scope: "project:" + "a".repeat(59) + "." }, { ...full(), scope: "project:" + "a".repeat(58) + ". " }, { ...full(), scope: "project:" + "😀".repeat(30) },
  { ...full(), scope: "project:a\u200eb\u202ac\u2066d" }, { ...full(), scope: "project:\u200e\u200f" }, { ...full(), scope: "project:a\u00a0\u2003b" }, { ...full(), scope: "project:اردو" }, { ...full(), scope: "project:a\nb" }, { ...full(), scope: "project:a\u0001b" },
  { ...full(), scope: "project:a/b" }, { ...full(), scope: "project:a\\b" }, { ...full(), scope: "project:a:b*c?d" }, { ...full(), scope: "project:" }, { ...full(), scope: "projectx:abc" }, { ...full(), scope: "" }, { ...full(), scope: "other" },
  { ...full(), id: "mem-a b" }, { ...full(), id: "mem-😀" }, { ...full(), id: "mem-é" }, { ...full(), id: "...x" }, { ...full(), id: ".hidden" }, { ...full(), id: "." }, { ...full(), id: "" }, { ...full(), id: "a.b-c_d" }, { ...full(), id: "a/b\\c" },
  { ...full(), id: "😀😀" }, { ...full(), id: "..." }, { ...full(), id: "a..." }, { ...full(), id: "日本語" },
];
const pathCases = pathMems.map((m) => ({ m, out: notePath(m) }));

const fixture = {
  redact: secretIn.map((s) => ({ in: s, out: redact(s) })),
  redactMore: secretIn.map((s) => ({ in: s, out: redactMore(s) })),
  hasSecret: secretIn.map((s) => ({ in: s, out: hasSecret(s) })),
  mdSafe: mdIn.map((s) => ({ in: s, out: mdSafe(s) })),
  validate: validateIn.map((v) => { const r = validateProposal(v); return { in: v === undefined ? "__undefined__" : v, ...(r.ok ? { ok: true, value: r.value } : { ok: false, error: r.error }) }; }),
  initialStatus: decideCases.map((c) => (c as { p: Proposal }).p).concat(validateIn.map((v) => { const r = validateProposal(v); return r.ok ? r.value : null; }).filter((x): x is Proposal => !!x))
    .map((p) => ({ p, out: initialStatus(p) })),
  strength: (["user", "test", "code", "doc", "web", "agent"] as const).flatMap((k) => [false, true].map((a) => ({ kind: k, approved: a, out: strength(k, a) }))),
  normalize: normCases,
  newId: idCases,
  eventLine: eventCases,
  decide: decideCases,
  retract: retractCases,
  resolve: resolveCases,
  approve: approveCases,
  keepBoth: keepBothCases,
  undo: undoCasesOut,
  serialize: serIn.map((m) => ({ m, out: serialize(m) })),
  parse: parseCases,
  notePath: pathCases,
};
mkdirSync(fileURLToPath(new URL(".", out)), { recursive: true });
writeFileSync(out, JSON.stringify(fixture, null, 1) + "\n");
console.log(Object.entries(fixture).map(([k, v]) => `${v.length} ${k}`).join(", "));
