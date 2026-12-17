# Executive Summary Report (HTML)

Generator laporan eksekutif otomasi dari hasil run Playwright. Keluarannya **satu file HTML
mandiri** (tanpa CDN, tanpa koneksi internet) yang berisi:

1. **KPI** — total test, passed, failed, blocked, pass rate (+ delta vs run sebelumnya)
2. **Tren pass-rate antar run** (butuh ≥ 2 run; kalau belum ada, panel menampilkan durasi per test)
3. **Donut distribusi status**
4. **Tabel detail** per test case: modul, status, durasi, catatan error
5. **Key Highlights**
6. **Summary & Recommendations** (disusun otomatis dari data run)

## Prasyarat

- Node.js ≥ 18 (sudah ada karena proyek Playwright)
- Dependency proyek: `npm install`
- Browser: `npx playwright install firefox` (atau `chromium`) bila belum ada

Tidak ada dependency tambahan — generator memakai modul bawaan Node (`fs`, `path`).

## Cara pakai (paling singkat)

```bash
# 1) jalankan test; config menulis test-results/results.json otomatis
npm test                                  # semua spec, semua project
npm run test:firefox                      # semua spec, browser Firefox (headless)
npm run test:firefox:all                  # Staging + Production, browser Firefox

# 2) buat laporan dari hasil run terakhir
npm run report:exec                       # -> reports/executive-summary.html

# 3) buka laporannya
npm run report:exec:open                  # Windows
# atau buka manual: reports/executive-summary.html
```

Jika ada test gagal dan ingin diulang (maksimal 3 percobaan untuk yang gagal saja):

```bash
npx playwright test --project=firefox --last-failed --retries=2
npm run report:exec
```

## Opsi lanjutan

```bash
node scripts/executive-summary-report.mjs [results.json] \
  --out reports/executive-summary.html \
  --history reports/exec-summary-history.jsonl \
  --title "Executive Summary Report" \
  --project "OSS RBA - Frontend (Firefox)" \
  --period "2026-12-09" \
  --env "Staging + Production" \
  --team "QA OSS - SUBOSS"
```

| Opsi | Default | Keterangan |
|---|---|---|
| `results.json` (arg ke-1) | `test-results/results.json` | hasil reporter JSON Playwright |
| `--out` | `reports/executive-summary.html` | lokasi HTML hasil |
| `--history` | `reports/exec-summary-history.jsonl` | riwayat run untuk grafik tren (append otomatis) |
| `--period` | tanggal hari ini | label "Test Period" di header |
| `--env`, `--team`, `--project`, `--title` | lihat di atas | label metadata |

## Pemetaan status

| Status Playwright | Di laporan |
|---|---|
| `passed` | **Passed** |
| `failed` / `timedOut` / `interrupted` | **Failed**, atau **Blocked** bila ada annotation `blocked`/`block` |
| `skipped` / `pending` | **Skipped**, atau **Blocked** bila ada annotation `blocked`/`block` |

Test yang gagal lalu lolos saat retry dihitung **Passed** dan disebut eksplisit di Key Highlights
sebagai indikasi *flaky*.

Menandai test sebagai blocked dari dalam spec:

```js
test.info().annotations.push({ type: "blocked", description: "menunggu data uji" });
```

## Catatan penting

- **Jangan** menambahkan `--reporter=line` / `--reporter=json` di CLI saat menjalankan test;
  itu menimpa `playwright.config.js` sehingga `test-results/results.json` tidak terbentuk.
  Script lain di repo ini (`generate-pdf-report.mjs`, `generate-pdf-from-last.mjs`,
  `suitest-ingest.mjs`) juga membaca file yang sama.
- Folder `test-results/` **dibersihkan setiap run**; karena itu laporan ditulis ke `reports/`,
  yang tidak disentuh tooling Playwright.
- `reports/` sudah masuk `.gitignore` — hasil run tidak ikut ter-commit, hanya tool-nya yang di-commit.
- Grafik tren memakai `reports/exec-summary-history.jsonl`; jangan dihapus bila ingin riwayat
  pass-rate antar run tetap ada.
