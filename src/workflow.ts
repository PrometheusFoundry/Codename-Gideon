// Workflow core: a checked step graph and a pure run state machine. No I/O and no execution: the orchestrator runs each ready step and reports back.
// Idea from FounderOS (concept only): durable steps, conditions, approval gates, retry and resume. State is plain JSON, so a run survives a restart.

export type Step = { id: string; do: string; needs?: string[]; when?: { step: string; result: "ok" | "failed" }; approve?: boolean; verify?: string; retry?: number; onFail?: "stop" | "continue" };
export type Spec = { name: string; steps: Step[] };
export type StepState = "pending" | "waiting-approval" | "running" | "ok" | "failed" | "skipped";
export type Run = { name: string; status: "running" | "waiting" | "done" | "failed"; steps: Record<string, { state: StepState; attempts: number; result?: string; approved?: boolean }> };
export const MAX_STEPS = 50, MAX_RETRY = 5;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function validateSpec(spec: Spec): string[] {
  const errs: string[] = [], ids = new Set<string>();
  if (!Array.isArray(spec.steps) || !spec.steps.length) return ["workflow has no steps"];
  if (spec.steps.some((s) => !s || typeof s !== "object" || typeof s.id !== "string" || typeof s.do !== "string" || (s.needs !== undefined && (!Array.isArray(s.needs) || s.needs.some((n) => typeof n !== "string"))))) return ["every step needs a string id, a string do and, if given, a list of string needs"];
  if (spec.steps.length > MAX_STEPS) errs.push(`more than ${MAX_STEPS} steps`);
  for (const s of spec.steps) {
    if (!ID.test(s.id)) errs.push(`step id "${s.id}" must be lowercase letters, digits and hyphens`);
    if (ids.has(s.id)) errs.push(`duplicate step id "${s.id}"`);
    ids.add(s.id);
    if (!s.do?.trim()) errs.push(`step "${s.id}" has nothing to do`);
    if (s.retry !== undefined && !(Number.isInteger(s.retry) && s.retry >= 0 && s.retry <= MAX_RETRY)) errs.push(`step "${s.id}": retry must be 0 to ${MAX_RETRY}`);
    if (s.verify !== undefined && (typeof s.verify !== "string" || !s.verify.trim() || s.verify.length > 200 || /[\r\n]/.test(s.verify))) errs.push(`step "${s.id}": verify must be one line of at most 200 characters`);
    if (s.onFail !== undefined && s.onFail !== "stop" && s.onFail !== "continue") errs.push(`step "${s.id}": onFail must be stop or continue`);
  }
  const by0 = new Map(spec.steps.map((s) => [s.id, s]));
  for (const s of spec.steps) {
    for (const n of s.needs ?? []) if (!ids.has(n)) errs.push(`step "${s.id}" needs unknown step "${n}"`);
    if (s.when && !(s.needs ?? []).includes(s.when.step)) errs.push(`step "${s.id}": when must name a step it needs`);
    if (s.when && s.when.result !== "ok" && s.when.result !== "failed") errs.push(`step "${s.id}": when.result must be ok or failed`);
    if (s.when?.result === "failed" && by0.get(s.when.step)?.onFail !== "continue") errs.push(`step "${s.id}": when "failed" needs "${s.when.step}" to set onFail: continue, or the run stops first`);
  }
  const state = new Map<string, 1 | 2>(), path: string[] = [], by = new Map(spec.steps.map((s) => [s.id, s]));
  const visit = (n: string): string[] | undefined => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) return [...path.slice(path.indexOf(n)), n];
    state.set(n, 1); path.push(n);
    for (const d of by.get(n)?.needs ?? []) if (by.has(d)) { const c = visit(d); if (c) return c; }
    path.pop(); state.set(n, 2);
  };
  for (const s of spec.steps) { const c = visit(s.id); if (c) { errs.push(`dependency cycle: ${c.join(" -> ")}`); break; } }
  return errs;
}

export function startRun(spec: Spec): Run {
  const errs = validateSpec(spec);
  if (errs.length) throw new Error(errs.join("; "));
  return settle(spec, { name: spec.name, status: "running", steps: Object.fromEntries(spec.steps.map((s) => [s.id, { state: "pending" as StepState, attempts: 0 }])) });
}

const done = (st: StepState) => st === "ok" || st === "skipped";
const clone = (r: Run): Run => ({ ...r, steps: Object.fromEntries(Object.entries(r.steps).map(([k, v]) => [k, { ...v }])) });

/** Apply the rules that follow from the step results: skip a step whose condition is not met or that needs a failed or skipped step it cannot continue past, gate approvals, set the run status. Pure. */
export function settle(spec: Spec, run: Run): Run {
  const r = clone(run);
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of spec.steps) {
      const me = r.steps[s.id];
      if (me.state !== "pending") continue;
      const needs = (s.needs ?? []).map((n) => r.steps[n]);
      if (needs.some((n) => n.state === "pending" || n.state === "waiting-approval" || n.state === "running")) continue;
      const stopped = (s.needs ?? []).some((n) => r.steps[n].state === "failed" && (spec.steps.find((x) => x.id === n)!.onFail ?? "stop") === "stop");
      const unmet = s.when ? r.steps[s.when.step].state !== (s.when.result === "ok" ? "ok" : "failed") : false;
      if (stopped || unmet || (s.needs ?? []).some((n) => r.steps[n].state === "skipped" && n !== s.when?.step)) { me.state = "skipped"; changed = true; }
      else if (s.approve && !me.approved) { me.state = "waiting-approval"; changed = true; }
    }
  }
  const all = Object.values(r.steps);
  const hardFail = spec.steps.some((s) => r.steps[s.id].state === "failed" && (s.onFail ?? "stop") === "stop");
  const has = (st: StepState) => all.some((x) => x.state === st);
  r.status = has("running") ? "running" : hardFail ? "failed" : has("waiting-approval") ? "waiting" : has("pending") ? "running" : "done";
  return r;
}

/** Steps the orchestrator may start now: pending, dependencies finished, not gated. Empty once the run has failed. */
export function ready(spec: Spec, run: Run): string[] {
  if (spec.steps.some((s) => run.steps[s.id].state === "failed" && (s.onFail ?? "stop") === "stop")) return []; // a stopping failure halts new work, even on other branches
  return spec.steps.filter((s) => run.steps[s.id].state === "pending" && (!s.approve || run.steps[s.id].approved) && (s.needs ?? []).every((n) => done(run.steps[n].state) || (run.steps[n].state === "failed"))).map((s) => s.id);
}

export function begin(spec: Spec, run: Run, id: string): Run {
  if (!ready(spec, run).includes(id)) throw new Error(`step "${id}" is not ready`);
  const r = clone(run); r.steps[id].state = "running"; r.steps[id].attempts++;
  return settle(spec, r);
}

/** Only a person can approve; `who` must be "user". The caller must take `who` from the UI, never from agent output. The approved step becomes pending and is then ready. */
export function approve(spec: Spec, run: Run, id: string, who: string): Run {
  if (who !== "user") throw new Error("only the user can approve a step");
  if (run.status === "failed") throw new Error("the run has failed; there is nothing to approve");
  if (run.steps[id]?.state !== "waiting-approval") throw new Error(`step "${id}" is not waiting for approval`);
  const r = clone(run); r.steps[id] = { ...r.steps[id], state: "pending", approved: true }; // the only place `approved` is set; agent text in `result` never counts
  return settle(spec, r);
}

/** Report a finished step. A failed step goes back to pending while retries remain. */
export function finish(spec: Spec, run: Run, id: string, ok: boolean, result = ""): Run {
  if (run.steps[id]?.state !== "running") throw new Error(`step "${id}" is not running`);
  const s = spec.steps.find((x) => x.id === id)!, r = clone(run), me = r.steps[id];
  me.result = result.slice(0, 500);
  me.state = ok ? "ok" : me.attempts <= (s.retry ?? 0) ? "pending" : "failed";
  if (!ok) me.approved = false; // each attempt needs its own approval; a restart (resume) does not clear it
  return settle(spec, r);
}

/** After a restart: a step that was running is interrupted and goes back to pending (the attempt still counts). */
export function resume(spec: Spec, run: Run): Run {
  const r = clone(run);
  for (const st of Object.values(r.steps)) if (st.state === "running") st.state = "pending";
  return settle(spec, r);
}
