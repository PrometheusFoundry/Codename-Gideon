// Read-only: compare Agile board PR rows with LIVE GitHub state. Run: npm run board:audit
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseWork } from "../src/agile.ts";
import { drift, isPrUrl, parsePr, type PrLive } from "../src/prstate.ts";

let text = ""; try { text = readFileSync(join(homedir(), ".paddock", "gideon-work.json"), "utf8"); } catch { console.error("cannot read ~/.paddock/gideon-work.json"); process.exit(2); }
const rows = parseWork(text).filter((r) => isPrUrl(r.url));
const live: Record<string, PrLive> = {};
let failed = 0;
for (const r of rows) {
  try {
    const out = execFileSync("gh", ["pr", "view", r.url!, "--json", "url,state,isDraft,mergedAt,reviewDecision,headRefOid,statusCheckRollup"], { encoding: "utf8", timeout: 20_000, windowsHide: true });
    const p = parsePr(out); if (p) live[r.url!] = p; else { failed++; console.log(`gh failed for ${r.id}`); }
  } catch { failed++; console.log(`gh failed for ${r.id}`); }
}
const d = drift(rows, live);
for (const x of d) console.log(`${x.id} "${x.title}": board ${x.board}, PR ${x.live}: ${x.problem}`);
if (failed) console.log(`Audit incomplete: gh failed for ${failed} of ${rows.length} PR rows.`);
else if (!d.length) console.log(`No drift: ${rows.length} PR rows match live GitHub state.`);
process.exit(d.length || failed ? 1 : 0); // a failed lookup is not a clean audit
