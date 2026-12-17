# Verifikasi dokumen cetak OSS (PKKPR) terhadap AC

Resep untuk menjawab AC berbentuk "di cetakan PKKPR harus ada X". Dipakai bersama `SKILL.md`.
Bukti yang diminta bukan narasi melainkan **teks PDF** + screenshot halaman.

## 1. Rute ke halaman dokumen

Dokumen terbit hanya terlihat di UI baru `beranda-stg`. **Jangan `goto` langsung** ke
`beranda-stg/detail-kegiatan` atau `detail-usaha`: sesi beranda belum terbentuk dan kamu dilempar
ke `perizinan-stg/#/dashboard`. Jalur yang bekerja (perizinan-stg → beranda):

```
perizinan-stg/#/dashboard
  → "Perizinan Berusaha" → "Kelola Usaha" → "Kegiatan Usaha"   (mendarat di /detail-usaha)
  → baris usaha (cari `tr:has-text("<Nama Usaha>")`)
  → tombol "Detail Perizinan" pada baris itu
  → /detail-kegiatan?id_proyek=R-…
  → tab "Tata Ruang" → baris "Persetujuan KKPR Penilaian (Utama)"
```

- Nama tombol di baris dokumen adalah **`Unduh`**, bukan "Cetak PKKPR". Klik `Unduh` memicu
  `GET https://api-stg.oss.go.id/stg/v1/cetak-ci/nib/pkkpr/cetak/<id_proyek>`.
- Daftar usaha 182 halaman: **jangan** andalkan filter `Cari Nama Usaha` (mengembalikan "No data
  available" untuk nama yang ada di daftar); cari baris langsung di halaman pertama atau telusuri
  paginasi.
- Baris status kadang menampilkan JSON mentah `{"responreceiveNIBKKPR":{"status":"409",…}}` — itu
  artefak UI, bukan status permohonan. Laporkan terpisah bila mengganggu pembacaan.

## 2. Gate status: cetak hanya jalan di 58

| `status_respon` | Hasil endpoint cetak |
| --- | --- |
| `58` | `200 application/pdf` + PDF asli (ratusan KB) |
| `50` | `500 {"kode":"500","keterangan":"Terjadi kegagalan pada saat proses tangan digital, silahkan cetak ulang"}` |
| `58` pada data lama | bisa `200` tapi body 61 byte `{"status":404,"keterangan":"File tidak ditemukan di storage"}` |

- 500 itu **bukan** fitur rusak: izin belum ditandatangani/bernomor. Naikkan ke `58` (bila user
  mengizinkan) atau lewati jalur *finish step* di FE; jangan mengulang klik berharap beda.
- **Menembak `status_respon='58'` di DB tidak selalu menghasilkan PDF — tergantung jenis KKPR**
  (terbukti 9 Des 2026):
  - **RDTR** dan **Kondisi Tertentu**: cetak me-render dari template → PDF asli (±360 KB) walau
    `nomor`/`tgl_terbit`/`id_upload` masih NULL. Aman untuk uji AC.
  - **PKKPR Penilaian** (verifikasi K/L): 58 hasil tembakan hanya memberi `200 application/pdf`
    berisi 61 byte `{"status":404,"keterangan":"File tidak ditemukan di storage"}` karena dokumen
    harus sudah ditandatangani/diunggah. Bandingkan: `I-202612031521038217430` (terbit nyata) punya
    `id_upload U-…` → PDF 361 KB. Untuk jenis ini pakai izin yang benar-benar terbit
    (`status_respon='58' AND id_upload IS NOT NULL`), bukan hasil tembakan.
- Cari sample siap-cetak dengan satu query:
  `select p.id_proyek, p.id_proyek_lokasi, l.kawasan, k.nama_kawasan from t_permohonan_izin p join t_nib_proyek_lokasi l on l.id_proyek_lokasi=p.id_proyek_lokasi left join m_kawasan k on k.id_kawasan=l.kawasan where p.status_respon='58' and p.nomor is not null and l.kawasan is not null`;
  ganti `l.kawasan is not null` → `is null` atau `k.nama_kawasan is null` untuk kasus "-".
- Body kecil bertipe `application/pdf` adalah jebakan: cek magic `%PDF` sebelum menyimpulkan sukses.
- **`404 File tidak ditemukan di storage` bisa intermittent per-record** (bukti 10 Des 2026 pada
  `R-202612100046540051268`): cetak 1 menit setelah dibuat memberi PDF asli 364 KB, lalu 15–20 menit
  kemudian (setelah `delayJob` COMPLETED) record yang sama menjawab 61 byte 404 secara konsisten,
  sementara record sebanding yang dibuat pada jam sama — lewat UI maupun lewat API — tetap normal,
  dan baris DB-nya identik (`status_respon=58`, `nomor`/`tgl_terbit`/`id_upload` NULL di semuanya).
  Sebelum menyalahkan template/izin: ulangi panggilan ≥2x (jeda 5 dtk), bandingkan dengan id
  sebanding, lalu laporkan sebagai temuan storage/BE **dengan timeline** (waktu cetak sukses +
  ukuran byte + nomor dokumen), bukan sebagai AC gagal.
- Pola yang sama berlaku untuk cetakan lain (`cetak-ci/...`): status terbit menentukan ada/tidaknya file.

### 404 storage pada SATU record sementara record lain normal

Gejala: satu `id_proyek` konsisten menjawab `61 byte {"status":404,"keterangan":"File tidak
ditemukan di storage"}`, sementara record lain dengan `status_respon` sama menjawab PDF utuh.

Urutan triage (jangan langsung menyalahkan implementasi atau mengulang tembakan DB):

1. **Bandingkan minimal 2 record sehat** pada akun yang sama dengan record bermasalah, satu perintah,
   dan catat status + ukuran byte-nya. Ini memisahkan "data record ini" dari "layanan cetak mati".
2. **Bandingkan baris DB-nya**, bukan kesan: `t_permohonan_izin` (`status_respon`, `status_final`,
   `nomor`, `tgl_terbit`, `id_upload`) dan `row_to_json(t_nib_proyek)` untuk kedua record. Bila kolom
   kunci sama semua, masalahnya di storage/layanan, bukan di data proyek.
3. **Cek `GET /stg/v2/izin/permohonan/delayJob?id_proyek=<R-…>`** untuk memastikan fikpos sudah
   `COMPLETED` — jangan menyimpulkan dari `status_respon` saja.
4. **Rekam timeline**: kapan proyek dibuat, kapan cetak pertama berhasil (simpan byte + nomor dokumen),
   kapan mulai 404. Record yang sempat menghasilkan PDF lalu hilang adalah temuan storage/BE, bukan
   bukti "fitur tidak bisa dipakai".
5. Serahkan ke BE dengan id spesifik + jam + ukuran byte; minta log layanan cetak dan objek storage.
   Jangan menghapus/mengubah record itu dan jangan membuat ulang berulang untuk "mengejar" file.

Record yang bermasalah tetap dilaporkan `Blocked` di tabel TEST RESULT (bukan `FAILED`), dengan
record sehat sebagai pembanding — verdict fitur ditentukan oleh record sehat tersebut.

## 3. Membaca hasil: teks PDF, bukan screenshot

Simpan PDF ke scratch lalu ekstrak layer teksnya (`read_file` pada path `.pdf` memberi teks per baris).
Struktur blok **8. Lokasi Usaha** pada template baru:

```
8. Lokasi Usaha
   a. Alamat
   b. Desa/Kelurahan
   c. Kecamatan
   d. Kabupaten/Kota
   e. Provinsi
   f. Kawasan                      <- label baru (AC)
   g. Koordinat Geografis yang dimohon : Lihat lampiran   <- bergeser dari f ke g
```

Yang dinilai dari teks: label `f. Kawasan` ada, urutan a–g tidak ganda/lompat, nilai kawasan sesuai
DB, dan field lain tidak bergeser. Screenshot tetap dilampirkan sebagai bukti halaman, bukan sebagai
dasar penilaian.

**Mengambil PDF yang sedang dipratinjau (jalur paling andal).** Iframe `iframe[title="pdf preview"]`
memuat dokumen; tarik byte-nya dari dalam halaman lalu simpan — tidak perlu menebak URL endpoint:

```js
await page.locator('iframe[title="pdf preview"]').waitFor({ state: 'visible', timeout: 180000 });
const b64 = await page.evaluate(async () => {
  const f = document.querySelector('iframe[title="pdf preview"]');
  const bytes = new Uint8Array(await (await fetch(f.src)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
});
fs.writeFileSync(outPdf, Buffer.from(b64, 'base64'));   // cek 4 byte pertama '%PDF' + ukuran ratusan KB
```

Bila perlu ekstrak teks di dalam Node (tanpa `read_file`), pakai `inflateSync` + regex operator
`Tj`/`TJ` seperti helper `ekstrakTeksPdf` di `tests/Staging/Darat_RDTR.spec.js` — salin ke skrip,
jangan menambah file ke repo.

**Modal pratinjau putih kosong di Chromium headless BUKAN bug aplikasi.** Screenshot menampilkan
panel putih dengan tulisan samar *"dokumen tidak dapat ditampilkan karena memerlukan perbaikan"* —
headless tidak punya PDF viewer. PDF-nya tetap utuh dan bisa diambil lewat `iframe.src` (di atas).
Ambil PDF lalu nilai teksnya; jangan laporkan panel kosong itu sebagai temuan, dan jangan memakai
screenshot pratinjau sebagai bukti isi dokumen.

## 4. Rantai data kawasan (cek sebelum menyalahkan template)

`t_permohonan_izin.id_proyek_lokasi` → `t_nib_proyek_lokasi.kawasan` (id) →
`oss_rba_master.m_kawasan.nama_kawasan`.

- `kawasan` NULL / `flag_kawasan='N'` → cetakan `-` (benar, "luar kawasan").
- `kawasan` terisi tapi id-nya **tidak ada di `m_kawasan`** → juga `-`. Master bisa bolong (mis. id
  630 tidak ada walau 629 dan 631 ada), jadi lokasi bisa ditandai dalam kawasan tanpa nama.
- Join **lewat `id_proyek_lokasi` dari baris izin** (PK, instan). Join `t_nib_proyek_lokasi` lewat
  `id_proyek` salah untuk baris flow RDTR (`id_proyek` NULL) dan lewat `id_permohonan` bukan cuma
  salah (satu permohonan menaungi banyak proyek/kawasan) tapi juga timeout.

## 5. Mengemudikan UI tanpa spec: skrip `.cjs` di luar repo

Saat butuh interaksi berulang (refresh, klik Unduh, tangkap endpoint) dan repo wajib tetap read-only:
tulis skrip CommonJS di folder scratch, jangan menambah file ke repo.

```js
const REPO = 'D:/…/QA-AutomationTest/Playwright-OSS';
const { chromium, devices } = require(REPO + '/node_modules/playwright');  // require absolut
const env = Object.fromEntries(fs.readFileSync(REPO + '/.env', 'utf8').split(/\r?\n/)
  .map((l) => l.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/)).filter(Boolean)
  .map((m) => [m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]));          // .env repo, jangan dicetak
const ctx = await chromium.launch({ headless: true }).then((b) => b.newContext({ ...devices['Desktop Chrome'] }));
```

Jebakan yang sudah memakan waktu:

1. **SPA staging butuh ~15 detik untuk render.** `body.innerText` kosong (splash logo OSS) untuk
   ~15 dtk setelah `waitForURL`; polling `innerText.length` tiap 3 dtk sampai > 2000, jangan
   `waitForTimeout(5000)` lalu menyimpulkan halaman blank.
2. **Login: pakai selector `helpers/login.js`** — textbox `Contoh: 081xxxxxxxxx atau`, textbox
   `Masukkan kata sandi`, tombol `Masuk`, lalu `waitForURL(/perizinan-stg\.oss\.go\.id/i)`. Jangan
   pernah mencetak nilai `.env` ke output.
3. **`fetch()` dari dalam halaman ke `api-stg` gagal `TypeError: Failed to fetch`** (CORS). Tangkap
   header dari request app yang sudah jalan, lalu panggil endpoint lewat konteks API:
   `const resp = await ctx.request.get(url, { headers: { authorization, user_key } })`.
4. Menu nav harus diklik setelah dashboard benar-benar tampil; `getByText(/^\s*Perizinan Berusaha\s*$/)`
   (bukan `exact` — ada ikon `ti-chevron-down`), dan siapkan retry+reload: klik pertama kadang tidak
   membuka flyout.
5. Klik baris "Detail Perizinan" bisa tidak berpindah halaman; poll `page.url().includes('detail-kegiatan')`
   lalu klik ulang (maks 3x) sebelum menyimpulkan rute berubah.

## 6. Ambil PDF tanpa UI (endpoint langsung + token localStorage)

Jalur paling cepat saat menu beranda sulit diklik headless: login lewat `ui-login-stg`, lalu ambil
PDF langsung dari endpoint cetak memakai token aplikasi (bukan token login).

- Token ada di `localStorage.user_token` (string JWT±482 char, sama isinya dengan `localStorage.auth`).
- Header yang diterima endpoint: `authorization: Bearer <user_token>` + `user_key: f9c53f291ab3b47251ef5b001b4f6dcc`.
  Tanpa `authorization` → `401`; cookie sesi perizinan saja **tidak** cukup untuk `api-stg`.
- `GET /stg/v1/cetak-ci/nib/pkkpr/cetak/<id_proyek>` → `200 application/pdf` (≈360 KB) untuk izin yang
  sudah terbit. Varian `/pkkpr/preview/<id_proyek>` **tidak ada** (`404 page not found`).
- Izin milik akun lain → `403 {"status":403,"keterangan":"Tidak berhak mengakses data ini"}`; pakai
  akun pemilik data (mis. `pandu2257` untuk proyek NIB 254010211968).
- Selalu cek 4 byte pertama `%PDF`; body 61 byte bertipe `application/pdf` tetap JSON error.

## 7. Hasil uji template blok 8 (COMOSS-5338, 9 Des 2026)

| Kasus | Sample `id_proyek` | Data lokasi | Teks blok 8 |
| --- | --- | --- | --- |
| Kawasan terisi | `R-202612031519525956069` | `kawasan=140` | `f. Kawasan : KPBPB Batam` + `g. Koordinat Geografis yang dimohon` |
| Kawasan kosong | `R-202612031616237267297` | `kawasan NULL` | `f. Kawasan : -` |
| Master kawasan bolong | `R-202611111549063442839` | `kawasan=630`, tidak ada di `m_kawasan` | `f. Kawasan : -` |
| RDTR (Konfirmasi KKPR) | `R-202612092348419662521` | `kawasan NULL`, `flag_rdtr=Y` | `f. Kawasan : -` |
| Kondisi Tertentu (Persetujuan KKPR) | `R-202612092351343361084` | `kawasan NULL` (MilikSendiri) | `f. Kawasan : -` |

Ketiganya memakai `id_lic='056000000002'` (`PKKPR Darat`). Label `f. Kawasan` muncul di **ketiga
judul dokumen** (Persetujuan/Konfirmasi KKPR) dengan posisi tepat sebelum `g. Koordinat`, dan nilai
berisi nama kawasan hanya pada sampel Penilaian (KPBPB Batam). Untuk RDTR/Kondisi Tertentu nilai
terisi belum teruji karena belum ada lokasi dalam kawasan — uji lanjutan butuh proyek RDTR/Kondisi
di dalam KPBPB/KEK.

## 8. Bukti yang dikirim ke user

- PDF aslinya (`MEDIA:<path>.pdf`) — user bisa membuka sendiri.
- Screenshot halaman `detail-kegiatan` dengan baris KKPR + tombol aksi.
- Kutipan teks blok 8 persis dari PDF, plus tabel mana AC PASS/FAIL dan mana yang belum bisa dinilai
  karena data (mis. kawasan tidak ada di master).
