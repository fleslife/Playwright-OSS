---
name: playwright-oss-kkpr
description: Write or fix Playwright specs for OSS KKPR flows.
version: 1.10.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [playwright, oss, kkpr, pkkpr, e2e, vuetify, automation-test]
    category: software-development
---

# Playwright OSS — KKPR / PKKPR (Darat)

## When to Use

- Membuat spec Playwright baru untuk alur PKKPR/KKPR di OSS (frontend perizinan).
- Spec Playwright OSS yang gagal/timeout/hang dan perlu didiagnosis (upload, radio Vuetify, popup).
- Menyalin scenario antar-KBLI (MBR ↔ Migas ↔ SKPBKI ↔ WIUP ↔ Penguasaan Lahan).
- Menjalankan alur OSS di browser sungguhan untuk verifikasi visual, demo, atau screenshot bukti.

Pengetahuan dari repo `github.com/fleslife/Playwright-OSS` (branch `main`, folder `docs/`).
Dipakai saat membuat/memperbaiki spec Playwright untuk alur PKKPR di OSS staging/production.

## Peta dokumen

| Referensi | Isi |
| --- | --- |
| `references/pkkpr-scenarios.md` | Kerangka lengkap semua scenario, blok [A]–[F], 9 jebakan umum |
| `references/mbr.md` | SKILL MBR (KBLI 68111) + pola locator dasar Vuetify |
| `references/migas.md` | SKILL Migas (KBLI 06100) |
| `references/skpbki.md` | SKILL SKPBKI (KBLI 15201, 2 dokumen hasil) |
| `references/prd-kkpr-penilaian.md` | PRD flow KKPR Penilaian (requirement 1–5) |
| `references/live-browser-verification.md` | Resep jalankan OSS di browser: headless vs jendela desktop, viewport, timeout, screenshot |
| `references/beranda-ui-perpanjangan.md` | UI baru `beranda-stg`: rute `/detail-usaha` → `/perpanjangan-kkpr`, perilaku sesi, form `Ajukan Perpanjangan` (gate 30%, SHP wajib, upload lewat CDP), precondition permit perpanjangan |
| `references/api-response-validation.md` | Validasi response API di spec: `waitForResponse` + `expect(resp).toBeOK()`, `page.context().request`, `page.route` untuk uji negatif; pembuatan proyek **murni via API** (login Basic + `user_key`, upload multipart, `rdtrPolygon` dari server) dan inventaris endpoint dari trace |
| `templates/api-only.spec.js` | Kerangka spec **API-only** (tanpa fixture `page` → browser tidak diluncurkan): `loginApi()` Basic+`user_key`, `panggil()` assert 2xx, pencarian lokasi lintas halaman, upload multipart, assert `%PDF` + attach ringkasan id |
| `scripts/trace_inventory.py` | Inventaris endpoint dari `trace.zip`: kumpulkan `*.network`, baca body dari `resources/<sha>.json` (bukan `postData.text`), masking token→ output JSON + Markdown |
| `scripts/playwright_exec_report.py` | Generator laporan executive summary versi Python — **fallback**; implementasi kanonik kini `scripts/executive-summary-report.mjs` di dalam repo |
| `references/executive-summary-report.md` | Pipeline laporan: npm script, opsi CLI, paritas Node vs Python, higiene `exec-summary-history.jsonl`, kenapa `reports/` di-gitignore |
| `references/cetak-pkkpr-verification.md` | Verifikasi dokumen cetak PKKPR: rute menu → `detail-kegiatan`, tombol `Unduh`, endpoint `cetak-ci/…/pkkpr/cetak/<id_proyek>`, gate `status_respon=58`, membaca teks PDF untuk AC No.8 (Kawasan), skrip `.cjs` di luar repo |
| `references/pb-kek-ui-to-nib.md` | Perizinan Berusaha (PB) dari wizard sampai **NIB terbit**: urutan langkah 1–5, popup PDF lambat + tombol `Terbitkan`, skema DB `oss_rba_perizinan.t_nib*`, dan jebakan otomasi (sesi beranda `isLoggedIn`, month picker MM/YYYY, checkbox Vuetify, state-aware loop) |
| `references/skpbki-penunjang.md` | Field data penunjang SKPBKI (blok "Penggunaan Bahan Baku dan Alur Produksi"): kapan muncul, locator tiap field, pemetaan kolom `t_nib_proyek`, dan temuan QA versus Figma |
| `references/repo-map.md` | **Peta repo** (baca ini dulu): struktur `tests/Staging` vs `tests/Staging_API`, `playwright.config.js`, konvensi nama, env spec API, npm script, 4 jebakan terverifikasi, dan ketidaksesuaian tercatat (KEK docs vs kode) |
| `references/screenshot-convention.md` | Konvensi screenshot bukti QA: zoom 80% + viewport 1440×3000, kenapa `fullPage` gagal di container scroll internal, `login(page,{zoomOut:0.8})` |
| `scripts/docs_drift_check.sh` | Cek referensi masih sama dengan `docs/` repo (7 pasangan, CRLF-insensitive, `UNMAPPED-DOC` untuk dokumen baru) |

## Sumber & sinkron dokumentasi

Folder `docs/` di OneDrive (lihat "Status scenario") adalah sumber terbaru; GitHub
`fleslife/Playwright-OSS` sering tertinggal. Urutan penyerapan:

1. Baca **semua** file `.md` di `docs/`, bukan hanya yang namanya familiar — dokumen
tunggal bisa memuat belasan varian dalam satu file panjang (potong per bagian bila
keluaran besar).
2. Salin verbatim tiap dokumen ke `references/`. Pemetaan lengkap (7 dokumen → 7 referensi):

| Dokumen `docs/` | Referensi |
| --- | --- |
| `SKILL_PKKPR_Scenarios.md` | `pkkpr-scenarios.md` |
| `PRD_KKPR_Penilaian.md` | `prd-kkpr-penilaian.md` |
| `SKILL_MBR_KKPR_Automation.md` | `mbr.md` |
| `SKILL_MIGAS_KKPR_Automation.md` | `migas.md` |
| `SKILL_SKPBKI_KKPR_Automation.md` | `skpbki.md` |
| `SKILL_Beranda_UI_Perpanjangan.md` | `beranda-ui-perpanjangan.md` |
| `SKILL_Live_Browser_Verification.md` | `live-browser-verification.md` |

   Timpa referensi hanya bila isinya benar-benar berubah. Referensi yang **tidak punya pasangan**
   di `docs/` (mis. `api-response-validation.md`) adalah tambahan lokal — jangan dihapus saat
   resync.

3. **Verifikasi dengan isi file, bukan dengan commit atau mtime.** Commit repo yang tidak berubah
   BUKAN bukti referensi masih segar: dokumen bisa sudah berubah di commit terakhir sementara
   salinanmu dibuat sebelum commit itu, dan file OneDrive bisa tersinkron tanpa commit baru.
   Bandingkan isi per pasangan — **abaikan CRLF** (`cmp -s` mentah melaporkan *semua* file BEDA
   hanya karena docs LF vs referensi CRLF):

```bash
bash scripts/docs_drift_check.sh      # 7 pasangan; cetak DRIFT/MISSING/UNMAPPED, exit 1 bila ada drift
```

   `UNMAPPED-DOC` berarti ada dokumen baru di `docs/` yang belum punya referensi — putuskan
   penyerapannya, jangan diamkan. Setelah resync, naikkan `version:` skill dan ulangi script sampai
   `drift=0`.

   **Monitor sudah berjalan — jangan bikin yang kedua.** Cron `Playwright-OSS upstream watch`
   (tiap 6 jam, job tersimpan di `hermes cron list`) memanggil
   `%LOCALAPPDATA%\hermes\scripts\playwright_oss_remote_head.sh` sebagai *change detector*: output-nya
   memuat `remote_main=<sha>`, `docs_files=<n>`, `docs_drift=<n>`, `docs_detail=…`, sehingga agen
   hanya dibangunkan saat `main` bergerak, drift docs→references muncul, atau ada dokumen baru yang
   belum dipetakan. Kalau cron dimatikan, jalankan script itu manual sebelum menyimpulkan "tidak ada
   update" — dan ingat bahwa **commit tidak bergerak bukan berarti referensi masih segar** (lihat poin 3).
4. Baru perbarui SKILL.md: tabel status, pembeda varian, dan aturan yang berubah. Jangan
menyalin ulang seluruh isi dokumen ke SKILL.md — badan hanya memuat aturan selalu-aktif.
5. Bila dua dokumen bertentangan (KBLI, encoding PDF), catat pertentangannya dan pilih
sumber sesuai scenario yang ditanyakan; jangan diam-diam menyamakan.

Cadangan bila folder lokal tidak tersedia:

```bash
gh api repos/fleslife/Playwright-OSS/contents/docs --jq '.[] | "\(.name)"'
gh api "repos/fleslife/Playwright-OSS/contents/docs/<file>.md" --jq '.content' | base64 -d
```

## Status scenario (sesuai dokumentasi lokal)

Sumber utama: `D:\OneDrive - PT Telkom Indonesia Digital Bussiness & Technology\QA-AutomationTest\Playwright-OSS\docs`. Perlakukan repo sebagai **read-only**; pelajari tanpa mengubah file atau menjalankan test yang membuat data kecuali diminta. Status Lolos berikut adalah klaim dokumentasi, bukan hasil pengujian ulang oleh agen.

Dokumentasi memuat **18 spec staging Lolos**: KKPR_Penilaian, MBR, Migas, SKPBKI, WIUP_05101, WIUP_06202, PenguasaanLahan_MilikSendiri, PenguasaanLahan_NonKondisi, UUCK, KEK, IKN, KI, KPBPB_Sebagian, KPBPB_Seluruh, RDTR, Kolektif, SatuLini, Mikro. Ada **2 spec production Lolos**: KKPR_Penilaian dan PenguasaanLahan.

Hanya `Darat_WIUP_WIUPK` yang disebut belum diimplementasikan / 0 byte.

Baca detail terkini di `references/pkkpr-scenarios.md`; jangan pakai daftar belum-implementasi versi lama.

## Pembeda varian yang wajib dipertahankan

- **Mikro:** KBLI 56101, ruang lingkup `Rumah / Warung Makan`; tanpa UUCK dan penguasaan lahan. Step 3 satu checkbox, pratinjau PDF, uji Kembali dan Proses; hasil `Pernyataan Mandiri Skala Mikro (Utama)` / `Terbit Otomatis`. Lokasi di header, bukan baris dokumen. PDF Type0/Identity-H perlu CID + ToUnicode/CMap, bukan parser literal Tj saja.
- **SatuLini:** 15201 + 46413; pilih `Satu Lini Produksi/Jasa`, kegiatan utama opsi teratas (timeout 180 detik), unggah Flowchart Produksi. Akhir step 2 `Proses`, tanpa modal 7 poin. Dua dokumen: Penilaian menunggu verifikasi persyaratan dan Pengecualian KI `Terbit`.
- **Kolektif:** DKI Jakarta; step 1 tanpa radio, tanpa penguasaan lahan. Step 3 Kelengkapan Persyaratan: bukti kepemilikan outlet, dokumen, catatan, satu pernyataan. Hasil `Tanpa KKPR (Utama)` / `Proses ke Tahap Penerbitan`.
- **RDTR:** DKI Jakarta; dialog `RDTR Diizinkan` → `OK`, timeout 180 detik. Parse angka Indonesia dan assert luas disetujui ≤ dimohon. Hasil `Konfirmasi KKPR (Utama)` / `Terbit`; verifikasi judul PDF pada blob iframe. Upload teknis/modal 7 poin hanya bila tampil.
- **WIUP 06202:** `Tahap Eksplorasi`; `Belum` terpilih, kedua radio disabled. Tidak ada nomor/upload WIUP. Hasil Tanpa KKPR / Terbit Otomatis seperti 05101.
- **UUCK:** Ya bernilai `02`; hanya 2 langkah, dokumen izin lama, tanggal 1, placeholder asli `Masukan Penerbit Izizn`. Tanpa lahan/teknis/modal 7 poin. Detail Perizinan tab role `tab`; tabel Tata Ruang dan Lingkungan kosong.
- **KEK/KI:** Kepulauan Riau, unggah surat rekomendasi/kontrak. **Per 11 Des 2026 docs dan kode BELUM sepakat:** tabel `docs/SKILL_PKKPR_Scenarios.md` menyebut KEK `10723`, tetapi `tests/Staging/Darat_KEK.spec.js` (UI) masih `KBLI_TEST="56101"` + `RUANG_LINGKUP_TEST="Restoran"`; yang sudah `10723` adalah **varian API** `tests/Staging_API/Darat_KEK_API.spec.js` (`KBLI_TEST="10723v2025"`, `KBLI_2020_TEST="10723"`, ruang lingkup `Seluruh`, dokumen `Persetujuan KKPR Kondisi Tertentu`). Buka file yang dimaksud sebelum menulis spec KEK baru. **KI:** 10723/Seluruh. Setelah `KBLI_TEST` diganti, deskripsi KBLI **wajib** cocok dengan pemetaan KBLI 2025 — kalau tidak, assert `getByText(`${KBLI_TEST} - <deskripsi>`)` gagal `element(s) not found`.
- **KPBPB Sebagian:** radio KPBPB Ya. **Seluruh:** tidak ada radio KPBPB, tetapi PSN ADA dan dimuat async; jangan hapus penantian PSN. Keduanya hasil Penilaian menunggu verifikasi persyaratan.
- **Kapitalisasi status berbeda antar-lokasi (4 Des 2026):** lokasi `Sebagian` menulis `Menunggu Verifikasi Persyarata…` (V besar), `Seluruh` menulis `Menunggu verifikasi persyarata…` (v kecil). `toContainText` bersifat case-sensitive, jadi asersi literal yang lolos di Sebagian gagal di Seluruh dengan gejala palsu "status belum berubah". Pakai regex: `toContainText(/Menunggu verifikasi persyarata/i, { timeout: 60000 })`.
- **Autocomplete lokasi bisa menampilkan daftar lama** walau input sudah terisi (`pressSequentially` selesai sebelum respons server): bungkus pemilihan lokasi dalam retry — `fill("")` → ketik ulang → tunggu opsi `Darat - <nama>, <provinsi>` (timeout ±20 dtk) → klik. **Tanda tangan kegagalannya:** combo `Pilih lokasi usaha` tampak kosong sementara kartu ringkasan (alamat/luas/matra) terisi dan `Selanjutnya` disabled terus sampai timeout 60 dtk — itu pilihan lokasi yang tidak pernah terjadi, bukan field lain yang kurang; periksa/bungkus pemilihan lokasi dulu sebelum memburu required field lain.
- **Tombol `Proses` bisa `enabled` sebelum unggahan Rencana Teknis selesai** — jangan jadikan `enabled` sebagai bukti upload beres; tunggu status unggahan/progress-nya.
- **IKN:** Kalimantan Timur; wajib dokumen IKN, dialog `Area di luar batas Delineasi RDTR`; validasi dan perpindahan step dapat 180 detik, timeout test 600_000. Hasil kondisi tertentu menunggu verifikasi **persyaratan**, bukan kondisi.
- Popup KBLI/RDTR bisa terlambat: pakai waitFor eksplisit, scope tombol ke overlay aktif. Dropdown Vuetify toggle: jangan retry-klik bila opsi sudah terlihat. Helper `tutupPopupBidangUsaha` memisahkan timeout pertama 30 detik dan lanjutan 3 detik.
- Nama usaha kini memakai spasi sebelum tanggal `ddMMyyyy`, bukan underscore. Autocomplete lokasi memakai delay 50 ms pada panduan terbaru.

## Perbedaan antar-dokumen

PRD menyebut KBLI 73100/Periklanan sedangkan scenario KKPR Penilaian menyebut 56101. Pertahankan keduanya sebagai konteks berbeda; tentukan sumber sesuai scenario yang diminta. Panduan PDF RDTR mendeskripsikan literal Tj/TJ, sementara Mikro memerlukan Identity-H; pilih parser berdasarkan encoding PDF, jangan generalisasikan salah satunya untuk semua dokumen.

## Cara menjalankan (npx rusak di repo ini)

```powershell
node ".\node_modules\@playwright\test\cli.js" test tests/Staging/Darat_MBR.spec.js --project=chromium --reporter=line
node ".\node_modules\@playwright\test\cli.js" test tests/Staging/Darat_MBR.spec.js --list
```

Spec memakai ESM (`import`) walau `package.json` `"type": "commonjs"`; cek sintaks dengan
salin ke `.mjs` + `node --check`.

Aturan run (yang bikin hasil uji tidak bisa dilaporkan kalau dilanggar):

- **`tests/Production/*.spec.js` jangan dijalankan tanpa izin eksplisit.** `testDir: "./tests"` ikut
  mencakup folder itu dan spec-nya menembak environment Production; permintaan "jalankan semua
  scenario" dipenuhi dengan `tests/Staging` saja, dan sebutkan pengecualiannya di laporan.
- **Izin eksplisit diberikan → jalankan kedua folder dalam SATU perintah:**
  `test tests/Staging tests/Production --project=firefox`. Spec Production sudah memuat blok cleanup
  sendiri (hapus data uji + verifikasi toast "Berhasil menghapus data"); jangan tambah langkah hapus
  manual. Terukur: 2 spec Production selesai ±35 dtk (paralel, Chromium). Di laporan tetap sebutkan
  folder mana yang menembak environment mana, karena pass-rate gabungan menyembunyikan itu.
- **`--reporter=line` di CLI MENIMPA semua reporter di `playwright.config.js`.** Akibatnya
  `test-results/results.json` dan `.last-run.json` tidak diperbarui dan laporan executive summary
  memakai data run lama. Untuk run yang hasilnya mau dilaporkan: jalankan **tanpa** `--reporter`
  (config sudah menulis `html` + `json`), atau `--reporter=json --reporter=line` bila json ke stdout.
  Untuk mengarahkan JSON ke folder lain, rute yang terbukti adalah **menyalin file setelah run**
  (`cp test-results/results.json ../reports/results-latest.json`); `PLAYWRIGHT_JSON_OUTPUT_NAME`
  tidak dijamin menulis ke path absolut yang mengandung spasi.
- **Browser dipilih lewat `--project=`** — `chromium`, `firefox`, `webkit` semuanya ada di config.
  Firefox headless terbukti jalan (`1 passed`, ±54 dtk untuk satu spec); biner `firefox-1538`/
  `firefox-1543` sudah ada di `%LOCALAPPDATA%\ms-playwright`. Preflight bila biner hilang:
  `node .\node_modules\@playwright\test\cli.js install firefox`. Suite Firefox lebih lambat dari
  Chromium: ±14 menit terukur (858 dtk) untuk 20 spec, jadi jangan dipakai sebagai run cepat saat
  mendiagnosis.
- Suite Staging penuh (18 spec, paralel) ±6 menit; perintah >600 dtk otomatis dipromosikan jadi
  proses background + notifikasi — jangan jalankan ulang, kerjakan hal lain sambil menunggu.
- Retry kegagalan dengan `--last-failed`, bukan mengulang seluruh suite: **maksimal 3 percobaan**;
  spec yang tetap merah setelah 3x dilaporkan `FAILED` (bukan flaky), dan yang lolos di percobaan
  ke-2/3 dilaporkan `PASSED (flaky)` beserta jumlah retry-nya.
- **Spec tidak menulis ke DB kecuali user memintanya eksplisit.** Status seperti `status_respon`
  adalah hasil alur bisnis; meng-UPDATE-nya menjadikan test mengukur efek samping DB, bukan fitur
  (bukti: tembak `58` pada PKKPR Penilaian tidak menghasilkan PDF di storage). Bila terpaksa sebagai
  *precondition*, buat helper `pg` terpisah yang (a) menolak jalan bila env bukan staging,
  (b) memakai `RETURNING` + assert nilainya, (c) tidak dipakai sebagai bukti verifikasi, dan
  (d) dijalankan `--workers=1` karena trigger/job bisa saling ganggu. Kredensial DB di `.env`,
  tidak pernah di-commit.
- **Repo read-only secara default, tetapi user kadang menyuruh mengisi file yang ia buat sendiri**
  (mis. `Darat_<X>_API.spec.js` kosong). Alur yang berhasil: `read_file` file target dulu, baru
  `write_file`; guard menolak overwrite file yang belum dibaca di sesi itu — termasuk file 0 byte —
  dan menolak lagi bila pembacaan terakhir terhitung "parsial". Bila masih ditolak, tulis ke scratch
  lalu salin (`cp`) ke path target, dan sebutkan di laporan file mana saja yang berubah (`.env` ikut
  disebut bila ada kunci baru).
- **Verifikasi satu scenario: satu spec per perintah (`--workers=1`).** Dua spec staging dalam satu
  perintah berjalan paralel dan saling mengganggu lewat autocomplete lokasi yang sama — keduanya
  gagal di `opsiLokasi` tidak muncul (20 dtk), lalu `1 passed` saat dijalankan sendiri-sendiri.
  Kegagalan serentak pada spec berbeda di titik lokasi itu bukan regresi aplikasi: ulangi serial
  sebelum menyimpulkan apa pun.
- **Spec API-only tetap bisa dijalankan dengan `--project=chromium` tanpa meluncurkan browser** —
  test yang tidak meminta fixture `page` tidak memicu launch. Pola ini dipakai oleh spec `*_API.spec.js`
  di repo (mis. RDTR): login Basic+`user_key` dari `.env` (`STAGING_CLIENT_BASIC`, `OSS_USER_KEY`),
  lalu seluruh alur lewat `request.newContext()`. Terukur ±75 dtk vs ±110 dtk untuk alur UI yang sama;
  yang dihemat adalah panggilan ganda UI (bukan kerja server). Kerangka siap salin:
  `templates/api-only.spec.js`, urutan endpoint: `references/api-response-validation.md` §5.
- **Skeleton API untuk setiap scenario**: user minta file kosongan bernama `<Spec>_API.spec.js` di
  folder yang sama dengan spec UI-nya (mis. `tests/Staging/Darat_KEK_API.spec.js`). Isi minimal yang
  benar: header penunjuk ke `Darat_RDTR_API.spec.js` + cara capture trace + daftar ENV, lalu satu
  `test.skip("Positive Case: … via API (belum diimplementasikan)")` berisi TODO 9 langkah. `test.skip`
  wajib supaya suite tetap hijau; verifikasi dengan `--list` (jumlah test naik tepat sebanyak file baru)
  sebelum melaporkan selesai. Spec Production memakai ENV `PRODUCTION_CLIENT_BASIC`/`PRODUCTION_USER_KEY`.
- Laporan executive summary: `npm run report:exec` (Node, di dalam repo) membaca `test-results/results.json`
  lalu menulis `reports/executive-summary.html` + `reports/exec-summary-history.jsonl`. Script menambah
  history tiap run, jadi panel trend pass-rate terisi mulai run kedua; run pertama menampilkan durasi per
  test. Detail & higiene history: `references/executive-summary-report.md`.
- **`test-results/` dibersihkan setiap run** → `results.json` ikut terhapus. Untuk laporan, salin dulu
  ke luar (mis. `reports/results-latest.json`) sebelum run berikutnya.
- Terukur: suite Staging penuh 18 spec ≈ 7,9 menit headless paralel; `Darat_IKN` paling lambat (~2,5
  menit). Satu run penuh pernah menghasilkan 17 passed + 1 flaky (lihat bagian race upload).

### Race upload: 3 spec belum pakai `tungguUploadSelesai`

`Darat_Mikro`, `Darat_PenguasaanLahan_MilikSendiri` (versi Staging), dan
`Darat_PenguasaanLahan_NonKondisi` **tidak** memanggil `tungguUploadSelesai` sebelum klik `Proses`.
Gejala terverifikasi: klik `Proses` tidak memunculkan modal Pernyataan, layar tetap di step "Data
Bangunan", lalu spec menunggu `checkbox "Bidang tanah tidak dalam"` sampai timeout 300s. Terbukti
**flaky** — attempt 1 gagal, retry #1 lolos (~47s) dengan data sama, jadi bukan regresi aplikasi.
Perbaikan: sisipkan `await tungguUploadSelesai(page);` (idealnya + `lihatDokumenDanKembali`) sebelum
klik `Proses`, seperti `Darat_KKPR_Penilaian.spec.js` baris ~140.

Cara cepat menemukan spec lain yang rawan: `grep -L tungguUploadSelesai tests/Staging/*.spec.js`
(kosong = semua sudah aman). Saat satu spec timeout, bukti pertama yang dibaca adalah
`test-results/<spec>-chromium/test-failed-1.png`: bila layar masih di step **sebelum** modal, sebabnya
gate server-side (upload belum selesai), bukan selector salah — jangan mulai debugging locator.

Pola serupa tidak selalu berarti penyebab sama: `Darat_MBR` pernah gagal lalu lolos di retry pada run
Firefox. Selalu bandingkan attempt 1 vs retry dan baca `error-context.md` sebelum menyebut regresi.
Locator teks panjang (mis. opsi skala `Nilai investasi > 10M atau nilai pendapatan tahunan > 50 M`)
yang gagal 3/3 paling sering berarti teks label di UI berubah (spasi/NBSP/kata), bukan fitur rusak —
bandingkan dengan teks UI saat ini dulu.

## Menyerahkan eksekusi ke VS Code (user tidak menjalankan terminal)

User menjalankan suite dengan **menempel prompt ke chat VS Code (DeepSeek/Copilot)**, bukan mengetik
perintah sendiri. Deliverable untuk permintaan "jalankan suite + buat laporan" karena itu adalah
**satu blok prompt siap-tempel**, bukan instruksi menyuruhnya membuka terminal.

- Prompt harus memuat: path absolut repo/script/output, urutan langkah, larangan (`--reporter=line`,
  `--headed`, folder Production bila belum diizinkan), dan format hasil yang diminta (tabel KPI +
  daftar gagal/flaky + path HTML).
- Sebutkan syaratnya di depan: chat harus mode **Agent** (boleh menjalankan terminal). Di mode chat
  biasa agent hanya menuliskan perintah dan file laporan tidak pernah terbentuk.
- Template hidup di `QA-AutomationTest\tools\PROMPT-vscode-report.md` — perbarui file itu setiap kali
  aturan run berubah, jangan menulis versi kedua di tempat lain.
- Prompt cukup memanggil npm script (`npm run test:firefox:all`, `npm run report:exec`,
  `npm run report:exec:open`) plus larangan `--reporter`/`--headed`; jangan menulis ulang perintah
  node/python lengkap di dalam prompt — path panjang berspasi adalah sumber gagal utama.
- Laporan dan riwayat trend ditulis ke `reports/` **di dalam repo** (`reports\exec-summary-history.jsonl`
  jangan dihapus). `reports/` sudah di `.gitignore`: yang di-commit hanya script, docs, dan entri
  `package.json` — artefak run tidak.

## Verifikasi UI langsung: headless vs jendela desktop

Tiga mode, pilih sesuai bukti yang diminta user:

| Kebutuhan | Alat | Jendela muncul di desktop |
| --- | --- | --- |
| Inspeksi cepat, ambil teks/DOM, screenshot bukti | `browser_exec` | tidak — headless |
| User harus MELIHAT browser bekerja / ikut intervensi | chrome-devtools MCP (`new_page`, `navigate_page`) | ya, Chrome asli |
| Jalankan spec repo apa adanya | `node .\node_modules\@playwright\test\cli.js ... --headed` | ya, Chromium Playwright |

- `browser_exec` **headless**: jangan pernah bilang "browser terbuka di desktop". Buktikan mode-nya
dengan `cdp('Browser.getVersion')` (UA `HeadlessChrome/...`) sebelum mengklaim apa pun.
- Untuk alur setelah login **jangan mengetik password**: minta user login sendiri di jendela itu
  atau sediakan `storageState.json`.
- Resep per langkah (viewport 1440×900, redirect staging, timeout chrome-devtools, screenshot,
  bukti window title): `references/live-browser-verification.md`.

## Kerangka semua scenario

```
login(page, { environment: "staging", zoomOut: true })
  → Perizinan Berusaha → Kelola Usaha → Kegiatan Usaha → Tambah Kegiatan Usaha
  → [A] Data Lokasi Usaha      (Automation_Darat_NonRDTR, Tidak ×2, radio value="01")
  → [B] Kegiatan Usaha Utama   (Jenis Kegiatan + KBLI + ruang lingkup + Nama Usaha)
  → [C] Penguasaan Lahan       (kecuali MBR & WIUP)
  → [D] Rencana Teknis Bangunan
  → [E] Pernyataan / Proses
  → [F] Verifikasi baris tabel permohonan
```

Konstanta: `NAMA_LOKASI_TEST = "Automation_Darat_NonRDTR"`,
`FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf"`, `test.setTimeout(300_000)`.
Nama usaha & nomor WIUP diberi akhiran tanggal run `ddMMyyyy` agar unik per eksekusi.

## 9 aturan yang wajib diingat

1. `npx` rusak → selalu `node .\node_modules\@playwright\test\cli.js`.
2. Tidak ada `actionTimeout` di `playwright.config.js` → action gagal retry sampai timeout test;
   selalu kirim `timeout` eksplisit di `expect`/action saat mendiagnosis.
3. Radio/checkbox Vuetify: input native tersembunyi → klik label teksnya lalu `toBeChecked()`;
   `check({force:true})` sering gagal `did not change its state`.
4. **Wajib `tungguUploadSelesai` sebelum `Selanjutnya`/`Proses`**: server menolak validasi
   TANPA pesan error (tak ada toast/console/4xx), step cuma tidak maju → tampak "hang" sampai
   300s. Nama file di form bukan bukti upload sukses.
5. **Selalu `Lihat Dokumen` → `Kembali` setelah upload**, dan tunggu tombol `Kembali` hidden +
   tidak ada `.v-overlay--active`. Panel pratinjau menutupi form sehingga klik berikutnya
   mengenai panel (gejala sama: `did not change its state`).
6. Dropdown: `getByRole("option")` bisa mengambil opsi overlay lama → scope ke
   `.v-overlay--active .v-list-item`.
7. `page.locator("div").filter({hasText}).last()` sangat lambat → pakai
   `div:has(> .v-input):has-text(...)` atau anchor teks + `xpath=ancestor::*[...][1]`.
8. Nilai readonly ada di atribut `value` → `toHaveValue()`, bukan `getByText`.
9. Setelah upload sukses tombol `Pilih Dokumen` hilang → assert nama file di level `page`,
   bukan di dalam scope grup tombol itu.

## Popup yang harus ditutup berurutan

`PENYESUAIAN KBLI 2020 KE KBLI 2025` → `Mengerti` (harus sebelum menyentuh field berikutnya).
`RDTR Tidak Tersedia` → `Mengerti` (kondisional; untuk KBLI yang dikecualikan KKPR ±4 detik
kemudian muncul `Kegiatan Usaha Tidak Memerlukan Izin KKPR` → `Lanjutkan`). Untuk dua popup
berurutan jangan pakai `toHaveCount(0)`; pakai helper `tutupPopupBidangUsaha` di
`references/pkkpr-scenarios.md` §6.

## Status tabel hasil (jangan assert teks penuh — kolom dipotong ellipsis)

Tabel lengkap 20 scenario ada di `references/pkkpr-scenarios.md` §8 — itu satu-satunya
sumber; jangan pelihara tabel tandingan di sini yang akan tertinggal. Contoh yang paling
sering dipakai:

| Scenario | Nama dokumen | Status |
| --- | --- | --- |
| KKPR Penilaian | `Persetujuan KKPR Penilaian (` | `Menunggu Verifikasi Persyarata…` |
| MBR | `Persetujuan KKPR Kondisi Tertentu (Utama)` | `Menunggu verifikasi kondisi` |
| Migas | `Persetujuan KKPR Kondisi Tertentu` | `Menunggu verifikasi kondisi` |
| PenguasaanLahan Milik Sendiri | `Persetujuan KKPR Kondisi` | `Menunggu verifikasi kondisi` |
| SKPBKI | 2 dokumen: `Persetujuan KKPR Penilaian (Utama)` + `Pengecualian Berlokasi di Kawasan Industri (Utama)` | `Belum melengkapi persyaratan` / `Menunggu Verifikasi K/L` |
| WIUP 05101 | `Tanpa KKPR (Utama)` | `Terbit Otomatis` |

## Mode demo/reproduksi bug (browser terlihat)

Untuk **demo/reproduksi bug** browser harus terlihat di desktop; untuk uji backlog rutin user minta
**headless dulu + screenshot pada titik yang dicurigai jadi sumber issue** (prosedurnya:
`jira-backlog-qa`). `browser_exec` (Browser-agent) itu **headless** (`HeadlessChrome/…`, tanpa
window) — cocok untuk inspeksi cepat. Saat butuh jendela terlihat, pakai chrome-devtools MCP:

1. `new_page(url)` membuka Chrome asli (headful) yang tampil di desktop.
2. Selalu kirim `timeout` besar saat navigasi: default MCP cuma 10 dtk dan SPA staging
   butuh ~20 dtk → `navigate_page(pageId, type="url", url=…, timeout=60000)`.
3. Baca state dengan `take_snapshot` (a11y tree) / `list_console_messages` /
   `list_network_requests` — jangan menebak isi DOM.
4. Screenshot: panggil `take_screenshot(pageId=…)` **tanpa `filePath`** — path lokal ditolak
   ("not within any of the configured workspace roots"); hasilnya balik sebagai `MEDIA:<path>`
   yang bisa langsung dilampirkan ke chat.
5. Login: jangan ketik password. Minta user login sendiri di jendela itu (sesi Chrome-nya
   persisten antar panggilan), lalu lanjutkan dari halaman yang sudah terbuka.
6. Setelah repro: screenshot titik bug + console error + request/response terkait sebagai bukti,
   baru simpulkan.

Catatan: browser-agent headless punya filter jaringan — domain di luar `*.oss.go.id` bisa
`ERR_NETWORK_ACCESS_DENIED` walau `curl` dari terminal normal. Jangan simpulkan staging down
dari kegagalan di browser-agent; verifikasi dengan `curl` atau chrome-devtools.

## Cleanup data test

Langkah "hapus data test" di PRD **hanya berlaku untuk scenario environment Production**. Di
**Staging tidak perlu cleanup** — data test memang menumpuk dan dibedakan lewat akhiran tanggal
(tanggal `ddMMyyyy`, dipisah spasi pada nama usaha) di nama usaha / nomor WIUP. Jangan tambahkan blok hapus data ke spec `tests/Staging/`.

## UI baru (beranda-stg) — akses & menu

UI baru (Nuxt) hidup di `beranda-stg.oss.go.id` dan **tidak bisa dibuka langsung**: navigasi ke
`/detail-usaha` atau `/perpanjangan-kkpr` dari luar akan dilempar ke
`perizinan-stg.oss.go.id/#/dashboard` (sesi SSO perizinan dianggap sudah login, beranda tidak
membuka sesinya). Jalur yang terbukti berhasil:

```
perizinan-stg/#/dashboard
  → klik nav "Perizinan Berusaha"   (klik CDP nyata di koordinat)
  → klik "Kelola Usaha"             (flyout kiri)
  → klik "Kegiatan Usaha"           → mendarat di beranda-stg/detail-usaha
  → goto beranda-stg/perpanjangan-kkpr  → "Daftar KKPR Darat"
```

Jebakan yang sudah memakan waktu:

1. **Viewport wajib desktop (≥1200px).** Di 762×428 header nav di-collapse: elemen nav ada di DOM
tapi kotaknya `0×0`, jadi klik tidak pernah membuka menu. `cdp('Emulation.setDeviceMetricsOverride',
width=1600, height=1000)` **hilang saat sesi browser restart** — pasang ulang setiap sesi baru.
2. **`innerText` nav item mengandung ikon tersembunyi** (`ti-chevron-down`), sehingga exact match
`'Perizinan Berusaha'` gagal. Pakai `/^\s*Perizinan Berusaha\s*$/`.
3. **JS `click()`/`dispatchEvent` tidak membuka submenu.** Pakai `Input.dispatchMouseEvent`
`mouseMoved` → `mousePressed` → `mouseReleased` di koordinat tengah elemen.
4. Menu yang dipilih cari lewat teks persis (`Kelola Usaha`, `Kegiatan Usaha`) lalu klik koordinat
barunya — flyout bergeser, jangan pakai koordinat lama.

Tabel **Daftar KKPR Darat** (`/perpanjangan-kkpr`): kolom `No | ID KKPR | Lokasi Usaha | Bidang
Usaha | Masa Berlaku KKPR | Status Permohonan | Aksi`, 10 baris per halaman. Status permohonan
contoh: `Belum Diperpanjang`, `Ditolak`; tombol aksi: `Ajukan Perpanjangan` dan
`Unduh KKPR Perpanjangan` (AC#7 SUBOSS-8649). `flag_perpanjangan='Y'` di DB bisa berbeda dengan
status UI `Belum Diperpanjang` — jangan simpulkan status AC dari DB saja.

## Alur Perpanjangan KKPR (UI baru) — terverifikasi

Detail form, gate 30%, upload lewat CDP, dan **submit + efek DB** ada di
`references/beranda-ui-perpanjangan.md`; yang di bawah ini ringkasan selalu-aktif.

Form dibuka dari baris tabel `/perpanjangan-kkpr` (tombol `Ajukan Perpanjangan`), bukan halaman baru —
URL tetap. Elemen penting:

- `input[placeholder="Isi Luas Lahan yang Dikuasai"]` (teks, format `8.000` / `3.000`).
- 3 input file `name="oss-upload"`: **(1) PDF** `.pdf` (Dokumen Bukti Penguasaan Lahan, wajib),
  **(2) ZIP** `.zip` (Lampiran File Polygon Dikuasai / SHP, **wajib**), **(3) ZIP** (Data
  Pendukung Lainnya, wajib agar `Kirim` aktif). Unggah via
  `cdp('DOM.setFileInputFiles', files=[path], nodeId=…)` setelah
  `cdp('DOM.querySelectorAll', nodeId=doc['root']['nodeId'], selector='input[type=file]')`.
- Tombol aksi: `Kirim`, `Batalkan` (form), dan `OK, Kirim` di dialog konfirmasi (harus dicentang
  checkbox pernyataan dulu; tombolnya disabled sebelum dicentang).

Aturan 30% & jebakan yang terbukti:

1. **Luas final dihitung dari SHP**, bukan dari input manual. `POST /stg/v1/file/setUploadSHP`
   mengembalikan `{"0":{"area":<m²>,"geoJSON":…}}`; FE menampilkan
   `Persentase luas lahan yang dikuasai: <n>%` dari `area` ÷ `luas_tanah`
   (`GET /stg/v1/izin-read/nonpesorangan/getDataFormProyek/<P-…>/<R-…>` → `luas_tanah`).
2. Kalau luas input ≠ luas SHP, muncul dialog **"Terdapat Perbedaan Data Luas Lahan"**:
   `Lanjutkan` menimpa luas dengan luas SHP; `Batalkan` menyisakan `Kirim` **disabled tanpa pesan**.
   Jadi input manual tidak bisa dipakai untuk submit.
3. `Kirim` disabled bila salah satu file belum ada, atau bila luas hasil SHP < 30% dari `luas_tanah`
   — tanpa pesan error (dead-end yang mudah disalahartikan sebagai hang).
4. Submit: `POST /stg/v1/izin/nonpesorangan/submitPkkprPerpanjangan` →
   `{"status":200,"keterangan":"Berhasil proses data pkkpr perpanjangan"}`. Efek DB:
   `t_permohonan_izin.status_respon` `50`→`48` (label `m_table` grup `status_respon`: "Persetujuan
   Perizinan"), `flag_perpanjangan` `Y`→`P`, `t_izin_pkkpr.luas_lahan_dikuasai` terisi luas SHP,
   `id_polygon_perpanjangan` = id upload (`U-…`). `t_permohonan_izin_perpanjangan` (`PR-…`) baru
   terisi saat `P`→`Y` (approve), jadi log kosong ≠ submit gagal.
5. Baris yang sudah diperpanjang hilang dari halaman 1 (list per permit, 10/hal) dan berubah jadi
   `Unduh KKPR Perpanjangan`; cara cepat menemukan baris lagi: isi filter `Cari Nomor Kegiatan Usaha`
   atau periksa `recordsTotal` pada `GET /izin-read/nonpesorangan/dataTablePkkprPerpanjangan`.
6. **Data uji SHP**: bila poligon contoh lebih kecil dari 30%, skala koordinatnya (`pyshp`,
   `scale = sqrt(target/luas)`) supaya layak diuji; catat di laporan bahwa luas hasil = luas SHP.

## Verifikasi cetak dokumen (AC "ada di cetakan PKKPR")

Prosedur lengkap + jebakan: `references/cetak-pkkpr-verification.md`. Aturan selalu-aktif:

- **Tombol di baris dokumen berlabel `Unduh`, bukan "Cetak PKKPR".** Itu memicu
  `GET /stg/v1/cetak-ci/nib/pkkpr/cetak/<id_proyek>`.
- **Cetak hanya menghasilkan PDF pada `status_respon = '58'`.** Di `50` jawabannya 500
  `"Terjadi kegagalan pada saat proses tangan digital…"` — status belum ditandatangani, bukan fitur
  rusak; jangan mengulang klik. Body `application/pdf` yang cuma puluhan byte adalah
  `{"status":404,"keterangan":"File tidak ditemukan di storage"}` → cek magic `%PDF`.
- **`58` tidak berlaku seragam antar-jenis.** PKKPR Penilaian hasil tembakan `status_respon='58'`
  tetap 404 storage sampai dokumen benar-benar terbit (ada `id_upload U-…` / hasil tanda tangan);
  RDTR dan Kondisi Tertentu me-render dari template sehingga tetap menghasilkan PDF. Untuk sampel
  AC Penilaian, cari izin yang sudah terbit, bukan hasil tembakan DB.
- **Tombol `Unduh` tidak wajib diklik untuk menilai isi dokumen.** Bila menu beranda tidak bisa
  dibuka headless, panggil endpoint cetak langsung dengan `authorization: Bearer <localStorage.user_token>`
  + `user_key` (resep & skema auth: `references/cetak-pkkpr-verification.md` §6). Endpoint-nya sama
  dengan yang dipicu tombol, jadi PDF-nya tetap bukti sah; sebutkan jalur ini di laporan.
- **Nilai AC dibaca dari teks PDF, bukan screenshot.** `read_file` pada `.pdf` memberi layer teks;
  blok 8 kini `a`–`g` dengan `f. Kawasan` tepat sebelum `g. Koordinat Geografis yang dimohon`.
- **`f. Kawasan` = `t_permohonan_izin.id_proyek_lokasi` → `t_nib_proyek_lokasi.kawasan` →
  `m_kawasan.nama_kawasan`**; kosong → `-`. `kawasan` terisi tapi id tidak ada di `m_kawasan` juga
  menghasilkan `-` (master bolong) — periksa master sebelum menyebut implementasi gagal.
- **Label yang sama ada di tiga judul dokumen** (Persetujuan KKPR Penilaian, Konfirmasi KKPR RDTR,
  Persetujuan KKPR Kondisi Tertentu) → AC "berlaku untuk semua jenis KKPR" butuh bukti ≥3 jenis,
  bukan satu. Sampel siap pakai + query pencari sample: `references/cetak-pkkpr-verification.md` §7.
- **Satu record 404 storage sementara record lain normal = temuan storage/BE, bukan FAIL fitur.**
  Bandingkan 2 record sehat, samakan kolom `t_permohonan_izin` + `row_to_json(t_nib_proyek)`, cek
  `delayJob` = `COMPLETED`, lalu rekam timeline (dibuat → cetak pertama berhasil + ukuran byte →
  mulai 404). Verdict fitur diambil dari record sehat; record bermasalah = `Blocked`. Jangan
  menembak ulang `status_respon` atau membuat record baru berulang untuk "mengejar" file —
  urutan lengkap: `references/cetak-pkkpr-verification.md` §2.

## Saat staging bermasalah

Gejala: login sukses tapi halaman blank, console `CORS policy: Permission was denied` pada
`api-stg.oss.go.id/stg/v1/sso/users/userinfo-token`, `[authRedirect] Role not available`.
Buktikan infra (bukan kode) dengan menjalankan `Darat_KKPR_Penilaian.spec.js` — kalau ikut gagal
di titik sama, environment-nya yang salah.

## Checklist sebelum bilang spec selesai

- `--reporter=line` menunjukkan `1 passed`
- tidak ada sisa `console.log`/`return;` debug atau file probe `*.tmp.mjs`
- assertion memakai teks yang benar-benar ada di UI (cek `error-context.md`)
- **spec yang butuh precondition data (mis. status izin sudah terbit) berhenti dengan pesan eksplisit,
  bukan timeout.** Cek dulu state tombolnya (`isDisabled()`) lalu `throw new Error(...)` yang menyebut
  precondition + id yang dipakai; timeout 120 dtk tidak memberi tahu apa pun ke orang berikutnya.
- **spec alur panjang dibuat state-aware**: kenali langkah aktif dari teks halaman lalu proses, jangan
  mengandalkan urutan klik yang kaku — wizard OSS melanjutkan dari langkah terakhir yang tersimpan,
  jadi urutan `1→2→3` tidak dijamin saat spec dijalankan ulang.
- tabel status di `references/pkkpr-scenarios.md` diperbarui bila scenario baru lolos
- **bila sesi ini membuat data uji (spec maupun API), laporkan identitasnya untuk validasi frontend**:
  `id_proyek` (`R-…`), `id_permohonan_izin` (`I-…`), `id_upload`, nama usaha, plus jalur menu
  (Perizinan Berusaha → Kelola Usaha → Kegiatan Usaha → Detail Perizinan → tab Tata Ruang). User
  memvalidasi sendiri di UI, jadi id yang salah/tertukar membuat seluruh pekerjaan tidak terpakai.
  Bila beberapa record memakai nama sama, sebutkan bahwa pembedanya adalah `id_proyek`.
