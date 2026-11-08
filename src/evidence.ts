// C3: "@@DONE" counts only with test evidence and (when code changed) a reviewer verdict. Pure logic; GIDEON wires it in.
export type Check = "pass" | "fail" | "none";
export type Evidence = { tests: Check; review: Check; codeChanged: boolean };
export type Verdict = "verified" | "unverified" | "failed";
/** Subset of mission.ts SubCard (also what c.subs holds): type, status, result text. */
export type SubRecord = { type: string; status: string; result?: string };

const CODE_AGENTS = new Set(["coder", "quick-edit"]);
const last = (subs: SubRecord[], type: string) => subs.filter((s) => s.type === type && s.status === "done" && s.result).at(-1)?.result;

/** Tester prompt: "pass or fail" first, "status is pass, fail or not-run". The latest run wins (a rerun after a fix). */
function testsOf(text?: string): Check {
  // Every line that leads with a verdict; "pass 160" / "fail 7" are node's summary counts, not verdicts. Any fail fails.
  const all = [...(text ?? "").matchAll(/^\W*(?:status\W*)?(pass|fail|not-run)\b(?![ \t]*\d)/gim)].map((m) => m[1].toLowerCase());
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
    codeChanged: input.codeChanged ?? subs.some((s) => CODE_AGENTS.has(s.type)),
  };
}

export function completionVerdict(e: Evidence): Verdict {
  if (e.tests === "fail" || e.review === "fail") return "failed";
  return e.tests === "pass" && (e.review === "pass" || !e.codeChanged) ? "verified" : "unverified";
}

export const verdictLabel = (v: Verdict) => v === "verified" ? "done" : v === "unverified" ? "done (unverified)" : "failed";
