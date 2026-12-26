// The agent scoreboard on the Command Matrix page: HTML from qualityStats and qualityTrend (src/agentstats.ts). Pure; the page passes `esc`.
// It shows quality (verified rate, cost per verified task, rework), never volume or speed as a score. Sample size, difficulty and model changes stay visible next to every number.
import { PERSONA } from "./personas.ts";
import { MIN_TASKS, type Quality, type Trend } from "./agentstats.ts";

const pct = (v: number | undefined) => (v === undefined ? "–" : `${Math.round(v * 100)}%`);
export const usd = (v: number) => `$${v >= 1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(4)}`;
const dur = (s: number | undefined) => (s === undefined ? "–" : s < 90 ? `${Math.round(s)} s` : `${(s / 60).toFixed(1)} min`);
const short = (m: string) => m.replace(/^claude-/, "");

function costCell(q: Quality): string {
  if (q.costUsd === undefined) return '<span class="mut">no price data</span>';
  const tail = q.unpriced ? ` <small class="mut">+${q.unpriced} unpriced</small>` : "";
  return q.costPerVerified === undefined ? `<span class="mut">no verified task</span>${tail}` : `${usd(q.costPerVerified)}${tail}`;
}
function trendCell(t: Trend | undefined): string {
  const model = t?.modelChange ? ' <span class="gdPill wait" title="This agent ran on different models in the two periods, so a change may come from the model and not the agent">model changed</span>' : "";
  if (!t || t.delta === undefined) return `<span class="mut">no trend yet</span>${model}`;
  const pts = Math.round(t.delta * 100);
  return pts >= 10 ? `<span class="gdUp">▲ +${pts} pts</span>${model}` : pts <= -10 ? `<span class="gdDown">▼ ${pts} pts</span>${model}` : `<span class="mut">steady</span>${model}`;
}

export function scoreboardHtml(rows: Quality[], trend: Record<string, Trend>, esc: (v: string) => string): string {
  if (!rows.length) return `<p class="mut">No sub-agent runs in the outcomes log yet. Rows appear after GIDEON hands work to an agent and the task ends.</p>`;
  const judged = rows.reduce((a, q) => a + q.judged, 0), verified = rows.reduce((a, q) => a + q.verified, 0);
  const cost = rows.reduce((a, q) => a + (q.costUsd ?? 0), 0), anyCost = rows.some((q) => q.costUsd !== undefined);
  const redone = rows.reduce((a, q) => a + q.rework * q.judged, 0), esc2 = rows.reduce((a, q) => a + q.escalations, 0);
  const card = (label: string, value: string, note: string) => `<div class="gdScoreCard"><small class="mut">${label}</small><b>${value}</b><small class="mut">${note}</small></div>`;
  const cards = `<div class="gdScoreCards">`
    + card("Verified", judged ? pct(verified / judged) : "–", `${verified} of ${judged} judged agent-tasks`)
    + card("Cost per verified task", anyCost && verified ? usd(cost / verified) : "unknown", anyCost ? "estimate, all runs counted" : "no price data yet")
    + card("Rework", judged ? pct(redone / judged) : "–", "a failed run was followed by another")
    + card("Escalations", String(esc2), "tasks moved to a stronger model") + `</div>`;
  let rank = 0;
  const body = rows.map((q) => {
    const p = PERSONA[q.id], name = p?.name ?? q.id, thin = !q.enough;
    const n = thin ? `${q.judged}<br><small class="mut" title="Needs ${MIN_TASKS} judged tasks before it is ranked">not enough data (needs ${MIN_TASKS})</small>` : `${q.judged}`;
    return `<div class="gdTr gdScoreT${thin ? " low" : ""}"><span class="mut">${thin ? "–" : ++rank}</span>`
      + `<span class="gdCell"><b>${esc(name)}</b><small>${esc(q.models.map(short).join(", ") || "model not recorded")}</small></span>`
      + `<span>${n}</span><span>${pct(q.verifiedRate)}</span><span>${costCell(q)}</span><span>${q.judged ? pct(q.rework) : "–"}</span><span>${q.escalations}</span>`
      + `<span>${dur(q.avgSecs)}</span><span>${q.avgScore === undefined ? "–" : `${q.avgScore.toFixed(1)} / 10`}</span><span>${trendCell(trend[q.id])}</span></div>`;
  }).join("");
  return cards + `<div class="gdTable"><div class="gdTr gdTh gdScoreT"><span>#</span><span>Agent</span><span>Judged tasks</span><span>Verified</span><span>Cost / verified</span><span>Rework</span><span>Escalations</span><span>Avg time</span><span>Difficulty</span><span>Trend (14 days)</span></div>${body}</div>`
    + `<p class="mut">Ranked by verified rate, then cost per verified task. Never by how many tasks an agent ran or how fast it was. Read difficulty, sample size and model changes with every number: a hard task mix, a small sample or a new model can move a score without the agent changing. Cost is an estimate from transcript tokens; a run with no price is counted, not guessed.</p>`;
}
