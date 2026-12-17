# Wizard PB (`/data-kegiatan-usaha`) — peta langkah, field, dan cara mengemudikan

Berlaku untuk wizard **Perizinan Berusaha** setelah PD terbit, baik skenario RDTR maupun kawasan
(KEK/KPBPB). Semua ID `#input-v-0-NNN` di bawah adalah **hasil satu render** — dibuat ulang tiap render,
berguna sebagai penanda urutan, **bukan** selector kontrak.

## Masuk ke wizard

```
beranda-stg/detail-kegiatan?id_proyek=<R-…>
  → tab: page.locator('[data-testid*="tab-label"]', { hasText: 'Perizinan Berusaha' })
  → tombol: getByRole('button', { name: /^Lanjut$/ })
  → /data-kegiatan-usaha?id_proyek=<R-…>
```

Jangan `goto('/data-kegiatan-usaha')` tanpa sesi beranda; tab juga tidak bisa diklik sebelum handoff
menu `Perizinan Berusaha → Kelola Usaha → Kegiatan Usaha` selesai.

## Deteksi langkah aktif (wizard menyimpan progres di server)

Setelah `Selanjutnya`/`Proses`, reload **resume di langkah terakhir**. Deteksi dari teks layar sebelum
mengisi apa pun:

| Penanda teks | Langkah |
|---|---|
| `Apakah kegiatan usaha ini sudah berjalan?` | 1. Data Usaha |
| `Hasil Validasi Risiko` + `Parameter` | 2. Validasi Risiko |
| `Pernyataan Kesanggupan Pemenuhan RKL-RPL Rinci` (KEK) atau radio `Sudah`/`Belum` (RDTR) | 3. Perizinan Lingkungan |
| `Pernyataan Mandiri` / `Kesediaan Memenuhi Standar Usaha` | 4. Pernyataan Mandiri |
| `Wajib dibaca dan disetujui…` + daftar `Persyaratan:` / `Kewajiban:` | 5. Pemenuhan Persyaratan |

## Langkah 1 — Data Usaha

| Urutan | Field | Catatan |
|---|---|---|
| 1 | `Apakah kegiatan usaha ini sudah berjalan?` | dropdown; default `Belum Berjalan` |
| 2 | `Jangka Waktu Perkiraan Mulai Operasional` | **pemilih bulan**, tampil `MM/YYYY` |
| 3–9 | tujuh field rupiah: Pembelian/Pematangan Tanah, Bangunan/Gedung, Mesin DN, Mesin Impor, Investasi Lain-lain, Modal Kerja 3 Bulan, Hasil Penjualan Tahunan | `Total Nilai Investasi` di antaranya **disabled** (hasil hitung) |
| 10 | Sumber Pembiayaan: `Modal Sendiri` / `Pinjaman` / `Laba Ditanam Kembali` / `Agio Saham` | minimal satu; tanpa itu muncul empat kali `Wajib diisi` |
| 11 | `Apakah akan melakukan aktivitas ekspor?` | radio `Ya`/`Tidak` |
| 12 | Tenaga Kerja Indonesia (L/P), TKA, Disabilitas (L/P) | isi `1` di **setiap** field yang editable; field jumlah bersifat read-only |
| 13 | `Data Produk/Jasa` | minimal 1 baris, kalau kosong: `Wajib minimal memiliki 1 data` |

Teknik:

- **Bulan**: klik field → overlay memakai nama Inggris; hanya bulan berjalan yang enabled →
  `page.locator('.v-overlay-container button').filter({ hasText: /^Dec$/i })` (sesuaikan nama bulan),
  lalu pastikan `inputValue()` menjadi `MM/YYYY`.
- **Checkbox/radio**: klik `.v-selection-control` (`input.closest('.v-selection-control')`) atau
  `locator.check({ force: true })`, lalu **verifikasi `isChecked()`**; klik `{force:true}` pada input
  ber-opacity 0 sering tidak mengubah state walau tidak melempar error.
- **Produk/Jasa**: tombol `Tambah Produk/Jasa` harus dibuka dengan **mouse nyata** setelah
  `scrollIntoView({block:'center'})`. Di dialog ada **empat** `[role=combobox]`; kenali dari
  `placeholder` — yang `Satuan` ber-placeholder `Satuan`, sisanya jenis/cakupan. Isi kapasitas di
  `input[placeholder="0"]`. Tombol `Simpan` tetap `disabled` selama combobox wajib kosong.

## Langkah 2 — Validasi Risiko

Hanya menampilkan hasil hitung + satu combobox **Parameter** (id berubah, label kosong — cari satu-satunya
`[role=combobox]` yang punya `id`). Opsinya berupa kalimat kewenangan, contoh:
`Lokasi industrinya berada pada Kabupaten/ Kota bersangkutan` (untuk kegiatan di kawasan) — pilih yang
paling sesuai lokasi uji, bukan asal opsi pertama.

Hasil hitung dibaca dari teks sebagai bukti: `Tingkat Risiko`, `Skala Usaha`, `Jenis Perizinan Berusaha`.
Contoh nyata: KBLI industri makanan dengan investasi Rp2 M → **Menengah Tinggi / Mikro / NIB &
Sertifikat Standar** (bukan jalur *Terbit Otomatis*).

## Langkah 3 — Perizinan Lingkungan (dua varian)

| Varian | Isi layar | Aksi |
|---|---|---|
| RDTR / non-kawasan | radio `Sudah`/`Belum`; `Sudah` memunculkan `Jenis Dokumen` (SPPL), Kewenangan, lampiran PDF | pilih radio eksplisit → lengkapi → **Proses** |
| KEK / kawasan | tanpa radio & upload; pernyataan **RKL-RPL Rinci** 16 butir + 1 checkbox | centang → **Proses** |

Submit KEK: `POST /stg/v1/izin/nonpesorangan/submitLingkungan` → 200
`{"keterangan":"Berhasil proses data izin lingkungan…","id_permohonan_izin":"I-…"}`, lalu
`POST /stg/v2/izin/proyek/prosesProyek` → 201. Simpan kedua id itu sebagai bukti.

## Langkah 4 — Pernyataan Mandiri

Dua checkbox (pernyataan mandiri + kesediaan memenuhi standar usaha) → **Proses**.

**Status: belum tuntas.** Dua checkbox sempat `isChecked() === true` tetapi `Proses` tidak memicu POST
apa pun dan status tetap `NIB Draft` + Sertifikat Standar *Belum melengkapi persyaratan*. Sebelum
mengulang, periksa: (a) apakah ada checkbox ketiga di luar viewport, (b) apakah tombol `Proses` yang
terklik adalah milik footer langkah ini, (c) bandingkan dengan proyek berisiko Menengah Rendah.

## Langkah 5 — Pemenuhan Persyaratan

Daftar syarat/kewajiban sektor (contoh industri: dokumen bahan baku, spesifikasi & foto mesin, bagan
alur, tata letak pabrik, bukti data industri, SOP) + 2 checkbox persetujuan → **Proses** → dialog
**`Yakin Memproses Permohonan Ini?`** → **`Ya, Lanjut`** (`getByRole('button', { name: 'Ya, Lanjut' })`).

## Endpoint yang teramati di alur ini

```
POST /stg/v2/izin/permohonan/dataTableKegiatanUsaha
POST /stg/v1/izin/syarat/listSyarat              (dataSyarat kosong = tidak ada syarat menggantung)
POST /stg/v1/izin/nonpesorangan/submitLingkungan
POST /stg/v2/izin/proyek/prosesProyek            (status proyek 02/03)
POST /stg/v1/ref/reference/data                  (ref jenis kewenangan, dokumen lingkungan, satuan)
```

Catat setiap respons (`page.on('response')` → status + body 200 char) saat mengemudikan wizard: pesan
gagal sering hanya muncul sebagai toast, sedangkan respons server menunjukkan endpoint mana yang tidak
jalan.

## Teknik klik yang terbukti

- Klik memakai CDP `Input.dispatchMouseEvent` (mouseMoved → mousePressed → mouseReleased) di tengah
  `getBoundingClientRect()`; **selalu `scrollIntoView` dulu** dan tolak koordinat negatif/ di luar
  viewport — kalau tidak, klik jatuh di tempat lain tanpa error.
- Navigasi menu `perizinan-stg` butuh **headful** (`viewport: null`, `--start-maximized`); headless tidak
  membuka flyout.
- Setelah tiap aksi besar, ambil `document.body.innerText` + screenshot `fullPage` ke scratch: pesan
  `Wajib diisi` / `Wajib minimal memiliki 1 data` hanya terlihat di teks, bukan di judul field.
