#!/usr/bin/env python3
"""Executive Summary Report generator untuk hasil Playwright.

Membaca `results.json` (reporter json bawaan Playwright) dan menghasilkan satu file
HTML mandiri berisi: KPI card, trend pass-rate antar run (dari history.jsonl),
donut distribusi status, tabel detail, highlight, dan rekomendasi.

Pemakaian:
    python playwright_exec_report.py <results.json> [--out report.html]
        [--title "Executive Summary Report"] [--project "OSS RBA — Staging"]
        [--period "2026-12-08"] [--env "Staging"] [--team "QA OSS"]

Status Playwright dipetakan: passed -> Passed, failed/timedOut/interrupted -> Failed,
skipped -> Blocked bila ada annotation type "blocked"/"block" atau pesan mengandung
"blocked", selain itu Skipped.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
from datetime import datetime, timezone

STATUS_PASS = "Passed"
STATUS_FAIL = "Failed"
STATUS_BLOCK = "Blocked"
STATUS_SKIP = "Skipped"

C = {
    "navy": "#16324f",
    "text": "#1f2937",
    "muted": "#6b7280",
    "line": "#e5e7eb",
    "bg": "#f6f8fb",
    "green": "#16a34a",
    "green_bg": "#e8f6ee",
    "red": "#dc2626",
    "red_bg": "#fdecec",
    "amber_bg": "#fef4e6",
    "grey": "#64748b",
    "grey_bg": "#eef2f7",
}


def classify(test: dict, results: list[dict]) -> tuple[str, str]:
    """Kembalikan (status_final, catatan)."""
    last = results[-1] if results else {}
    st = (last.get("status") or "").lower()
    err = ((last.get("error") or {}).get("message") or "").strip()
    note = err.splitlines()[0][:180] if err else ""

    ann = test.get("annotations") or []
    labels = " ".join(f"{a.get('type','')} {a.get('description','')}".lower() for a in ann)
    if st == "passed":
        status = STATUS_PASS
    elif st in ("failed", "timedout", "interrupted"):
        status = STATUS_BLOCK if ("block" in labels or "blocked" in err.lower()) else STATUS_FAIL
    elif st in ("skipped", "pending"):
        status = STATUS_BLOCK if ("block" in labels or "blocked" in err.lower()) else STATUS_SKIP
    else:
        status = STATUS_FAIL if st else STATUS_SKIP
    return status, note


def collect(suites: list[dict], path: tuple[str, ...] = ()) -> list[dict]:
    rows: list[dict] = []
    for s in suites or []:
        title = s.get("title") or ""
        file_ref = s.get("file") or ""
        for spec in s.get("specs") or []:
            for test in spec.get("tests") or []:
                results = test.get("results") or []
                status, note = classify(test, results)
                last = results[-1] if results else {}
                rows.append(
                    {
                        "name": spec.get("title") or title,
                        "file": spec.get("file") or file_ref,
                        "path": " / ".join([p for p in path + (title,) if p]),
                        "status": status,
                        "duration_ms": last.get("duration") or 0,
                        "retries": max(len(results) - 1, 0),
                        "note": note,
                        "start": last.get("startTime") or "",
                    }
                )
        rows.extend(collect(s.get("suites") or [], path + (title,)))
    return rows


def module_of(row: dict, root: str) -> str:
    f = (row.get("file") or "").replace("\\", "/")
    if root and root in f:
        f = f.split(root, 1)[1]
    parts = [p for p in f.split("/") if p and p not in ("tests",)]
    if parts:
        parts[-1] = os.path.splitext(parts[-1])[0]
    return " / ".join(parts) or "—"


def fmt_dur(ms: float) -> str:
    if ms >= 60000:
        return f"{ms/60000:.1f}m"
    return f"{round(ms/1000)}s"


def esc(s: str) -> str:
    return (
        str(s)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def donut_svg(counts: dict[str, int]) -> str:
    total = sum(counts.values()) or 1
    order = [
        (STATUS_PASS, C["green"]),
        (STATUS_FAIL, C["red"]),
        (STATUS_BLOCK, C["grey"]),
        (STATUS_SKIP, "#cbd5e1"),
    ]
    r, sw, cx, cy = 66, 26, 90, 90
    circ = 2 * 3.141592653589793 * r
    off = 0.0
    segs = []
    for key, color in order:
        n = counts.get(key, 0)
        if not n:
            continue
        frac = n / total
        segs.append(
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{color}" '
            f'stroke-width="{sw}" stroke-dasharray="{circ*frac:.2f} {circ:.2f}" '
            f'stroke-dashoffset="{-off*circ:.2f}" transform="rotate(-90 {cx} {cy})" />'
        )
        off += frac
    legend = "".join(
        f'<li><span class="dot" style="background:{color}"></span>{key}'
        f"<b>{counts.get(key,0)}</b><i>{counts.get(key,0)/total*100:.1f}%</i></li>"
        for key, color in order
        if counts.get(key, 0)
    )
    return f"""
    <div class="donut">
      <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="distribusi status">
        {''.join(segs)}
        <text x="{cx}" y="{cy-4}" text-anchor="middle" class="donut-num">{total}</text>
        <text x="{cx}" y="{cy+16}" text-anchor="middle" class="donut-lbl">Total Cases</text>
      </svg>
      <ul class="legend">{legend}</ul>
    </div>"""


def bar_svg(rows: list[dict]) -> str:
    """Fallback panel saat history < 2 run: durasi per test."""
    data = sorted(rows, key=lambda r: r["duration_ms"], reverse=True)[:10]
    if not data:
        return "<p class='muted'>Tidak ada data.</p>"
    maxd = max(r["duration_ms"] for r in data) or 1
    h, gap, label_w = 22, 10, 250
    w = 640
    parts = []
    for i, r in enumerate(data):
        y = i * (h + gap)
        bw = max(4, (w - label_w - 70) * (r["duration_ms"] / maxd))
        color = (
            C["red"]
            if r["status"] == STATUS_FAIL
            else (C["grey"] if r["status"] == STATUS_BLOCK else C["green"])
        )
        parts.append(
            f'<text x="0" y="{y+h-6}" class="bar-lbl">{esc(r["name"][:38])}</text>'
            f'<rect x="{label_w}" y="{y}" width="{bw:.1f}" height="{h-6}" rx="4" fill="{color}" opacity=".85" />'
            f'<text x="{label_w+bw+8:.1f}" y="{y+h-6}" class="bar-val">{fmt_dur(r["duration_ms"])}</text>'
        )
    height = len(data) * (h + gap)
    return f'<svg viewBox="0 0 {w} {height}" width="100%" height="{height}" role="img">{"".join(parts)}</svg>'


def trend_svg(history: list[dict]) -> str:
    pts = [h for h in history if h.get("pass_rate") is not None][-12:]
    if len(pts) < 2:
        return ""
    w, h, pad_l, pad_b = 640, 220, 42, 34
    vals = [p["pass_rate"] for p in pts]
    lo = max(0, min(vals) - 10)
    hi = min(100, max(vals) + 5)
    if hi - lo < 10:
        hi = min(100, lo + 10)

    def xy(i, v):
        x = pad_l + (w - pad_l - 16) * (i / (len(pts) - 1))
        y = (h - pad_b) - (h - pad_b - 12) * ((v - lo) / (hi - lo))
        return x, y

    line = " ".join(f"{xy(i,v)[0]:.1f},{xy(i,v)[1]:.1f}" for i, v in enumerate(vals))
    area = f"{pad_l},{h-pad_b} " + line + f" {xy(len(pts)-1, vals[-1])[0]:.1f},{h-pad_b}"
    grid = []
    for k in range(4):
        v = lo + (hi - lo) * k / 3
        _, y = xy(0, v)
        grid.append(
            f'<line x1="{pad_l}" y1="{y:.1f}" x2="{w-16}" y2="{y:.1f}" stroke="{C["line"]}" />'
            f'<text x="{pad_l-8}" y="{y+4:.1f}" text-anchor="end" class="axis">{v:.0f}%</text>'
        )
    dots = "".join(
        f'<circle cx="{xy(i,v)[0]:.1f}" cy="{xy(i,v)[1]:.1f}" r="3.5" fill="{C["green"]}" />'
        for i, v in enumerate(vals)
    )
    xlbl = "".join(
        f'<text x="{xy(i,v)[0]:.1f}" y="{h-pad_b+18}" text-anchor="middle" class="axis">'
        f'{esc(p.get("date","")[-5:])}</text>'
        for i, (p, v) in enumerate(zip(pts, vals))
    )
    return f"""
    <svg viewBox="0 0 {w} {h}" width="100%" height="{h}" role="img" aria-label="tren pass rate">
      {''.join(grid)}
      <polygon points="{area}" fill="{C['green']}" opacity=".12" />
      <polyline points="{line}" fill="none" stroke="{C['green']}" stroke-width="2.5" />
      {dots}{xlbl}
    </svg>"""


def build(args) -> str:
    d = json.load(open(args.results, encoding="utf-8"))
    rows = collect(d.get("suites") or [])
    root = (d.get("config") or {}).get("rootDir") or ""
    for r in rows:
        r["module"] = module_of(r, root)

    counts = {
        k: sum(1 for r in rows if r["status"] == k)
        for k in (STATUS_PASS, STATUS_FAIL, STATUS_BLOCK, STATUS_SKIP)
    }
    total = len(rows)
    executed = counts[STATUS_PASS] + counts[STATUS_FAIL]
    pass_rate = (counts[STATUS_PASS] / executed * 100) if executed else 0.0
    durations = [r["duration_ms"] for r in rows if r["duration_ms"]]
    avg_dur = statistics.mean(durations) if durations else 0
    stats = d.get("stats") or {}

    hist_path = args.history
    hist = []
    if os.path.exists(hist_path):
        for line in open(hist_path, encoding="utf-8"):
            line = line.strip()
            if line:
                try:
                    hist.append(json.loads(line))
                except json.JSONDecodeError:
                    pass
    entry = {
        "date": args.period or datetime.now().strftime("%Y-%m-%d"),
        "run_at": stats.get("startTime") or datetime.now(timezone.utc).isoformat(),
        "total": total,
        "passed": counts[STATUS_PASS],
        "failed": counts[STATUS_FAIL],
        "blocked": counts[STATUS_BLOCK],
        "pass_rate": round(pass_rate, 1),
    }
    same = [h for h in hist if h.get("run_at") == entry["run_at"]]
    if not same:
        hist.append(entry)
        os.makedirs(os.path.dirname(hist_path) or ".", exist_ok=True)
        with open(hist_path, "a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")
    prev = None
    for h in reversed(hist[:-1] if not same else hist):
        if h.get("run_at") != entry["run_at"]:
            prev = h
            break

    def delta(key):
        if not prev or prev.get(key) is None:
            return ""
        diff = entry[key] - prev[key]
        if abs(diff) < 0.05:
            return '<span class="trend flat">± 0.0% vs run sebelumnya</span>'
        arrow = "▲" if diff > 0 else "▼"
        cls = "up" if (diff > 0) == (key == "pass_rate") else "down"
        if key in ("failed", "blocked"):
            cls = "up" if diff < 0 else "down"
        return f'<span class="trend {cls}">{arrow} {abs(diff):.1f}% vs run sebelumnya</span>'

    fails = [r for r in rows if r["status"] == STATUS_FAIL]
    blocks = [r for r in rows if r["status"] == STATUS_BLOCK]
    slowest = max(rows, key=lambda r: r["duration_ms"]) if rows else None

    kpi = [
        ("Total Test Cases", total, "Semua test dieksekusi", "#eaf2fb", C["navy"]),
        ("Passed", counts[STATUS_PASS], delta("pass_rate"), C["green_bg"], C["green"]),
        ("Failed", counts[STATUS_FAIL], delta("failed"), C["red_bg"], C["red"]),
        ("Blocked", counts[STATUS_BLOCK], delta("blocked"), C["grey_bg"], C["grey"]),
        ("Pass Rate", f"{pass_rate:.1f}%", delta("pass_rate"), "#eaf2fb", C["navy"]),
    ]
    kpi_html = "".join(
        f'<div class="kpi" style="background:{bg}">'
        f'<span class="kpi-lbl">{esc(lbl)}</span>'
        f'<span class="kpi-val" style="color:{col}">{val}</span>'
        f'<span class="kpi-sub">{sub}</span></div>'
        for lbl, val, sub, bg, col in kpi
    )

    table_rows = "".join(
        f'<tr><td class="num">{i}</td>'
        f'<td><span class="tc">{esc(r["name"])}</span>'
        f'<span class="file">{esc(r["module"])}</span></td>'
        f'<td>{esc(r["module"].split(" / ")[-1] or "—")}</td>'
        f'<td><span class="badge {r["status"].lower()}">{r["status"]}</span></td>'
        f'<td class="num">{fmt_dur(r["duration_ms"])}</td>'
        f'<td class="note">{esc(r["note"] or "—")}</td></tr>'
        for i, r in enumerate(rows, 1)
    )

    highlights = [
        f"Pass rate {pass_rate:.1f}% dari {executed} test yang benar-benar dieksekusi "
        f"({counts[STATUS_PASS]} passed).",
        f"Total durasi eksekusi {fmt_dur(stats.get('duration') or sum(durations))}, "
        f"rata-rata {fmt_dur(avg_dur)} per test.",
    ]
    if slowest:
        highlights.append(f"Test terlama: {slowest['name']} ({fmt_dur(slowest['duration_ms'])}).")
    if fails:
        highlights.append(f"{len(fails)} test gagal: " + "; ".join(f["name"] for f in fails[:3]) + ".")
    else:
        highlights.append("Tidak ada test yang gagal pada run ini.")
    if blocks:
        highlights.append(f"{len(blocks)} test Blocked — perlu dicek dependensinya.")
    flaky = sum(1 for r in rows if r["retries"] > 0 and r["status"] == STATUS_PASS)
    if flaky:
        highlights.append(f"{flaky} test lolos setelah retry (indikasi flaky, perlu distabilkan).")

    if fails or blocks:
        recs = []
        for f in fails[:4]:
            recs.append(
                f"Tindak lanjuti kegagalan <b>{esc(f['name'])}</b>"
                + (f": <code>{esc(f['note'])}</code>" if f["note"] else ".")
            )
        for b in blocks[:2]:
            recs.append(f"Buka blokir <b>{esc(b['name'])}</b> (cek data uji/dependensi).")
        recs.append("Jalankan ulang suite setelah perbaikan dan bandingkan pass rate antar run.")
        overall = ("warning", "Perlu perhatian", f"Pass rate {pass_rate:.1f}% dengan {len(fails)} kegagalan.")
    else:
        recs = [
            "Pertahankan suite ini sebagai regression baseline (jalankan tiap build staging).",
            "Tambahkan validasi response API pada langkah kritikal agar akar masalah terlihat di laporan.",
            "Pantau durasi test terlama; pecah bila melewati SLA eksekusi tim.",
        ]
        overall = ("ok", "Stabil", f"Semua {executed} test yang dieksekusi passed (pass rate {pass_rate:.1f}%).")

    trend_panel = trend_svg(hist)
    if trend_panel:
        trend_title = "Test Execution Trend (pass rate antar run)"
    else:
        trend_panel = bar_svg(rows)
        trend_title = "Durasi per Test Case (trend butuh >=2 run)"

    gen_at = datetime.now().strftime("%Y-%m-%d %H:%M")
    period = args.period or entry["date"]
    hl_html = "".join(f"<li>{h}</li>" for h in highlights)
    rec_html = "".join(f"<li>{r}</li>" for r in recs)
    icon = "✅" if overall[0] == "ok" else "⚠️"

    return f"""<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{esc(args.title)} — {esc(args.project)}</title>
<style>
  :root {{
    --navy:{C['navy']}; --text:{C['text']}; --muted:{C['muted']}; --line:{C['line']};
    --bg:{C['bg']}; --green:{C['green']}; --red:{C['red']}; --grey:{C['grey']};
  }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; background:var(--bg); color:var(--text);
    font:14px/1.5 "Inter","Segoe UI",Roboto,system-ui,-apple-system,sans-serif; }}
  .page {{ max-width:1080px; margin:0 auto; padding:28px 24px 40px; }}
  header {{ display:flex; flex-wrap:wrap; gap:20px; justify-content:space-between;
    background:#fff; border:1px solid var(--line); border-radius:14px; padding:22px 24px; }}
  .brand {{ display:flex; gap:12px; }}
  .brand .mark {{ width:38px;height:38px;border-radius:10px;background:var(--navy);
    display:grid;place-items:center;color:#fff;font-weight:700; }}
  h1 {{ margin:0; font-size:22px; color:var(--navy); letter-spacing:-.2px; }}
  .eyebrow {{ font-size:11px; text-transform:uppercase; letter-spacing:.12em; color:var(--muted); }}
  .sub {{ color:var(--muted); font-size:12.5px; margin-top:6px; max-width:52ch; }}
  .meta {{ font-size:12.5px; color:var(--muted); display:grid; gap:4px; }}
  .meta b {{ color:var(--text); font-weight:600; }}
  section {{ margin-top:18px; background:#fff; border:1px solid var(--line); border-radius:14px; padding:18px 20px; }}
  h2 {{ font-size:14px; margin:0 0 14px; color:var(--navy); text-transform:uppercase; letter-spacing:.06em; }}
  .kpis {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; }}
  .kpi {{ border-radius:12px; padding:14px 16px; display:grid; gap:2px; }}
  .kpi-lbl {{ font-size:11.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }}
  .kpi-val {{ font-size:26px; font-weight:700; line-height:1.15; }}
  .kpi-sub {{ font-size:11.5px; color:var(--muted); }}
  .trend.up {{ color:var(--green); font-weight:600; }}
  .trend.down {{ color:var(--red); font-weight:600; }}
  .trend.flat {{ color:var(--muted); }}
  .grid2 {{ display:grid; grid-template-columns:1.35fr .85fr; gap:18px; }}
  @media (max-width:820px) {{ .grid2 {{ grid-template-columns:1fr; }} }}
  .donut {{ display:flex; align-items:center; gap:14px; flex-wrap:wrap; }}
  .donut-num {{ font-size:26px; font-weight:700; fill:var(--navy); }}
  .donut-lbl {{ font-size:10.5px; fill:var(--muted); }}
  .legend {{ list-style:none; margin:0; padding:0; display:grid; gap:6px; font-size:12.5px; }}
  .legend li {{ display:grid; grid-template-columns:10px 1fr 34px 52px; align-items:center; gap:8px; }}
  .legend i {{ color:var(--muted); font-style:normal; text-align:right; }}
  .dot {{ width:10px;height:10px;border-radius:3px;display:inline-block; }}
  .axis {{ font-size:10px; fill:var(--muted); }}
  .bar-lbl {{ font-size:11px; fill:var(--text); }}
  .bar-val {{ font-size:10.5px; fill:var(--muted); }}
  table {{ width:100%; border-collapse:collapse; font-size:12.5px; }}
  th {{ text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.06em;
    color:var(--muted); border-bottom:1px solid var(--line); padding:8px 10px; }}
  td {{ padding:9px 10px; border-bottom:1px solid #f1f3f6; vertical-align:top; }}
  td.num {{ text-align:right; white-space:nowrap; color:var(--muted); }}
  .tc {{ font-weight:600; display:block; }}
  .file {{ color:var(--muted); font-size:11px; }}
  .note {{ color:var(--muted); font-size:11.5px; max-width:34ch; overflow-wrap:anywhere; }}
  .badge {{ display:inline-block; padding:2px 9px; border-radius:999px; font-size:11px; font-weight:600; }}
  .badge.passed {{ background:{C['green_bg']}; color:var(--green); }}
  .badge.failed {{ background:{C['red_bg']}; color:var(--red); }}
  .badge.blocked {{ background:var(--grey_bg, #eef2f7); color:var(--grey); }}
  .badge.skipped {{ background:#f3f4f6; color:#6b7280; }}
  ul.hl {{ margin:0; padding-left:18px; display:grid; gap:6px; font-size:12.5px; }}
  .status-box {{ border-radius:12px; padding:12px 14px; font-size:12.5px; display:flex; gap:10px; }}
  .status-box.ok {{ background:{C['green_bg']}; border:1px solid #cbead7; }}
  .status-box.warning {{ background:{C['amber_bg']}; border:1px solid #f4dcb5; }}
  .status-box b {{ display:block; margin-bottom:2px; }}
  ol.rec {{ margin:10px 0 0; padding-left:18px; display:grid; gap:6px; font-size:12.5px; }}
  code {{ background:#f3f4f6; padding:1px 5px; border-radius:4px; font-size:11.5px; }}
  footer {{ margin-top:18px; display:flex; justify-content:space-between; gap:12px;
    color:var(--muted); font-size:11px; padding:0 4px; }}
  @media print {{ body {{ background:#fff; }} section, header {{ break-inside:avoid; }} }}
</style></head>
<body><div class="page">
  <header>
    <div class="brand">
      <div class="mark">QA</div>
      <div>
        <div class="eyebrow">Automation Testing</div>
        <h1>{esc(args.title)}</h1>
        <div class="sub">Ringkasan eksekusi otomasi Web UI dari hasil Playwright (JSON reporter):
        KPI, tren, distribusi status, detail per test, dan rekomendasi tindak lanjut.</div>
      </div>
    </div>
    <div class="meta">
      <div>🗓️ <b>Test Period:</b> {esc(period)}</div>
      <div>📦 <b>Project:</b> {esc(args.project)}</div>
      <div>🌐 <b>Environment:</b> {esc(args.env)}</div>
      <div>👥 <b>QA Team:</b> {esc(args.team)}</div>
    </div>
  </header>

  <section>
    <h2>1 · Overall Test Result</h2>
    <div class="kpis">{kpi_html}</div>
  </section>

  <div class="grid2">
    <section>
      <h2>2 · {esc(trend_title)}</h2>
      {trend_panel}
    </section>
    <section>
      <h2>3 · Result by Status</h2>
      {donut_svg(counts)}
    </section>
  </div>

  <section>
    <h2>4 · Test Case Details ({total})</h2>
    <table>
      <thead><tr>
        <th>No.</th><th>Test Case</th><th>Module</th><th>Status</th>
        <th>Time</th><th>Notes</th>
      </tr></thead>
      <tbody>{table_rows}</tbody>
    </table>
  </section>

  <div class="grid2">
    <section>
      <h2>5 · Key Highlights</h2>
      <ul class="hl">{hl_html}</ul>
    </section>
    <section>
      <h2>6 · Summary &amp; Recommendations</h2>
      <div class="status-box {overall[0]}">
        <span>{icon}</span>
        <div><b>{esc(overall[1])}</b>{esc(overall[2])}</div>
      </div>
      <ol class="rec">{rec_html}</ol>
    </section>
  </div>

  <footer>
    <span>Automation Testing Report · {esc(args.project)} · {esc(period)}</span>
    <span>Digenerate {esc(gen_at)} · sumber: {esc(os.path.basename(args.results))}</span>
  </footer>
</div></body></html>"""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("results", help="path ke test-results/results.json")
    ap.add_argument("--out", default=None)
    ap.add_argument("--title", default="Executive Summary Report")
    ap.add_argument("--project", default="OSS RBA — Frontend")
    ap.add_argument("--period", default=None)
    ap.add_argument("--env", default="Staging")
    ap.add_argument("--team", default="QA OSS")
    ap.add_argument("--history", default=None)
    args = ap.parse_args()

    if not os.path.exists(args.results):
        print(f"results.json tidak ditemukan: {args.results}", file=sys.stderr)
        return 2
    base = os.path.dirname(os.path.abspath(args.results))
    args.out = args.out or os.path.join(base, "executive-summary.html")
    args.history = args.history or os.path.join(base, "exec-summary-history.jsonl")

    html = build(args)
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(html)
    print(args.out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
