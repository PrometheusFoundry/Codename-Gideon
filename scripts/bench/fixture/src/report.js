// Builds text and CSV reports from rows like { name, qty, price }.
export function renderReport(rows) {
  let total = 0;
  const lines = [];
  for (const r of rows) {
    const line = r.qty * r.price;
    total += line;
    lines.push(r.name.padEnd(10) + String(r.qty).padStart(4) + line.toFixed(2).padStart(10));
  }
  lines.push("TOTAL".padEnd(14) + total.toFixed(2).padStart(10));
  return lines.join("\n");
}

export function renderCsv(rows) {
  let total = 0;
  const lines = ["name,qty,line"];
  for (const r of rows) {
    const line = r.qty * r.price;
    total += line;
    lines.push([r.name, r.qty, line.toFixed(2)].join(","));
  }
  lines.push(["TOTAL", "", total.toFixed(2)].join(","));
  return lines.join("\n");
}
