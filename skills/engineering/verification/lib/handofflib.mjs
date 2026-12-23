// Handoff format check. A handoff that claims VERIFIED must cite a gea evidence record, and must say what was not run.
export const STATUS_WORDS = ["VERIFIED", "PARTIALLY VERIFIED", "UNVERIFIED", "BLOCKED", "FAILED", "NOT RUN", "PROPOSED", "AWAITING USER APPROVAL"];
export const FIELDS = ["STATUS", "OBJECTIVE", "FILES", "DECISIONS", "EVIDENCE", "NOT RUN", "OPEN ISSUES", "NEXT"];

export function parseHandoff(text) {
  const out = {}; let cur = null; let n = 0;
  Object.defineProperty(out, "__order", { value: [], enumerable: false });
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    n++;
    const m = /^(STATUS|OBJECTIVE|FILES|DECISIONS|EVIDENCE|NOT RUN|OPEN ISSUES|NEXT):\s*(.*)$/.exec(line);
    if (m) { cur = m[1]; out[cur] = m[2]; out.__order.push([cur, n]); } else if (cur && line.trim()) out[cur] += `\n${line.trim()}`;
  }
  return out;
}

export function checkHandoff(text) {
  const h = parseHandoff(text); const errors = [];
  const lineOf = Object.fromEntries(h.__order);
  let last = -1;
  for (const f of FIELDS) {
    if (!(f in h)) { errors.push(`missing ${f}`); continue; }
    const i = lineOf[f]; if (i < last) errors.push(`${f} is out of order`); last = Math.max(last, i);
    if (!h[f].trim()) errors.push(`${f} is empty (write "none" if there is nothing)`);
  }
  const st = (h.STATUS ?? "").trim();
  if (h.STATUS !== undefined && !STATUS_WORDS.includes(st)) errors.push(`STATUS "${st}" is not one of: ${STATUS_WORDS.join(", ")}`);
  if (/^(VERIFIED|PARTIALLY VERIFIED)$/.test(st) && !/gea-\d{8}T\d+/.test(h.EVIDENCE ?? "")) errors.push(`${st} needs a gea evidence record id in EVIDENCE (gea-YYYYMMDDT...)`);
  if (st === "VERIFIED" && /^(none|n\/a|-)?$/i.test((h["NOT RUN"] ?? "").trim())) errors.push('VERIFIED must say what was not run, for example "native commands, Tauri window"; "none" is rarely true');
  return { ok: errors.length === 0, errors, fields: h };
}
