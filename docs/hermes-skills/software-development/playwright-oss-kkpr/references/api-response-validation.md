# Validasi response API di spec Playwright (repo OSS)

Repo memakai `@playwright/test` ^1.63, jadi `expect(response)` (`toBeOK()`, `.json()`, `.text()`,
`toHaveHeader()`) tersedia (sejak 1.44). Tiga tingkat yang bisa dipakai:

## 1. Aksi UI + assert response yang dipicu

```js
const [resp] = await Promise.all([
  page.waitForResponse(r =>
    r.url().includes('/izin/nonpesorangan/submitPkkprPerpanjangan') &&
    r.request().method() === 'POST'),
  page.getByRole('button', { name: 'OK, Kirim' }).click(),
]);

await expect(resp).toBeOK();
const body = await resp.json();
expect(body).toMatchObject({ status: 200 });
expect(body.keterangan).toContain('Berhasil proses data pkkpr perpanjangan');
```

Pakai pola ini untuk semua aksi yang hasil akhirnya status server (submit, verifikasi, terbit) —
assertion UI saja tidak membuktikan backend menerima payload yang benar.

## 2. Panggil API langsung

```js
test('receiveLicenseStatus 43', async ({ page }) => {
  const api = page.context().request;                 // ikut cookie sesi hasil login()
  const r = await api.post('https://api-stg.oss.go.id/stg/v1/kl/rba/receiveLicenseStatus', {
    headers: { user_key: process.env.KL_USER_KEY },
    data: { IZINSTATUS: { /* payload callback K/L */ kd_status: '43' } },
  });
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ status: 200 });
});
```

- **`page.context().request` membawa cookie konteks; fixture `request` global tidak** — API OSS yang
  butuh sesi menjawab 401 di `request` tapi 200 di `page.context().request`. Ini sumber kebingungan
  paling sering.
- Untuk API yang benar-benar tanpa sesi, set `use.baseURL` di `playwright.config.js` dan pakai header
  auth sendiri (mis. `user_key`). Jangan menaruh token/`user_key` di repo — ambil dari `.env`.

## 3. Rekayasa response untuk uji negatif

```js
await page.route('**/receiveLicenseStatus', route =>
  route.fulfill({ status: 500, contentType: 'application/json', body: '{"status":500}' }));
```

Berguna untuk membuktikan UI menangani gagal kirim / timeout tanpa mengubah backend staging.
Hapus route setelah test (`page.unroute`) bila spec melanjutkan alur normal.

## 4. Kumpulkan seluruh traffic sebagai bukti

```js
const calls = [];
page.on('response', r => {
  if (r.url().includes('/stg/v1/')) calls.push({ url: r.url(), status: r.status() });
});
```

Lampirkan `calls` ke attachment test (`testInfo.attach`) supaya error report memuat endpoint yang gagal.

## 5. Membuat proyek murni via API (terbukti untuk RDTR)

Alur UI bisa direplikasi tanpa browser memakai `playwright.request.newContext()` (tidak perlu
browser sama sekali). Terbukti 10 Des 2026: proyek RDTR lahir lengkap + izin `status_respon=58` +
PDF cetak 364 KB, hanya dari panggilan HTTPS.

Header & kredensial:

- Login butuh `Authorization: Basic <client-id>` milik app `ui-login` (ada di bundle FE, bukan
  kredensial user) **plus** `user_key`. Tanpa Basic → `400 Required authorization key!`.
- Semua panggilan setelah login: `authorization: Bearer <access_token>` + `user_key`.

Urutan minimal (detail payload: `references/cetak-pkkpr-verification.md` & scratch
`rdtr-api-chain.md`):

1. `POST /stg/v1/sso/new/users/login` → `access_token`
2. `GET /stg/v2/izin/lokasi/getListLokasi` → `id_proyek_lokasi`. Respons **berpaginasi** dan data
   terbaru ada di halaman **TERAKHIR**: `?page=<n>&limit=200` dihormati (`meta.itemsPerPage` naik,
   `meta.totalPage` mengecil). Pola cari: baca halaman 1 untuk `meta.totalPage`, lalu iterasi dari
   halaman terakhir mundur — lokasi uji biasanya ketemu dalam 1–2 panggilan. Parameter
   `search`/`q`/`cari` **diabaikan** server, jadi jangan berharap filter teks.
3. `POST /stg/v2/izin/proyek/prosesProyek` `status:"01"` → `id_proyek`
4. `POST /stg/v1/izin/main/getListKBLI` → `getListRuangLingkup` → `getBidangUsaha`
5. `POST /stg/v2/izin/proyek/prosesBidangUsaha` → `id_nib_kbli` **+ `rdtrPolygon` (server)**
6. `POST /stg/v2/izin/proyek/prosesProyek` `status:"02"` + `rdtrPolygon` dari langkah 5
7. `POST /stg/v1/file/upload` (multipart) — field wajib: `main_modul` (mis. `PERIZINAN`),
   `strKey` (= `id_permohonan`), `strSubkey` (mis. `rencanaTeknis`), dan file di field `file`.
   Nama field lain → `500 Unexpected field` / `400 Missing required fields`.
8. `POST /stg/v2/izin/proyek/prosesProyek` `status:"03"` + `id_upload_rencana_teknis`,
   `luas_tanah` dalam **cm²** → izin `I-…` terbit (`status_respon=58`).
9. `GET /stg/v1/cetak-ci/nib/pkkpr/cetak/<id_proyek>` → cek `%PDF` (RDTR render dari template).

Jangan mengarang `rdtrPolygon`: nilainya keputusan server atas poligon lokasi. Status proyek
berjenjang `01 → 02 → 03`; melompat langsung ke `03` tidak sah.

Batas yang jujur: baris di atas membuktikan **proyek + izin** bisa lahir tanpa browser. Ia tidak
menjamin dokumen cetaknya menetap — lihat triage "404 storage pada satu record" di
`references/cetak-pkkpr-verification.md` §2. Jangan mengklaim end-to-end setara UI sebelum cetak
`%PDF` diverifikasi ulang beberapa menit setelah fikpos.

## 6. Bentuk spec API-only di repo

Kerangka siap pakai: `templates/api-only.spec.js` (salin lalu ganti payload/assertion). Ciri yang
membuatnya tetap "tanpa browser": test **tidak** meminta fixture `page` — Playwright tidak
meluncurkan browser walau dipanggil dengan `--project=chromium`.

- Helper `loginApi()` mengembalikan `{ api, headers }`: `request.newContext({ baseURL, extraHTTPHeaders:{ user_key } })`,
  lalu `POST /stg/v1/sso/new/users/login` dengan `authorization: <STAGING_CLIENT_BASIC>` → `Bearer`.
- Helper `panggil(api, headers, method, path, opts)` melakukan request + `expect(status).toBeLessThan(300)`
  dan mengembalikan body — error message memuat potongan body supaya kegagalan 4xx/5xx langsung terbaca.
- Kunci `.env` baru: `STAGING_CLIENT_BASIC` (Basic client `ui-login`) dan `OSS_USER_KEY`; opsional
  `API_BASE_URL`. `.env` sudah gitignored — jangan taruh nilai ini di spec.
- Assertion penutup yang membedakan "jalan" dari "benar": status proyek `04`, `rdtrPolygon` truthy,
  upload `200`, lalu `content-type` PDF + magic `%PDF` + ukuran > 100 KB, dan `testInfo.attach`
  ringkasan id (`id_proyek`, `id_nib_kbli`, `id_upload`, ukuran PDF) untuk validasi user di frontend.
- Nama proyek diberi akhiran `ddMMyyyy HHmm`: dua run di hari yang sama dengan nama identik membuat
  user tidak bisa membedakan record saat validasi UI.
- Terukur (RDTR, staging): API-only ±75 dtk vs headless UI ±110 dtk. Selisihnya bukan browser tapi
  duplikasi panggilan — UI memanggil `getListKBLI` 4× (±58 dtk total) dan tetap membayar
  `prosesBidangUsaha` ±40 dtk. Lookup KBLI boleh dilewati bila KBLI-nya sudah diketahui (hemat ±18 dtk).
- Implementasi nyata di repo user: `tests/Staging/Darat_RDTR_API.spec.js` (permintaan eksplisit user
  10 Des 2026; `1 passed (1.1m)`, menghasilkan `R-…`/izin `58`/PDF 364 KB). Template di skill hanya
  kerangka — saat menyesuaikan, ikuti file repo itu (nama proyek diberi akhiran `ddMMyyyy HHmm`).
- **Menyiapkan banyak scenario sekaligus:** buat `tests/<folder>/<Nama>_API.spec.js` untuk tiap spec UI
  yang sudah ada, berisi header (rujukan spec UI + perintah `--trace on` untuk capture) dan satu
  `test.skip("… (belum diimplementasikan)")` dengan TODO bernomor. Skip wajib: suite tetap hijau
  sampai payload diisi. Jangan tinggalkan file 0 byte — Playwright tetap memuatnya, dan file kosong
  tidak memberi petunjuk apa pun ke sesi berikutnya. Verifikasi hasil generate dengan
  `playwright test --list` (jumlah test harus naik tepat sebanyak skeleton).

## 7. Inventaris endpoint dari trace (untuk mereplikasi alur jadi API)

Cara termurah menemukan seluruh endpoint sebuah scenario: jalankan spec apa adanya dengan trace,
lalu baca isinya. Jangan menebak URL dari nama menu.

```bash
node ./node_modules/@playwright/test/cli.js test tests/Staging/<spec>.js \
  --project=chromium --workers=1 --trace on
python scripts/trace_inventory.py "test-results/<spec>-chromium/trace.zip" \
  --json calls.json --md endpoints.md --filter api-stg
```

- **Body ada di file terpisah di dalam zip.** `request.postData.text` dan `response.content.text`
  biasanya kosong; isi sebenarnya dirujuk `postData._file` / `content._file`
  (mis. `resources/<sha>.json`). Parser yang hanya membaca `.text` akan melaporkan "tidak ada
  payload" padahal payload lengkap tersedia.
- Trace bisa memuat beberapa `*.network` (satu per konteks/worker) — baca semuanya.
- **Body `multipart/form-data` tidak tersimpan** (`request.postData` = `null`), jadi field upload
  tidak bisa dibaca dari trace. Temukan namanya dengan probe langsung: kirim multipart berisi tebakan
  field lalu baca pesan error — `400 Missing required fields: <a>, <b>, <c>` menyebut field wajib yang
  belum dikirim, `500 Unexpected field` berarti nama field file salah. Iterasi sampai `200` + ada
  `data_upload.id_upload`.
- `--trace on` memperlambat run (±10–20%) dan **spec yang flaky bisa gagal di percobaan itu**; ulangi
  dengan `--retries=1` sampai ada run yang PASSED, karena trace run gagal hanya memuat separuh alur.
- Sebelum run ulang, **jangan menahan `trace.zip` tetap terbuka** (mis. `ZipFile` di kernel/REPL
  Python): file terkunci, `rm -rf test-results/...` gagal, dan perintah `&&` berikutnya tidak pernah
  jalan — gejalanya "run tidak jalan tanpa error".
- Trace memuat token, password, dan `user_key`. Masking sudah dilakukan script ini; jangan mencetak
  body mentah ke chat dan jangan melampirkan `trace.zip` ke tiket.

### Varian KEK (lokasi dalam kawasan) — terbukti 10 Des 2026

Berbeda dari RDTR pada empat titik:

- **Dua upload**, bukan satu: `strSubkey="kawasan"` (surat keterangan Administrator KEK, dipakai di
  `prosesProyek status 02` sebagai `id_upload_kawasan`) lalu `strSubkey="rencanaTeknis"` (status 03).
- **Tidak ada `rdtrPolygon`**; pakai `flag_kawasan` + `jenis_kawasan` yang diambil dari
  `lokasi._m_kawasan.jenis_kawasan`, plus `posisi_lokasi:"01"` dan `flag_rdtr:"N"`.
- `prosesProyek status 02` menjawab `status:"02"` (RDTR: `"04"`) — jangan divalidasi ke `04` saja.
- Izin berhenti di `status_respon='00'` = *Menunggu verifikasi kondisi tertentu*; **cetak 404
  `Data tidak Ditemukan`** (bukan bug, dokumen belum terbit). Assert yang benar: dokumen
  `Persetujuan KKPR Kondisi Tertentu` ada di `detailPerizinan` dengan `status.code="00"`.
- `getListLokasi` mendukung filter `?page=1&limit=10&alamat=<nama lokasi>` — jauh lebih murah
  daripada menyusuri halaman (dipakai juga untuk RDTR bila perlu).
- Bentuk `detailPerizinan.data.dataIzin` **bersarang** (`persyaratanDasar.tataRuang[]` berisi grup
  dengan `items[]`): cari objek ber-`nama_permohonan` secara rekursif, jangan `flatMap` satu level.

Durasi API-only ±14 dtk vs UI ±48 dtk untuk scenario yang sama.

### Varian KKPR Penilaian (Non-RDTR) — terbukti 15 Des 2026

- Lokasi `Automation_Darat_NonRDTR` (`L-202610121629019876482`), KBLI `56101v2025` sektor `040`,
  ruang lingkup **Restoran** (`33778`). Satu upload (`strSubkey="rencanaTeknis"`).
- `prosesProyek status 02` membawa `flag_rdtr:"N"`, `flag_kawasan:"N"`, `flag_izin_lokasi:"N"`.
- **Pernyataan mandiri 7 poin wajib** sebelum status 03:
  `POST /stg/v1/izin/nonpesorangan/submitPernyataanMandiri`
  body `{dataPernyataan:{id_proyek, id_permohonan, id_proyek_lokasi, jenis_kegiatan:"01", data_pernyataan:["01"…"07"]}}`.
- Dokumen hasil: **Persetujuan KKPR Penilaian**, `status.code="00"` — *Menunggu Verifikasi Persyaratan*
  (bukan "terbit"), jadi cetak tidak diassert.
- **`prosesProyek status 02` menjawab `"02"`, bukan `"04"`** — sama seperti KEK; hanya RDTR yang
  menjawab `"04"`. Validasi status 02 cukup terima `["02","04"]`.

## Catatan

- `waitForResponse` default 30 dtk; endpoint staging yang lambat (submit, generate dokumen) naikkan
  timeout eksplisit daripada menambah `waitForTimeout`.
- Assertion JSON pakai `toMatchObject` untuk field kunci; tambah `zod`/`ajv` hanya bila kontraknya perlu
  divalidasi ketat.
- Folder `tests/helpers/` adalah tempat helper jenis ini (`tungguResponseApi(page, urlPart)`,
  `expectApiOk(resp, { keterangan })`) — repo ini read-only bagi agen: tuliskan potongannya, user yang
  menempel.
