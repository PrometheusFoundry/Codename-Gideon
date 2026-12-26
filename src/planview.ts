// Execution preview for the mission composer (Phase 1): draws a Plan. It starts nothing; Run only calls the callback you pass, and only when the plan has no blocking issue.
import type { Plan, Range } from "./missionplan.ts";

export interface PlanViewOptions {
  onRun?(plan: Plan): void;
  /** Turn a recommended agent on or off. The caller rebuilds the plan. */
  onToggle?(agent: string, on: boolean): void;
  onPickAlternative?(model: string, alt: string): void;
}

const range = (r: Range | null, unit: string): string => (r ? `${unit === "$" ? "$" : ""}${r.min.toFixed(unit === "$" ? 2 : 0)} to ${unit === "$" ? "$" : ""}${r.max.toFixed(unit === "$" ? 2 : 0)}${unit === "$" ? "" : " " + unit} (estimate)` : "unknown");
const mk = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function renderPlan(host: HTMLElement, plan: Plan, o: PlanViewOptions = {}): void {
  host.replaceChildren();
  const root = mk("section", "mpPlan");
  root.append(mk("h3", "", "Plan"), mk("p", "mpObj", plan.objective || "(no objective yet)"));

  if (plan.issues.length) {
    const ul = mk("ul", "mpIssues");
    for (const i of plan.issues) {
      const li = mk("li", `mpIssue ${i.level}`);
      li.append(mk("span", "", i.text));
      if (i.alternatives?.length && i.model) {
        const alt = mk("span", "mpAlts", " Choices: ");
        for (const a of i.alternatives) { const b = mk("button", "mpAlt", a); b.onclick = () => o.onPickAlternative?.(i.model!, a); alt.append(b); }
        li.append(alt);
      }
      ul.append(li);
    }
    root.append(ul);
  }

  if (plan.rows.length) {
    const t = mk("table", "mpTable");
    t.append((() => { const h = mk("tr"); for (const c of ["Agent", "How chosen", "Model", "Tier", "After", "Cost", "Time"]) h.append(mk("th", "", c)); return h; })());
    for (const r of plan.rows) {
      const tr = mk("tr", r.included ? "" : "off");
      const who = mk("td");
      if (r.source === "recommended") { const cb = mk("input") as HTMLInputElement; cb.type = "checkbox"; cb.checked = r.included; cb.setAttribute("aria-label", `Include ${r.name}`); cb.onchange = () => o.onToggle?.(r.agent, cb.checked); who.append(cb, " "); }
      who.append(mk("b", "", "@" + r.name));
      for (const n of r.notes) who.append(mk("small", "", n));
      tr.append(who, mk("td", `tag ${r.source}`, r.source === "explicit" ? "you asked" : "GIDEON suggests"), mk("td", "", `${r.model || "not recorded"} · ${r.modelSource === "override" ? `override (${r.overrideScope === "mission" ? "whole mission" : "this agent"}, this task only)` : "default"}`),
        mk("td", "", r.tier), mk("td", "", r.dependsOn.length ? r.dependsOn.join(", ") : "start"), mk("td", "", r.cost ? range(r.cost, "$") : "unknown"), mk("td", "", r.seconds ? range(r.seconds, "s") : "unknown"));
      t.append(tr);
    }
    root.append(t);
  }
  if (plan.steps.length) root.append(mk("p", "mpSteps", "Order: " + plan.steps.map((s) => (s.length > 1 ? `[${s.join(" + ")} together]` : s[0])).join("  →  ")));
  root.append(mk("p", "mpEst", `Estimated cost: ${range(plan.estimate.cost, "$")}. Estimated time: ${range(plan.estimate.seconds, "s")}.`));
  const ap = mk("ul", "mpList"); for (const a of plan.approvals) ap.append(mk("li", "", a)); root.append(mk("h4", "", "Approvals"), ap);
  const lim = mk("ul", "mpList dim"); for (const l of plan.limitations) lim.append(mk("li", "", l)); root.append(mk("h4", "", "Known limits"), lim);

  const run = mk("button", "mpRun", "Run") as HTMLButtonElement;
  run.disabled = !plan.canRun;
  run.title = plan.canRun ? "Start the mission" : "Fix the red items first";
  run.onclick = () => { if (plan.canRun) o.onRun?.(plan); };
  root.append(run);
  host.append(root);
}
