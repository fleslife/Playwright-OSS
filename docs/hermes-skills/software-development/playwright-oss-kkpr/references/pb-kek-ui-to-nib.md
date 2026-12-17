# PB (Perizinan Berusaha) di OSS staging — dari wizard sampai NIB terbit

Diverifikasi 10–11 Des 2026, akun pandu2257, proyek `R-202612102258428425460` (KBLI 10723v2025, lokasi `Automation_Darat_KEK`, investasi 2.000.000.000).

## Urutan wizard `/data-kegiatan-usaha?id_proyek=...`
1. Data Usaha — jangka waktu, nilai investasi per komponen, TK, sumber pembiayaan (minimal satu), ekspor, produk/jasa (minimal 1).
2. Validasi Risiko — hasil server: tingkat risiko, skala usaha, jenis perizinan. **Wajib pilih combobox Parameter** (kewenangan) sebelum bisa lanjut.
3. Perizinan Lingkungan — untuk risiko Menengah Tinggi muncul **Pernyataan Kesanggupan Pemenuhan RKL-RPL Rinci + 1 checkbox** (bukan pilihan SPPL/upload seperti RDTR) → `POST /stg/v1/izin/nonpesorangan/submitLingkungan`.
4. Pernyataan Mandiri — 2 checkbox, tombol **Selanjutnya** (bukan "Proses").
5. Pemenuhan Persyaratan — semua syarat/kewajiban dicentang → Proses → "Ya, Lanjut".

Urutan nyata bisa 5 sebelum 4: kalau langkah 4 belum memajukan apa pun, cek apakah langkah 5 masih punya syarat belum disetujui.

## Kunci langkah 4 (paling sering macet)
- Klik **Selanjutnya** → `popup_PDF` muncul **lambat (30–60 detik)**, isinya tombol `Kembali` dan **`Terbitkan`**.
- Klik **Terbitkan** → `POST /stg/v1/izin/nonpesorangan/submitPernyataanMandiri` (200 "Berhasil input data pernyataan mandiri anda") lalu `POST /stg/v1/izin/main/generateNIB` (200 `{"keterangan":"NIB Anda telah terbit","nib":"..."}`).
- Klik "Kembali" di popup = tidak terjadi apa-apa; jangan pilih tombol pertama asal-asalan — pilih yang berlabel **Terbitkan**.

## Target PASSED = NIB terbit (bukan Sertifikat Standar)
- Setelah `generateNIB`, tab Perizinan Berusaha menampilkan NIB = Terbit; Sertifikat Standar boleh tetap "Belum melengkapi persyaratan" / "Menunggu Verifikasi Persyaratan Dasar" untuk risiko Menengah Tinggi tanpa upload dokumen — itu bukan kegagalan target.
- `generateNIB` bisa memakai NIB entitas yang sudah ada (di kasus ini NIB 254010211968 milik PANDU SIWI PALEMBANG terbit 2020, `t_nib.updated` berubah) — jangan mengharapkan NIB baru.

## Verifikasi DB (skema yang benar)
`oss_db.t_nib` / `oss_db.t_nib_proyek` = legacy, sering kosong. Yang dipakai RBA:

```sql
select nib, id_permohonan, tanggal_terbit_oss, status_nib, jenis_nib, updated
from oss_rba_perizinan.t_nib where id_permohonan='P-...';

select p.id_proyek, p.kbli, p.status, p.jumlah_investasi, p.luas_tanah,
       p.jumlah_tki_l, p.jumlah_tki_p, n.nib
from oss_rba_perizinan.t_nib_proyek p
left join oss_rba_perizinan.t_nib n on n.id_permohonan = p.id_permohonan
where p.id_proyek='R-...';

select jenis_dokumen_lingkungan, kewenangan, id_lic, id_permohonan_izin
from oss_rba_perizinan.t_nib_proyek_lingkungan where id_proyek='R-...';
```

Kolom yang sering dicari: `t_nib_proyek.jumlah_investasi` (bukan di `t_nib_proyek_akumulasi_investasi`, yang bisa kosong), `t_nib_kbli.flag_kek`, `t_nib_proyek_produk.jenis_produksi/kapasitas/satuan`.

## Jebakan
- `flag_kek` di `t_nib_kbli` bisa `N` walau nama lokasi mengandung "KEK" — flag kawasan berasal dari data kawasan, bukan nama lokasi.
- Menjalankan ulang langkah data usaha/produk bisa menambah baris produk duplikat (`flag_cabut='00'`).
- Menambah KBLI lama (2020) tidak otomatis mengisi `t_nib_proyek_kbli`; data investasi tetap di `t_nib_proyek`.

## Otomasi Playwright (`tests/Staging/PB_KEK.spec.js`)
Spec mengambil proyek dari env `PB_ID_PROYEK` dan hanya jalan kalau PD/KKPR sudah terbit (`status_respon` 58). Bila PKKPR masih `00`, tombol **Lanjut** ada tapi **disabled** — deteksi `isDisabled()` dan lempar error jelas, jangan tunggu timeout.

Jebakan UI yang sudah dipetakan:
- **Sesi beranda terpisah.** Setelah klik menu Kegiatan Usaha, tunggu `localStorage.getItem('isLoggedIn')` sebelum `goto detail-kegiatan`; kalau tidak, halaman dipantulkan ke `ui-login`.
- **Jangka waktu (MM/YYYY)** bukan input bebas: klik membuka month picker; `fill()` dihapus saat blur dan bulan berjalan ditolak. Pilih lewat header tahun → pilih tahun → bulan aktif tersimpan (pakai tahun depan, mis. 12/2027).
- **Hasil Penjualan Tahunan** wajib > 0 ("Tidak boleh 0"). Labelnya tidak bisa dilacak XPath `contains(text())`; cari input lewat DOM: naik dari input sampai ancestor berisi label, pilih ancestor terpendek.
- **Sumber Pembiayaan** memunculkan 4× "Wajib diisi" sampai salah satu checkbox dicentang; `check()` gagal di Vuetify, klik wrapper `.v-selection-control` lalu fallback `el.click()`.
- **Produk/Jasa**: baris dengan kapasitas 0 memblokir Selanjutnya; hapus semua baris dulu, tambah satu baris, verifikasi kapasitas di dialog sebelum Simpan.
- **Dialog "Peringatan"** (kewajiban tenaga kerja disabilitas) muncul setelah produk disimpan dan punya tombol **Lanjut** sendiri — harus diklik, bukan tombol Selanjutnya di form.
- **Opsi Parameter** tertulis "Kabupaten/ Kota" (ada spasi) — jangan cari string "Kabupaten/Kota".
- Setelah tiap langkah, OSS kembali ke tab Perizinan Berusaha dengan tombol **Lanjut**; spec harus state-aware (deteksi langkah dari teks halaman, klik Lanjut bila di luar wizard).
- Langkah 4: `Selanjutnya` → popup PDF (30–60 dtk) → tombol **Terbitkan**.
