// Evidence and claims: every important statement in a research report must point at a source line it can be checked against.
// Idea from Lawglass (Apache-2.0, studied as a reference; no code or text copied): an answer is only as good as the words it can show,
// a quote is checked against the text the model was actually given, and an answer that cites nothing is flagged, not trusted.
// Pure: no I/O, no model call, no clock (callers pass `now`). It judges citations against sources; it does not fetch sources or write a database.
export type ClaimKind = "fact" | "inference" | "recommendation";
export type ClaimClass = "verified" | "inference" | "recommendation" | "unverified" | "conflicting";
export interface Source { id: string; label: string; text: string; kind: "file" | "web" | "doc"; retrievedAt?: string /* ISO */; location?: string }
export interface Citation { source: string; quote: string }
export interface Claim { id: string; kind: ClaimKind; text: string; cites: Citation[]; subject?: string; value?: string /* for contradiction checks: same subject, different value */; important?: boolean }

const norm = (s: string) => s.replace(/[\u200b-\u200f\u2060-\u2064\ufeff\u00ad]/g, "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
export interface CitationCheck { found: boolean; exact: boolean; line?: number; why?: string }
/** Does the quote really appear in the source? Exact text wins; whitespace, case and quote-mark differences count as found-but-not-exact. Never a fuzzy match. */
export function checkCitation(c: Citation, sources: readonly Source[]): CitationCheck {
  const s = sources.find((x) => x.id === c.source);
  if (!s) return { found: false, exact: false, why: "source not in the list the answer was given" };
  const q = String(c.quote ?? "");
  if (norm(q).length < 8) return { found: false, exact: false, why: "quote is too short to mean anything" };
  const i = s.text.indexOf(q);
  if (i >= 0) return { found: true, exact: true, line: s.text.slice(0, i).split("\n").length };
  const nt = norm(s.text), nq = norm(q), j = nt.indexOf(nq);
  if (j < 0) return { found: false, exact: false, why: "quote does not appear in the source" };
  // line of the normalized hit: count newlines in the original up to the same word position
  const words = nt.slice(0, j).split(" ").length - 1;
  let line = 1, seen = 0;
  for (const ln of s.text.split("\n")) { const n = norm(ln).split(" ").filter(Boolean).length; if (seen + n > words) break; seen += n; line++; }
  return { found: true, exact: false, line };
}

export type Confidence = "high" | "medium" | "low" | "none";
export interface Judged { claim: Claim; cls: ClaimClass; confidence: Confidence; problems: string[]; lines: (number | undefined)[] }
/** Class and confidence of one claim. A fact needs at least one verified quote; an inference needs a verified premise; a recommendation is never passed off as a fact. */
export function judge(claim: Claim, sources: readonly Source[]): Judged {
  const checks = claim.cites.map((c) => checkCitation(c, sources)), ok = checks.filter((c) => c.found), problems = checks.flatMap((c, i) => (c.found ? [] : [`cite ${i + 1}: ${c.why}`]));
  const distinct = new Set(claim.cites.filter((_, i) => checks[i].found).map((c) => c.source)).size;
  const confidence: Confidence = !ok.length ? "none" : ok.every((c) => c.exact) && distinct >= 2 ? "high" : ok.some((c) => c.exact) ? "medium" : "low";
  let cls: ClaimClass;
  if (claim.kind === "recommendation") cls = "recommendation";
  else if (claim.kind === "inference") cls = ok.length ? "inference" : "unverified";
  else cls = ok.length ? "verified" : "unverified";
  if (claim.kind === "fact" && !claim.cites.length) problems.push("a factual claim with no citation");
  return { claim, cls, confidence, problems, lines: checks.map((c) => c.line) };
}

/** Same subject, different value, both backed by a verified quote: conflicting evidence. The claims are kept side by side; neither is dropped. */
export function findConflicts(judged: readonly Judged[]): [Judged, Judged][] {
  const bySubject = new Map<string, Judged[]>();
  for (const j of judged) if (j.cls === "verified" && j.claim.subject && j.claim.value !== undefined) (bySubject.get(norm(j.claim.subject)) ?? bySubject.set(norm(j.claim.subject), []).get(norm(j.claim.subject))!).push(j);
  const out: [Judged, Judged][] = [];
  for (const js of bySubject.values()) for (let a = 0; a < js.length; a++) for (let b = a + 1; b < js.length; b++) if (norm(js[a].claim.value!) !== norm(js[b].claim.value!)) out.push([js[a], js[b]]);
  return out;
}

export type Freshness = "fresh" | "stale" | "unknown";
/** A source with no retrieval date is unknown, never fresh. */
export function freshness(s: Source, now: Date, maxAgeDays = 90): Freshness {
  const t = s.retrievedAt ? Date.parse(s.retrievedAt) : NaN;
  if (!Number.isFinite(t)) return "unknown";
  return (now.getTime() - t) / 864e5 > maxAgeDays ? "stale" : "fresh";
}

export interface ReportCheck { judged: Judged[]; conflicts: [Judged, Judged][]; counts: Record<ClaimClass, number>; staleSources: string[]; problems: string[]; ok: boolean }
/** Check a whole report. `ok` is false when an important fact is unverified or any verified facts conflict; a stale or undated source is listed, not hidden. */
export function checkReport(claims: readonly Claim[], sources: readonly Source[], now: Date, maxAgeDays = 90): ReportCheck {
  const judged = claims.map((c) => judge(c, sources)), conflicts = findConflicts(judged);
  const counts = { verified: 0, inference: 0, recommendation: 0, unverified: 0, conflicting: 0 } as Record<ClaimClass, number>;
  const inConflict = new Set(conflicts.flat().map((j) => j.claim.id));
  for (const j of judged) { if (inConflict.has(j.claim.id)) j.cls = "conflicting"; counts[j.cls]++; }
  const used = new Set(claims.flatMap((c) => c.cites.map((x) => x.source)));
  const staleSources = sources.filter((s) => used.has(s.id) && freshness(s, now, maxAgeDays) !== "fresh").map((s) => `${s.id} (${freshness(s, now, maxAgeDays)})`);
  const problems = [
    ...judged.filter((j) => j.claim.kind === "fact" && j.cls === "unverified" && j.claim.important !== false).map((j) => `important fact "${j.claim.id}" has no verified source`),
    ...conflicts.map(([a, b]) => `claims ${a.claim.id} and ${b.claim.id} disagree about "${a.claim.subject}"`),
  ];
  return { judged, conflicts, counts, staleSources, problems, ok: !problems.length };
}

/** Render a checked report as Markdown: each claim with its class, the quote and the source line. Unverified claims say so in the text. */
export function renderReport(r: ReportCheck, sources: readonly Source[]): string {
  const label = (id: string) => sources.find((s) => s.id === id)?.label ?? id;
  const lines = r.judged.map((j) => {
    const refs = j.claim.cites.map((c, i) => `[${label(c.source)}${j.lines[i] ? `:${j.lines[i]}` : ""}]`).join(" ");
    return `- **${j.cls.toUpperCase()}** (${j.confidence}) ${j.claim.text} ${refs}${j.problems.length ? ` _(${j.problems.join("; ")})_` : ""}`;
  });
  return [...lines, ...(r.staleSources.length ? ["", `Sources to refresh: ${r.staleSources.join(", ")}`] : [])].join("\n");
}
