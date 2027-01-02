// The agent crew: nineteen named personas (eighteen agents and STANDBY) (from the maintainer's character sheet, 2026-10-25) that every agent, sub-agent
// type, pipeline stage and Claude thread maps onto. Pure data, so the hive, the flow and the tests share one source.

import { CLAUDE_DEFAULTS } from "./models.ts";

export type Head = "swept" | "short" | "bun" | "long" | "bald" | "helmet" | "openhelmet" | "hood";
export type Extra = "stubble" | "smirk" | "headset" | "cables" | "visor" | "implant" | "implants" | "mask" | "glow" | "orbit";
export interface Persona {
  id: string; num: number; name: string; title: string; usage: string; roster?: string /* ROSTER key whose model this persona runs on */; model?: string /* otherwise: the pin in ~/.claude/agents/<id>.md */;
  head: Head; torso: "armor" | "suit"; skin: [string, string]; hairC: string /* hair, helmet or hood colour */; outfit: [string, string, string] /* base, shade, plate highlight */;
  accent: string; eye?: string; extras: Extra[]; ghost?: boolean;
  exec?: string /* display only: the executable sub-agent type GIDEON can run this specialist as */;
}

const LIGHT: [string, string] = ["#f1c7a1", "#d9a27b"], PALE: [string, string] = ["#e6c2a6", "#c99c7d"];
const STEEL: [string, string, string] = ["#6f7680", "#4c525a", "#a3aab3"], GREY: [string, string, string] = ["#5d646d", "#40464e", "#8e959e"];
const WHITE: [string, string, string] = ["#b8bec6", "#8c939b", "#dfe3e8"], DARKS: [string, string, string] = ["#3b4149", "#2a2f35", "#5f6670"];

export const PERSONAS: Persona[] = [
  { id: "gideon", num: 1, name: "GIDEON", title: "Chief Orchestrator", usage: "System delegation, task decomposition, dependency resolution.", model: CLAUDE_DEFAULTS.opus, head: "swept", torso: "armor", skin: LIGHT, hairC: "#b9bcc2", outfit: STEEL, accent: "#2bbcb3", extras: ["stubble", "orbit"] },
  { id: "safo", num: 2, name: "SAFO", title: "Workflow Steward", usage: "Task registration, workflow tracking, accountability.", model: CLAUDE_DEFAULTS.haiku, head: "helmet", torso: "armor", skin: LIGHT, hairC: "#8b929b", outfit: GREY, accent: "#4aa3df", eye: "#d8f1ff", extras: [] },
  { id: "dispatch", num: 3, name: "DISPATCH", title: "Router", usage: "Intelligent routing, model selection, resource allocation.", model: CLAUDE_DEFAULTS.haiku, head: "bun", torso: "armor", skin: LIGHT, hairC: "#d9b46a", outfit: WHITE, accent: "#2bbcb3", extras: ["headset", "cables"] },
  { id: "atlas", num: 4, name: "ATLAS", title: "Systems Architect", usage: "High-level design, dependency mapping, technical trade-offs.", roster: "architect", head: "helmet", torso: "armor", skin: LIGHT, hairC: "#4b525b", outfit: DARKS, accent: "#e8873a", eye: "#ffd9a8", extras: [] },
  { id: "forge", num: 5, name: "FORGE", title: "Implementer", usage: "Feature coding, configuration, bounded development.", roster: "coder", head: "short", torso: "armor", skin: LIGHT, hairC: "#3a2a1e", outfit: ["#4a4f57", "#33373d", "#6d737c"], accent: "#ff8a2a", extras: ["stubble", "glow"] },
  { id: "sentinel", num: 6, name: "SENTINEL", title: "QA Engineer", usage: "Acceptance validation, test automation, regression checks.", roster: "tester", head: "openhelmet", torso: "armor", skin: LIGHT, hairC: "#b5895a", outfit: WHITE, accent: "#4aa3df", extras: [] },
  { id: "critic", num: 7, name: "CRITIC", title: "Adversarial Reviewer", usage: "Assumption challenge, risk evaluation, simpler alternatives.", model: CLAUDE_DEFAULTS.sonnet, head: "swept", torso: "suit", skin: LIGHT, hairC: "#d9dadc", outfit: ["#5b6340", "#454b30", "#737c55"], accent: "#e8b048", extras: ["smirk", "implant"] },
  { id: "aegis", num: 8, name: "AEGIS", title: "Security & Privacy", usage: "Threat modeling, trust boundaries, vulnerability defense.", model: CLAUDE_DEFAULTS.sonnet, head: "short", torso: "armor", skin: PALE, hairC: "#1f1a17", outfit: ["#4a3d6b", "#33294d", "#6d5a99"], accent: "#a97be0", extras: ["glow"], exec: "security" },
  { id: "sherlock", num: 9, name: "SHERLOCK", title: "Debugger", usage: "Root-cause analysis, bug reproduction, fault isolation.", model: CLAUDE_DEFAULTS.sonnet, head: "hood", torso: "suit", skin: LIGHT, hairC: "#6b6a45", outfit: ["#6b6a45", "#4f4e31", "#86855a"], accent: "#d6b04a", extras: ["mask"], exec: "debugger" },
  { id: "scribe", num: 10, name: "SCRIBE", title: "Documentation", usage: "Architecture records, handoffs, knowledge preservation.", model: CLAUDE_DEFAULTS.haiku, head: "bun", torso: "armor", skin: LIGHT, hairC: "#2a1f18", outfit: WHITE, accent: "#b06bff", extras: ["visor"], exec: "docs" },
  { id: "phoenix", num: 11, name: "PHOENIX", title: "Recovery", usage: "Rollback execution, incident response, safe retries.", model: CLAUDE_DEFAULTS.sonnet, head: "short", torso: "suit", skin: LIGHT, hairC: "#5a3b22", outfit: ["#2d2a26", "#1e1c19", "#4a4339"], accent: "#d6a63a", extras: ["implant"] },
  { id: "transcriber", num: 12, name: "TRANSCRIBER", title: "Task Decomposer", usage: "Task decomposition, requirement gathering, subtask planning.", model: CLAUDE_DEFAULTS.haiku, head: "hood", torso: "suit", skin: PALE, hairC: "#2b2e33", outfit: ["#2b2e33", "#1d1f23", "#41454c"], accent: "#4aa3df", extras: [] },
  { id: "integrator", num: 13, name: "INTEGRATOR", title: "Systems Integration", usage: "End-to-end testing, API connection, workflow integration, failover testing.", model: CLAUDE_DEFAULTS.sonnet, head: "long", torso: "armor", skin: LIGHT, hairC: "#e0c27a", outfit: WHITE, accent: "#2bbcb3", extras: ["headset", "cables"] },
  { id: "release", num: 14, name: "RELEASE", title: "Release & Deployment", usage: "Package validation, checklist verification, rollback prep, safe deployment, ships PRs with /ship.", model: CLAUDE_DEFAULTS.haiku, head: "short", torso: "armor", skin: LIGHT, hairC: "#4a3b2e", outfit: GREY, accent: "#6db86d", extras: [] },
  { id: "evolve", num: 15, name: "EVOLVE", title: "Continuous Improvement", usage: "Performance retrospectives, process improvement, prompt optimization, team evolution.", model: CLAUDE_DEFAULTS.sonnet, head: "long", torso: "suit", skin: LIGHT, hairC: "#1e1612", outfit: ["#24262b", "#17181c", "#3a3d44"], accent: "#3fc1d9", extras: ["visor"] },
  { id: "oracle", num: 16, name: "ORACLE", title: "Research & Evidence", usage: "Technical research, documentation search, version analysis.", roster: "Explore", head: "bald", torso: "armor", skin: PALE, hairC: "#c99c7d", outfit: WHITE, accent: "#3fc1d9", extras: ["implants"] },
  { id: "vector", num: 17, name: "VECTOR", title: "Performance", usage: "Profiling, bottleneck analysis, resource optimization.", model: CLAUDE_DEFAULTS.sonnet, head: "helmet", torso: "armor", skin: LIGHT, hairC: "#9aa2ab", outfit: STEEL, accent: "#3fc1d9", eye: "#e6fbff", extras: [] },
  { id: "muse", num: 19, name: "MUSE", title: "Creative Director", usage: "Visual identity, UI/UX, motion and interaction design, design quality.", roster: "designer", head: "long", torso: "suit", skin: ["#b9d2f2", "#8fb0dc"], hairC: "#d9a441", outfit: ["#2f4a7a", "#1f3358", "#8fb4e8"], accent: "#e0aa52", eye: "#7fd6ff", extras: ["orbit"] },
  { id: "standby", num: 18, name: "STANDBY", title: "Unassigned", usage: "Custom specialist integration. Agents Gideon can't place yet land here.", head: "short", torso: "armor", skin: LIGHT, hairC: "#000", outfit: STEEL, accent: "#3f8fd9", extras: [], ghost: true },
];
export const PERSONA = Object.fromEntries(PERSONAS.map((p) => [p.id, p])) as Record<string, Persona>;
export const personaModel = (p: Persona, roster: Record<string, { model: string }>) => (p.roster ? roster[p.roster]?.model : p.model) ?? "";

// First match wins; order matters ("Code review" is CRITIC, not FORGE; "end-to-end testing" is INTEGRATOR, not SENTINEL).
const RULES: [RegExp, string][] = [
  [/gideon|mission|orchestrat|claude/i, "gideon"],
  // Spec v2.0 (option B): SENTINEL runs the `reviewer` sub-agent; SCOUT, MNEMOSYNE and KEEPER folded into ORACLE, SCRIBE and RELEASE.
  [/^reviewer$/i, "sentinel"], [/^researcher$/i, "oracle"], [/scout/i, "oracle"], [/mnemosyne|vault/i, "scribe"], [/keeper/i, "release"],
  [/recover|phoenix|rollback|incident|restore|retry/i, "phoenix"],
  [/secur|aegis|privacy|threat|vuln/i, "aegis"],
  [/review|critic|approv|audit|adversar/i, "critic"],
  [/integrat|\be2e\b|end.?to.?end|\bapi\b|failover/i, "integrator"],
  [/test|\bqa\b|sentinel|verif|accept/i, "sentinel"],
  [/debug|sherlock|diagnos|root.?cause|bug/i, "sherlock"],
  [/perf|vector|profil|optimi|benchmark/i, "vector"],
  [/release|deploy|ship|package|merge/i, "release"],
  [/transcrib|decompos|requirement|spec|subtask|breakdown/i, "transcriber"],
  [/safo|workflow|steward|register|tracking/i, "safo"],
  [/evolve|improv|retro|prompt/i, "evolve"],
  [/muse|design|creative|typograph|animation|motion|^ui$|^ux$/i, "muse"],
  [/architect|atlas|\bplan/i, "atlas"],
  [/explore|research|search|oracle|evidence|investig/i, "oracle"],
  [/doc|scribe|writer|handoff|knowledge|note/i, "scribe"],
  [/code|build|implement|edit|forge|general|engineer|dev/i, "forge"],
  [/dispatch|rout|model|queue|ops|operat/i, "dispatch"],
];
/** Which persona an agent name, sub-agent type or pipeline stage belongs to. Anything unknown lands on STANDBY. */
export function personaFor(name: string): Persona {
  const s = String(name ?? "").trim();
  for (const [re, id] of RULES) if (re.test(s)) return PERSONA[id];
  return PERSONA.standby;
}
