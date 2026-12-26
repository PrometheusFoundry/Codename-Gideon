import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scoreboardHtml, usd } from "../src/scoreboard.ts";
import { MIN_TASKS, type Quality } from "../src/agentstats.ts";

const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const q = (o: Partial<Quality> = {}): Quality => ({ id: "forge", tasks: 8, judged: 8, verified: 6, verifiedRate: 0.75, runs: 9, failedRuns: 1, costUsd: 0.6, unpriced: 0, costPerVerified: 0.1, rework: 0.125, escalations: 1, avgSecs: 42, avgScore: 4.5, models: ["claude-sonnet-5-5"], enough: true, ...o });

test("an empty log says so and shows no table", () => assert.match(scoreboardHtml([], {}, esc), /No sub-agent runs/));
test("a full row shows verified rate, cost per verified task, rework, escalations, time and difficulty", () => {
  const h = scoreboardHtml([q()], {}, esc);
  for (const s of ["FORGE", "75%", "$0.100", "13%", "42 s", "4.5 / 10", "sonnet-5-5", "no trend yet"]) assert.ok(h.includes(s), s);
});
test("agents under the minimum sample are marked, unranked and sorted as given; enough-data agents get a rank", () => {
  const h = scoreboardHtml([q(), q({ id: "sentinel", judged: 3, enough: false })], {}, esc);
  assert.ok(h.includes(`not enough data (needs ${MIN_TASKS})`));
  assert.ok(/class="gdTr gdScoreT"><span class="mut">1<\/span>/.test(h) && /gdScoreT low"><span class="mut">–<\/span>/.test(h));
});
test("missing prices are shown as missing, never as zero", () => {
  assert.ok(scoreboardHtml([q({ costUsd: undefined, costPerVerified: undefined })], {}, esc).includes("no price data"));
  assert.ok(scoreboardHtml([q({ unpriced: 2 })], {}, esc).includes("+2 unpriced"));
  assert.ok(scoreboardHtml([q({ verified: 0, costPerVerified: undefined })], {}, esc).includes("no verified task"));
  assert.ok(scoreboardHtml([q({ costUsd: undefined, costPerVerified: undefined })], {}, esc).includes("unknown"));
});
test("trend arrows need a real change; a model change is flagged next to the number", () => {
  assert.ok(scoreboardHtml([q()], { forge: { now: 0.9, before: 0.6, delta: 0.3, modelChange: false } }, esc).includes("▲ +30 pts"));
  assert.ok(scoreboardHtml([q()], { forge: { now: 0.5, before: 0.8, delta: -0.3, modelChange: true } }, esc).includes("model changed"));
  assert.ok(scoreboardHtml([q()], { forge: { now: 0.7, before: 0.7, delta: 0, modelChange: false } }, esc).includes("steady"));
});
test("the page text states the ranking rule and nothing here ranks by volume or speed", () => {
  const h = scoreboardHtml([q({ runs: 99, avgSecs: 1 }), q({ id: "sentinel", runs: 1, avgSecs: 900 })], {}, esc);
  assert.ok(h.includes("Never by how many tasks an agent ran or how fast it was"));
  assert.ok(h.indexOf("FORGE") < h.indexOf("SENTINEL")); // order is the order qualityStats gave; the renderer never re-sorts
  assert.equal(usd(0.00123), "$0.0012");
});
test("it escapes names it is given", () => assert.ok(!scoreboardHtml([q({ id: "x", models: ["<img src=x>"] })], {}, esc).includes("<img src=x>")));
test("the Command Matrix page mounts the scoreboard panel and feeds it from the one metrics engine", () => {
  const src = readFileSync(new URL("../src/command.ts", import.meta.url), "utf8");
  assert.ok(src.includes('scoreboard: scoreboardPanel') && src.includes('P("scoreboard")') && src.includes("qualityStats(") && src.includes("qualityTrend("));
});
