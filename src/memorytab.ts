// Pure helpers for the Memory section on the Knowledge page: filtering, conflict groups, and which buttons a note gets. No DOM, no I/O.
import type { Memory, Source } from "./memory.ts";
import { clean } from "./learning.ts";

export type MemFilter = { project: string; status: string; q: string };
export type MemAction = "approve" | "retract" | "keep" | "keep-both" | "undo";
export type MemButton = { action: MemAction; label: string; danger?: boolean };

/** "global" or the project name out of a "project:<name>" scope. */
export const scopeLabel = (scope: string) => (scope.startsWith("project:") ? scope.slice(8) : "global");

/** Distinct scopes for the project filter, global first. */
export function projects(notes: Memory[]): string[] {
  const set = new Set(notes.map((n) => n.scope));
  return [...set].sort((a, b) => (a === "global" ? -1 : b === "global" ? 1 : a.localeCompare(b)));
}

export function filterNotes(notes: Memory[], f: MemFilter): Memory[] {
  const q = f.q.trim().toLowerCase();
  return notes.filter((n) => {
    if (f.project !== "all" && n.scope !== f.project) return false;
    if (f.status !== "all" && n.status !== f.status) return false;
    return !q || `${n.subject} ${n.claim} ${n.type} ${n.scope}`.toLowerCase().includes(q);
  });
}

/** Each conflicted note with the notes it conflicts with (either direction); a group appears once. */
export function conflictGroups(notes: Memory[]): { notes: Memory[] }[] {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const out: { notes: Memory[] }[] = [];
  for (const n of notes) {
    if (n.status !== "conflicted" || seen.has(n.id)) continue;
    const group = new Map<string, Memory>([[n.id, n]]);
    const todo = [n];
    while (todo.length) {
      const cur = todo.pop()!;
      for (const o of notes) {
        if (o.status !== "conflicted" || group.has(o.id)) continue;
        if (cur.conflicts_with.includes(o.id) || o.conflicts_with.includes(cur.id)) { group.set(o.id, o); todo.push(o); }
      }
      for (const id of cur.conflicts_with) { const o = byId.get(id); if (o && o.status === "conflicted" && !group.has(id)) { group.set(id, o); todo.push(o); } }
    }
    for (const id of group.keys()) seen.add(id);
    if (group.size > 1) out.push({ notes: [...group.values()] });
  }
  return out;
}

export function actionsFor(n: Memory, all: Memory[] = []): MemButton[] {
  const retract: MemButton = { action: "retract", label: "Retract", danger: true };
  if (n.status === "proposed") return [{ action: "approve", label: "Approve" }, retract];
  if (n.status === "conflicted") return [{ action: "keep", label: "Keep this" }, { action: "keep-both", label: "Keep both" }, retract];
  if (n.status === "verified" || n.status === "inferred") {
    const b = [retract];
    const replaced = n.supersedes.length > 0 && n.supersedes.every((id) => all.find((x) => x.id === id)?.superseded_by === n.id);
    if (replaced) b.push({ action: "undo", label: "Undo replace", danger: true });
    return b;
  }
  return [];
}

/** The most trustworthy source: user > test > code > doc > web > agent. */
export function bestSource(n: Memory): Source | undefined {
  const rank = ["user", "test", "code", "doc", "web", "agent"];
  return [...n.sources].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind))[0];
}

/** What the Proposals section shows for one open proposal: exactly the cleaned text that would be written, the evidence, and for a retire the target rule's current claim. */
export function proposalView(p: { id: string; kind: string; rule: string; target?: string; evidence: { task: string; session: string; ref: string }[] }, notes: Memory[] = []) {
  const retire = p.kind === "retire", target = retire ? notes.find((n) => n.id === p.target) : undefined;
  return { id: p.id, retire, editable: !retire, claim: clean(p.rule), target: p.target ?? "", targetClaim: retire ? (target ? target.claim : "(rule not found; it may be retracted)") : "", count: p.evidence.length,
    label: `${p.evidence.length} piece${p.evidence.length === 1 ? "" : "s"} of evidence`, links: p.evidence.map((e) => `${e.ref} (task ${e.task}, session ${e.session})`) };
}
