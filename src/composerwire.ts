// Glue between the typed-token composer and the app (Tauri, the run log, the mission). The rules are in mentions.ts, missionplan.ts and composerrun.ts (all pure, all tested);
// this file only gathers live facts and shows the preview. It starts nothing itself: a Run hands the task to GIDEON's own mission path, which stays the only orchestrator.
import { invoke } from "@tauri-apps/api/core";
import { mountComposer, type Composer } from "./composer.ts";
import { renderPlan } from "./planview.ts";
import { agentFacts, buildPlan, type AgentFacts } from "./missionplan.ts";
import { assignmentBrief, createRunGate, type AssignmentBrief } from "./composerrun.ts";
import { gatherProbes, listModels } from "./modelavail.ts";
import { makeProbeDeps } from "./composerprobes.ts";
import type { MissionRequest, ModelItem, Seg } from "./mentions.ts";
import { CONTRACT } from "./agentcontracts.ts";
import { PERSONAS } from "./personas.ts";
import { ROSTER } from "./mission.ts";
import { circuits } from "./router.ts";
import { routeHints } from "./agentstats.ts";
import { readOutcomes } from "./outlog.ts";

const MAX_AGE = 60_000;
let models: ModelItem[] = listModels({});
let checkedAt = 0, checking: Promise<void> | null = null;

/** Run the live checks (at most once a minute) and keep the result. The menu shows "not checked" until the first one returns. */
export function refreshModels(force = false): Promise<void> {
  if (!force && Date.now() - checkedAt < MAX_AGE) return Promise.resolve();
  checking ??= gatherProbes(makeProbeDeps(invoke as never, (spec) => circuits.state(spec) === "open"), 20_000)
    .then((p) => { models = listModels(p); checkedAt = Date.now(); }).catch(() => {}).finally(() => { checking = null; });
  return checking;
}
const agents = (): AgentFacts[] => agentFacts(PERSONAS, ROSTER);

export interface BoxOptions {
  placeholder?: string;
  consoles(): string[];
  /** Enter, or Ctrl+Enter, or Ctrl+Shift+Enter (plan). */
  onSend(planFirst: boolean): void;
  onText(text: string, segs: Seg[]): void;
}
export function mountBox(host: HTMLElement, o: BoxOptions): Composer {
  void refreshModels();
  const c = mountComposer(host, {
    placeholder: o.placeholder, agents: () => agents(), models: () => { void refreshModels(); return models; }, consoles: o.consoles,
    onSubmit: (mode) => o.onSend(mode === "plan"), onChange: (segs) => o.onText(c.text(), segs),
  });
  return c;
}

async function adviceFor(repo: string) {
  const hints = routeHints(await readOutcomes(repo), Object.fromEntries(Object.entries(ROSTER).map(([k, a]) => [k, a.model])));
  return Object.fromEntries(PERSONAS.flatMap((p) => (p.roster && hints[p.roster] ? [[p.id, hints[p.roster]]] : []))); // a persona gets its own roster role's record only
}

let seq = 0;
const newId = () => `mc-${Date.now().toString(36)}-${(++seq).toString(36)}`;
const includes = new WeakMap<Composer, Set<string>>(); // one set of ticked suggestions per box
const inc = (b: Composer) => { let s = includes.get(b); if (!s) includes.set(b, s = new Set()); return s; };
let pressing = false; // one Run at a time across every box: a second press while the first is still working is ignored

export interface TypedOptions {
  planFirst: boolean;
  /** Where the preview is drawn. */
  preview: HTMLElement;
  /** The project folder the audit rows go to. Empty means no project is open, and Run is refused. */
  repo: string;
  /** Hands the task to GIDEON's mission. Resolves with GIDEON's own answer; `brief.delivered` is true only if GIDEON took the task. */
  give(task: string, brief: AssignmentBrief): Promise<void>;
}

/** Plan or Run for a message that holds typed mentions. Returns false when there is none, so the existing path handles it unchanged. */
export async function handleTyped(box: Composer, o: TypedOptions): Promise<boolean> {
  const req: MissionRequest = box.request();
  if (!req.mentions.length) return false;
  const show = (plan: ReturnType<typeof buildPlan>) => {
    const states: Record<string, "warn" | "block"> = {};
    for (const i of plan.issues) { if (i.agent) states[`agent:${i.agent}`] = i.level; if (i.model) states[`model:${i.model}`] = i.level; }
    box.mark(states);
    renderPlan(o.preview, plan, { onRun: () => void handleTyped(box, { ...o, planFirst: false }), onToggle: (a, on) => { const set = inc(box); if (on) set.add(a); else set.delete(a); void handleTyped(box, { ...o, planFirst: true }); } });
  };
  await refreshModels();
  const advice = await adviceFor(o.repo);
  const base = { agents: agents(), models, include: [...inc(box)], advice };
  if (o.planFirst) { show(buildPlan(req, { task: "preview", ...base })); return true; }
  const note = (t: string) => o.preview.replaceChildren(Object.assign(document.createElement("p"), { className: "mpIssue block", textContent: t }));
  if (!o.repo) { note("Open a project first: the audit log of a mission lives in its folder, and Run is refused without one."); return true; }
  if (pressing) return true;
  pressing = true;
  try {
    await refreshModels(true); // availability is re-checked at Run, not taken from up to a minute ago
    const live = { agents: agents(), models, include: [...inc(box)], advice };
    const path = `${o.repo}/.paddock/gideon-runlog.jsonl`;
    const gate = createRunGate({
      append: (row) => invoke<void>("runlog_append", { repo: o.repo, row }), // the native side only logs a failed write, so verify() reads the log back
      verify: async (rows) => { const log = await invoke<string>("read_text", { path }); for (const r of rows) if (!log.includes(`"${r.id}"`)) throw new Error(`row ${r.id} is not in the run log`); },
      newId,
    });
    const r = await gate.press(req, live).catch((e) => { note(`The audit row could not be written, so nothing started: ${String(e).slice(0, 200)}`); return null; });
    if (!r) return true;
    if (!r.started) { show(r.plan); return true; }
    const brief = assignmentBrief(r.plan, CONTRACT) ?? { block: "", models: {} };
    const before = box.text();
    await o.give(req.text, brief);
    if (!brief.delivered) {
      await gate.undelivered(r.runId, "the mission did not take the task").catch(() => {});
      note("GIDEON did not take the task (see its answer in the chat). Your text is still in the box; nothing was changed.");
      return true;
    }
    // a mission-wide tag does not move GIDEON itself: say so after Run too, not only in the Plan preview
    o.preview.replaceChildren(...r.plan.issues.filter((i) => r.plan.missionModel && i.model === r.plan.missionModel).map((i) => Object.assign(document.createElement("p"), { className: "mpIssue warn", textContent: i.text })));
    inc(box).clear();
    if (box.text() === before) box.clear(); // text typed while GIDEON was answering stays
    return true;
  } finally { pressing = false; }
}
