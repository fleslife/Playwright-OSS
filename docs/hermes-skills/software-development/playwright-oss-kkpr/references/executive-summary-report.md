# Laporan Executive Summary dari hasil Playwright

Pipeline: run Playwright → `test-results/results.json` (reporter JSON di config) → generator → satu file
HTML mandiri (tanpa CDN/internet) berisi KPI, trend pass-rate, donut status, tabel detail, highlight,
rekomendasi.

## Implementasi kanonik: di dalam repo, Node, tanpa dependency

`scripts/executive-summary-report.mjs` (Node ≥ 18, hanya `fs`/`path`) adalah versi yang dipakai repo
bersama. Ditambah `docs/EXECUTIVE_SUMMARY_REPORT.md` dan empat npm script:

```json
"test:firefox":     "playwright test --project=firefox",
"test:firefox:all": "playwright test tests/Staging tests/Production --project=firefox",
"report:exec":      "node scripts/executive-summary-report.mjs",
"report:exec:open": "start reports/executive-summary.html"
```

Alur yang diserahkan ke user / agent VS Code cukup tiga langkah: `npm run test:firefox:all` →
`npm run report:exec` → `npm run report:exec:open`.

Default argumen (relatif ke root repo):

| Item | Default |
| --- | --- |
| input | `test-results/results.json` |
| output | `reports/executive-summary.html` |
| history | `reports/exec-summary-history.jsonl` |

Opsi CLI: `--out`, `--history`, `--title`, `--project`, `--period`, `--env`, `--team`.

## Kenapa tidak menaruhnya di luar repo

- User ingin tool ini **ikut ter-pull** oleh anggota tim lain → script, npm script, dan dokumentasi
  harus ada di repo; artefak hasil run tidak.
- `reports/` sudah ada di `.gitignore` repo ini: jangan hapus entri itu dan jangan pindahkan output ke
  folder yang ter-commit. Yang di-commit hanya `scripts/executive-summary-report.mjs`,
  `docs/EXECUTIVE_SUMMARY_REPORT.md`, dan entri `package.json`.
- `test-results/` dibersihkan Playwright setiap run, jadi output laporan tidak boleh tinggal di sana.

## Port Python → Node: verifikasi paritas sebelum mengaku selesai

Generator versi Python (`scripts/playwright_exec_report.py` di skill ini) tetap berguna sebagai
fallback bila Node tidak tersedia. Saat mem-port, jangan percaya "kelihatan sama": jalankan keduanya
pada file `results.json` yang sama lalu bandingkan angka KPI secara literal.

```bash
node scripts/executive-summary-report.mjs "$Q/results-latest.json" --out "$Q/exec-node.html" --history "$Q/hist-node.jsonl"
grep -o 'kpi-val[^>]*>[^<]*' "$Q/exec-node.html"     # total, passed, failed, blocked, pass rate
```

Angka harus identik dengan output Python (mis. 20 / 19 / 1 / 0 / 95.0%). Setelah itu baru laporkan
"sudah dipindahkan".

## Higiene `exec-summary-history.jsonl`

- Satu baris JSON per run: `{date, run_at, total, passed, failed, blocked, pass_rate}`; generator
dedup berdasarkan `run_at`, jadi aman dijalankan berulang pada run yang sama.
- **Buang entri dari run non-representatif** (mis. run 1 spec untuk uji coba). Kalau dibiarkan, grafik
tren menampilkan lonjakan 100% → 95% yang menyesatkan. Saring `total >= 5`.
- Saat menggabungkan dua file history (mis. memindahkan riwayat dari lokasi lama), merge dengan kunci
`run_at`, jangan `cat` mentah (baris ganda membuat grafik melompat).
- Trend baru muncul bila ada ≥ 2 entri; dengan satu entri generator otomatis menampilkan panel
"Durasi per Test Case" sebagai gantinya.

## Pemetaan status (berlaku di laporan)

`passed` → Passed; `failed`/`timedOut`/`interrupted` → Failed, atau Blocked bila ada annotation
`blocked`/`block`; `skipped`/`pending` → Skipped, kecuali annotation `blocked`. Test yang gagal lalu
lolos di retry dihitung Passed dan disebut sebagai indikasi flaky di Key Highlights — jadi retry
`--retries=2` tidak menyembunyikan masalah, tapi tetap harus dilaporkan.

## Pitfall reporter

Jangan pernah menjalankan test dengan `--reporter=line`/`--reporter=json` di CLI bila hasilnya akan
dilaporkan: itu menimpa `playwright.config.js`, sehingga `test-results/results.json` tidak diperbarui
dan laporan memakai run lama (gejalanya: HTML berisi angka run sebelumnya, timestamp footer tua).
