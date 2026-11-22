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
const last = (subs: SubRecord[], type: string) => subs.filter((s) => s.type === type && s.status === "done" && s.result).at(-1)?.result;

/** Tester prompt: "pass or fail" first, "status is pass, fail or not-run". The latest run wins (a rerun after a fix). */
function testsOf(text?: string): Check {
  // Every line that leads with a verdict; "pass 160" / "fail 7" are node's summary counts, not verdicts. Any fail fails.
  const all = [...(text ?? "").matchAll(/^\W*(?:status\W*)?(pass|fail|not-run)\b(?![ \t]*\d)(?![ \t]*:[ \t]*0\b)(?!-)/gim)].map((m) => m[1].toLowerCase());
  return all.includes("fail") ? "fail" : all.at(-1) === "pass" ? "pass" : "none";
}
/** Reviewer prompt: "SPEC: pass or fail, QUALITY: pass or fail". Accepts "SPEC PASS" too. Any fail fails; pass needs SPEC pass. */
function reviewOf(text?: string): Check {
  if (!text) return "none";
  const spec = /\bSPEC\W{0,6}(pass|fail)/i.exec(text)?.[1].toLowerCase();
  const qual = /\bQUALITY\W{0,6}(pass|fail)/i.exec(text)?.[1].toLowerCase();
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

/** Verdict for a finished task. With sub-agents: the evidence verdict. Without: a chat answer, verified unless the orchestrator itself wrote files (observed tool use, not task wording). */
export function missionVerdict(subs: SubRecord[], wrote: boolean | undefined): Verdict {
  if (subs.length) { const e = gatherEvidence({ subs }); return completionVerdict({ ...e, codeChanged: e.codeChanged || !!wrote }); }
  return wrote ? "unverified" : "verified";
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
