---
name: oss-rdtr-pd-pb-e2e
description: "Use when testing OSS PD/PB flow (RDTR, KEK) end to end."
version: 1.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [oss, staging, rdtr, pd, pb, perizinan, e2e, qa]
    related_skills: [oss-database-access, oss-add-kbli-manual, workflow-record-capture]
---

# OSS RDTR end-to-end: skenario RDTR → PD → PB (staging)

## When to Use

Pakai skill ini kalau harus menjalankan atau memverifikasi alur **end-to-end pembuatan skenario RDTR** untuk
suatu daerah (contoh terekam: **Jakarta**) sampai **PD (Persyaratan Dasar)** dan **PB (Perizinan
Berusaha)** terbit di OSS staging. Juga dipakai sebagai peta langkah saat mereplay rekaman
`hermes record` atau menulis spec Playwright untuk alur yang sama.

Berlaku untuk staging saja. Untuk menambah KBLI yang belum tersedia ke akun uji, pakai
`oss-add-kbli-manual` lebih dulu; alur ini mengasumsikan KBLI sudah ada di akun.

Wizard **PB**-nya dipakai bersama oleh skenario non-RDTR (KEK/KPBPB): fase A–F berbeda, fase G punya
varian lima langkah — lihat `### G2` dan `references/pb-wizard-fields.md`.

**Skill ini = peta & konteks.** Untuk mengeksekusinya dengan tool browser (replay rekaman), pakai
`oss-rdtr-scenario-submit`.

## Environment

| Bagian | URL |
|---|---|
| Login | `https://ui-login-stg.oss.go.id/login` |
| Landing perizinan (setelah Masuk) | `https://perizinan-stg.oss.go.id/` |
| Beranda / detail usaha | `https://beranda-stg.oss.go.id/detail-usaha?auth-code=…&refresh-code=…` — **tidak bisa dibuka langsung**; URL ini hanya muncul dari handoff menu |

Bukti acuan: rekaman `login-oss-20261127-115849.json` (108 langkah, 83 click / 23 input / 2 navigate) di
`<HERMES_HOME>/recordings/`. Token `auth-code`/`refresh-code` di rekaman itu sudah diredaksi jadi
`{SECRET:…}`.

Dokumen contoh untuk upload: folder `tests/UploadFile` di repo Playwright-OSS lokal (path absolutnya di
MEMORY.md) berisi `SampleDoc_RTB_RIK.pdf` (≈8 KB), `SampleDocument.pdf` (≈290 KB) dan
`Sample25MB.pdf`; alternatif cepat fixture `~/oss-e2e-test/cypress/fixtures/file_1.pdf` (≈115 KB).
Ambil dari repo GitHub lewat `raw.githubusercontent.com` + curl — `web_extract` tidak bisa membaca
halaman listing GitHub.

## Alur (8 fase)

Nomor = indeks langkah di rekaman acuan.

### A. Login (1–9)
1. Isi identifier di `input#input-31` (username / nomor HP / email), lalu password di `input#input-33`.
2. Klik **Masuk** → navigate ke `https://perizinan-stg.oss.go.id/`.

### B. Masuk modul Perizinan Berusaha (10–17)
3. Klik **Perizinan Berusaha** → **Kelola Usaha** → **Kegiatan Usaha**.
4. Aplikasi navigate ke `beranda-stg.oss.go.id/detail-usaha?auth-code=…&refresh-code=…` — **token
   JWT ikut di query string**; jangan pernah menyimpan URL ini apa adanya.

### C. Tambah Kegiatan Usaha (18–24)
5. Klik **Tambah Kegiatan Usaha**.
6. Form 4 langkah terbuka di **1. Data Lokasi Usaha**. Field **Lokasi Usaha** (`Pilih lokasi usaha`):
   ketik `kbb` lalu pilih opsi **`Darat - #Darat#RDTR_Jakarta#TelkomKBB, DKI Jakarta`** — opsi inilah
   yang mengikat skenario RDTR; pilih opsinya, bukan mengetik teks bebas. Ringkasan setelahnya:
   Alamat `#Darat#RDTR_Jakarta#TelkomKBB`, Matra `Darat`, Luas `2.235,68 M²`. Jawab dua radio
   (**Obvitnas** dan **perizinan efektif sebelum UU 11/2020**) dengan **Tidak**, lalu **Selanjutnya**.
7. Field `#input-v-0-137`: isi kode kegiatan (contoh `01`). Klik **Selanjutnya**.

### D. Bidang usaha (25–33)
8. Langkah **2. Jenis Kegiatan & Bidang Usaha**. Pilih **Jenis Kegiatan Usaha** =
   **Kegiatan Usaha Utama**.
9. **Bidang Usaha** (combobox pencarian): ketik `rest` → pilih **`56101 - Restoran`**; label terpasang
   menjadi `KBLI 2025 56101 - Aktivitas Penyediaan Makanan di Bangunan Tetap`. Tutup dialog info
   dengan **Mengerti**.
10. **Ruang Lingkup Kegiatan**: pilih **`Rumah / Warung Makan`** (alternatif `Restoran`) →
    **Tambah Bidang Usaha** → **OK**, lalu isi **Nama Usaha** (`Test scenario RDTR_Jakarta`) setelah
    baris masuk ke tabel **Daftar Bidang Usaha**.

### E. Skenario RDTR (34–44)
11. Field `#input-v-0-165`: nama skenario (contoh `Test scenario RDTR_Jakarta`) → **Selanjutnya**.
12. **Pilih Dokumen** → unggah PDF RTB/RDTR (contoh `SampleDoc_RTB_RIK.pdf`) → **Proses**.
13. Tunggu hasil, klik **Unduh** untuk mengambil dokumen keluaran, lalu **Kembali**.

### F. Data Bangunan → PD (Tata Ruang) terbit
14. Langkah **3. Data Bangunan**: unggah rencana teknis lewat `DOM.setFileInputFiles`, jawab
    **Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini?** = `Tidak` (memakai lokasi yang sudah
    ada), lalu **Proses**.
15. **Proses di sini bukan langkah 4 wizard.** Aplikasi pindah ke `/detail-kegiatan` (*Detail
    Perizinan*) yang memuat NKU, ID Lokasi, dan tab **Persyaratan Dasar** berisi baris **Konfirmasi
    KKPR (Utama)**. **Status `Terbit` pada baris itu = artefak PD/Tata Ruang** — catat nomor
    permohonannya sebagai bukti. Kalau yang diminta hanya PD, berhenti di sini.

### G. PB: wizard empat langkah
16. Tab **Perizinan Berusaha** (bertanda **Perlu Tindakan**) → **Lanjut** → `/data-kegiatan-usaha`
    dengan **1. Data Usaha → 2. Validasi Risiko → 3. Perizinan Lingkungan → 4. Pernyataan Mandiri**.
    Langkah 4 hanya muncul setelah langkah 3 di-Proses lalu kembali ke tab dan klik tombol biru
    **Lanjut** — bukan lewat tombol `Selanjutnya`.
17. **Data Usaha**: status kegiatan, **pemilih bulan** (bukan teks `MM/YYYY`), tujuh field rupiah
    dengan **Investasi Lain-lain / Modal Kerja 3 Bulan / Hasil Penjualan Tahunan wajib terisi**,
    checkbox sumber pembiayaan, radio ekspor, dan tenaga kerja (`1` di **setiap** field). Peta per
    field ada di reference `data-usaha-form.md` milik skill `oss-rdtr-scenario-submit`.
18. **Validasi Risiko**: hanya menampilkan hasil hitung (contoh `Menengah Rendah` / `Mikro` /
    `NIB & Sertifikat Standar`) plus satu field wajib **Parameter**. Opsinya bisa butuh waktu;
    tunggu sampai 30 s sebelum menyimpulkan kosong, lalu pilih **`Seluruh`**.
19. **Perizinan Lingkungan**: radio **Sudah** / **Belum**, dengan **`Belum` sudah terpilih**. Klik
    radio yang diminta **secara eksplisit** sebelum **Proses** — pilihan ini menentukan hasil akhir:
    - **`Belum`** → tidak minta unggahan (penapisan DLH dialihkan ke AMDALNET), Sertifikat Standar
      berakhir *Belum Melengkapi Persyaratan* dan PB terkunci di *Menunggu Verifikasi Persyaratan
      Dasar* (tombol Lanjut `disabled`, tidak bisa diedit).
    - **`Sudah`** → muncul **Jenis Dokumen Persetujuan Lingkungan** (pilih **SPPL**) + Data Penerbit
      (Kewenangan **Kabupaten/Kota**) + **Lampiran Dokumen Elektronik** (PDF, wajib) + Pernyataan.
      Sertifikat Standar akan **Terbit Otomatis**.
20. **Pernyataan Mandiri**: centang dua pernyataan → **Proses** → **Terbitkan**.

### G2. Varian PB untuk skenario KEK (wizard 5 langkah)

Untuk proyek di kawasan (KEK/KPBPB) wizard memakai **lima** langkah dan urutan tampilnya tidak selalu
1→5: `1. Data Usaha → 2. Validasi Risiko → 3. Perizinan Lingkungan → 4. Pernyataan Mandiri →
5. Pemenuhan Persyaratan`.

- **Langkah 3 berbeda dari RDTR**: tidak ada radio `Sudah`/`Belum`, tidak ada SPPL/unggahan. Yang muncul
  adalah pernyataan **RKL-RPL Rinci** (16 butir — dokumen lingkungan kawasan sudah ada) + satu checkbox +
  **Proses**. Submit-nya `POST /stg/v1/izin/nonpesorangan/submitLingkungan` (200, balikan memuat
  `id_permohonan_izin` izin lingkungan) lalu `POST /stg/v2/izin/proyek/prosesProyek` (201) — catat kedua
  id itu sebagai bukti.
- **Langkah 5 Pemenuhan Persyaratan**: daftar syarat/kewajiban sektor (untuk industri: dokumen bahan
  baku, spesifikasi mesin, bagan alur, tata letak pabrik, bukti data industri, SOP) + 2 checkbox →
  **Proses** → dialog **`Yakin Memproses Permohonan Ini?`** → **`Ya, Lanjut`**.
- Sesudah langkah 5, wizard kembali menampilkan **4. Pernyataan Mandiri**.
- Risiko KBLI industri (mis. 10723) dengan investasi Rp2 M = **Menengah Tinggi**, Skala **Mikro**, jenis
  **NIB & Sertifikat Standar** — jangan mengharapkan *Terbit Otomatis*; sepakati dulu kriteria PASSED
  dengan user sebelum menyimpulkan gagal.

**Belum tuntas — jangan dipresentasikan sebagai alur yang bekerja:** pada langkah 4 *Pernyataan Mandiri*
dua checkbox tercentang tetapi **Proses tidak memajukan status** (tidak ada POST submit; status tetap
`NIB Draft` + Sertifikat Standar *Belum melengkapi persyaratan*). Sebelum mengulang, cek apakah ada
checkbox ketiga di luar viewport dan bandingkan dengan proyek berisiko Menengah Rendah.

### H. Verifikasi akhir
21. **PD**: baris **Konfirmasi KKPR (Utama)** berstatus `Terbit` dan punya nomor permohonan.
22. **PB terbit**: header tabel berbunyi **`Perizinan Berusaha Terbit`**, dengan NIB *Terbit*,
    Sertifikat Standar *Terbit Otomatis*, Pernyataan Mandiri K3L *Terbit*, dan Pernyataan Mandiri
    Kesediaan Memenuhi Standar Usaha *Terbit*. Kolom `Aksi` menyediakan **Unduh** untuk tiap dokumen.

Jalur di rekaman 108 langkah berbeda di bagian ini (langsung ke tab **Perizinan Berusaha** →
**Lanjut** lalu masuk form modal/produk/komitmen tanpa mampir ke wizard risiko). Ikuti tombol yang
benar-benar ada di layar; rekaman adalah petunjuk, bukan kontrak.

## Pitfalls

- **ID field `#input-v-0-NNN` digenerate Vuetify per render** — angka berubah setiap kali form
  dirender ulang. Jangan jadikan selector kontrak; pakai label/urutan/atribut semantik saat replay.
- **Klik pada `div`/ikon tidak punya label teks** di rekaman (banyak langkah kosong di kolom `text`),
  jadi sebagian langkah hanya bisa dipetakan lewat posisi. Saat menulis spec Playwright, cari elemen
  lewat teks tombol atau `data-testid` (tab memakai `data-testid="tab-label…"`), bukan rantai
  `nth-of-type`.
- **Upload file direkam sebagai `C:\fakepath\…`** — path asli disembunyikan browser. Saat replay,
  file harus disediakan ulang; jangan mengandalkan path di rekaman.
- **Navigasi SPA tidak muncul sebagai `navigate`.** Hanya 2 `navigate` terekam (login → landing →
  detail-usaha) padahal alur berpindah banyak layar internal. Langkah perpindahan antar-menu ada di
  rekaman sebagai `click`, tanpa URL tujuan.
- **`auth-code`/`refresh-code` JWT bocor ke URL** dan ikut terekam mentah. Selalu redaksi sebelum
  membagikan rekaman; token ini setara sesi login.
- **KBLI harus versi 2025.** `56101 - Restoran` di rekaman sudah `v2025`. Kalau dropdown kosong,
  tambahkan KBLI dulu via `oss-add-kbli-manual` lalu ulangi fase C.
- **Field terakhir harus di-blur** sebelum `Ctrl-C` recorder; nilai hanya tersimpan saat `change`.
- Tombol **Masuk** baru aktif setelah identifier + password terisi; klik sebelum itu tidak berefek.
- **Wizard PB menyimpan progres di server.** Setelah `Selanjutnya`/`Proses`, reload akan **resume di
  langkah terakhir**, bukan kembali ke Data Usaha — jangan meng-hardcode mulai dari `#input-v-0-27`;
  deteksi langkah aktif dari teks layar (`Pernyataan Kesanggupan`, `Hasil Validasi Risiko`, …) sebelum
  mengisi apa pun.
- **Checkbox/radio Vuetify**: klik `.v-selection-control`-nya atau `locator.check({force:true})`, bukan
  `click({force:true})` pada `input` ber-opacity 0; setelah itu **baca `isChecked()`**. Kalau tidak,
  pesan `Wajib diisi` menempel di grup yang sebenarnya belum tercentang.
- **Pemilih bulan memakai nama Inggris** (`Jan`…`Dec`) dan **hanya bulan berjalan yang enabled**;
  `DES`/`Desember` tidak ada. Klik field `MM/YYYY` lalu klik tombol bulan yang aktif, dan verifikasi
  nilainya menjadi `MM/YYYY`.
- **`Total Nilai Investasi` read-only** (disabled, hasil hitung). Jangan diisi; susun angka rupiah lain
  agar totalnya sesuai target, lalu baca nilainya dari teks layar sebagai bukti.
- **Dialog `Tambah Produk/Jasa`**: id input berganti tiap render dan ada **empat** `[role=combobox]`.
  Kenali yang benar dari `placeholder` (`Satuan`) / label, bukan urutan `nth()`; tombol **Simpan** tetap
  `disabled` selama combobox wajib masih kosong.

## Verification

- [ ] Tab **Persyaratan Dasar** memuat dokumen PD yang terbit.
- [ ] Tab **Perizinan Berusaha** memuat izin PB (bukan status menunggu/draft).
- [ ] Nama skenario sesuai yang diinput (mis. `Test scenario RDTR_Jakarta`).
- [ ] KBLI yang dipakai `v2025` dan sesuai bidang usaha yang dipilih.
- [ ] Tidak ada token/kredensial mentah yang tersisa di artefak rekaman atau spec.
