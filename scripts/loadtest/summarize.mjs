#!/usr/bin/env node
// Summarizes a monitor.sh CSV: average and peak per column (J6, #594).  node summarize.mjs results/day.csv
import { readFileSync } from "node:fs";
const [head, ...lines] = readFileSync(process.argv[2], "utf8").trim().split("\n");
const cols = head.split(",");
const rows = lines.map((l) => l.split(","));
const out = {};
for (const [i, c] of cols.entries()) {
  if (c === "time") continue;
  const v = rows.map((r) => parseFloat(r[i])).filter(Number.isFinite);
  if (!v.length) continue;
  const unit = (rows.find((r) => r[i])?.[i] ?? "").replace(/[\d.]/g, "");
  out[c] = { avg: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1), peak: Math.max(...v), unit };
}
console.log(`${rows.length} samples`);
console.table(out);
