// Permission tiers for agent work (T3 Code plan, unit T3). Pure: no imports, erasable TS only.
// A tier says what a task may do while it runs. It is not the merge gate (approval.ts) and does not replace it.
// "write" is not a sandbox: run-tool at write must still pass cmdguard and argument filtering; destructive, network, push and settings need "full" and, for settings, a separate user approval.
// Used so far by mission.ts: scopeWarning() warns (never blocks) when a sub-agent uses a tool above its role's tier. Other wiring is a later unit.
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

/** Warn-only check: a sub-agent used a tool above the tier its role's tool list implies. Returns the warning text, or undefined.
 *  `roleTools` is undefined for a role that is not in the roster (the dispatch check already warns about those). Nothing is blocked. */
export const scopeWarning = (role: string, roleTools: readonly unknown[] | undefined, tool: unknown): string | undefined => {
  const a = toolAction(tool);
  if (!roleTools || !a) return undefined;
  const tier = tierFromTools(roleTools);
  return allows(tier, a) ? undefined : `${role} (${tier} tier) used ${String(tool)}, which needs the ${NEEDS[a]} tier`;
};
