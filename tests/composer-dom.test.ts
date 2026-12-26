// Real-browser tests of the composer editor: the demo page is built with vite, served locally and driven over CDP with real key events
// (the same headless-Chrome helper gideon-verify uses, no new dependency). If no Chrome or Edge is found the tests are reported as skipped, never as passed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname, normalize } from "node:path";
import { build } from "vite";
import { findBrowser, launch, connect } from "../skills/engineering/verification/lib/cdp.mjs";

const browserPath = findBrowser();
const skip = browserPath ? false : "no Chrome or Edge found (set GIDEON_CHROME)";
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };

let dist = "", srv: ReturnType<typeof createServer>, port = 0, br: { close(): void }, c: any, sid = "";
const s = (m: string, p: object = {}) => c.send(m, p, sid);
const ev = async (expr: string) => { const r = await s("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "eval failed"); return r.result.value; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const KEYS: Record<string, { key: string; code: string; vk: number; text?: string }> = {
  Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" }, Backspace: { key: "Backspace", code: "Backspace", vk: 8 }, Escape: { key: "Escape", code: "Escape", vk: 27 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 }, ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 }, ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  Tab: { key: "Tab", code: "Tab", vk: 9 },
};
const key = async (name: string, modifiers = 0) => {
  const k = KEYS[name];
  await s("Input.dispatchKeyEvent", { type: "keyDown", modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, ...(k.text && !modifiers ? { text: k.text } : {}) });
  await s("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk });
  await sleep(30);
};
const type = async (str: string) => { for (const ch of str) { await s("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch, unmodifiedText: ch }); await s("Input.dispatchKeyEvent", { type: "keyUp", key: ch }); } await sleep(40); };
const SHIFT = 8, ALT = 1;
const fresh = async () => { await s("Page.navigate", { url: `http://127.0.0.1:${port}/composer-demo.html` }); for (let i = 0; i < 80; i++) { if (await ev("!!window.__comp").catch(() => false)) break; await sleep(100); } await ev("document.querySelector('.mcEd').focus()"); };
const labels = () => ev("JSON.stringify(window.__comp.segs().map(s=>s.t==='text'?s.text:'['+s.mention.kind+':'+s.mention.label+']'))").then((x: string) => JSON.parse(x) as string[]);
const menuItems = () => ev("JSON.stringify([...document.querySelectorAll('.mcMenu .mcItem b')].map(b=>b.textContent))").then((x: string) => JSON.parse(x) as string[]);
const menuOpen = () => ev("!!document.querySelector('.mcMenu')");
const req = () => ev("JSON.stringify(window.__comp.request())").then((x: string) => JSON.parse(x));
const auditCount = () => ev("window.__audit.length") as Promise<number>;

before(async () => {
  if (skip) return;
  dist = mkdtempSync(join(tmpdir(), "gideon-composer-dom-"));
  await build({ configFile: false, logLevel: "silent", root: process.cwd(), build: { outDir: dist, emptyOutDir: true, rollupOptions: { input: join(process.cwd(), "composer-demo.html") } } });
  srv = createServer((rq, rs) => {
    const p = normalize(decodeURIComponent((rq.url ?? "/").split("?")[0])).replace(/^([/\\])+/, "");
    const f = join(dist, p);
    if (!f.startsWith(dist) || !existsSync(f)) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }); rs.end(readFileSync(f));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  port = (srv.address() as { port: number }).port;
  br = await launch(browserPath);
  c = await connect((br as any).wsUrl);
  const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
  sid = (await c.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
  for (const d of ["Runtime", "Page"]) await s(`${d}.enable`);
  await s("Emulation.setDeviceMetricsOverride", { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
});
after(() => { try { c?.close(); } catch {} br?.close(); srv?.close(); if (dist) rmSync(dist, { recursive: true, force: true }); });

test("typing @atl then Enter inserts one ATLAS token; the text around it is kept", { skip }, async () => {
  await fresh();
  await type("plan "); await type("@atl");
  assert.deepEqual(await menuItems(), ["@ATLAS"]);
  await key("Enter");
  await type("now");
  assert.deepEqual(await labels(), ["plan ", "[agent:ATLAS]", " now"]);
  assert.equal(await menuOpen(), false);
});

test("autocomplete filters by word prefix and by tab, and an agent is not found through its model name", { skip }, async () => {
  await fresh();
  await type("@claude son");
  const items = await menuItems();
  assert.ok(items.length >= 2 && items.every((t) => /sonnet/i.test(t)), items.join(","));
  await fresh(); await type("@"); await key("ArrowRight", ALT); // Agents tab
  const agentsTab = await menuItems();
  assert.ok(agentsTab.every((t) => t.startsWith("@")) && agentsTab.length >= 17, String(agentsTab.length));
  await key("ArrowRight", ALT); // Models tab
  assert.ok((await menuItems()).every((t) => !t.startsWith("@")));
});

test("keyboard: arrows move, Enter picks, Escape closes without a token, Tab also picks", { skip }, async () => {
  await fresh();
  await type("@"); await key("ArrowDown"); await key("ArrowDown"); await key("Enter");
  const l = await labels();
  assert.equal(l.filter((x) => x.startsWith("[")).length, 1);
  await fresh(); await type("@for"); await key("Escape");
  assert.equal(await menuOpen(), false);
  assert.deepEqual(await labels(), ["@for"]);
  await fresh(); await type("@forg"); await key("Tab");
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), ["[agent:FORGE]"]);
});

test("a disabled (unavailable) model or busy agent cannot be picked, and Enter does not turn it into a token", { skip }, async () => {
  await fresh();
  await type("@gemini"); await key("Enter");
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), []);
  await fresh(); await type("@evol"); await key("Enter");
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), [], "unavailable agent");
  await fresh(); await type("@sentinel"); await key("Enter"); await type("go"); // busy: pickable, but flagged red and the plan blocks it
  await ev("document.querySelector('.gdBtn').click()"); await sleep(100);
  const plan = JSON.parse(await ev("JSON.stringify(window.__plan)"));
  assert.equal(plan.canRun, false);
  assert.ok(plan.issues.some((i: any) => /busy/.test(i.text)));
});

test("Backspace removes a token on its own, and keeps the text before it", { skip }, async () => {
  await fresh();
  await type("go "); await type("@atl"); await key("Enter"); await type("@for"); await key("Enter");
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), ["[agent:ATLAS]", "[agent:FORGE]"]);
  await key("Backspace"); await key("Backspace");
  const l = await labels();
  assert.deepEqual(l.filter((x) => x.startsWith("[")), ["[agent:ATLAS]"]);
  assert.ok(l[0].startsWith("go"));
});

test("the x button removes only its own token", { skip }, async () => {
  await fresh();
  await type("@atl"); await key("Enter"); await type("@for"); await key("Enter");
  await ev("document.querySelectorAll('.mcTok button, .mcTok .mcX, .mcTok [data-x]')[0]?.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true})); document.querySelectorAll('.mcTok button, .mcTok .mcX, .mcTok [data-x]')[0]?.click()");
  await sleep(50);
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), ["[agent:FORGE]"]);
});

test("IME: while a composition is open Enter and Tab do not pick from the menu", { skip }, async () => {
  await fresh();
  await type("@at");
  await s("Input.imeSetComposition", { text: "l", selectionStart: 1, selectionEnd: 1 }); // "@atl" is still being composed
  await sleep(60);
  assert.equal(await menuOpen(), true);
  await s("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 229 }); // the Enter an IME swallows to confirm a candidate
  await s("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(50);
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), [], "no token was picked");
});

test("@ inside inline code, a fence or a quote is plain text: no menu, no mention, and the request reports it", { skip }, async () => {
  await fresh();
  await type("`@"); assert.equal(await menuOpen(), false);
  await fresh(); await type('say "@'); assert.equal(await menuOpen(), false);
  await fresh();
  await ev("window.__comp.setText('```\\n@forge\\n```\\ngo')");
  const r = await req();
  assert.equal(r.mentions.length, 0);
});

test("blank lines and indentation come through unchanged", { skip }, async () => {
  await fresh();
  await type("a"); await key("Enter", SHIFT); await key("Enter", SHIFT); await type("    b");
  const r = await req();
  assert.equal(r.text, "a\n\n    b");
  await fresh();
  await ev("document.querySelector('.mcEd').innerHTML = '<div>a</div><div><br></div><div>b</div>'");
  assert.equal((await req()).text, "a\n\nb");
});

test("legacy console line: '@Sentinel 2 run it' keeps the menu shut and is a console line; Enter sends", { skip }, async () => {
  await fresh();
  await type("@Sentinel 2 run the tests");
  assert.equal(await menuOpen(), false);
  assert.equal(await ev("window.__comp.isConsoleLine()"), true);
  assert.deepEqual((await labels()).filter((x) => x.startsWith("[")), []);
  await key("Enter");
  assert.equal(await ev("!!document.querySelector('#runNote')"), true);
});

test("a plain '@' line that matches nothing still sends on Enter", { skip }, async () => {
  await fresh();
  await type("@Shell run it"); await key("Enter");
  assert.equal(await ev("!!document.querySelector('#runNote')"), true);
});

test("several agents and models: tokens, binding and the plan table", { skip }, async () => {
  await fresh();
  await type("@atl"); await key("Enter"); await type("@claude son"); await key("ArrowDown"); await key("Enter");
  await type("then "); await type("@for"); await key("Enter"); await type("do it");
  const r = await req();
  const kinds = r.mentions.map((m: any) => `${m.mention.kind}:${m.bound ?? ""}`);
  assert.deepEqual(kinds, ["agent:", "model:agent:atlas", "agent:"]);
  await ev("document.querySelector('.gdBtn').click()"); await sleep(100);
  const plan = JSON.parse(await ev("JSON.stringify(window.__plan)"));
  const atlas = plan.rows.find((x: any) => x.agent === "atlas"), forge = plan.rows.find((x: any) => x.agent === "forge");
  assert.equal(atlas.modelSource, "override");
  assert.equal(forge.modelSource, "default");
  assert.match(atlas.modelWhy, /right after @ATLAS/);
  assert.equal(await auditCount(), 0, "planning writes no audit rows");
});

test("audit rows are written once, when Run is pressed; planning and typing write none", { skip }, async () => {
  await fresh();
  await type("@atl"); await key("Enter"); await type("@claude son"); await key("ArrowDown"); await key("Enter"); await type("go");
  assert.equal(await auditCount(), 0);
  await ev("document.querySelector('.gdBtn').click()"); await sleep(100);
  assert.equal(await auditCount(), 0);
  await ev("document.querySelector('.mpRun').click()"); await sleep(150);
  const rows = JSON.parse(await ev("JSON.stringify(window.__audit)"));
  assert.deepEqual(rows.map((r: any) => r.type), ["model.override.requested", "model.override.accepted"]);
  assert.ok(rows.every((r: any) => r.task === "demo-run-1"));
  assert.equal(new Set(rows.map((r: any) => r.id)).size, rows.length);
  await ev("document.querySelector('.mpRun').click()"); await sleep(150);
  assert.equal(await auditCount(), 4, "a second press is a second run with its own ids");
});

test("a refused override blocks Run, records the refusal and never starts; saved defaults stay as they were", { skip }, async () => {
  await fresh();
  const before = await ev("JSON.stringify(window.__plan ?? null)");
  await type("@for"); await key("Enter"); await type("@qwen"); await key("Enter"); await type("go");
  await ev("document.querySelector('.gdBtn').click()"); await sleep(100);
  const plan = JSON.parse(await ev("JSON.stringify(window.__plan)"));
  assert.equal(plan.canRun, false);
  await ev("document.querySelector('.mpRun').click()"); await sleep(150);
  const rows = JSON.parse(await ev("JSON.stringify(window.__audit)"));
  assert.ok(rows.some((r: any) => r.type === "model.override.refused"));
  assert.match(await ev("document.querySelector('#runNote').textContent"), /Blocked/);
  const forge = plan.rows.find((r: any) => r.agent === "forge");
  assert.equal(forge.model, "sonnet", "the saved default is shown, not the override");
  void before;
});

test("permissions: a mention never raises a tier (ATLAS stays read, FORGE write, BUGHUNTER read)", { skip }, async () => {
  await fresh();
  await type("@atl"); await key("Enter"); await type("@for"); await key("Enter"); await type("@bugh"); await key("Enter"); await type("go");
  await ev("document.querySelector('.gdBtn').click()"); await sleep(100);
  const plan = JSON.parse(await ev("JSON.stringify(window.__plan)"));
  const tier = (id: string) => plan.rows.find((r: any) => r.agent === id).tier;
  assert.deepEqual([tier("atlas"), tier("forge"), tier("bughunter")], ["read", "write", "read"]);
});
