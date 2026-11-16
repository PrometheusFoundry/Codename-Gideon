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

export const verdictLabel = (v: Verdict) => v === "verified" ? "done" : v === "unverified" ? "done (unverified)" : "failed";
