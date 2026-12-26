// Native runtime check: start the real built Gideon window with a throwaway data folder, drive it over WebView2's DevTools port, make one real native call.
// Windows only. It never reads or writes the user's real AppData or ~/.paddock (nativecheck.isolatedEnv), and it only attaches to the process it started.
// NOT RUN on any other system. Written 2026-12-26 in a Linux cloud container: the launch path has NOT been run against a real window yet.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "./cdp.mjs";
import { nativePlan, isolatedEnv, evaluateNative, PROBES } from "./nativecheck.mjs";
import { compareBaseline } from "./runtimecheck.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForEndpoint(port, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); if (r.ok) return (await r.json()).webSocketDebuggerUrl; } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error(`the app did not open its DevTools port ${port} in ${ms / 1000} s`);
}

export async function runNative({ root, navIds, budget = {}, baseline = null, outDir, env = process.env, platform = process.platform, timeoutMs = 60_000 }) {
  const plan = nativePlan({ env, platform, root, exists: existsSync });
  if (plan.status !== "READY") return plan;
  const tmp = mkdtempSync(join(tmpdir(), "gideon-native-"));
  for (const d of ["appdata", "localappdata", "home", "temp", "webview"]) mkdirSync(join(tmp, d));
  const port = 9300 + Math.floor(Math.random() * 400);
  let proc, c;
  try {
    proc = spawn(plan.exe, [], { env: isolatedEnv(env, tmp, port), stdio: "ignore", windowsHide: false });
    const ws = await waitForEndpoint(port, timeoutMs);
    c = await connect(ws);
    const { targetInfos } = await c.send("Target.getTargets");
    const page = targetInfos.find((t) => t.type === "page");
    if (!page) throw new Error("the app window has no page target");
    const { sessionId } = await c.send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    const s = (m, p) => c.send(m, p, sessionId);
    const consoleErrors = [], pageErrors = [], failedRequests = [];
    c.on((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.exceptionThrown") pageErrors.push(m.params.exceptionDetails?.exception?.description ?? "exception");
      else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    });
    for (const d of ["Runtime", "Page", "Performance"]) await s(`${d}.enable`);
    await sleep(3000); // the window is already loading; give the UI time to render
    const ev = async (expression) => { const r = await s("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "evaluate failed"); return r.result.value; };
    const navFound = [], navMissing = [];
    for (const id of navIds) ((await ev(`!!document.querySelector('[data-nav="${id}"]')`)) ? navFound : navMissing).push(id);
    for (const id of navFound) { await ev(`document.querySelector('[data-nav="${id}"]')?.click()`); await sleep(300); }
    const probes = [];
    for (const p of PROBES) {
      try { const v = await ev(p.expr.replace("__GEA_CWD__", JSON.stringify(root))); const ok = p.name === "run_cmd-node" ? v?.code === 0 && /^v\d+/.test(v?.out ?? "") : v === true; probes.push({ name: p.name, ok, detail: JSON.stringify(v) }); }
      catch (e) { probes.push({ name: p.name, ok: false, detail: String(e.message ?? e) }); }
    }
    const perf = Object.fromEntries((await s("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const metrics = { consoleErrors, pageErrors, failedRequests, navFound, navMissing, loadMs: 0, domNodes: await ev("document.getElementsByTagName('*').length"), longTasks: 0, heapMB: Math.round((perf.JSHeapUsedSize ?? 0) / 1048576), probes };
    mkdirSync(outDir, { recursive: true });
    const shot = join(outDir, "native-home.png"); writeFileSync(shot, Buffer.from((await s("Page.captureScreenshot", { format: "png" })).data, "base64"));
    const verdict = evaluateNative(metrics, budget);
    return { status: verdict.status, metrics, findings: [...verdict.findings, ...compareBaseline(metrics, baseline)], shots: [shot], exe: plan.exe };
  } catch (e) {
    return { status: "BLOCKED", reason: String(e?.message ?? e) };
  } finally {
    try { c?.close(); } catch {} try { proc?.kill(); } catch {}
    await sleep(500); try { rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}
