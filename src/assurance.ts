// Engineering Assurance page data: one row per project from its GEA evidence records (`.gea/evidence/*.json`). Pure: no files, no DOM.
// Shows what ran. It never decides acceptance (GIDEON does) and never invents a row for a project without records.
import type { GeaRecord } from "./geaevidence.ts";

export type AssuranceRow = {
  project: string; cwd: string; records: number;
  latest?: { id: string; verdict: string; profile: string; task: string; finishedAt: string; failing: string[]; notRun: string[]; passed: number; total: number };
  chain: "intact" | "broken" | "unchecked";
  history: { verdict: string; finishedAt: string }[];
};
type Rec = GeaRecord & { task?: string };

const VERDICT_CLASS: Record<string, string> = { VERIFIED: "ok", FAILED: "bad", INCOMPLETE: "wait", AWAITING_APPROVAL: "wait" };
export const verdictClass = (v: string) => VERDICT_CLASS[v] ?? "dim";

/** Build the row for one project. `chain`: the CLI's verdict on the whole chain, or "unchecked" when it could not run there. */
export function assuranceRow(project: string, cwd: string, records: Rec[], chain: AssuranceRow["chain"]): AssuranceRow {
  const sorted = [...records].filter((r) => r.id && r.verdict && Number.isFinite(Date.parse(r.finishedAt ?? ""))).sort((a, b) => Date.parse(a.finishedAt ?? "") - Date.parse(b.finishedAt ?? ""));
  const last = sorted.at(-1);
  const checks = last?.checks ?? [];
  return {
    project, cwd, records: sorted.length, chain,
    latest: last && {
      id: last.id, verdict: last.verdict, profile: last.profile ?? "", task: String(last.task ?? ""), finishedAt: last.finishedAt ?? "",
      failing: checks.filter((c) => c.status === "FAIL").map((c) => c.id),
      notRun: checks.filter((c) => c.status === "NOT_RUN" || c.status === "BLOCKED").map((c) => c.id),
      passed: checks.filter((c) => c.status === "PASS").length, total: checks.length,
    },
    history: sorted.slice(-12).map((r) => ({ verdict: r.verdict, finishedAt: r.finishedAt ?? "" })),
  };
}

/** Projects with records first (newest verification first), then the rest in the order given. */
export function sortRows(rows: AssuranceRow[]): AssuranceRow[] {
  const t = (r: AssuranceRow) => Date.parse(r.latest?.finishedAt ?? "") || 0;
  return [...rows].sort((a, b) => Number(!!b.latest) - Number(!!a.latest) || t(b) - t(a));
}

/** The table for the page. `esc` and `ago` come from the UI so this stays free of the DOM and testable. Only rows with a record are shown; the rest are named below. */
export function assuranceHtml(rows: AssuranceRow[], esc: (v: string) => string, ago: (t: number) => string): string {
  const chainNote = (c: AssuranceRow["chain"]) => c === "intact" ? '<span class="gdPill ok">chain intact</span>' : c === "broken" ? '<span class="gdPill bad">chain broken</span>' : '<span class="gdPill dim">chain not re-checked</span>';
  const body = rows.filter((r) => r.latest).map((r) => {
    const l = r.latest!;
    return `<tr><td><b>${esc(r.project)}</b><br><small class="mut">${r.records} record${r.records === 1 ? "" : "s"} on disk</small></td><td><span class="gdPill ${verdictClass(l.verdict)}">${esc(l.verdict)}</span></td>`
      + `<td>${esc(l.profile)} · ${l.passed}/${l.total} passed${l.failing.length ? `<br><small class="bad">failing: ${esc(l.failing.join(", "))}</small>` : ""}${l.notRun.length ? `<br><small class="mut">not run: ${esc(l.notRun.join(", "))}</small>` : ""}</td>`
      + `<td>${chainNote(r.chain)}</td><td>${esc(ago(Date.parse(l.finishedAt)))}<br><small class="mut mono">${esc(l.id)}</small></td></tr>`;
  }).join("");
  const none = rows.filter((r) => !r.latest).map((r) => esc(r.project));
  return `<table class="gdTable"><thead><tr><th>Project</th><th>Latest</th><th>Checks</th><th>Integrity</th><th>When</th></tr></thead><tbody>${body}</tbody></table>`
    + `${none.length ? `<p class="mut">No records yet: ${none.join(", ")}</p>` : ""}<p class="mut">GIDEON decides acceptance; this page only shows what ran. For the full report run <code>node skills/engineering/verification/gideon-verify.mjs dashboard</code>.</p>`;
}
