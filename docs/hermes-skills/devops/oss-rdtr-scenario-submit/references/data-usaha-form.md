# Peta form OSS: Data Usaha & Detail Perizinan (staging)

Depth untuk fase F–H `oss-rdtr-scenario-submit`. Semua ID di bawah adalah ID **satu render tertentu**
(`#input-v-0-NNN` dibuat ulang tiap render, dan render yang sama bisa mengulang ID yang sama) —pakai
sebagai penanda urutan, bukan selector kontrak. Cari field lewat urutan visual + screenshot/vision.

## `/detail-kegiatan` setelah **Proses** pada Data Bangunan

| Elemen | Arti |
|---|---|
| NKU `202611-…` | nomor kegiatan usaha |
| ID Lokasi `L-…` | id lokasi terpilih |
| Tab **Persyaratan Dasar** | berisi baris **Konfirmasi KKPR (Utama)** |
| Status **`Terbit`** + No. Permohonan `I-…` | **artefak PD / Tata Ruang** — inilah bukti PD |
| Tab **Perizinan Berusaha** | **Perlu Tindakan** → tombol **Lanjut** menuju wizard PB |
| Tab **PB-UMKU** | perizinan UMK |

Wizard PB (`/data-kegiatan-usaha`): **1. Data Usaha → 2. Validasi Risiko → 3. Perizinan Lingkungan**.

## Data Usaha — urutan field (render dengan 29 input)

| Urutan | Field | Contoh nilai | ID teramati |
|---|---|---|---|
| 1 | Apakah kegiatan usaha ini sudah berjalan? (dropdown) | `Belum Berjalan` | `input-v-0-210` |
| 2 | Jangka Waktu Perkiraan Mulai Operasional — **pemilih bulan, bukan teks** | pilih bulan berjalan; nilai tampil sebagai singkatan `NOV`, `DES` | `input-v-0-214` |
| 3 | Pembelian dan Pematangan Tanah (Rp) | `100000000` → tampil `100.000.000` | `input-v-0-219` |
| 4 | Bangunan/Gedung | `0` | `input-v-0-223` |
| 5 | Mesin/Peralatan Dalam Negeri | `0` | `input-v-0-227` |
| 6 | Mesin/Peralatan Impor | `0` | `input-v-0-231` |
| 7 | Investasi Lain-lain — **wajib** | `100000000` | `input-v-0-235` |
| 8 | Modal Kerja 3 Bulan — **wajib** | `100000000` | `input-v-0-238` |
| 9 | Hasil Penjualan Tahunan — **wajib** | `100000000` | `input-v-0-242` |
| 10 | Sumber pembiayaan (checkbox): **Modal Sendiri**, Pinjaman, Laba Ditanam Kembali, Agio Saham | centang `Modal Sendiri` | `checkbox-v-0-244/247/250/253` |
| 11 | Apakah akan melakukan aktivitas ekspor? (radio) | `Tidak` | `input-v-0-259/260` |
| 12 | Persentase Rencana Ekspor (%) | kosong bila ekspor `Tidak` | `input-v-0-262` |
| 13 | Tenaga Kerja Indonesia (Laki-laki / Perempuan), Asing, Disabilitas | `1` di **setiap** field | `input-v-0-268` … `-292` |

**Total Nilai Investasi** dihitung aplikasi dari field modal tetap + modal kerja. Setelah mengisi,
baca hasil hitungnya dari body text dan cocokkan dengan angka yang diminta sebelum lanjut. Jangan
berasumsi satu field modal cukup: **Investasi Lain-lain, Modal Kerja 3 Bulan, dan Hasil Penjualan
Tahunan wajib terisi** — satu saja kosong dan **Selanjutnya** ditolak.

Cara mengenali field auto vs editable tanpa menghafal id (id berubah tiap render):

- Field rupiah yang **langsung diikuti input `disabled`** berisi jumlah = kolom hitungan otomatis
  (`Total Nilai Investasi`). Jangan mencoba mengetik di situ — Playwright akan timeout di
  `element is not enabled`, dan itu bukan blocker aplikasi.
- Isi hanya field editable; urutan editable pada render KEK: Pematangan Tanah, Bangunan, Mesin DN,
  Mesin Impor, Investasi Lain-lain, **Total (auto)**, Modal Kerja, Penjualan Tahunan.
- **Tenaga Kerja**: yang editable hanya TKI Laki-laki, TKI Perempuan, TKA, dan dua field disabilitas;
  "Jumlah TKI", "Jumlah TK", "Jumlah Disabilitas", dan "Total Tenaga Kerja" terisi otomatis.

**Sumber Pembiayaan** adalah grup wajib-pilih-minimal-satu, bukan empat field terpisah. Kalau
muncul empat `Wajib diisi` berderet tepat di bawah keempat checkbox, artinya **belum ada yang
tercentang** — bukan empat field yang masing-masing harus diisi. Input Vuetify-nya transparan:
`locator('#<id>').check({ force: true })` lalu **verifikasi** `isChecked()`; klik koordinat biasa
bisa dilaporkan sukses tapi tetap `false`.

**Jebakan overlay:** kalau klik **Selanjutnya** diintersep `.v-overlay__scrim`, berarti dialog
Produk/Jasa masih terbuka (klik pembukanya bisa gagal tanpa error). Selesaikan/`Simpan` dialognya
dulu, baru lanjut — jangan retry klik tombol dengan `force`.

Tombol di layar ini: **Tambah Produk/Jasa**, **Simpan Draft**, **Selanjutnya**.

## Tiga blocker yang harus diserahkan ke user

| Field | Gejala | Aturan |
|---|---|---|
| Jangka waktu | menolak ketikan; hanya ada pemilih **bulan** (tanpa tanggal/tahun) | klik field → pilih bulan berjalan. **Nama bulan di picker berbahasa Inggris** (`Jan`…`Dec`) dan **hanya bulan berjalan yang enabled** — sisanya `v-btn--disabled`. Mengetik `MM/YYYY` langsung **tidak menyimpan apa pun** (nilai tetap kosong), jadi jangan dijadikan fallback. Jangan pakai `Escape` untuk menutup picker: nilainya ikut kosong |
| Produk/Jasa | tabel kosong → `Wajib minimal memiliki 1 data` | dialog **terbuka normal** saat tombol **Tambah Produk/Jasa** diklik dengan event mouse asli. Cari field di dalam `.v-dialog` secara dinamis (id berubah tiap render): combobox pertama = **Jenis Produk/Jasa**, input teks ber-placeholder `0` = **Kapasitas**, combobox ber-placeholder `Satuan` = **Satuan**. Pilih dari daftar, jangan mengetik: jenis mengikuti KBLI (mis. `Sirup encer berperisa`), satuan `Kg/Pcs/Buah/Ton/Liter/Butir/M2`. Lalu **Simpan** |
| Tenaga Kerja | `Wajib diisi` | isi **`1` di setiap field**, bukan hanya satu kolom |

Pesan validasi muncul sebagai teks di body (`Wajib diisi`, `Wajib minimal memiliki 1 data`,
`Wajib memasukkan minimal 1 KBLI`) — baca `document.body.innerText` untuk tahu blocker berikutnya
sebelum menebak field.

## Langkah 2 — Validasi Risiko

Tidak ada yang diisi di sini selain satu field. Hasil hitung aplikasi tampil sebagai teks dan dipakai
sebagai bukti; contoh nyata untuk KBLI 56101 dengan investasi Rp200 jt / penjualan Rp100 jt:
**Tingkat Risiko `Menengah Rendah`**, **Skala Usaha `Mikro`**, **Jenis Perizinan Berusaha
`NIB & Sertifikat Standar`**.

| Field | Gejala | Aturan |
|---|---|---|
| **Parameter** (`v-autocomplete`, key `parameter_kewenangan`) | menu terbuka tapi kosong — `[role=option]` hanya satu entri kosong, mengetik apa pun tetap nol hasil | wajib dipilih sebelum **Selanjutnya**. Kalau kosong juga di sisi user, ini **data kewenangan di backend** yang belum ada untuk kombinasi KBLI/risiko/skala itu: laporkan, jangan mengulang klik |

Bedakan dua kegagalan yang mirip: **field tanpa opsi** (menu terbuka, isi kosong, filter tidak
mengubah apa pun → data backend) versus **opsi tidak terjangkau** (menu berisi tapi klik meleset →
teknik/koordinat). Hanya yang kedua yang layak diulang dengan cara lain.
