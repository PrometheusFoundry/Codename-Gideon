// Pure runtime rules: turn collected page metrics into findings against a budget. No browser, no I/O, so it is unit-tested.
export const DEFAULT_BUDGET = {
  maxConsoleErrors: 0,
  maxPageErrors: 0,
  maxFailedRequests: 0,
  maxDomNodes: 5000,
  maxLongTasks: 5,
  maxLoadMs: 3000,
  maxHeapMB: 150,
  requireNav: true,
};

/** metrics: { consoleErrors[], pageErrors[], failedRequests[], domNodes, longTasks, loadMs, heapMB, navFound[], navMissing[] } */
export function evaluateRuntime(metrics, budget = DEFAULT_BUDGET) {
  const b = { ...DEFAULT_BUDGET, ...budget };
  const f = [];
  const over = (name, value, max, what) => { if (value > max) f.push({ level: "FAIL", area: "runtime", message: `${what}: ${value} (budget ${max})`, path: name }); };
  over("consoleErrors", metrics.consoleErrors.length, b.maxConsoleErrors, "console errors");
  over("pageErrors", metrics.pageErrors.length, b.maxPageErrors, "uncaught exceptions");
  over("failedRequests", metrics.failedRequests.length, b.maxFailedRequests, "failed requests");
  over("domNodes", metrics.domNodes, b.maxDomNodes, "DOM nodes");
  over("longTasks", metrics.longTasks, b.maxLongTasks, "long tasks (>50 ms)");
  over("loadMs", metrics.loadMs, b.maxLoadMs, "load time ms");
  over("heapMB", metrics.heapMB, b.maxHeapMB, "JS heap MB");
  if (b.requireNav && metrics.navMissing.length) f.push({ level: "FAIL", area: "runtime", message: `navigation items not rendered: ${metrics.navMissing.join(", ")}`, path: "nav" });
  for (const e of [...metrics.pageErrors, ...metrics.consoleErrors].slice(0, 5)) f.push({ level: "INFO", area: "runtime", message: String(e).slice(0, 200), path: "console" });
  return { status: f.some((x) => x.level === "FAIL") ? "FAIL" : "PASS", findings: f };
}

/** Compare against a stored baseline: a metric that grew more than `tolerance` (default 25%) is a WARN, never a silent pass. */
export function compareBaseline(metrics, baseline, tolerance = 0.25) {
  const out = [];
  for (const k of ["domNodes", "loadMs", "heapMB", "longTasks"]) {
    const was = baseline?.[k]; const now = metrics[k];
    if (typeof was === "number" && was > 0 && now > was * (1 + tolerance)) out.push({ level: "WARN", area: "runtime", message: `${k} grew ${was} -> ${now} (+${Math.round((now / was - 1) * 100)}%)`, path: k });
  }
  return out;
}
