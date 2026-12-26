// Dev-only page for the composer (composer-demo.html). Fake agents and probes: it proves the editor, the plan preview and the Run gate, not the real providers.
// The browser tests (tests/composer-dom.test.ts) drive this page with real key events.
import "./styles.css";
import { mountComposer } from "./composer.ts";
import { renderPlan } from "./planview.ts";
import { agentFacts, buildPlan } from "./missionplan.ts";
import { createRunGate, type AuditRow } from "./composerrun.ts";
import { listModels } from "./modelavail.ts";
import { PERSONAS } from "./personas.ts";

const roster = { architect: { model: "opus" }, coder: { model: "sonnet" }, tester: { model: "haiku" } };
const agents = agentFacts(PERSONAS, roster, { sentinel: { busy: "task 12" }, evolve: { available: false, reason: "paused" } });
const models = listModels({ claude: { ok: true, confirmed: ["claude-haiku-5-5"] }, nvidia: { keySet: false }, ollama: { tags: ["qwen3.5:0.8b"] }, antigravity: { ok: false, error: "not signed in" } });
const w = window as unknown as Record<string, unknown>;
const audit: AuditRow[] = [];
let n = 0;
const gate = createRunGate({ append: async (r) => { audit.push(r); }, newId: () => `demo-run-${++n}` });
const include: string[] = [];
const app = document.querySelector<HTMLElement>("#app")!;
const preview = document.createElement("div");
const comp = mountComposer(app, { agents: () => agents, models: () => models, consoles: () => ["Sentinel 2"], onSubmit: (mode) => (mode === "plan" ? show() : void press()) });
app.append(preview);
const bar = document.createElement("div");
bar.style.cssText = "margin:8px 0;display:flex;gap:8px";
const planBtn = Object.assign(document.createElement("button"), { textContent: "Plan", className: "gdBtn" });
planBtn.onclick = () => show();
bar.append(planBtn);
app.insertBefore(bar, preview);
function show() {
  const req = comp.request();
  const plan = buildPlan(req, { task: "preview", agents, models, include });
  const states: Record<string, "warn" | "block"> = {};
  for (const i of plan.issues) { if (i.agent) states[`agent:${i.agent}`] = i.level; if (i.model) states[`model:${i.model}`] = i.level; }
  comp.mark(states);
  renderPlan(preview, plan, {
    onRun: () => void press(),
    onToggle: (a, on) => { const i = include.indexOf(a); if (on && i < 0) include.push(a); if (!on && i >= 0) include.splice(i, 1); show(); },
  });
  w.__plan = plan;
}
async function press() {
  const r = await gate.press(comp.request(), { agents, models, include });
  w.__last = r;
  show();
  preview.append(Object.assign(document.createElement("p"), { id: "runNote", textContent: r?.started ? `Run started (demo: nothing runs). ${r.runId}` : "Blocked: nothing started." }));
}
w.__comp = comp; w.__audit = audit;
