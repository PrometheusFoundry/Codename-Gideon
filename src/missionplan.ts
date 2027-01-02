// Mission plan for the composer (Phase 1): turns a MissionRequest into a preview GIDEON shows before anything runs.
// Pure: no DOM, no Tauri. Nothing here starts an agent, writes a setting or appends to a log; it returns data, including audit rows for the caller to append.
// Rules kept: a mention is a request, never a permission (tier = the agent's ceiling, never raised); a model override covers this task only and is never saved;
// no silent fallback (a refused override blocks Run and offers choices); free models get no tools (invariant 5); GIDEON stays the only orchestrator.
import type { Tier } from "./scope.ts";
import { check } from "./modelavail.ts";
import { modelInfo } from "./models.ts";
import { personaModel, type Persona } from "./personas.ts";
import { CONTRACT } from "./agentcontracts.ts";
import { BUGHUNTER, ofKind, type MissionRequest, type ModelItem, type Placed } from "./mentions.ts";

export interface AgentFacts {
  id: string; name: string; title: string; usage: string;
  /** The configured default model spec. Empty when none is recorded. Never changed by a mention. */
  model: string;
  /** The highest tier the agent may hold: its contract in agentcontracts.ts. An agent with no contract fails closed to "read". */
  tier: Tier;
  /** Roster agents run inside Claude Code and use tools; only a Claude model can run them. */
  needsTools: boolean;
  readOnly?: boolean; helper?: boolean;
  /** Set when the agent is on another task: the task name. */
  busy?: string;
  available: boolean; reason?: string;
}

/** Execution phase by agent. Lower runs first. Roles from AGENTS.md; the contracts say what each may do, not when. */
export const PHASE: Record<string, number> = {
  gideon: -1, transcriber: 0, oracle: 0, safo: 0, dispatch: 0, atlas: 1, muse: 1, sherlock: 1, forge: 2, integrator: 2, scribe: 2, phoenix: 2, vector: 2,
  critic: 3, aegis: 3, bughunter: 3, sentinel: 4, release: 5, evolve: 5,
};
/** Agents whose work changes files; a change from one of them should be reviewed and checked by someone else. */
const CHANGERS = new Set(["forge", "integrator", "phoenix", "release", "scribe", "sherlock"]);

/** Every roster agent from PERSONAS (STANDBY is a placeholder, not an agent) plus the read-only BUGHUNTER helper. `extra` carries live facts such as busy or unavailable. */
export function agentFacts(personas: Persona[], roster: Record<string, { model: string }>, extra: Record<string, Partial<AgentFacts>> = {}): AgentFacts[] {
  const base: AgentFacts[] = personas.filter((p) => p.id !== "standby").map((p) => ({
    id: p.id, name: p.name, title: p.title, usage: p.usage, model: personaModel(p, roster), tier: CONTRACT[p.id]?.tier ?? "read", needsTools: true, available: true,
  }));
  base.push({ ...BUGHUNTER, model: "", tier: "read", needsTools: true, available: true });
  return base.map((a) => ({ ...a, ...extra[a.id], tier: a.tier })); // a live fact can never raise the tier
}

export interface Range { min: number; max: number }
export interface Usual { usd?: Range; seconds?: Range }
export interface Issue { level: "block" | "warn"; agent?: string; model?: string; text: string; alternatives?: string[] }
export interface RunRowLike { kind: "event"; task: string; id: string; type: string; payload: Record<string, unknown> }

export interface PlanContext {
  task: string;
  agents: AgentFacts[];
  models: ModelItem[];
  /** Observed ranges per agent from the outcomes log, when there is enough data. Absent means unknown, and the plan says so. */
  usual?: Record<string, Usual>;
  /** Track-record advice per agent (routeHints). Shown as a note; it changes no model. */
  advice?: Record<string, string>;
  /** Recommended agents the user switched on in the preview. Explicit rows are always on. */
  include?: string[];
}

export interface PlanRow {
  agent: string; name: string;
  source: "explicit" | "recommended";
  /** Recommended rows start off; the user turns them on. */
  included: boolean;
  model: string; modelSource: "default" | "override"; overrideScope?: "agent" | "mission";
  /** Why this model applies to this row, in words: what the user typed and where. Empty for a default. */
  modelWhy: string;
  tier: Tier; phase: number; dependsOn: string[];
  notes: string[];
  cost: Range | null; seconds: Range | null;
}

export interface Plan {
  objective: string;
  rows: PlanRow[];
  /** Steps in order. Rows in one step may run together. */
  steps: string[][];
  issues: Issue[];
  permissions: { agent: string; tier: Tier }[];
  approvals: string[];
  estimate: { cost: Range | null; seconds: Range | null };
  limitations: string[];
  canRun: boolean;
  events: RunRowLike[];
  /** A model tagged with no agent: it covers the sub-agents GIDEON starts for this task. */
  missionModel?: string;
}

const nameOf = (a: AgentFacts) => a.name;
const sameTierAlt = (models: ModelItem[], wantSpec: string, needsTools: boolean, limit = 3): string[] => {
  const want = modelInfo(wantSpec);
  return models
    .filter((m) => m.available && m.spec !== wantSpec && (!needsTools || m.provider === "claude"))
    .sort((a, b) => Number(modelInfo(b.spec)?.tier === want?.tier) - Number(modelInfo(a.spec)?.tier === want?.tier))
    .slice(0, limit).map((m) => m.spec);
};
/** Choices to offer when a model cannot be used. Only a suggestion: GIDEON and the user decide. */
export const suggestAlternatives = (models: ModelItem[], wantSpec: string, needsTools = true): string[] => sameTierAlt(models, wantSpec, needsTools);

const evt = (task: string, type: string, agent: string, model: string, extra: Record<string, unknown> = {}): RunRowLike => ({
  kind: "event", task, id: `ovr-${task}-${type}-${agent}-${model}`.slice(0, 120), type, payload: { agent, model, ...extra },
});

/** Why this model cannot run this agent, or null when it can. */
export function overrideRefusal(agent: AgentFacts, model: ModelItem): string | null {
  if (agent.needsTools && model.provider !== "claude") return `${agent.name} runs inside Claude Code and uses tools; ${model.name} is text only here`;
  if (model.free && agent.tier !== "read") return `${agent.name} can write, and a free model never gets tools or file access`;
  return null;
}

export function buildPlan(req: MissionRequest, ctx: PlanContext): Plan {
  const issues: Issue[] = [];
  const events: RunRowLike[] = [];
  const byId = new Map(ctx.agents.map((a) => [a.id, a]));
  const rows = new Map<string, PlanRow>();

  const addRow = (a: AgentFacts, source: PlanRow["source"], included: boolean): PlanRow => {
    const usual = ctx.usual?.[a.id];
    const row: PlanRow = {
      agent: a.id, name: nameOf(a), source, included, model: a.model, modelSource: "default", modelWhy: "", tier: a.tier, phase: PHASE[a.id] ?? 2, dependsOn: [], notes: [],
      cost: usual?.usd ?? null, seconds: usual?.seconds ?? null,
    };
    if (a.readOnly) row.notes.push("read-only helper: reports findings, edits nothing");
    if (a.helper) row.notes.push("helper, not a roster member");
    rows.set(a.id, row);
    return row;
  };

  // Machines: reserved. Say so; never ignore.
  for (const p of ofKind(req, "machine")) issues.push({ level: "block", text: `Machine targeting is not available yet (${p.mention.label}). Remove the token or wait for a later phase.` });

  // Agents.
  const seenAgent = new Set<string>();
  for (const p of ofKind(req, "agent")) {
    const m = p.mention as { id: string; label: string };
    if (seenAgent.has(m.id)) { issues.push({ level: "warn", agent: m.id, text: `${m.label} was mentioned twice; counted once.` }); continue; }
    seenAgent.add(m.id);
    const a = byId.get(m.id);
    if (!a) { issues.push({ level: "block", agent: m.id, text: `Unknown agent ${m.label}. Remove the token.` }); continue; }
    if (!a.available) { issues.push({ level: "block", agent: a.id, text: `${a.name} is not available: ${a.reason ?? "no reason recorded"}` }); }
    else if (a.busy) issues.push({ level: "block", agent: a.id, text: `${a.name} is busy with ${a.busy}. Wait, or remove the token.` });
    addRow(a, "explicit", true);
  }

  // Recommended agents: GIDEON suggests, the user switches them on.
  const has = (id: string) => rows.has(id);
  const writing = [...rows.values()].some((r) => r.included && CHANGERS.has(r.agent));
  const recommend = (id: string, why: string) => { const a = byId.get(id); if (a && a.available && !has(id)) { const r = addRow(a, "recommended", !!ctx.include?.includes(id)); r.notes.push(why); } };
  if (writing) {
    recommend("critic", "recommended: a change needs a reviewer who did not write it");
    recommend("sentinel", "recommended: someone other than the author runs the checks");
  }

  // Models: bound to one agent, or to the mission. Later wins; the plan says so.
  const wanted = new Map<string, { p: Placed; scope: "agent" | "mission" }>();
  const modelPlaced = ofKind(req, "model");
  const missionModels = modelPlaced.filter((p) => p.bound === "mission");
  const note = (p: Placed) => events.push(evt(ctx.task, "model.override.requested", (p.bound ?? "mission").replace(/^agent:/, ""), (p.mention as { spec: string }).spec, { scope: p.bound?.startsWith("agent:") ? "agent" : "mission" }));
  for (const p of modelPlaced) {
    note(p);
    if (!p.bound) { issues.push({ level: "block", model: (p.mention as { spec: string }).spec, text: "A model token was left unbound." }); continue; }
  }
  const apply = (key: string, p: Placed, scope: "agent" | "mission") => {
    const prev = wanted.get(key);
    if (prev && (prev.p.mention as { spec: string }).spec !== (p.mention as { spec: string }).spec) issues.push({ level: "warn", agent: key, text: `Two models were asked for ${key === "*" ? "the mission" : key}; the later one (${p.mention.label}) is used.` });
    wanted.set(key, { p, scope });
  };
  for (const p of missionModels) for (const id of rows.keys()) { if (rows.get(id)!.source === "explicit") apply(id, p, "mission"); }
  if (missionModels.length && ![...rows.values()].some((r) => r.source === "explicit")) apply("*", missionModels[missionModels.length - 1], "mission");
  for (const p of modelPlaced) if (p.bound?.startsWith("agent:")) apply(p.bound.slice(6), p, "agent");

  const explicitCount = [...rows.values()].filter((r) => r.source === "explicit").length;
  for (const p of missionModels) if (explicitCount > 1) issues.push({ level: "warn", model: (p.mention as { spec: string }).spec, text: `${p.mention.label} is not next to one agent, so it applies to all ${explicitCount} agents you named. To give one agent its own model, type the model right after that agent.` });
  let missionModel: string | undefined;
  for (const [key, { p, scope }] of wanted) {
    const spec = (p.mention as { spec: string }).spec;
    const label = p.mention.label;
    const a = key === "*" ? undefined : byId.get(key);
    const row = key === "*" ? undefined : rows.get(key);
    const c = check(ctx.models, spec);
    if (c.ok && key === "*" && c.item.provider !== "claude") {
      const why = "agents GIDEON delegates to run inside Claude Code; only a Claude model can run them";
      issues.push({ level: "block", model: spec, text: `${label} cannot be used: ${why}.`, alternatives: suggestAlternatives(ctx.models, spec, true) });
      events.push(evt(ctx.task, "model.override.refused", key, spec, { reason: why }));
      continue;
    }
    if (!c.ok) {
      const alts = suggestAlternatives(ctx.models, spec, a?.needsTools ?? true);
      issues.push({ level: "block", agent: key === "*" ? undefined : key, model: spec, text: `${label} is not available: ${c.reason}. Pick another model or remove the token.`, alternatives: alts });
      events.push(evt(ctx.task, "model.override.refused", key, spec, { reason: c.reason }));
      continue;
    }
    if (a) {
      const why = overrideRefusal(a, c.item);
      if (why) {
        issues.push({ level: "block", agent: a.id, model: spec, text: `${label} cannot be used for ${a.name}: ${why}.`, alternatives: suggestAlternatives(ctx.models, spec, a.needsTools) });
        events.push(evt(ctx.task, "model.override.refused", a.id, spec, { reason: why }));
        continue;
      }
    }
    if (c.item.status === "unconfirmed") issues.push({ level: "warn", agent: a?.id, model: spec, text: `${label} is not confirmed: ${c.item.reason ?? "only its provider was checked"}. If it fails, the task pauses and asks you; nothing switches on its own.` });
    if (row) { row.model = spec; row.modelSource = "override"; row.overrideScope = scope;
      row.modelWhy = scope === "agent" ? `you typed ${label} right after @${row.name}` : `you typed ${label} apart from any agent, so it applies to every agent you named`; row.notes.push(`model override for this task only; ${a?.name}'s saved model stays ${a?.model || "unchanged"}. ${c.item.priceNote ?? ""}`.trim()); }
    if (key === "*") {
      missionModel = spec;
      issues.push({ level: "warn", model: spec, text: `${label} is for the sub-agents GIDEON starts for this task. GIDEON itself stays on its own model; to change that, pick the Orchestrator model before the mission starts. Sub-agent calls pick a model family, so the exact version may differ.` });
    }
    events.push(evt(ctx.task, "model.override.accepted", key, spec, { scope, price: c.item.priceNote ?? "unknown" }));
  }

  for (const r of rows.values()) if (r.modelSource === "default" && ctx.advice?.[r.agent]) r.notes.push(`track record: ${ctx.advice[r.agent]}`);

  // Default models must be usable too; an unusable default is shown, never swapped.
  for (const r of rows.values()) {
    if (r.modelSource === "default" && r.included && r.model) {
      const c = check(ctx.models, r.model);
      if (!c.ok && c.reason !== "unknown model") issues.push({ level: "block", agent: r.agent, model: r.model, text: `${r.name}'s default model ${r.model} is not available: ${c.reason}.`, alternatives: suggestAlternatives(ctx.models, r.model) });
      if (!c.ok && c.reason === "unknown model") issues.push({ level: "warn", agent: r.agent, model: r.model, text: `${r.name}'s default model ${r.model} is not in the live list; availability unknown.` });
    }
  }

  // Order: by phase; read-tier rows in a phase may share a step; a writer gets a step of its own.
  const live = [...rows.values()].filter((r) => r.included);
  const phases = [...new Set(live.map((r) => r.phase))].sort((a, b) => a - b);
  const steps: string[][] = [];
  let prev: string[] = [];
  for (const ph of phases) {
    const inPh = live.filter((r) => r.phase === ph);
    const reads = inPh.filter((r) => r.tier === "read").map((r) => r.agent);
    const writes = inPh.filter((r) => r.tier !== "read").map((r) => r.agent);
    const groups = [...(reads.length ? [reads] : []), ...writes.map((w) => [w])];
    for (const g of groups) { for (const id of g) rows.get(id)!.dependsOn = [...prev]; steps.push(g); prev = g; }
  }

  const permissions = live.map((r) => ({ agent: r.agent, tier: r.tier }));
  const approvals: string[] = [];
  if (live.some((r) => r.tier !== "read")) approvals.push("Merging written changes needs your approval (approval.ts).");
  if (live.some((r) => r.tier === "full")) approvals.push("Network, push, destructive or settings actions need your approval.");
  approvals.push("Nothing starts until you press Run.");

  const sum = (pick: (r: PlanRow) => Range | null): Range | null => {
    if (!live.length || live.some((r) => !pick(r))) return null;
    return live.reduce<Range>((t, r) => ({ min: t.min + pick(r)!.min, max: t.max + pick(r)!.max }), { min: 0, max: 0 });
  };
  const limitations = [
    "Cost and time are ranges from past runs; \"unknown\" means there is no data yet.",
    "Which files each agent will touch is not known before the run, so writers are never run together.",
    "Order is a plan. GIDEON may change it and will say why.",
    "The worker limit in settings still applies at run time.",
  ];
  if (req.demoted.length) issues.push({ level: "warn", text: `Kept as plain text, not mentions (inside code or a quote): ${req.demoted.map((m) => "@" + m.label).join(", ")}.` });
  if (!req.text.trim()) issues.push({ level: "block", text: "Say what the mission should do." });

  return {
    objective: req.text, rows: [...rows.values()], steps, issues, permissions, approvals,
    estimate: { cost: sum((r) => r.cost), seconds: sum((r) => r.seconds) }, limitations,
    canRun: !issues.some((i) => i.level === "block"), events, missionModel,
  };
}

/** A requested model failed while the task ran. The task pauses; nothing is switched. Choices go to the user. */
export function modelFailed(task: string, agent: string, spec: string, reason: string, models: ModelItem[], needsTools = true) {
  return { pause: true as const, agent, model: spec, alternatives: suggestAlternatives(models, spec, needsTools), event: evt(task, "model.override.failed", agent, spec, { reason }) };
}
