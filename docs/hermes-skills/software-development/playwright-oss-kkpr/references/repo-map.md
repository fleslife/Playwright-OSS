# Peta repo `Playwright-OSS`

Peta ringkas untuk orientasi cepat sebelum menulis/memperbaiki spec. Semua fakta di sini
dibaca langsung dari working tree repo (read-only), bukan dari ingatan.

## Struktur

```text
Playwright-OSS/
├─ playwright.config.js      # konfigurasi tunggal; testDir ./tests
├─ package.json              # "type": "commonjs"; dep: dotenv
├─ tests/
│  ├─ Staging/        19 spec UI  (18 × Darat_*.spec.js + PB_KEK.spec.js)
│  ├─ Staging_API/    19 spec API (18 × Darat_*_API.spec.js + PB_KEK_API.spec.js)
│  ├─ Production/      4 spec     (2 UI + 2 *_API.spec.js)
│  ├─ helpers/login.js           # satu-satunya helper bersama
│  └─ UploadFile/               # 3 PDF sampel (SampleDocument.pdf, SampleRTB_RIK.pdf, Sample25MB.pdf)
├─ scripts/           20 × .mjs  # dump/diagnose/verify + reporter (exec, pdf, uat, suitest)
├─ docs/               8 dokumen # sumber pengetahuan yang diserap ke skill ini
├─ reports/ test-results/ playwright-report/ suitest-output/   # artefak (gitignored)
└─ suitest.config.json, SUITEST_RECORDER_ISSUE.md
```

Penting: **UI dan API dipisah folder**, bukan digabung. Spec API bernama `*_API.spec.js`
dan tinggal di `tests/Staging_API/`, bukan di `tests/Staging/`. Produsen laporan membaca
`test-results/results.json`.

## Konfigurasi yang berlaku (`playwright.config.js`)

| Setelan | Nilai |
|---|---|
| `testDir` | `./tests` |
| `fullyParallel` | `true` |
| `retries` / `workers` | `2` / `1` hanya bila `CI` ter-set; lokal `0` / default |
| reporter | `html` → `playwright-report/`, `json` → `test-results/results.json` |
| `trace` | `on-first-retry` |
| `screenshot` | `on` (dipakai laporan PDF) |
| projects | `chromium`, `firefox`, `webkit` (mobile & branded browser di-comment) |
| env | `dotenv.config()` membaca `.env` dari cwd |

Tidak ada `baseURL` global dan tidak ada `webServer`: setiap spec melakukan `page.goto(<url>)`
sendiri.

## Konvensi penamaan

- Spec UI: `Darat_<Skenario>.spec.js` · spec API: `Darat_<Skenario>_API.spec.js`.
- Nama usaha: `AutomationTest <SKENARIO> <ddMMyyyy>` — **spasi**, bukan underscore.
- Nama lokasi: `Automation_Darat_<SKENARIO>`; provinsi mengikuti skenario
  (mis. KEK → Kepulauan Riau, RDTR/Kolektif → DKI Jakarta, IKN → Kalimantan Timur).
- Upload selalu dari `./tests/UploadFile/SampleDocument.pdf` kecuali skenario butuh sampel lain.

## Variabel `.env` yang dipakai spec API

```text
API_BASE_URL              # opsional, default https://api-stg.oss.go.id
STAGING_LOGIN_USERNAME    # wajib (di-assert di awal test)
STAGING_LOGIN_PASSWORD    # wajib
OSS_USER_KEY              # header user_key milik FE (konstanta, bukan kredensial akun)
STAGING_CLIENT_BASIC      # Basic auth klien
```

Login API: `POST /stg/v1/sso/new/users/login`. Upload: `POST /stg/v1/file/upload` (multipart).

## npm script yang ada

```text
test / test:headed / test:firefox / test:firefox:all / test:report / test:open-report
report:exec / report:exec:open / test:kkpr
ingest:suitest / export:uat / report:pdf / report:pdf:last
```

## Jebakan yang sudah terverifikasi

1. **Upload belum selesai tapi tombol `Proses` sudah `enabled`.** Tunggu
   `.v-progress-linear--active` hilang (120 dtk) dan `.v-input--error` = 0 (60 dtk) sebelum klik.
2. **Autocomplete lokasi bisa menampilkan daftar lama.** `pressSequentially` selesai sebelum
   respons server; bungkus dalam retry: `fill("")` → ketik ulang → tunggu opsi
   `Darat - <nama>, <provinsi>` (≤20 dtk) → klik.
3. **KBLI dan deskripsinya harus konsisten.** Label opsi berbentuk `<kode> - <deskripsi>`;
   kalau deskripsi tidak cocok pemetaan KBLI 2025, `getByText` gagal `element(s) not found`.
   Varian API memakai kode bersufiks: `KBLI_TEST = "10723v2025"` + `KBLI_2020_TEST = "10723"`.
4. **Nama file spec menentukan npm script**, bukan sebaliknya: `test:firefox:all` menjalankan
   `tests/Staging tests/Production` (jadi `tests/Staging_API` **tidak** ikut).

## Ketidaksesuaian yang tercatat (per 11 Des 2026)

- **KEK — docs vs kode.** `docs/SKILL_PKKPR_Scenarios.md` (tabel skenario) menyebut
  `tests/Staging/Darat_KEK.spec.js` memakai KBLI **`10723`**, tetapi file UI-nya masih
  `KBLI_TEST = "56101"` + `RUANG_LINGKUP_TEST = "Restoran"`.
  Yang sudah `10723` adalah **varian API**: `tests/Staging_API/Darat_KEK_API.spec.js`
  (`10723v2025`, ruang lingkup `Seluruh`, dokumen `Persetujuan KKPR Kondisi Tertentu`).
  → Sebelum menulis spec KEK baru, buka file yang dimaksud, jangan percaya tabel docs.
- **Dokumen dengan dua audiens.** `docs/EXECUTIVE_SUMMARY_REPORT.md` (cara pakai untuk manusia)
  dan `references/executive-summary-report.md` (catatan implementasi untuk agen) memang
  berbeda isi dan **keduanya sah** — bukan drift.
- **`beranda-ui-perpanjangan.md`** lebih lengkap daripada `docs/SKILL_Beranda_UI_Perpanjangan.md`
  (referensi punya bagian "Submit & efek DB"); selama repo read-only, referensi = sumber.
