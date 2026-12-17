#!/usr/bin/env node
/**
 * Executive Summary Report generator untuk hasil Playwright.
 *
 * Membaca `results.json` (reporter json bawaan Playwright) lalu menghasilkan SATU file
 * HTML mandiri berisi:
 *   - 5 KPI card (total, passed, failed, blocked, pass rate) + delta vs run sebelumnya
 *   - panel tren pass-rate antar run (dari exec-summary-history.jsonl) atau durasi per test
 *   - donut distribusi status
 *   - tabel detail per test case (status, durasi, catatan error)
 *   - key highlights + summary & recommendations otomatis
 *
 * Tanpa dependency eksternal (Node >= 18), tanpa akses jaringan.
 *
 * Pemakaian:
 *   node scripts/executive-summary-report.mjs [results.json] [opsi]
 *
 * Opsi:
 *   --out <file.html>      default: reports/executive-summary.html
 *   --history <file.jsonl> default: reports/exec-summary-history.jsonl
 *   --title <teks>         default: "Executive Summary Report"
 *   --project <teks>       default: "OSS RBA — Frontend"
 *   --period <teks>        default: tanggal hari ini
 *   --env <teks>           default: "Staging"
 *   --team <teks>          default: "QA OSS"
 *
 * Pemetaan status Playwright:
 *   passed                        -> Passed
 *   failed/timedOut/interrupted    -> Failed   (Blocked bila ada annotation "blocked")
 *   skipped/pending                -> Skipped  (Blocked bila ada annotation "blocked")
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const STATUS_PASS = "Passed";
const STATUS_FAIL = "Failed";
const STATUS_BLOCK = "Blocked";
const STATUS_SKIP = "Skipped";

const C = {
  navy: "#16324f",
  navy_soft: "#24476b",
  text: "#1f2937",
  muted: "#6b7280",
  line: "#e5e7eb",
  bg: "#f6f8fb",
  green: "#16a34a",
  green_bg: "#e8f6ee",
  red: "#dc2626",
  red_bg: "#fdecec",
  amber: "#d97706",
  amber_bg: "#fef4e6",
  grey: "#64748b",
  grey_bg: "#eef2f7",
};

/* ------------------------------- helpers ------------------------------- */

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDur(ms) {
  const v = Number(ms) || 0;
  if (v >= 60000) return `${(v / 60000).toFixed(1)}m`;
  return `${Math.round(v / 1000)}s`;
}

function fmt1(n) {
  return (Number(n) || 0).toFixed(1);
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nowLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ----------------------------- data mining ----------------------------- */

function classify(test, results) {
  const last = results.length ? results[results.length - 1] : {};
  const st = String(last.status || "").toLowerCase();
  const err = String((last.error && last.error.message) || "").trim();
  const note = err ? err.split("\n")[0].slice(0, 180) : "";
  const labels = (test.annotations || [])
    .map((a) => `${a.type || ""} ${a.description || ""}`.toLowerCase())
    .join(" ");
  const blocked = labels.includes("block") || err.toLowerCase().includes("blocked");

  let status;
  if (st === "passed") status = STATUS_PASS;
  else if (["failed", "timedout", "interrupted"].includes(st)) status = blocked ? STATUS_BLOCK : STATUS_FAIL;
  else if (["skipped", "pending"].includes(st)) status = blocked ? STATUS_BLOCK : STATUS_SKIP;
  else status = st ? STATUS_FAIL : STATUS_SKIP;

  return { status, note };
}

function collect(suites, trail = []) {
  const rows = [];
  for (const s of suites || []) {
    const title = s.title || "";
    const fileRef = s.file || "";
    for (const spec of s.specs || []) {
      for (const test of spec.tests || []) {
        const results = test.results || [];
        const { status, note } = classify(test, results);
        const last = results.length ? results[results.length - 1] : {};
        rows.push({
          name: spec.title || title,
          file: spec.file || fileRef,
          path: [...trail, title].filter(Boolean).join(" / "),
          status,
          duration_ms: last.duration || 0,
          retries: Math.max(results.length - 1, 0),
          note,
          start: last.startTime || "",
        });
      }
    }
    rows.push(...collect(s.suites || [], [...trail, title]));
  }
  return rows;
}

function moduleOf(row, root) {
  let f = String(row.file || "").replace(/\\/g, "/");
  if (root && f.includes(root)) f = f.split(root)[1];
  const parts = f.split("/").filter((p) => p && p !== "tests");
  if (parts.length) parts[parts.length - 1] = parts[parts.length - 1].replace(/\.[^.]+$/, "");
  return parts.join(" / ") || "—";
}

/* -------------------------------- charts ------------------------------- */

function donutSvg(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  const order = [
    [STATUS_PASS, C.green],
    [STATUS_FAIL, C.red],
    [STATUS_BLOCK, C.grey],
    [STATUS_SKIP, "#cbd5e1"],
  ];
  const r = 66, sw = 26, cx = 90, cy = 90;
  const circ = 2 * Math.PI * r;
  let off = 0;
  const segs = [];
  const legend = [];

  for (const [key, color] of order) {
    const n = counts[key] || 0;
    if (!n) continue;
    const frac = n / total;
    segs.push(
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" ` +
        `stroke-width="${sw}" stroke-dasharray="${(circ * frac).toFixed(2)} ${circ.toFixed(2)}" ` +
        `stroke-dashoffset="${(-off * circ).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`
    );
    legend.push(
      `<li><span class="dot" style="background:${color}"></span>${key}` +
        `<b>${n}</b><i>${fmt1((n / total) * 100)}%</i></li>`
    );
    off += frac;
  }

  return `
    <div class="donut">
      <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="distribusi status">
        ${segs.join("")}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="donut-num">${total}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" class="donut-lbl">Total Cases</text>
      </svg>
      <ul class="legend">${legend.join("")}</ul>
    </div>`;
}

function barSvg(rows) {
  const data = [...rows].sort((a, b) => b.duration_ms - a.duration_ms).slice(0, 10);
  if (!data.length) return "<p class='muted'>Tidak ada data.</p>";
  const maxd = Math.max(...data.map((r) => r.duration_ms)) || 1;
  const h = 22, gap = 10, labelW = 250, w = 640;
  const parts = [];
  data.forEach((r, i) => {
    const y = i * (h + gap);
    const bw = Math.max(4, (w - labelW - 70) * (r.duration_ms / maxd));
    const color = r.status === STATUS_FAIL ? C.red : r.status === STATUS_BLOCK ? C.grey : C.green;
    const label = r.name.slice(0, 38);
    parts.push(
      `<text x="0" y="${y + h - 6}" class="bar-lbl">${esc(label)}</text>` +
        `<rect x="${labelW}" y="${y}" width="${bw.toFixed(1)}" height="${h - 6}" rx="4" fill="${color}" opacity=".85" />` +
        `<text x="${(labelW + bw + 8).toFixed(1)}" y="${y + h - 6}" class="bar-val">${fmtDur(r.duration_ms)}</text>`
    );
  });
  const height = data.length * (h + gap);
  return `<svg viewBox="0 0 ${w} ${height}" width="100%" height="${height}" role="img">${parts.join("")}</svg>`;
}

function trendSvg(history) {
  const pts = history.filter((h) => h.pass_rate != null).slice(-12);
  if (pts.length < 2) return "";
  const w = 640, h = 220, padL = 42, padB = 34;
  const vals = pts.map((p) => Number(p.pass_rate));
  const lo = Math.max(0, Math.min(...vals) - 10);
  let hi = Math.min(100, Math.max(...vals) + 5);
  if (hi - lo < 10) hi = Math.min(100, lo + 10);

  const xy = (i, v) => [
    padL + (w - padL - 16) * (i / (pts.length - 1)),
    h - padB - (h - padB - 12) * ((v - lo) / (hi - lo || 1)),
  ];

  const line = vals.map((v, i) => `${xy(i, v)[0].toFixed(1)},${xy(i, v)[1].toFixed(1)}`).join(" ");
  const area = `${padL},${h - padB} ${line} ${xy(vals.length - 1, vals[vals.length - 1])[0].toFixed(1)},${h - padB}`;

  const grid = [];
  for (let k = 0; k < 4; k++) {
    const v = lo + ((hi - lo) * k) / 3;
    const y = xy(0, v)[1];
    grid.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - 16}" y2="${y.toFixed(1)}" stroke="${C.line}" />` +
        `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="axis">${Math.round(v)}%</text>`
    );
  }

  const dots = vals
    .map((v, i) => `<circle cx="${xy(i, v)[0].toFixed(1)}" cy="${xy(i, v)[1].toFixed(1)}" r="3.5" fill="${C.green}" />`)
    .join("");
  const xlbl = pts
    .map((p, i) => {
      const v = vals[i];
      const lbl = String(p.date || "").slice(-5);
      return `<text x="${xy(i, v)[0].toFixed(1)}" y="${h - padB + 18}" text-anchor="middle" class="axis">${esc(lbl)}</text>`;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="tren pass rate">
      ${grid.join("")}
      <polygon points="${area}" fill="${C.green}" opacity=".12" />
      <polyline points="${line}" fill="none" stroke="${C.green}" stroke-width="2.5" />
      ${dots}${xlbl}
    </svg>`;
}

/* -------------------------------- report ------------------------------- */

function buildHtml(args) {
  const data = JSON.parse(fs.readFileSync(args.results, "utf8"));
  const rows = collect(data.suites || []);
  const root = (data.config && data.config.rootDir) || "";
  for (const r of rows) r.module = moduleOf(r, root);

  const counts = {
    [STATUS_PASS]: rows.filter((r) => r.status === STATUS_PASS).length,
    [STATUS_FAIL]: rows.filter((r) => r.status === STATUS_FAIL).length,
    [STATUS_BLOCK]: rows.filter((r) => r.status === STATUS_BLOCK).length,
    [STATUS_SKIP]: rows.filter((r) => r.status === STATUS_SKIP).length,
  };
  const total = rows.length;
  const executed = counts[STATUS_PASS] + counts[STATUS_FAIL];
  const passRate = executed ? (counts[STATUS_PASS] / executed) * 100 : 0;
  const durations = rows.map((r) => r.duration_ms).filter(Boolean);
  const avgDur = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const stats = data.stats || {};

  /* history */
  const hist = [];
  if (fs.existsSync(args.history)) {
    for (const line of fs.readFileSync(args.history, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        hist.push(JSON.parse(t));
      } catch {
        /* baris rusak diabaikan */
      }
    }
  }

  const entry = {
    date: args.period || todayISO(),
    run_at: stats.startTime || new Date().toISOString(),
    total,
    passed: counts[STATUS_PASS],
    failed: counts[STATUS_FAIL],
    blocked: counts[STATUS_BLOCK],
    pass_rate: Number(passRate.toFixed(1)),
  };
  const same = hist.some((h) => h.run_at === entry.run_at);
  if (!same) {
    hist.push(entry);
    fs.mkdirSync(path.dirname(args.history) || ".", { recursive: true });
    fs.appendFileSync(args.history, JSON.stringify(entry) + "\n");
  }
  let prev = null;
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].run_at !== entry.run_at) {
      prev = hist[i];
      break;
    }
  }

  const delta = (key) => {
    if (!prev || prev[key] == null) return "";
    const diff = entry[key] - prev[key];
    if (Math.abs(diff) < 0.05) return '<span class="trend flat">± 0.0% vs run sebelumnya</span>';
    const arrow = diff > 0 ? "▲" : "▼";
    let cls = (diff > 0) === (key === "pass_rate") ? "up" : "down";
    if (key === "failed" || key === "blocked") cls = diff < 0 ? "up" : "down";
    return `<span class="trend ${cls}">${arrow} ${fmt1(Math.abs(diff))}% vs run sebelumnya</span>`;
  };

  const fails = rows.filter((r) => r.status === STATUS_FAIL);
  const blocks = rows.filter((r) => r.status === STATUS_BLOCK);
  const slowest = rows.length ? rows.reduce((a, b) => (b.duration_ms > a.duration_ms ? b : a)) : null;
  const flaky = rows.filter((r) => r.retries > 0 && r.status === STATUS_PASS).length;

  const kpi = [
    ["Total Test Cases", total, "Semua test dieksekusi", "#eaf2fb", C.navy],
    ["Passed", counts[STATUS_PASS], delta("pass_rate"), C.green_bg, C.green],
    ["Failed", counts[STATUS_FAIL], delta("failed"), C.red_bg, C.red],
    ["Blocked", counts[STATUS_BLOCK], delta("blocked"), C.grey_bg, C.grey],
    ["Pass Rate", `${fmt1(passRate)}%`, delta("pass_rate"), "#eaf2fb", C.navy],
  ];
  const kpiHtml = kpi
    .map(
      ([lbl, val, sub, bg, col]) =>
        `<div class="kpi" style="background:${bg}">
              <span class="kpi-lbl">${esc(lbl)}</span>
              <span class="kpi-val" style="color:${col}">${val}</span>
              <span class="kpi-sub">${sub}</span>
            </div>`
    )
    .join("");

  const tableRows = rows
    .map(
      (r, i) => `<tr>
          <td class="num">${i + 1}</td>
          <td><span class="tc">${esc(r.name)}</span>
              <span class="file">${esc(r.module)}</span></td>
          <td>${esc(r.module.split(" / ").pop() || "—")}</td>
          <td><span class="badge ${r.status.toLowerCase()}">${r.status}</span></td>
          <td class="num">${fmtDur(r.duration_ms)}</td>
          <td class="note">${esc(r.note || "—")}</td>
        </tr>`
    )
    .join("");

  const highlights = [
    `Pass rate ${fmt1(passRate)}% dari ${executed} test yang benar-benar dieksekusi (${counts[STATUS_PASS]} passed).`,
    `Total durasi eksekusi ${fmtDur(stats.duration || durations.reduce((a, b) => a + b, 0))}, rata-rata ${fmtDur(avgDur)} per test.`,
  ];
  if (slowest) highlights.push(`Test terlama: ${slowest.name} (${fmtDur(slowest.duration_ms)}).`);
  if (fails.length) {
    highlights.push(`${fails.length} test gagal: ` + fails.slice(0, 3).map((f) => f.name).join("; ") + ".");
  } else {
    highlights.push("Tidak ada test yang gagal pada run ini.");
  }
  if (blocks.length) highlights.push(`${blocks.length} test Blocked — perlu dicek dependensinya.`);
  if (flaky) highlights.push(`${flaky} test lolos setelah retry (indikasi flaky, perlu distabilkan).`);

  let recs;
  let overall;
  if (fails.length || blocks.length) {
    recs = [];
    for (const f of fails.slice(0, 4)) {
      recs.push(
        `Tindak lanjuti kegagalan <b>${esc(f.name)}</b>` +
          (f.note ? `: <code>${esc(f.note)}</code>` : ".")
      );
    }
    for (const b of blocks.slice(0, 2)) {
      recs.push(`Buka blokir <b>${esc(b.name)}</b> (cek data uji/dependensi).`);
    }
    recs.push("Jalankan ulang suite setelah perbaikan dan bandingkan pass rate antar run.");
    overall = ["warning", "Perlu perhatian", `Pass rate ${fmt1(passRate)}% dengan ${fails.length} kegagalan.`];
  } else {
    recs = [
      "Pertahankan suite ini sebagai regression baseline (jalankan tiap build staging).",
      "Tambahkan validasi response API pada langkah kritikal agar akar masalah terlihat di laporan.",
      "Pantau durasi test terlama; pecah bila melewati SLA eksekusi tim.",
    ];
    overall = ["ok", "Stabil", `Semua ${executed} test yang dieksekusi passed (pass rate ${fmt1(passRate)}%).`];
  }

  let trendPanel = trendSvg(hist);
  let trendTitle;
  if (trendPanel) {
    trendTitle = "Test Execution Trend (pass rate antar run)";
  } else {
    trendPanel = barSvg(rows);
    trendTitle = "Durasi per Test Case (trend butuh ≥2 run)";
  }

  const period = args.period || entry.date;

  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(args.title)} — ${esc(args.project)}</title>
<style>
  :root {
    --navy:${C.navy}; --text:${C.text}; --muted:${C.muted}; --line:${C.line};
    --bg:${C.bg}; --green:${C.green}; --red:${C.red}; --grey:${C.grey};
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--text);
    font:14px/1.5 "Inter","Segoe UI",Roboto,system-ui,-apple-system,sans-serif; }
  .page { max-width:1080px; margin:0 auto; padding:28px 24px 40px; }
  header { display:flex; flex-wrap:wrap; gap:20px; justify-content:space-between;
    background:#fff; border:1px solid var(--line); border-radius:14px; padding:22px 24px; }
  .brand { display:flex; gap:12px; }
  .brand .mark { width:38px;height:38px;border-radius:10px;background:var(--navy);
    display:grid;place-items:center;color:#fff;font-weight:700; }
  h1 { margin:0; font-size:22px; color:var(--navy); letter-spacing:-.2px; }
  .eyebrow { font-size:11px; text-transform:uppercase; letter-spacing:.12em; color:var(--muted); }
  .sub { color:var(--muted); font-size:12.5px; margin-top:6px; max-width:52ch; }
  .meta { font-size:12.5px; color:var(--muted); display:grid; gap:4px; }
  .meta b { color:var(--text); font-weight:600; }
  section { margin-top:18px; background:#fff; border:1px solid var(--line); border-radius:14px; padding:18px 20px; }
  h2 { font-size:14px; margin:0 0 14px; color:var(--navy); text-transform:uppercase; letter-spacing:.06em; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; }
  .kpi { border-radius:12px; padding:14px 16px; display:grid; gap:2px; }
  .kpi-lbl { font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }
  .kpi-val { font-size:26px; font-weight:700; line-height:1.15; }
  .kpi-sub { font-size:11.5px; color:var(--muted); }
  .trend.up { color:var(--green); font-weight:600; }
  .trend.down { color:var(--red); font-weight:600; }
  .trend.flat { color:var(--muted); }
  .grid2 { display:grid; grid-template-columns:1.35fr .85fr; gap:18px; }
  @media (max-width:820px) { .grid2 { grid-template-columns:1fr; } }
  .donut { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
  .donut-num { font-size:26px; font-weight:700; fill:var(--navy); }
  .donut-lbl { font-size:10.5px; fill:var(--muted); }
  .legend { list-style:none; margin:0; padding:0; display:grid; gap:6px; font-size:12.5px; }
  .legend li { display:grid; grid-template-columns:10px 1fr 34px 52px; align-items:center; gap:8px; }
  .legend i { color:var(--muted); font-style:normal; text-align:right; }
  .dot { width:10px;height:10px;border-radius:3px;display:inline-block; }
  .axis { font-size:10px; fill:var(--muted); }
  .bar-lbl { font-size:11px; fill:var(--text); }
  .bar-val { font-size:10.5px; fill:var(--muted); }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.06em;
    color:var(--muted); border-bottom:1px solid var(--line); padding:8px 10px; }
  td { padding:9px 10px; border-bottom:1px solid #f1f3f6; vertical-align:top; }
  td.num { text-align:right; white-space:nowrap; color:var(--muted); }
  .tc { font-weight:600; display:block; }
  .file { color:var(--muted); font-size:11px; }
  .note { color:var(--muted); font-size:11.5px; max-width:34ch; overflow-wrap:anywhere; }
  .badge { display:inline-block; padding:2px 9px; border-radius:999px; font-size:11px; font-weight:600; }
  .badge.passed { background:${C.green_bg}; color:var(--green); }
  .badge.failed { background:${C.red_bg}; color:var(--red); }
  .badge.blocked { background:var(--grey_bg, #eef2f7); color:var(--grey); }
  .badge.skipped { background:#f3f4f6; color:#6b7280; }
  ul.hl { margin:0; padding-left:18px; display:grid; gap:6px; font-size:12.5px; }
  .status-box { border-radius:12px; padding:12px 14px; font-size:12.5px; display:flex; gap:10px; }
  .status-box.ok { background:${C.green_bg}; border:1px solid #cbead7; }
  .status-box.warning { background:${C.amber_bg}; border:1px solid #f4dcb5; }
  .status-box b { display:block; margin-bottom:2px; }
  ol.rec { margin:10px 0 0; padding-left:18px; display:grid; gap:6px; font-size:12.5px; }
  code { background:#f3f4f6; padding:1px 5px; border-radius:4px; font-size:11.5px; }
  footer { margin-top:18px; display:flex; justify-content:space-between; gap:12px;
    color:var(--muted); font-size:11px; padding:0 4px; }
  @media print { body { background:#fff; } section, header { break-inside:avoid; } }
</style></head>
<body><div class="page">
  <header>
    <div class="brand">
      <div class="mark">QA</div>
      <div>
        <div class="eyebrow">Automation Testing</div>
        <h1>${esc(args.title)}</h1>
        <div class="sub">Ringkasan eksekusi otomasi Web UI dari hasil Playwright (JSON reporter):
        KPI, tren, distribusi status, detail per test, dan rekomendasi tindak lanjut.</div>
      </div>
    </div>
    <div class="meta">
      <div>🗓️ <b>Test Period:</b> ${esc(period)}</div>
      <div>📦 <b>Project:</b> ${esc(args.project)}</div>
      <div>🌐 <b>Environment:</b> ${esc(args.env)}</div>
      <div>👥 <b>QA Team:</b> ${esc(args.team)}</div>
    </div>
  </header>

  <section>
    <h2>1 · Overall Test Result</h2>
    <div class="kpis">${kpiHtml}</div>
  </section>

  <div class="grid2">
    <section>
      <h2>2 · ${esc(trendTitle)}</h2>
      ${trendPanel}
    </section>
    <section>
      <h2>3 · Result by Status</h2>
      ${donutSvg(counts)}
    </section>
  </div>

  <section>
    <h2>4 · Test Case Details (${total})</h2>
    <table>
      <thead><tr>
        <th>No.</th><th>Test Case</th><th>Module</th><th>Status</th>
        <th>Time</th><th>Notes</th>
      </tr></thead>
      <tbody>${tableRows}</tbody>
    </table>
  </section>

  <div class="grid2">
    <section>
      <h2>5 · Key Highlights</h2>
      <ul class="hl">${highlights.map((h) => `<li>${h}</li>`).join("")}</ul>
    </section>
    <section>
      <h2>6 · Summary &amp; Recommendations</h2>
      <div class="status-box ${overall[0]}">
        <span>${overall[0] === "ok" ? "✅" : "⚠️"}</span>
        <div><b>${esc(overall[1])}</b>${esc(overall[2])}</div>
      </div>
      <ol class="rec">${recs.map((r) => `<li>${r}</li>`).join("")}</ol>
    </section>
  </div>

  <footer>
    <span>Automation Testing Report · ${esc(args.project)} · ${esc(period)}</span>
    <span>Digenerate ${esc(nowLocal())} · sumber: ${esc(path.basename(args.results))}</span>
  </footer>
</div></body></html>`;
}

/* --------------------------------- CLI -------------------------------- */

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const val = argv[i + 1];
      if (val === undefined || val.startsWith("--")) opts[key] = true;
      else {
        opts[key] = val;
        i++;
      }
    } else opts._.push(a);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const results = path.resolve(ROOT, opts._[0] || "test-results/results.json");
  const out = path.resolve(ROOT, opts.out && opts.out !== true ? opts.out : "reports/executive-summary.html");
  const args = {
    results,
    out,
    history: path.resolve(
      ROOT,
      opts.history && opts.history !== true ? opts.history : "reports/exec-summary-history.jsonl"
    ),
    title: typeof opts.title === "string" ? opts.title : "Executive Summary Report",
    project: typeof opts.project === "string" ? opts.project : "OSS RBA — Frontend",
    period: typeof opts.period === "string" ? opts.period : null,
    env: typeof opts.env === "string" ? opts.env : "Staging",
    team: typeof opts.team === "string" ? opts.team : "QA OSS",
  };

  if (!fs.existsSync(args.results)) {
    console.error(`results.json tidak ditemukan: ${args.results}`);
    console.error("Jalankan test dulu: npm test (config menulis test-results/results.json).");
    process.exit(2);
  }

  const html = buildHtml(args);
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, html, "utf8");
  console.log(args.out);
}

main();
