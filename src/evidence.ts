import type { GeaSummary } from "./geaevidence.ts";
// C3: "@@DONE" counts only with test evidence and (when code changed) a reviewer verdict. Pure logic; GIDEON wires it in.
export type Check = "pass" | "fail" | "none";
export type Evidence = { tests: Check; review: Check; codeChanged: boolean };
export type Verdict = "verified" | "unverified" | "failed";
/** Subset of mission.ts SubCard (also what c.subs holds): type, status, result text. */
export type SubRecord = { type: string; status: string; result?: string };

const CODE_AGENTS = new Set(["coder", "quick-edit"]);
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|rs|py|go|java|kt|cs|cpp|cc|c|h|hpp|rb|php|swift|vue|svelte|css|scss|html|sql|sh|ps1|toml|ya?ml|json)\b/i, ANYFILE = /\.[a-z0-9]{1,5}\b/i;
/** Conservative: any editor run counts as a code change unless every file its reports name is a non-source file (e.g. check.txt). */
const codeChangedBy = (r: string[]) => r.length > 0 && (!r.some((t) => ANYFILE.test(t)) || r.some((t) => SOURCE.test(t)));
const OR = String.raw`(?!\s*(?:,|/|\bor\b)\s*(?:pass|fail|not-run)\b)`; // appended to a verdict pattern; // "pass or fail", "pass, fail or not-run": a copied format line, not a verdict
const last = (subs: SubRecord[], type: string) => subs.filter((s) => s.type === type && s.status === "done" && s.result).at(-1)?.result;

/** Tester prompt: "pass or fail" first, "status is pass, fail or not-run". The latest run wins (a rerun after a fix). */
function testsOf(text?: string): Check {
  // Every line that leads with a verdict; "pass 160" / "fail 7" are node's summary counts, not verdicts. Any fail fails.
  const all = [...(text ?? "").matchAll(new RegExp(String.raw`^\W*(?:status\W*)?(pass|fail|not-run)\b(?![ \t]*\d)(?![ \t]*:[ \t]*0\b)(?!-)` + OR, "gim"))].map((m) => m[1].toLowerCase());
  return all.includes("fail") ? "fail" : all.at(-1) === "pass" ? "pass" : "none";
}
/** Reviewer prompt: "SPEC: pass or fail, QUALITY: pass or fail". Accepts "SPEC PASS" too. Any fail fails; pass needs SPEC pass. */
function reviewOf(text?: string): Check {
  if (!text) return "none";
  const spec = new RegExp(String.raw`\bSPEC\W{0,6}(pass|fail)\b` + OR, "i").exec(text)?.[1].toLowerCase();
  const qual = new RegExp(String.raw`\bQUALITY\W{0,6}(pass|fail)\b` + OR, "i").exec(text)?.[1].toLowerCase();
  return spec === "fail" || qual === "fail" ? "fail" : spec === "pass" ? "pass" : "none";
}

/** codeChanged defaults to "a coder or quick-edit sub-agent ran"; pass it to override. */
export function gatherEvidence(input: { subs: SubRecord[]; codeChanged?: boolean }): Evidence {
  const { subs } = input;
  return {
    tests: testsOf(last(subs, "tester")),
    review: reviewOf(last(subs, "reviewer")),
    // An editor ran AND some report names a source file. A coder that only wrote check.txt is not a code change (live test, 2026-11-08).
    codeChanged: input.codeChanged ?? codeChangedBy(subs.filter((s) => CODE_AGENTS.has(s.type)).map((s) => s.result ?? "")),
  };
}

export function completionVerdict(e: Evidence): Verdict {
  if (e.tests === "fail" || e.review === "fail") return "failed";
  return e.tests === "pass" && (e.review === "pass" || !e.codeChanged) ? "verified" : "unverified";
}

// ----- Phase 4: numbered acceptance criteria and EVIDENCE rows -----
/** Acceptance criteria named in a brief: lines like "AC-1: the export works offline" (also "- AC-2 - ..."). Keyed by "AC-n". */
export const MAX_ACS = 10;
const acId = (n: string) => `AC-${Number(n)}`; // "AC-01" and "AC-1" are the same criterion
export function parseAcs(brief: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of String(brief ?? "").matchAll(/^[ \t>*-]*\**AC-(\d{1,2})\**[ \t]*[:.)\u2013-][ \t]*(\S.*)$/gim)) {
    if (Object.keys(out).length >= MAX_ACS) break;
    out[acId(m[1])] ??= m[2].trim().slice(0, 200);
  }
  return out;
}
export type EvidenceRow = { ac: string; result: "PASS" | "FAIL"; observation: string; artifact: string; by: string };
/** Agents whose rows count: only verifiers, never the agent that wrote the change. */
const VERIFIERS = new Set(["tester", "reviewer"]);
/** `EVIDENCE AC-n | PASS|FAIL | observation | artifact` rows from verifier agents' final reports.
 *  Only plain lines (or one "- " bullet) count, so a quoted "> EVIDENCE ..." line from a file or the coder is not credited.
 *  A row whose result column is not PASS but which says FAIL counts as FAIL (a malformed failure is never dropped).
 *  Per criterion: each verifier type's latest row stands, and any FAIL among those wins, so a reviewer's PASS cannot erase the tester's FAIL;
 *  only the same verifier reporting again later (a rerun after a fix) can turn its own FAIL into PASS. */
export function evidenceRows(subs: SubRecord[]): EvidenceRow[] {
  const latest = new Map<string, EvidenceRow>(); // key: AC + verifier type
  for (const s of subs) {
    if (!VERIFIERS.has(s.type) || s.status !== "done" || !s.result) continue;
    for (const m of s.result.matchAll(/^(?:- )?EVIDENCE[ \t]+AC-(\d{1,2})\b[ \t]*(.*)$/gm)) {
      const cols = m[2].replace(/^\|/, "").split("|").map((x) => x.trim());
      const result = /^PASS$/i.test(cols[0] ?? "") ? "PASS" : /\bFAIL\b/i.test(m[2]) ? "FAIL" : undefined;
      if (!result) continue;
      const ac = acId(m[1]);
      latest.set(`${ac}|${s.type}`, { ac, result, observation: (cols[1] ?? "").slice(0, 200), artifact: cols.slice(2).join(" | ").slice(0, 200), by: s.type });
    }
  }
  const byAc = new Map<string, EvidenceRow>();
  for (const r of latest.values()) { const cur = byAc.get(r.ac); if (!cur || (r.result === "FAIL" && cur.result === "PASS")) byAc.set(r.ac, r); }
  return [...byAc.values()];
}
/** Criteria with no PASS row from a verifier (a FAIL row counts as not passed too). */
export function missingAcs(subs: SubRecord[], acs: string[]): string[] {
  const rows = evidenceRows(subs);
  return acs.filter((a) => !rows.some((r) => r.ac === a && r.result === "PASS"));
}

/** Verdict for a finished task. With sub-agents: the evidence verdict. Without: a chat answer, verified unless the orchestrator itself wrote files (observed tool use, not task wording). */
export function missionVerdict(subs: SubRecord[], wrote: boolean | undefined, acs: string[] = [], gea?: GeaSummary, requireGea = false): Verdict {
  // GEA record (a real run of the standard verification command): a trusted FAILED fails the task; an untrusted chain caps it at unverified.
  if (gea?.trusted && gea.verdict === "FAILED") return "failed";
  const base = missionVerdictCore(subs, wrote, acs, gea);
  if (base === "verified" && requireGea && geaGap(subs, wrote, gea)) return "unverified"; // Settings.requireGea: a code change needs a real record
  return gea && !gea.trusted && base === "verified" ? "unverified" : base;
}
/** Why a code-changing task has no GEA backing: no record, an untrusted chain, or a record that did not say VERIFIED. Undefined when it is backed, or no code changed. */
export function geaGap(subs: SubRecord[], wrote: boolean | undefined, gea?: GeaSummary): string | undefined {
  if (!(gatherEvidence({ subs }).codeChanged || wrote)) return undefined;
  if (!gea) return "no GEA record for this task";
  if (!gea.trusted) return "the GEA evidence chain is not intact";
  return gea.verdict === "VERIFIED" ? undefined : `the GEA record says ${gea.verdict}`;
}
function missionVerdictCore(subs: SubRecord[], wrote: boolean | undefined, acs: string[], gea?: GeaSummary): Verdict {
  if (!subs.length) return wrote || acs.length ? "unverified" : "verified";
  const e = gatherEvidence({ subs });
  // A trusted VERIFIED record stands in for a tester's report when the tester gave none. The reviewer rule is unchanged.
  if (gea?.trusted && gea.verdict === "VERIFIED" && gea.testsPass && e.tests === "none") e.tests = "pass";
  const legacy = completionVerdict({ ...e, codeChanged: e.codeChanged || !!wrote });
  if (!acs.length) return legacy; // briefs without numbered criteria: the tester/reviewer rule alone, as before
  // Closure rule: any FAIL row fails; "done (verified)" needs a verifier's PASS row for every criterion, on top of the legacy rule.
  if (legacy === "failed" || evidenceRows(subs).some((r) => acs.includes(r.ac) && r.result === "FAIL")) return "failed";
  return missingAcs(subs, acs).length ? "unverified" : legacy;
}

/** Git state per changed path: "XY" status plus numstat, keyed by path, and HEAD. Built from `git status --porcelain -uall` and `git diff HEAD --numstat`. */
export type GitSnap = { head: string; files: Record<string, string> };
export function parseGitSnap(head: string, status: string, numstat: string): GitSnap {
  const files: Record<string, string> = {};
  for (const l of status.split("\n")) if (l.length > 3) { const p = l.slice(3).split(" -> ").at(-1)!.trim(); files[p] = l.slice(0, 2); }
  for (const l of numstat.split("\n")) { const [a, d, p] = l.split("\t"); if (p) files[p.trim()] = (files[p.trim()] ?? "") + ` ${a}/${d}`; }
  return { head: head.trim(), files };
}
/** Did a source file change between two snapshots? `committed` = names changed by commits made in between (git diff --name-only old new).
 *  ponytail: an already-dirty file edited again with the same +/- line counts is missed; per-file hashes if that matters. */
export function gitChangedSource(before: GitSnap, after: GitSnap, committed: string[] = []): boolean {
  const paths = new Set([...Object.keys(before.files), ...Object.keys(after.files)].filter((p) => before.files[p] !== after.files[p]));
  committed.forEach((p) => paths.add(p));
  return [...paths].some((p) => SOURCE.test(p));
}

/** Is the @@DONE at `at` the previous task's report still on screen? Only when its text equals the last accepted one
 *  and the sent task's echo (`mark`, its first words) is not on screen before it. */
export function staleReport(lines: string[], at: number, summary: string, lastRaw: string | undefined, mark: string | undefined): boolean {
  if (summary !== lastRaw) return false;
  if (!mark) return true;
  const norm = (s: string) => s.replace(/\s+/g, " ");
  const echo = lines.findLastIndex((l, i) => norm(l).includes(mark) && !(i > at && summary.includes(norm(l).trim()))); // a report line quoting the task is not its echo
  return !(echo >= 0 && echo < at);
}
export const sendMark = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 30);

export const verdictLabel =(v: Verdict) => v === "verified" ? "done" : v === "unverified" ? "done (unverified)" : "failed";

const lastBlock = (lines: string[]) => lines.findLastIndex((l) => /^@@BLOCKED(?:[\s:]|$)/.test(l));

/** Identifies the last @@BLOCKED on screen by the text leading up to it, so a later block with the same reason is a different one. Letters and digits only: wrapping does not change it. */
export function blockedKey(lines: string[]): string | undefined {
  const at = lastBlock(lines);
  return at < 0 ? undefined : lines.slice(0, at + 1).join("").replace(/[^\p{L}\p{N}@]+/gu, "").slice(-200);
}

/** Index of the real @@BLOCKED line, or -1. Ignores a contract echo ("@@BLOCKED, then ..."), a line before the echo of the latest send, and the block already handled (`handled`, its blockedKey). lines are trimmed. */
export function blockedAt(lines: string[], mark: string | undefined, handled: string | undefined): number {
  const at = lastBlock(lines);
  if (at < 0) return -1;
  if (mark && lines.findLastIndex((l) => l.replace(/\s+/g, " ").includes(mark)) >= at) return -1;
  return handled?.endsWith(blockedKey(lines)!) ? -1 : at; // endsWith: as the block scrolls up, less of the text before it is left
}

/** A finished code change that the enabled assurance rules refuse to call verified is held for the user instead of closing. */
export function heldForUser(verdict: Verdict, geaNote: string | undefined, indepNote: string | undefined, enforceGea: boolean, enforceIndep: boolean): boolean {
  return verdict === "unverified" && ((enforceGea && !!geaNote) || (enforceIndep && !!indepNote));
}
