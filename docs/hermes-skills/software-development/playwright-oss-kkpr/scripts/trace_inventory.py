#!/usr/bin/env python3
"""Inventaris endpoint API dari trace.zip Playwright (format HAR-like NDJSON).

Dipakai saat perlu mereplikasi alur UI menjadi panggilan API: jalankan spec dengan
`--trace on`, lalu baca isi trace-nya.

    node ./node_modules/@playwright/test/cli.js test tests/Staging/<spec>.js \\
        --project=chromium --workers=1 --trace on
    python trace_inventory.py <test-results/.../trace.zip> \\
        --json calls.json --md endpoints.md --filter api-stg

Dua hal yang bikin parser naif gagal:

1. Body request/response TIDAK ada di `postData.text` / `content.text`. Playwright
   menyimpannya sebagai file di dalam zip dan hanya menaruh rujukannya di
   `postData._file` / `response.content._file` (mis. `resources/<sha>.json`).
2. Trace bisa memuat >1 file `*.network` (satu per konteks); baca semuanya, jangan
   hanya `1-trace.network`.

Catatan operasional: jangan menahan `ZipFile` tetap terbuka (mis. di REPL/kernel
panjang) saat akan menjalankan ulang spec — file `trace.zip` terkunci sehingga
`rm -rf test-results/...` gagal dan run berikutnya tidak pernah mulai.
Trace memuat token/password/`user_key`; jangan pernah mencetak body mentah ke chat
atau melampirkan trace.zip ke tiket.
"""

import argparse
import collections
import json
import os
import re
import sys
import zipfile

MASK_TOKEN = re.compile(r"eyJ[A-Za-z0-9._\-]{20,}")
MASK_PASSWORD = re.compile(r'"password"\s*:\s*"[^"]*"')
MASK_USERKEY = re.compile(r'"?user_key"?\s*[:=]\s*"?[0-9a-f]{16,}')


def mask(text: str) -> str:
    text = MASK_TOKEN.sub("<TOKEN>", text)
    text = MASK_PASSWORD.sub('"password": "***"', text)
    text = MASK_USERKEY.sub("user_key: <USER_KEY>", text)
    return text


def baca_semua_network(zf: zipfile.ZipFile):
    snaps = []
    for nama in zf.namelist():
        if not nama.endswith(".network"):
            continue
        for baris in zf.read(nama).decode("utf-8", "replace").splitlines():
            baris = baris.strip()
            if not baris:
                continue
            try:
                obj = json.loads(baris)
            except json.JSONDecodeError:
                continue
            if obj.get("type") == "resource-snapshot":
                snaps.append(obj["snapshot"])
    snaps.sort(key=lambda s: s.get("startedDateTime", ""))
    return snaps


def baca_file(zf: zipfile.ZipFile, nama: str) -> str:
    if not nama or nama not in zf.namelist():
        return ""
    return zf.read(nama).decode("utf-8", "replace")


def ringkas(zf: zipfile.ZipFile, snaps, host_filter: str):
    rows = []
    for s in snaps:
        rq = s.get("request", {})
        rs = s.get("response") or {}
        url = rq.get("url", "")
        if host_filter and host_filter not in url:
            continue
        post = rq.get("postData") or {}
        konten = rs.get("content") or {}
        req = post.get("text") or baca_file(zf, post.get("_file"))
        res = konten.get("text") or baca_file(zf, konten.get("_file"))
        path = re.sub(r"^https?://[^/]+", "", url)
        rows.append(
            {
                "t": s.get("startedDateTime"),
                "method": rq.get("method"),
                "path": path.split("?")[0],
                "query": path.split("?")[1] if "?" in path else "",
                "status": rs.get("status"),
                "mime": konten.get("mimeType"),
                "resp_size": konten.get("size"),
                "req": mask(req)[:4000],
                "res": mask(res)[:2000],
            }
        )
    return rows


def agregat(rows):
    agg = collections.OrderedDict()
    for r in rows:
        kunci = f'{r["method"]} {r["path"]}'
        a = agg.setdefault(kunci, {"n": 0, "st": set(), "mime": set(), "req": "", "res": ""})
        a["n"] += 1
        a["st"].add(r["status"])
        if r["mime"]:
            a["mime"].add(r["mime"])
        if not a["req"] and r["req"]:
            a["req"] = r["req"]
        if not a["res"] and r["res"]:
            a["res"] = r["res"]
    return agg


def esc(s: str) -> str:
    return (s or "").replace("|", "\\|").replace("\n", " ")[:180]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("trace")
    ap.add_argument("--json")
    ap.add_argument("--md")
    ap.add_argument("--filter", default="api-stg")
    args = ap.parse_args()

    with zipfile.ZipFile(args.trace) as zf:
        snaps = baca_semua_network(zf)
        rows = ringkas(zf, snaps, args.filter)

    agg = agregat(rows)
    print(f"snapshot={len(snaps)} panggilan-api={len(rows)} endpoint-unik={len(agg)}")

    if args.json:
        os.makedirs(os.path.dirname(args.json) or ".", exist_ok=True)
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, indent=1)
        print("json ->", args.json)

    if args.md:
        os.makedirs(os.path.dirname(args.md) or ".", exist_ok=True)
        with open(args.md, "w", encoding="utf-8") as f:
            f.write("| # | Endpoint | Calls | Status | Contoh request |\n|---|---|---|---|---|\n")
            for i, (kunci, v) in enumerate(agg.items(), 1):
                f.write(
                    f'| {i} | `{kunci}` | {v["n"]} | {sorted(x for x in v["st"] if x is not None)} '
                    f'| `{esc(v["req"])}` |\n'
                )
        print("md ->", args.md)

    for kunci, v in agg.items():
        print(f'{v["n"]:>2}x  {kunci}  -> {sorted(x for x in v["st"] if x is not None)}')
    return 0


if __name__ == "__main__":
    sys.exit(main())
