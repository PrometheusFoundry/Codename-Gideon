// Permission tiers for agent work (T3 Code plan, unit T3). Pure: no imports, erasable TS only.
// A tier says what a task may do while it runs. It is not the merge gate (approval.ts) and does not replace it.
// "write" is not a sandbox: run-tool at write must still pass cmdguard and argument filtering; destructive, network, push and settings need "full" and, for settings, a separate user approval.
// Used so far by ROLE_TIER: a test keeps every roster role's tools within its declared tier. Other wiring is a later unit.
// Rules: unknown input fails closed (read); a child never gets more than its parent; a project-supplied command runs only if its exact text was approved.
export type Tier = "read" | "write" | "full";
export type Action = "read" | "write-file" | "run-tool" | "destructive" | "network" | "push" | "settings";

const RANK: Record<Tier, number> = { read: 0, write: 1, full: 2 };
/** The lowest tier that allows each action. */
const NEEDS: Record<Action, Tier> = {
  read: "read", "write-file": "write", "run-tool": "write",
  destructive: "full", network: "full", push: "full", settings: "full",
};
const isTier = (t: unknown): t is Tier => typeof t === "string" && Object.hasOwn(RANK, t);
const isAction = (a: unknown): a is Action => typeof a === "string" && Object.hasOwn(NEEDS, a);

/** Unknown or missing tiers count as read. */
export const asTier = (t: unknown): Tier => (isTier(t) ? t : "read");

/** Does `tier` allow `action`? Unknown actions are refused. */
export const allows = (tier: unknown, action: unknown): boolean => isAction(action) && RANK[asTier(tier)] >= RANK[NEEDS[action]];

/** The tier a child task gets: the requested one, never above the parent. No request means the parent's tier. */
export const narrow = (parent: unknown, requested?: unknown): Tier => {
  const p = asTier(parent);
  if (requested === undefined || requested === null) return p;
  const r = asTier(requested);
  return RANK[r] <= RANK[p] ? r : p;
};

/** A command a project supplies (setup or gate script) is approved for one project and one exact text. No trimming, no pattern match. */
export const approvalKey = (project: string, text: string): string => JSON.stringify([project, text]);
export const isApproved = (approved: readonly string[], project: unknown, text: unknown): boolean =>
  typeof project === "string" && typeof text === "string" && approved.includes(approvalKey(project, text));

/** May a project-supplied command run now? It needs the run-tool action and an approval of its exact text.
 *  The caller must still run cmdguard's checkCommand: an approved command may not touch protected roots. */
export const mayRunProjectCommand = (tier: unknown, approved: readonly string[], project: unknown, text: unknown): boolean =>
  allows(tier, "run-tool") && isApproved(approved, project, text);

/** The action a Claude Code tool performs, or undefined for a tool this table does not know (never guessed). */
const TOOL_ACTION: Record<string, Action> = {
  Read: "read", Grep: "read", Glob: "read", Skill: "read",
  Edit: "write-file", Write: "write-file", NotebookEdit: "write-file", Bash: "run-tool",
  WebFetch: "network", WebSearch: "network",
};
export const toolAction = (tool: unknown): Action | undefined => (typeof tool === "string" && Object.hasOwn(TOOL_ACTION, tool) ? TOOL_ACTION[tool] : undefined);

/** The tier a role needs for the tools its roster entry lists: the highest tier any of them requires. Unknown tools are ignored. */
export const tierFromTools = (tools: readonly unknown[]): Tier => {
  let t: Tier = "read";
  for (const x of tools) { const a = toolAction(x); if (a && RANK[NEEDS[a]] > RANK[t]) t = NEEDS[a]; }
  return t;
};

/** The tier each roster role is meant to have (mission.ts ROSTER). The role's tool list may never need more than this; tests/scope.test.ts checks it.
 *  Claude Code already refuses a tool that is not on a role's list, so this is a guard against drift (someone adding Bash to Explore), not a runtime check. */
export const ROLE_TIER: Record<string, Tier> = {
  Explore: "read", architect: "read",
  designer: "write", "quick-edit": "write", coder: "write", tester: "write", reviewer: "write", debugger: "write", security: "write", docs: "write",
  researcher: "full", // WebSearch and WebFetch are network actions
};

/** Runtime check for one tool call of a roster role (T3 unit T3, warn-and-record step). Returns the breach, or undefined when the call is within the role's tier.
 *  Unknown roles and unknown tools return undefined: Claude Code's own tool list stays the real limit, and this never blocks. Pure. */
export const tierBreach = (role: unknown, tool: unknown): { role: string; tool: string; tier: Tier; needs: Action } | undefined => {
  if (typeof role !== "string" || typeof tool !== "string" || !Object.hasOwn(ROLE_TIER, role)) return undefined;
  const needs = toolAction(tool);
  const tier = ROLE_TIER[role];
  return needs && !allows(tier, needs) ? { role, tool, tier, needs } : undefined;
};
