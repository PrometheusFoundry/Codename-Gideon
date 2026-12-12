// Engineering layer: capability types, validation and activation. Pure, no model call. Roles are ROSTER keys (src/mission.ts); tiers are router tier names, never model names.
export type Tier = "light" | "general" | "strong";
export interface Capability {
  id: string; source: string; upstreamPath: string; localVersion: string; reuse: "concept" | "adapted" | "copied";
  description: string; requires: string[]; roles: string[]; tier: Tier; permissions: string[]; gate: number | null;
  brief: string; enabled: boolean; status: "ready" | "planned";
  skipKinds?: string[]; // task kinds that never get this brief (for example "ops")
  when?: RegExp; // the task text must match, so a narrow brief does not take one of the few slots
}
export interface Manifest { source: string; url: string; commit: string; licence: string; copyright: string; capabilities: Capability[] }

export const MAX_BRIEF = 1200;

export function validate(manifests: Manifest[], rosterNames: string[]): string[] {
  const out: string[] = [], seen = new Set<string>();
  for (const m of manifests) {
    if (!/^[0-9a-f]{40}$/.test(m.commit)) out.push(`${m.source}: commit is not a full 40-char hash`);
    for (const k of ["source", "url", "licence", "copyright"] as const) if (!m[k]) out.push(`${m.source}: missing ${k}`);
    for (const c of m.capabilities) {
      const p = (s: string) => out.push(`${c.id}: ${s}`);
      if (seen.has(c.id)) p("duplicate id"); seen.add(c.id);
      if (c.source !== m.source || !c.id.startsWith(`${m.source}.`)) p(`id or source does not belong to ${m.source}`);
      if (!c.upstreamPath) p("missing upstreamPath");
      for (const r of c.roles) if (!rosterNames.includes(r)) p(`unknown role ${r}`);
      if (!["light", "general", "strong"].includes(c.tier)) p(`bad tier ${c.tier}`);
      if (c.gate !== null && !(Number.isInteger(c.gate) && c.gate >= 1 && c.gate <= 10)) p(`bad gate ${c.gate}`);
      if (c.brief.length > MAX_BRIEF) p(`brief over ${MAX_BRIEF} characters`);
      if (c.status === "ready" && !c.brief.trim()) p("ready but no brief");
    }
  }
  return out;
}

/** Ready, enabled and not switched off by the user. Planned capabilities are never active. */
export const active = (manifests: Manifest[], disabledIds: string[]): Capability[] =>
  manifests.flatMap((m) => m.capabilities).filter((c) => c.status === "ready" && c.enabled && !disabledIds.includes(c.id));
