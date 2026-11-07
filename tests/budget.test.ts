// Tests for src/budget.ts. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUsageLog, tally, budgetLevel, budgetMessage, startOfLocalDay } from "../src/budget.ts";

const log = [
  `{"at":100,"provider":"nvidia","model":"m","ok":true,"ms":5,"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}`,
  ``, `not json`, `42`, `{"provider":"x"}`,
  `{"at":200,"provider":"nvidia","model":"m","ok":false,"ms":5,"usage":null}`,
  `{"at":300,"provider":"ollama","model":"q","ok":true,"ms":5,"usage":{"prompt_tokens":7,"completion_tokens":3}}`,
].join("\r\n");

test("parseUsageLog skips garbled lines and tolerates null usage", () => {
  const r = parseUsageLog(log);
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((x) => x.tokens), [15, 0, 10]);
  assert.equal(r[0].at, 100000);
  assert.equal(r[1].ok, false);
});

test("tally filters by cutoff and adds Claude mission tokens", () => {
  const rows = parseUsageLog(log);
  const hist = [{ at: 150000, fresh: 1000, cached: 9000 }, { at: 50000, fresh: 5, cached: 5 }, { at: 250000 }];
  const t = tally(rows, hist, 150000);
  assert.deepEqual(t.byProvider, { claude: 1000, ollama: 10 });
  assert.equal(t.total, 1010);
  assert.equal(t.cachedClaude, 9000);
  assert.equal(tally(rows, [], 0).total, 25);
});

test("budgetLevel: off, ok, warn at 80%, stop at 100%", () => {
  assert.equal(budgetLevel(999, 0), "off");
  assert.equal(budgetLevel(5, -1), "off");
  assert.equal(budgetLevel(799, 1000), "ok");
  assert.equal(budgetLevel(800, 1000), "warn");
  assert.equal(budgetLevel(999, 1000), "warn");
  assert.equal(budgetLevel(1000, 1000), "stop");
  assert.equal(budgetLevel(5000, 1000), "stop");
});

test("budgetMessage reads short", () => {
  assert.equal(budgetMessage(812000, 1000000), "Tokens today: 812k of 1M (81%)");
  assert.equal(budgetMessage(500, 0), "Tokens today: 500 (no limit)");
});

test("startOfLocalDay is local midnight", () => {
  const now = new Date(2026, 10, 7, 15, 30, 12).getTime();
  assert.equal(startOfLocalDay(now), new Date(2026, 10, 7).getTime());
  assert.equal(startOfLocalDay(startOfLocalDay(now)), startOfLocalDay(now));
});

test("parseUsageLog: at is unix seconds in the file, ms in the row", () => {
  assert.equal(parseUsageLog('{"at":1700000000,"provider":"nvidia","usage":{"total_tokens":5}}')[0].at, 1700000000000);
});
