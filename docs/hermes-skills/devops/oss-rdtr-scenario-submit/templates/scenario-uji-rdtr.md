# Skenario Uji — Pengajuan <SKENARIO> sampai PD & PB Terbit (OSS Staging)

Dokumen kerja QA untuk menjalankan alur skenario RDTR di OSS staging dari nol sampai
**PD (Persyaratan Dasar / Tata Ruang)** dan **PB (Perizinan Berusaha)** terbit.

- Lingkungan: `ui-login-stg.oss.go.id` → `perizinan-stg.oss.go.id` → `beranda-stg.oss.go.id`
- Akun: akun uji QA staging (kredensial TIDAK ditulis di dokumen ini — ambil dari password vault)
- Verifikasi data: `oss_rba_test` (baca-saja)

## 1. Tujuan

| # | Yang dibuktikan |
|---|---|
| 1 | Skenario RDTR dapat dipilih dan diproses pada wizard Tambah Kegiatan Usaha |
| 2 | KKPR (Utama) terbit sebagai artefak **PD / Tata Ruang** |
| 3 | Wizard PB selesai: Data Usaha → Validasi Risiko → Perizinan Lingkungan → Pernyataan Mandiri |
| 4 | NIB, Sertifikat Standar, Pernyataan Mandiri K3L, Kesediaan Memenuhi Standar Usaha berstatus **Terbit** |

## 2. Prasyarat

- [ ] KBLI yang dipakai tersedia dalam versi **2025** (kalau kosong: skill `oss-add-kbli-manual`)
- [ ] Dokumen uji ada di mesin: `SampleDoc_RTB_RIK.pdf`, `SampleDocument.pdf`, `Sample25MB.pdf`
- [ ] Sesi login staging aktif — membuka `beranda-stg.oss.go.id/detail-usaha` langsung akan memantul ke dashboard (handoff menu wajib)

## 3. Data skenario

| Parameter | Nilai | Catatan |
|---|---|---|
| Skenario RDTR | `<Darat - #Darat#RDTR_…#…>` | combobox, harus dipilih dari opsi |
| Kode kegiatan | `01` | |
| KBLI | `<56101 - Restoran>` | wajib v2025 |
| Ruang lingkup | `Rumah / Warung Makan` | alternatif `Restoran` |
| Nama usaha | `AutomationTest …` | wajib berawalan `AutomationTest` |
| Modal | `100.000.000` | beberapa field modal |
| Produk/jasa | `Kursi` / `123` | minimal satu baris |
| Investasi lain-lain, Modal Kerja 3 Bulan, Hasil Penjualan Tahunan | `100000000` masing-masing | total investasi Rp200.000.000 |
| Sumber pembiayaan / ekspor | Modal Sendiri / Tidak | |
| Tenaga kerja | `1` pada **setiap** field | agregat dihitung aplikasi |
| Parameter (validasi risiko) | `Seluruh` | |
| Dokumen lingkungan | SPPL, Kewenangan Kabupaten/Kota | lampiran `SampleDocument.pdf` |
| Dokumen bangunan | `SampleDoc_RTB_RIK.pdf` | |

## 4. Langkah uji

**A. Login** — buka halaman login, tunggu form terhidrasi (3 input, judul `Login - OSS Berbasis Risiko`), isi identifier + password dari vault, klik **Masuk** → mendarat di `perizinan-stg.oss.go.id`.

**B. Masuk modul** — **Perizinan Berusaha** (hover) → **Kelola Usaha** → **Kegiatan Usaha** → tombol **Tambah Kegiatan Usaha** muncul.

**C. Tambah Kegiatan Usaha** — ketik kata kunci skenario → pilih opsi RDTR dari dropdown → isi kode kegiatan `01` → **Selanjutnya**.

**D. Bidang usaha** — pilih **Kegiatan Usaha Utama** → cari KBLI → pilih → tutup dialog **Mengerti** → pilih bidang usaha → **Tambah Bidang Usaha** → **OK**; setelah loading, periksa ulang Jenis/Bidang Usaha/Ruang Lingkup.

**E. Skenario RDTR** — isi nama skenario → **Selanjutnya** → **Pilih Dokumen** unggah rencana teknis → **Proses** → **Unduh** bila perlu → **Kembali**.

**F. Data Bangunan → PD terbit** — unggah rencana teknis, jawab radio bangunan baru (`Tidak` bila memakai lokasi eksisting), **Proses** → halaman `/detail-kegiatan`: **status KKPR `Terbit` adalah bukti PD**; catat nomor permohonan. Berhenti di sini bila hanya PD yang diminta.

**G. Wizard PB** — tab **Perizinan Berusaha** → tombol biru **Lanjut** → (1) Data Usaha → **Selanjutnya** → (2) Validasi Risiko, isi **Parameter** = `Seluruh` → **Selanjutnya** → (3) Perizinan Lingkungan: pilih radio **Sudah** eksplisit, jenis **SPPL**, unggah lampiran → **Proses** → konfirmasi **Ya, Lanjut** → (4) Pernyataan Mandiri: centang dua pernyataan → **Proses** → **Terbitkan** (tunggu ±30 detik).

## 5. Hasil yang diharapkan

| Artefak | Status |
|---|---|
| KKPR (Utama) / Persyaratan Dasar | Terbit |
| NIB | Terbit |
| Sertifikat Standar | Terbit Otomatis |
| Pernyataan Mandiri K3L | Terbit |
| Pernyataan Mandiri Kesediaan Memenuhi Standar Usaha | Terbit |

Cabang lingkungan: **Belum** (default) → Sertifikat Standar *Belum Melengkapi Persyaratan*, PB berhenti di *Menunggu Verifikasi Persyaratan Dasar*. **Sudah + SPPL + lampiran** → semua terbit.

## 6. Checklist verifikasi

- [ ] Tab **Persyaratan Dasar** memuat dokumen PD terbit
- [ ] Tab **Perizinan Berusaha** memuat PB terbit (NIB + Sertifikat Standar Terbit Otomatis)
- [ ] Nama skenario di daftar sama dengan yang diinput
- [ ] `t_nib_proyek.status` proyek ini = `07` (NIB terbit) atau `08` (step perizinan lingkungan) — acuan grup `step_proyek_v2`
- [ ] Tidak ada password, token, atau JWT di laporan hasil

## 7. Catatan teknis ringkas

- Dropdown (skenario, KBLI, bidang usaha, satuan, parameter) wajib dipilih dari opsi; ketik-lalu-Selanjutnya menyisakan field kosong.
- Upload file hanya lewat `DOM.setFileInputFiles` (CDP), bukan `input.value`.
- Radio/checkbox perlu klik mouse asli pada label.
- Tombol "tidak bereaksi" hampir selalu `disabled` atau `v-btn--loading` — periksa state sebelum menyalahkan selector.
- Validasi RDTR memakai teks `Dalam Proses Validasi RDTR. Mohon Menunggu.` dan bisa memunculkan `Area di luar batas Delineasi RDTR` (beda dari `RDTR Tidak Tersedia`).
- Setelah submit, tombol **Lanjut** menjadi `disabled`: kalau jawaban lingkungan salah, satu-satunya jalan adalah mengajukan Kegiatan Usaha baru.
