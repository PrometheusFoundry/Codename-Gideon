// Dev-only page for the composer (composer-demo.html). Fake agents and probes: it proves the editor and the plan preview, not the real providers.
import "./styles.css";
import { mountComposer } from "./composer.ts";
import { renderPlan } from "./planview.ts";
import { agentFacts, buildPlan } from "./missionplan.ts";
import { listModels } from "./modelavail.ts";
import { PERSONAS } from "./personas.ts";

const roster = { architect: { model: "opus" }, coder: { model: "sonnet" }, tester: { model: "haiku" } };
const agents = agentFacts(PERSONAS, roster, { sentinel: { busy: "task 12" }, evolve: { available: false, reason: "paused" } });
const models = listModels({ claude: { ok: true }, nvidia: { keySet: false }, ollama: { tags: ["qwen3.5:0.8b"] }, antigravity: { ok: false, error: "not signed in" } });
const app = document.querySelector<HTMLElement>("#app")!;
const preview = document.createElement("div");
const comp = mountComposer(app, { agents: () => agents, models: () => models, onSubmit: (mode, req) => show(mode, req) });
app.append(preview);
const bar = document.createElement("div");
bar.style.cssText = "margin:8px 0;display:flex;gap:8px";
const planBtn = Object.assign(document.createElement("button"), { textContent: "Plan", className: "gdBtn" });
planBtn.onclick = () => show("plan", comp.request());
bar.append(planBtn);
app.insertBefore(bar, preview);
function show(_mode: string, req: ReturnType<typeof comp.request>) {
  const plan = buildPlan(req, { task: "demo", agents, models });
  const states: Record<string, "warn" | "block"> = {};
  for (const i of plan.issues) { if (i.agent) states[`agent:${i.agent}`] = i.level; if (i.model) states[`model:${i.model}`] = i.level; }
  comp.mark(states);
  renderPlan(preview, plan, { onRun: () => { preview.append(Object.assign(document.createElement("p"), { textContent: "Run pressed (demo: nothing starts)." })); } });
  (window as unknown as { __plan: unknown }).__plan = plan;
}
(window as unknown as { __comp: unknown }).__comp = comp;
