# SKPBKI — field data penunjang (SUBOSS-9094 FE / SUBOSS-9095 BE)

Diuji 11 Des 2026 pada form Tambah Kegiatan Usaha → KBLI 15201 → **Tambah Bidang Usaha**.

## Kapan blok muncul
Blok **"Penggunaan Bahan Baku dan Alur Produksi"** hanya tampil setelah:
1. Pertanyaan skala "Menengah atau Besar?" dijawab **Ya**, lalu
2. Pertanyaan "Apakah perusahaan mengolah langsung bahan baku dari alam..." dijawab **Ya**.

Jawab **Tidak** pada pertanyaan bahan baku → seluruh blok hilang (tempatnya bukan static).

## Struktur UI
- **Pilih Cara Penyampaian Alur Produksi**: `Teks Terstruktur` | `Unggah Diagram Alir (Flowchart)`
- Mode teks: `textarea[placeholder="Contoh: Benang Poliester"]` (Bahan Baku), `textarea[placeholder="Jelaskan alur proses produksi"]` (Proses Pengolahan), input `Produk Akhir`.
- Mode unggah: `input[type=file][accept=".pdf,application/pdf"]`, label "PDF (Max. 5 MB)".
- **Lokasi Asal Bahan Baku**: 4 combobox berurutan (Provinsi → Kabupaten/Kota → Kecamatan → Kelurahan/Desa). Ambil 4 combobox terakhir (unik per baris) karena combobox KBLI/ruang lingkup ada di atasnya.
- **Jarak ke Lokasi Proyek**: input angka + satuan Km.

## Pemetaan DB (`oss_rba_perizinan.t_nib_proyek`)
| Kolom | Isi |
|---|---|
| `flag_pengelolaan_bahan_baku_langsung` | Y/N |
| `uraian_bahan_baku` | Bahan Baku |
| `daerah_pengelolaan_bahan_baku_langsung` | kode wilayah level kelurahan (mis. 1101012001) |
| `jarak_lokasi_pengelolaan_bahan_baku_langsung` + `satuan_...` | jarak + satuan (02 = km) |
| `flag_cara_penyampaian_alur_produksi` | 01 = teks, lainnya = unggah |
| `uraian_proses_pengolahan`, `uraian_produk_akhir` | mode teks |
| `id_upload_diagram_alur_produksi` | mode unggah |
| `id_upload_proses_perpindahan_bahan_baku` | **tidak ada input di FE** (gap) |

## Temuan saat QA
- Field **"Proses perpindahan bahan baku dan perjanjian kerja sama"** (textarea) **belum dirender** di kedua mode → kolom `id_upload_proses_perpindahan_bahan_baku` selalu NULL.
- **Keputusan PO (11 Des 2026): bentuk yang benar adalah TEXTAREA**, bukan upload PDF; FE sedang mengerjakan. Status uji baris ini = **On Testing**, bukan Blocked/FAILED.
- Karena textarea, kolom BE `id_upload_proses_perpindahan_bahan_baku` (varchar, menyimpan id upload) tidak cocok — perlu kolom teks baru (mis. `uraian_proses_perpindahan_bahan_baku`). Cek ini saat retest.

### Checklist retest setelah field textarea dideploy
1. Field muncul di mode **Teks Terstruktur** (dan pastikan apakah juga tampil di mode Unggah — tanya PO bila tidak jelas).
2. Wajib diisi: `Selanjutnya` disabled saat kosong, tidak ada error inline (konsisten dengan field lain).
3. Isi teks → submit → cek DB kolom teks barunya **tidak NULL** (jangan cek `id_upload_...`).
4. Toggle mode: pastikan isian textarea ikut dibersihkan/tidak terkirim bersama mode non-aktif (perilaku yang sudah disetujui PO untuk field mode teks lainnya).
  **Cek desain sebelum menyebutnya defect FE:** Figma `Penyesuaian-Form-PD-Case-SKPBKI` juga tidak memuat field ini — varian `5201:40948` (Teks Terstruktur) berisi Bahan Baku + Proses Pengolahan + Produk Akhir + 4 dropdown + Jarak, dan varian `5121:41697` (Unggah Diagram Alir) berisi dropzone PDF + elemen yang sama. Karena FE setia pada desain, statusnya **Blocked / need clarification ke BA**, bukan FAILED implementasi.
- Label di UI mengikuti desain, bukan tiket: desain & UI sama-sama memakai **"Bahan Baku"** (tiket menulis "Bahan baku yang digunakan") dan label section **"Penggunaan Bahan Baku dan Alur Produksi"**.
- Pindah mode teks ↔ unggah **mengosongkan isian** mode sebelumnya — **by design, bukan defect**. Diuji: isi Bahan Baku/Proses Pengolahan di mode teks → pindah ke unggah → upload + submit (proyek `R-202612111325288368443`) → DB `flag_cara_penyampaian_alur_produksi=02`, `id_upload_diagram_alur_produksi` terisi, sedangkan `uraian_bahan_baku`/`uraian_proses_pengolahan`/`uraian_produk_akhir` **NULL**. Hanya mode aktif yang terkirim, jadi perilaku ini justru mencegah data sampah — jangan sebut data loss sebelum cek DB.
- Tombol `Selanjutnya` disabled sampai field wajib lain ikut terisi (checkbox verifikasi industri + pertanyaan penguasaan lahan); tidak ada pesan error inline — hanya tombol mati.
- Copy lama "Nilai investasi > 10M atau nilai pendapatan tahunan > 50 M" sudah diganti menjadi blok **"Informasi Skala Usaha"** → assert lama di `Darat_SKPBKI.spec.js` (baris ~131) gagal, perlu disesuaikan.
- Alur submit penuh masih jalan setelah field baru ditambahkan: dokumen `Persetujuan KKPR Penilaian` (Belum melengkapi persyaratan) + `Pengecualian Berlokasi di Kawasan Industri` (Menunggu Verifikasi K/L) terbentuk.
