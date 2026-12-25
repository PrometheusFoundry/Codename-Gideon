// Skill contract: turns SKILL.md frontmatter into a checked manifest and a dependency-aware registry. Pure; no I/O.
// Idea from FounderOS (Apache-2.0, concept only): a skill is more than a prompt. It declares inputs, outputs, requirements and permissions,
// and a skill that has not been reviewed stays "draft" and is never offered for execution. Legacy skills (no contract fields) stay valid.

export const PERMISSIONS = ["read", "write", "shell", "network", "git-push", "secrets", "spend"] as const;
export type Permission = (typeof PERMISSIONS)[number];
/** Permissions that change state outside the working tree or cost money. A skill that declares one must say `approval: required`. */
export const SENSITIVE: readonly Permission[] = ["shell", "network", "git-push", "secrets", "spend"];
export const TYPES = ["string", "path", "number", "boolean", "json"] as const;
export type Status = "draft" | "enabled" | "disabled";
export type Param = { name: string; type: (typeof TYPES)[number] };

export type Skill = {
  name: string; description: string; version?: string; status: Status; legacy: boolean;
  inputs: Param[]; outputs: Param[]; requires: string[]; depends: string[]; permissions: Permission[]; approval: "required" | "none";
};
export type Problem = { skill: string; level: "error" | "warn"; msg: string };

const list = (s?: string) => (s ? s.replace(/^\[|\]$/g, "").split(/\s*,\s*/).map((t) => t.replace(/^["']|["']$/g, "").trim()).filter(Boolean) : []);
const SEMVER = /^\d+\.\d+\.\d+$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// version and status alone do not make a contract skill: many existing skills carry them.
const CONTRACT = ["inputs", "outputs", "requires", "depends", "permissions", "approval"];

function params(raw: string | undefined, skill: string, field: string, bad: Problem[]): Param[] {
  return list(raw).map((p) => {
    const parts = p.split(":").map((x) => x.trim()), [name, type = "string"] = parts;
    if (!name || parts.length > 2 || !NAME.test(name) || !(TYPES as readonly string[]).includes(type)) bad.push({ skill, level: "error", msg: `${field} "${p}" must be name:type with type one of ${TYPES.join(", ")}` });
    return { name, type: type as Param["type"] };
  });
}

/** Parse one skill's frontmatter (as returned by agents.ts `frontmatter`). Fallback name is the folder name. */
export function parseSkill(meta: Record<string, string>, fallbackName: string): { skill: Skill; problems: Problem[] } {
  const name = meta.name || fallbackName, problems: Problem[] = [];
  const legacy = !CONTRACT.some((k) => k in meta);
  const bad = (msg: string, level: Problem["level"] = "error") => problems.push({ skill: name, level, msg });
  if (!NAME.test(name)) bad(`name "${name}" must be lowercase letters, digits and hyphens`);
  if (!meta.description?.trim()) bad("description is empty");
  else if (meta.description.length > 1024) bad("description is longer than 1024 characters");
  if (meta.version && !SEMVER.test(meta.version)) bad(`version "${meta.version}" must be MAJOR.MINOR.PATCH`);
  const status = (meta.status || (legacy ? "enabled" : "draft")) as Status; // a contract skill starts as draft until a person enables it
  if (!["draft", "enabled", "disabled"].includes(status)) bad(`status "${status}" must be draft, enabled or disabled`);
  const permissions = list(meta.permissions) as Permission[];
  for (const p of permissions) if (!(PERMISSIONS as readonly string[]).includes(p)) bad(`permission "${p}" is unknown (${PERMISSIONS.join(", ")})`);
  const approval = meta.approval === "required" ? "required" : "none";
  if (meta.approval && !["required", "none"].includes(meta.approval)) bad(`approval "${meta.approval}" must be required or none`);
  const risky = permissions.filter((p) => SENSITIVE.includes(p));
  if (risky.length && approval !== "required") bad(`declares ${risky.join(", ")} but not "approval: required"`);
  if (legacy) bad("no contract fields (version, inputs, outputs, permissions); treated as a legacy skill", "warn");
  else if (!meta.version) bad("contract skill has no version", "warn");
  const skill: Skill = { name, description: meta.description ?? "", version: meta.version, status, legacy,
    inputs: params(meta.inputs, name, "inputs", problems), outputs: params(meta.outputs, name, "outputs", problems),
    requires: list(meta.requires), depends: list(meta.depends), permissions, approval };
  for (const [f, ps] of [["inputs", skill.inputs], ["outputs", skill.outputs]] as const)
    if (new Set(ps.map((x) => x.name)).size !== ps.length) bad(`${f} has a duplicate name`);
  return { skill, problems };
}

export type Registry = { skills: Map<string, Skill>; problems: Problem[] };

/** Build a registry from parsed skills. Reports duplicate names, depends on unknown or non-enabled skills, and dependency cycles. */
export function buildRegistry(parsed: { skill: Skill; problems: Problem[] }[]): Registry {
  const skills = new Map<string, Skill>(), problems: Problem[] = [];
  for (const p of parsed) {
    problems.push(...p.problems);
    if (skills.has(p.skill.name)) problems.push({ skill: p.skill.name, level: "error", msg: "duplicate skill name; the first one is kept" });
    else skills.set(p.skill.name, p.skill);
  }
  for (const s of skills.values()) for (const d of s.depends) {
    const t = skills.get(d);
    if (!t) problems.push({ skill: s.name, level: "error", msg: `depends on "${d}", which is not in the registry` });
    else if (s.status === "enabled" && t.status !== "enabled") problems.push({ skill: s.name, level: "error", msg: `is enabled but depends on "${d}", which is ${t.status}` });
  }
  const cycle = findCycle(skills);
  if (cycle) problems.push({ skill: cycle[0], level: "error", msg: `dependency cycle: ${cycle.join(" -> ")}` });
  return { skills, problems };
}

function findCycle(skills: Map<string, Skill>): string[] | undefined {
  const state = new Map<string, 1 | 2>(), path: string[] = [];
  const visit = (n: string): string[] | undefined => {
    if (state.get(n) === 2) return;
    if (state.get(n) === 1) return [...path.slice(path.indexOf(n)), n];
    state.set(n, 1); path.push(n);
    for (const d of skills.get(n)?.depends ?? []) if (skills.has(d)) { const c = visit(d); if (c) return c; }
    path.pop(); state.set(n, 2);
  };
  for (const n of skills.keys()) { const c = visit(n); if (c) return c; }
}

/** Skills to run, dependencies first. Throws if the skill is unknown, not enabled, has a registry error, or sits in a dependency cycle. */
export function runOrder(reg: Registry, name: string): Skill[] {
  const out: Skill[] = [], done = new Set<string>(), path: string[] = [];
  const add = (n: string, from?: string) => {
    const s = reg.skills.get(n);
    if (!s) throw new Error(from ? `"${from}" depends on unknown skill "${n}"` : `unknown skill "${n}"`);
    if (s.status !== "enabled") throw new Error(`skill "${n}" is ${s.status}, not enabled`);
    const bad = reg.problems.find((p) => p.skill === n && p.level === "error");
    if (bad) throw new Error(`skill "${n}" has a contract error: ${bad.msg}`);
    if (path.includes(n)) throw new Error(`dependency cycle: ${[...path.slice(path.indexOf(n)), n].join(" -> ")}`);
    if (done.has(n)) return;
    path.push(n);
    s.depends.forEach((d) => add(d, n));
    path.pop(); done.add(n); out.push(s);
  };
  add(name);
  return out;
}

/** Check a call's arguments against a skill's declared inputs: every input present, no extras. Types are checked loosely (JSON values). */
export function checkInputs(s: Skill, args: Record<string, unknown>): string[] {
  const errs: string[] = [];
  const ok = (t: Param["type"], v: unknown) => t === "number" ? typeof v === "number" && Number.isFinite(v) : t === "boolean" ? typeof v === "boolean" : t === "json" ? v !== undefined : typeof v === "string";
  for (const p of s.inputs) {
    if (!Object.hasOwn(args, p.name)) errs.push(`missing input "${p.name}"`);
    else if (!ok(p.type, args[p.name])) errs.push(`input "${p.name}" must be ${p.type}`);
  }
  for (const k of Object.keys(args)) if (!s.inputs.some((p) => p.name === k)) errs.push(`unexpected input "${k}"`);
  return errs;
}

/** For the Agents page: one badge record per input (same order). Pass project skills before user skills: one registry is built over all of them so `depends` resolves across scopes.
 *  A user skill with the same name as a project skill is shadowed (no error); the same name twice in one scope is an error on the second. Legacy skills stay plain. */
export function badges(entries: { skill: Skill; problems: Problem[]; scope: string }[]): { status: Status; errors: string[] }[] {
  const firstScope = new Map<string, string>(), kept: typeof entries = [], extra = new Map<number, string>();
  entries.forEach((e, i) => {
    const seen = firstScope.get(e.skill.name);
    if (seen === undefined) { firstScope.set(e.skill.name, e.scope); kept.push(e); }
    else if (seen === e.scope) extra.set(i, "duplicate skill name in this scope; the first one is used");
  });
  const reg = buildRegistry(kept), own = new Set(entries.flatMap((e) => e.problems));
  return entries.map((e, i) => {
    if (e.skill.legacy) return { status: "enabled" as Status, errors: [] };
    const errors = e.problems.filter((p) => p.level === "error").map((p) => p.msg);
    if (extra.has(i)) errors.push(extra.get(i)!);
    else if (kept.includes(e)) errors.push(...reg.problems.filter((p) => !own.has(p) && p.level === "error" && p.skill === e.skill.name).map((p) => p.msg));
    return { status: e.skill.status, errors };
  });
}
