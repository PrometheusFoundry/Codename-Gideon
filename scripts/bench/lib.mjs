// Pure helpers for the benchmark: slice extraction, result parsing, scoring and comparison.
import { stripTypeScriptTypes } from "node:module";

export const UNKNOWN = "unknown";
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : UNKNOWN);

// Text from the first line matching startRe through the first later match of endRe (inclusive). Throws when either is missing.
export function extractSlice(src, startRe, endRe) {
  const s = src.search(startRe);
  if (s < 0) throw new Error(`slice start not found: ${startRe}`);
  const rest = src.slice(s);
  const m = new RegExp(endRe.source, endRe.flags.replace("g", "")).exec(rest);
  if (!m) throw new Error(`slice end not found: ${endRe}`);
  return rest.slice(0, m.index + m[0].length);
}

// ROSTER and the contract text, taken from the real src/mission.ts (which imports the DOM, so only the two slices are run).
export async function loadMission(missionSrc) {
  const roster = extractSlice(missionSrc, /^export const ROSTER\b/m, /^};/m);
  const contract = extractSlice(missionSrc, /^function contract\(/m, /^}/m);
  const js = stripTypeScriptTypes(`${roster}\n${contract}\nexport { contract };`);
  const mod = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  if (!mod.ROSTER || typeof mod.contract !== "function") throw new Error("mission slice did not export ROSTER and contract");
  // Same arguments Gideon uses by default: no agent creation, no ultracode, skills on, no always-on skills.
  const text = mod.contract(false, false, true, []);
  if (typeof text !== "string" || text.length < 500) throw new Error("contract text is missing or too short");
  return { roster: mod.ROSTER, contract: text };
}

// One `claude -p --output-format json` result, with "unknown" wherever the CLI did not say.
export function parseClaudeJson(stdout) {
  let j, all;
  try { j = JSON.parse(stdout); } catch { j = stdout.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } // stream-json: one object per line
  if (Array.isArray(j)) { all = j.filter((x) => x?.type === "result"); j = all.at(-1) ?? j.at(-1); }
  all ??= [j];
  const u = j?.usage ?? {};
  // `usage` covers the last turn only, without sub-agents. `modelUsage` and the cost are totals for the whole run.
  const mu = Object.values(j?.modelUsage ?? {}), total = (k, last) => mu.length && mu.every((m) => typeof m?.[k] === "number") ? mu.reduce((a, m) => a + m[k], 0) : num(last);
  const tokens = { in: total("inputTokens", u.input_tokens), out: total("outputTokens", u.output_tokens), cacheCreate: total("cacheCreationInputTokens", u.cache_creation_input_tokens), cacheRead: total("cacheReadInputTokens", u.cache_read_input_tokens) };
  const turns = all.map((x) => x?.num_turns);
  return {
    isError: Boolean(j?.is_error), subtype: j?.subtype ?? UNKNOWN, text: all.map((x) => x?.result).filter((x) => typeof x === "string").join("\n\n"),
    durationMs: num(j?.duration_ms), turns: turns.every((x) => typeof x === "number") ? turns.reduce((a, b) => a + b, 0) : UNKNOWN, costUsd: num(j?.total_cost_usd), tokens,
    models: j?.modelUsage && typeof j.modelUsage === "object" ? Object.keys(j.modelUsage) : UNKNOWN,
    subAgents: num(j?.subagent_stats?.spawned),
    // Nothing ran at all (login failure, bad flag): the run says nothing about the task.
    infraFailure: Boolean(j?.is_error) && u.output_tokens === 0 && (!u.input_tokens),
  };
}

export function totalTokens(t) {
  const v = [t?.in, t?.out, t?.cacheCreate, t?.cacheRead];
  return v.every((x) => typeof x === "number") ? v.reduce((a, b) => a + b, 0) : UNKNOWN;
}

// Sum phase records (task 7 has two) without inventing numbers: any unknown makes the sum unknown.
export function sumRecords(rs) {
  const add = (vals) => (vals.every((x) => typeof x === "number") ? vals.reduce((a, b) => a + b, 0) : UNKNOWN);
  return {
    durationMs: add(rs.map((r) => r.durationMs)), costUsd: add(rs.map((r) => r.costUsd)), turns: add(rs.map((r) => r.turns)),
    tokens: Object.fromEntries(["in", "out", "cacheCreate", "cacheRead"].map((k) => [k, add(rs.map((r) => r.tokens[k]))])),
  };
}

// Review tasks: which seeded defects the reply names, which it misses, and how many decoy (false-positive) patterns it matches.
export function scoreReview(text, check) {
  const found = [], missed = [];
  for (const d of check.defects) (new RegExp(d.re, "i").test(text) ? found : missed).push(d.id);
  const falsePositives = (check.decoys ?? []).filter((d) => new RegExp(d.re, "i").test(text)).map((d) => d.id);
  return { found, missed, falsePositives, score: { found: found.length, total: check.defects.length } };
}

// node:test TAP summary lines: "# pass N" / "# fail N".
export function parseTap(out) {
  const g = (k) => { const m = out.match(new RegExp(`^# ${k} (\\d+)`, "m")); return m ? Number(m[1]) : null; };
  const pass = g("pass"), fail = g("fail");
  if (pass === null || fail === null) return null;
  return { pass, fail, total: pass + fail };
}

// Share of seeded defects found (or hidden tests passed); a load failure counts as 0.
export const frac = (s) => (s && s.total > 0 ? s.found / s.total : 0);
const pct = (a, b) => (typeof a === "number" && typeof b === "number" && a > 0 ? (b - a) / a : UNKNOWN);

// Before/after rows and the roadmap success rules (docs/integrations/INTEGRATION_ROADMAP.md).
export function compare(before, after, tasks) {
  if (before.model !== after.model) throw new Error(`refusing to compare different models: ${before.model} vs ${after.model}`);
  const ids = (r) => Object.keys(r.tasks ?? {}).sort().join(",");
  if (ids(before) !== ids(after)) throw new Error(`refusing to compare different task sets: [${ids(before)}] vs [${ids(after)}]`);
  const rows = [];
  for (const t of tasks.filter((x) => before.tasks?.[x.id] || after.tasks?.[x.id])) {
    const b = before.tasks?.[t.id], a = after.tasks?.[t.id];
    const tb = b ? totalTokens(b.tokens) : UNKNOWN, ta = a ? totalTokens(a.tokens) : UNKNOWN;
    rows.push({
      id: t.id, name: t.name, category: t.category, tokensBefore: tb, tokensAfter: ta, tokenDelta: pct(tb, ta),
      costBefore: b?.costUsd ?? UNKNOWN, costAfter: a?.costUsd ?? UNKNOWN,
      scoreBefore: b?.score ?? UNKNOWN, scoreAfter: a?.score ?? UNKNOWN,
      passBefore: b?.passed ?? UNKNOWN, passAfter: a?.passed ?? UNKNOWN,
    });
  }
  const rules = [];
  const verdict = (list) => (list.includes("NOT MET") ? "NOT MET" : list.includes("UNKNOWN") ? "UNKNOWN" : list.length === 0 ? "N/A" : list.includes("CEILING") ? "CEILING" : "MET");
  const r1 = rows.filter((r) => r.category === "small").map((r) => (typeof r.tokenDelta !== "number" ? "UNKNOWN" : r.tokenDelta <= 0.05 ? "MET" : "NOT MET"));
  rules.push({ id: "small-fix tokens <= +5%", verdict: verdict(r1) });
  const r2 = rows.filter((r) => r.category === "feature" || r.category === "review").map((r) => {
    if (typeof r.tokenDelta !== "number" || r.scoreBefore === UNKNOWN || r.scoreAfter === UNKNOWN) return "UNKNOWN";
    if (r.tokenDelta > 0.25) return "NOT MET";
    if (frac(r.scoreAfter) > frac(r.scoreBefore)) return "MET";
    return frac(r.scoreBefore) === 1 && frac(r.scoreAfter) === 1 ? "CEILING" : "NOT MET";
  });
  rules.push({ id: "feature/review: more defects found, tokens <= +25%", verdict: verdict(r2) });
  const off = rows.filter((r) => typeof r.tokenDelta === "number" && r.tokenDelta > (r.category === "small" ? 0.05 : 0) && r.scoreBefore !== UNKNOWN && r.scoreAfter !== UNKNOWN && frac(r.scoreAfter) <= frac(r.scoreBefore)).map((r) => r.id);
  rules.push({ id: "cost with no gain is switched off", verdict: off.length ? "TRIGGERED" : "none", detail: off.length ? `tasks ${off.join(", ")}: more tokens, no extra defects found` : "" });
  const hard = rules.slice(0, 2).map((r) => r.verdict);
  const overall = hard.includes("NOT MET") || off.length ? "NOT MET" : hard.includes("UNKNOWN") || hard.every((v) => v === "N/A") ? "UNKNOWN" : "MET";
  return { rows, rules, overall, hints: [before.hint ?? UNKNOWN, after.hint ?? UNKNOWN] };
}

const f = (v, d = 0) => (typeof v === "number" ? v.toFixed(d) : String(v));
const sc = (s) => (s === UNKNOWN ? s : `${s.found}/${s.total}`);

export function markdown(cmp, labels = ["before", "after"]) {
  const out = [`| # | task | tokens ${labels[0]} | tokens ${labels[1]} | delta | cost ${labels[0]} | cost ${labels[1]} | score ${labels[0]} | score ${labels[1]} |`, "|---|---|---|---|---|---|---|---|---|"];
  for (const r of cmp.rows) out.push(`| ${r.id} | ${r.name} | ${f(r.tokensBefore)} | ${f(r.tokensAfter)} | ${typeof r.tokenDelta === "number" ? (r.tokenDelta * 100).toFixed(1) + "%" : UNKNOWN} | ${f(r.costBefore, 3)} | ${f(r.costAfter, 3)} | ${sc(r.scoreBefore)} | ${sc(r.scoreAfter)} |`);
  out.push("", "| rule | verdict |", "|---|---|");
  for (const r of cmp.rules) out.push(`| ${r.id} | ${r.verdict}${r.detail ? " (" + r.detail + ")" : ""} |`);
  out.push("", `Hint used: ${labels[0]}: hint: ${cmp.hints[0]}, ${labels[1]}: hint: ${cmp.hints[1]}.`);
  out.push("", `Overall: ${cmp.overall}. Eight tasks run once each way are a small sample: the result is indicative, not proof.`);
  return out.join("\n");
}
