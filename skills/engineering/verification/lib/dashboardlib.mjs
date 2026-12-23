// Engineering Assurance dashboard: renders real GEA data to one self-contained HTML page. Pure: data in, string out.
// Shows only what is on disk. A section with no data says so; nothing is invented. Every value is escaped.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CLS = { PASS: "ok", VERIFIED: "ok", FAIL: "bad", FAILED: "bad", NOT_RUN: "warn", BLOCKED: "warn", INCOMPLETE: "warn", NOT_APPLICABLE: "mute", AWAITING_APPROVAL: "warn" };
const pill = (s) => `<span class="pill ${CLS[s] ?? "mute"}">${esc(s)}</span>`;

/** data: { generatedAt, head, branch, records[], chainErrors[], runtime|null, garden|null, map|null, arch|null } */
export function renderDashboard(d) {
  const recs = [...(d.records ?? [])].reverse();
  const last = recs[0];
  const verdicts = recs.reduce((a, r) => ({ ...a, [r.verdict]: (a[r.verdict] ?? 0) + 1 }), {});
  const section = (title, body) => `<section><h2>${esc(title)}</h2>${body}</section>`;
  const empty = (msg) => `<p class="mute">${esc(msg)}</p>`;

  const trust = d.chainErrors?.length
    ? `<p class="bad">Evidence chain BROKEN: ${esc(d.chainErrors.length)} problem(s)</p><ul>${d.chainErrors.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`
    : recs.length ? `<p class="ok">Evidence chain intact: ${recs.length} record(s) re-checked against their hashes.</p>` : empty("No evidence records yet. Run `node scripts/gea.mjs verify --profile quick`.");

  const latest = last ? `<div class="grid">${(last.checks ?? []).map((c) => `<div class="card"><b>${esc(c.id)}</b>${pill(c.status)}<small>${esc(c.reason ?? (c.counts?.tests != null ? `${c.counts.pass ?? ""}/${c.counts.tests} tests` : c.cmd ?? ""))}</small></div>`).join("")}</div>
    <p class="mute">${esc(last.id)} · profile ${esc(last.profile)} · task ${esc(last.task)} · ${esc(last.git?.branch)}@${esc(last.git?.head?.slice?.(0, 8))}${last.git?.dirty ? " (dirty)" : ""} · ${pill(last.verdict)}</p>` : empty("Nothing has been verified here yet.");

  const history = recs.length ? `<table><tr><th>When</th><th>Task</th><th>Profile</th><th>Verdict</th><th>Checks</th></tr>${recs.slice(0, 15).map((r) => `<tr><td>${esc(r.finishedAt?.slice(0, 16).replace("T", " "))}</td><td>${esc(r.task)}</td><td>${esc(r.profile)}</td><td>${pill(r.verdict)}</td><td>${esc(r.counts ? Object.entries(r.counts).map(([k, v]) => `${v} ${k}`).join(", ") : "")}</td></tr>`).join("")}</table>` : empty("No history.");

  const rt = d.runtime ? `<div class="grid">${[["Nav items", `${d.runtime.metrics?.navFound?.length ?? 0}/${(d.runtime.metrics?.navFound?.length ?? 0) + (d.runtime.metrics?.navMissing?.length ?? 0)}`], ["DOM nodes", d.runtime.metrics?.domNodes], ["Load ms", d.runtime.metrics?.loadMs], ["Heap MB", d.runtime.metrics?.heapMB], ["Long tasks", d.runtime.metrics?.longTasks], ["Page errors", d.runtime.metrics?.pageErrors?.length]].map(([k, v]) => `<div class="card"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div><p>${pill(d.runtime.status)} <span class="mute">web UI with a stubbed native layer; native commands and the Tauri window are not covered</span></p>` : empty("No runtime run on record. Run `gideon-verify runtime`.");

  const g = d.garden;
  const garden = g ? `<div class="grid">${Object.entries(g.counts ?? {}).map(([k, v]) => `<div class="card"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>${(g.proposals ?? []).map((p) => `<p>Proposed rule: ${esc(p)}</p>`).join("")}<p class="mute">Report from ${esc(g.at?.slice(0, 16).replace("T", " "))} at ${esc(g.head)}</p>` : empty("No gardener report. Run `gideon-verify garden`.");

  const m = d.map, a = d.arch;
  const rules = `<div class="grid"><div class="card"><small>Feature map</small>${m ? pill(m.fail ? "FAIL" : "PASS") + `<small>${esc(m.fail)} fail, ${esc(m.warn)} warn</small>` : pill("NOT_RUN")}</div><div class="card"><small>Architecture rules</small>${a ? pill(a.status) + `<small>${esc(a.summary?.core)} core modules, ${esc(a.summary?.exceptions)} exceptions</small>` : pill("NOT_RUN")}</div></div>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gideon Engineering Assurance</title><style>
:root{color-scheme:dark light;--bg:#1d1d1f;--panel:#2a2a2c;--ink:#f2f2f3;--mute:#98989d;--line:#3a3a3c;--accent:#0a84ff;--ok:#32d74b;--bad:#ff453a;--warn:#ffd60a}
@media(prefers-color-scheme:light){:root{--bg:#fff;--panel:#f2f2f4;--ink:#1d1d1f;--mute:#6e6e73;--line:#d8d8dc;--accent:#007aff;--ok:#248a3d;--bad:#d70015;--warn:#8a6d00}}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;padding:32px;max-width:1080px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute);margin:28px 0 10px;border-bottom:1px solid var(--line);padding-bottom:6px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.card{overflow-wrap:anywhere}.card b{font-size:16px}small,.mute{color:var(--mute)}.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:11px;font-weight:600;border:1px solid currentColor;width:max-content}
.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}.pill.mute{color:var(--mute)}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}th{color:var(--mute);font-weight:500}
</style></head><body><h1>Gideon Engineering Assurance</h1><p class="mute">Trust through evidence. ${esc(d.branch)}@${esc(d.head)} · generated ${esc(d.generatedAt)}. GIDEON decides acceptance; this page only shows what ran.</p>
<p>${Object.entries(verdicts).map(([k, v]) => `${pill(k)} ${esc(v)}`).join(" &nbsp; ") || ""}</p>
${section("Latest verification", latest)}${section("Evidence integrity", trust)}${section("Runtime", rt)}${section("Rules", rules)}${section("Gardener", garden)}${section("History", history)}
</body></html>`;
}
