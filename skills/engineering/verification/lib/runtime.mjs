// Runtime harness: serve the built frontend (dist/), open it in a throwaway headless browser over CDP, collect evidence.
// Scope is the web UI without the Tauri shell. Native commands are absent, so errors that come only from a missing `__TAURI__` are filtered by the budget's ignore list, and the report says so.
// It never starts, attaches to or writes into an installed Gideon or the user's browser profile.
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { findBrowser, launch, connect } from "./cdp.mjs";
import { evaluateRuntime, compareBaseline } from "./runtimecheck.mjs";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm" };

function serve(dist) {
  const srv = createServer((req, res) => {
    const p = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^([/\\])+/, "");
    const f = join(dist, p === "" ? "index.html" : p);
    if (p === "favicon.ico") { res.writeHead(204); res.end(); return; }
    if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f));
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ port: srv.address().port, close: () => srv.close() })));
}

// The UI is written for the Tauri shell. This stub answers every native call with null so the web layer renders in a plain browser.
// It proves the UI loads and navigates; it does not prove any native command works (Rust tests and a real run on Windows do).
const TAURI_STUB = `(()=>{let n=0;const cbs={};window.__TAURI_INTERNALS__={metadata:{currentWindow:{label:"main"},currentWebview:{label:"main",windowLabel:"main"}},transformCallback:(f)=>{const id=++n;cbs[id]=f;return id},unregisterCallback:(id)=>{delete cbs[id]},invoke:async(c)=>{const L=["list_dir","list_files","claude_sessions","claude_session_search","usage_history","claude_session_messages","task_files","console_ports"];if(c==="run_cmd")return{code:1,stdout:"",stderr:"no native shell"};if(L.includes(c))return[];return null},convertFileSrc:(p)=>p};window.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener:()=>{}};})();`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** @returns {Promise<{status:string, reason?:string, metrics?:object, findings?:object[], shots?:string[]}>} */
export async function runRuntime({ root, navIds, budget = {}, baseline = null, outDir }) {
  const dist = join(root, "dist");
  if (!existsSync(join(dist, "index.html"))) return { status: "NOT_RUN", reason: "dist/ is missing; run `npx vite build` first" };
  const browserPath = findBrowser();
  if (!browserPath) return { status: "NOT_RUN", reason: "no Chrome, Edge or Chromium found (set GIDEON_CHROME)" };
  const srv = await serve(dist); let br;
  try {
    br = await launch(browserPath);
    const c = await connect(br.wsUrl);
    const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, p) => c.send(m, p, sessionId);
    const consoleErrors = [], pageErrors = [], failedRequests = [];
    const reqUrl = new Map();
    c.on((m) => {
      if (m.sessionId !== sessionId) return;
      const p = m.params;
      if (m.method === "Runtime.exceptionThrown") pageErrors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? "exception");
      else if (m.method === "Runtime.consoleAPICalled" && p.type === "error") consoleErrors.push(p.args.map((a) => a.value ?? a.description ?? "").join(" "));
      else if (m.method === "Network.requestWillBeSent") reqUrl.set(p.requestId, p.request.url);
      else if (m.method === "Network.loadingFailed" && !p.canceled) failedRequests.push(`${reqUrl.get(p.requestId) ?? p.requestId}: ${p.errorText}`);
      else if (m.method === "Network.responseReceived" && p.response.status >= 400) failedRequests.push(`${p.response.url}: HTTP ${p.response.status}`);
    });
    for (const d of ["Runtime", "Network", "Page", "Performance"]) await s(`${d}.enable`);
    await s("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await s("Page.addScriptToEvaluateOnNewDocument", { source: TAURI_STUB });
    await s("Page.addScriptToEvaluateOnNewDocument", { source: "window.__gea={long:0};try{new PerformanceObserver(l=>{window.__gea.long+=l.getEntries().length}).observe({type:'longtask',buffered:true})}catch(e){}" });
    const t0 = Date.now();
    await s("Page.navigate", { url: `http://127.0.0.1:${srv.port}/` });
    for (let i = 0; i < 60; i++) { const r = await s("Runtime.evaluate", { expression: "document.readyState", returnByValue: true }); if (r.result.value === "complete") break; await sleep(100); }
    const loadMs = Date.now() - t0;
    await sleep(1500);
    const ev = async (expression) => (await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
    const navFound = [], navMissing = [];
    for (const id of navIds) ((await ev(`!!document.querySelector('[data-nav="${id}"]')`)) ? navFound : navMissing).push(id);
    const shots = []; mkdirSync(outDir, { recursive: true });
    const shot = async (name) => { const r = await s("Page.captureScreenshot", { format: "png" }); const f = join(outDir, `${name}.png`); writeFileSync(f, Buffer.from(r.data, "base64")); shots.push(f); };
    await shot("home");
    // Walk every navigation item that rendered: each must open without an uncaught exception.
    for (const id of navFound) { await ev(`document.querySelector('[data-nav="${id}"]')?.click()`); await sleep(300); }
    const perf = Object.fromEntries((await s("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const metrics = {
      consoleErrors, pageErrors, failedRequests, navFound, navMissing, loadMs,
      domNodes: await ev("document.getElementsByTagName('*').length"),
      longTasks: await ev("window.__gea?.long ?? 0"),
      heapMB: Math.round((perf.JSHeapUsedSize ?? 0) / 1048576),
      layoutCount: perf.LayoutCount ?? 0,
    };
    await shot("after-nav");
    const ignore = (budget.ignore ?? []).map((r) => new RegExp(r));
    const keep = (e) => !ignore.some((r) => r.test(e));
    const filtered = { ...metrics, consoleErrors: consoleErrors.filter(keep), pageErrors: pageErrors.filter(keep), failedRequests: failedRequests.filter(keep) };
    const verdict = evaluateRuntime(filtered, budget);
    const findings = [...verdict.findings, ...compareBaseline(filtered, baseline)];
    if (consoleErrors.length + pageErrors.length + failedRequests.length > filtered.consoleErrors.length + filtered.pageErrors.length + filtered.failedRequests.length)
      findings.push({ level: "INFO", area: "runtime", message: "some errors were ignored by the budget (Tauri shell absent in a plain browser)", path: "budget.ignore" });
    c.close();
    return { status: verdict.status, metrics: { ...filtered, ignored: { console: consoleErrors.length - filtered.consoleErrors.length, page: pageErrors.length - filtered.pageErrors.length, requests: failedRequests.length - filtered.failedRequests.length } }, findings, shots, browser: browserPath };
  } catch (e) {
    return { status: "BLOCKED", reason: String(e?.message ?? e) };
  } finally { br?.close(); srv.close(); }
}
