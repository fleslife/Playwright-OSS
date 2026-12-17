# Skenario uji Tanpa KKPR Pasal 43 (34 baris)

Kolom `Ref UAT` = korespondensi dengan dokumen UAT yang dibuat tim (nomor TC di dokumen itu bisa
berbeda; samakan dengan dokumen yang sedang dipakai). `Status` diisi PASSED / FAILED / Blocked / OnTesting.

## BE — `checkEligibleTanpaKkprPasal43`

| No | Skenario | Precondition / data | Langkah | Expected | Prio |
|---|---|---|---|---|---|
| TC-01 | Satu KKPR eligible | Lokasi L (Darat) punya 1 KKPR Terbit dgn KBLI+RL ber-flag `Y`; NKU baru = akun sama | POST endpoint `{id_permohonan, id_proyek_lokasi:L, kbli}` | `is_eligible=true`, `total_eligible=1`, `auto_assign=true`, `data_kkpr[0]` memuat id_proyek, id_permohonan_izin, id_komitmen_pkkpr, nomor_kkpr, tgl_terbit_kkpr, status_respon_kkpr, alamat_usaha | P1 |
| TC-02 | Lebih dari satu KKPR eligible | Lokasi L punya ≥2 NKU sumber KKPR Terbit dgn KBLI+RL sama | Panggil endpoint sama | `total_eligible≥2`, `auto_assign=false`, `data_kkpr` berisi semua kandidat, `id_permohonan_izin` unik | P1 |
| TC-03 | Tidak eligible — mapping `N` | KBLI/RL dgn `flag_tanpa_kkpr='N'` (mis. 38211v2025/31210) | Panggil endpoint | `is_eligible=false`, `data_kkpr` kosong, HTTP 200 | P1 |
| TC-04 | Tidak eligible — mapping `NULL` | KBLI/RL dgn flag `NULL` (mayoritas master) | Panggil endpoint | Harus `false`; kalau `true` → temuan data mapping | P1 |
| TC-05 | Tidak eligible — lokasi berbeda | NKU sumber KBLI+RL sama tapi di L2 | Panggil utk lokasi L | `is_eligible=false`; KKPR lokasi lain tidak muncul | P1 |
| TC-06 | Tidak eligible — ruang lingkup beda | KBLI sama, RL beda (75002v2025: 28061 vs 28062) | Panggil dgn RL berbeda | `is_eligible=false`; pencocokan RL exact, bukan prefix/uraian mirip | P1 |
| TC-07 | KKPR sumber belum Terbit | KKPR cocok tapi `status_respon` 50/99/00 | Panggil endpoint | Baris tidak masuk kandidat | P1 |
| TC-08 | NKU sumber belum PB Terbit / belum Declare Commercial | KKPR Terbit tapi PB belum terbit atau belum declare | Panggil endpoint | Tidak masuk kandidat sesuai AC; kalau tetap eligible → konfirmasi implementasi ke BE | P1 |
| TC-09 | Sumber = proyek sendiri | id_permohonan proyek yang sedang diajukan | Panggil endpoint | Proyek sendiri bukan kandidat | P2 |
| TC-10 | Format KBLI 2020 vs 2025 | `75002` vs `75002v2025` | Panggil 2x | Hasil konsisten (dinormalisasi) atau 400 jelas; bukan 200 hasil acak | P2 |
| TC-11 | Param tidak lengkap / id palsu | kbli kosong; lokasi tidak ada; id_permohonan bukan pemilik lokasi | Panggil per kasus | 400 + pesan spesifik; bukan 500, bukan 200 `is_eligible=true` | P2 |
| TC-12 | Matra non-Darat | Lokasi laut / kawasan | Coba alur sama | Endpoint tidak relevan/tidak dipanggil; manual → tidak eligible | P2 |
| TC-13 | Read-only & idempoten | Sama dgn TC-01 | Panggil 2x, bandingkan DB | Response identik, tidak ada baris/kolom berubah | P2 |
| TC-14 | Isolasi antar akun | Lokasi/KKPR milik akun lain | Panggil dgn data campuran | Data akun lain tidak muncul / ditolak | P2 |

## BE — submit `prosesProyek`

| No | Skenario | Precondition / data | Langkah | Expected | Prio |
|---|---|---|---|---|---|
| TC-15 | Submit dgn KKPR existing | TC-01 siap submit | POST `{status:'02', is_draft:'N', id_permohonan_izin_utama:<izin sumber>}` | Baris izin baru dgn `id_permohonan_izin_utama` terisi; `status_proyek='04'`; izin sumber tidak berubah (status_respon/tgl_terbit/updated identik) | P1 |
| TC-16 | Submit tanpa field Pasal 43 | KBLI tidak eligible | POST tanpa field | Flow normal, `status_proyek='03'`, tidak ada relasi | P1 |
| TC-17 | `id_permohonan_izin_utama` invalid | id bukan KKPR Terbit di lokasi itu / id palsu / milik akun lain | POST dgn id invalid | Ditolak server-side (400); tidak ada baris/relasi terbentuk | P1 |
| TC-18 | Simpan draft | `is_draft='Y'` | POST draft + field | Sesuai aturan BE: penyalinan & loncat status hanya saat `N`; draft tidak membuat relasi | P2 |
| TC-19 | Izin Lama Sebelum UU CK | Pengajuan izin lama (`status_proyek='02'`) | Ulangi TC-15 | Perilaku sama; info KKPR bisa diunduh | P2 |
| TC-20 | Audit trail relasi | Setelah TC-15 | Query DB | Relasi NKU baru → izin KKPR sumber → id_proyek sumber tertelusur; perubahan tercatat di `izin_col_logs` / `t_permohonan_izin_log_respon` | P2 |
| TC-21 | Satu KKPR sumber dipakai 2 NKU | Dua NKU submit pakai izin sumber sama | Submit dua proyek | Keduanya ber-`id_permohonan_izin_utama` sama; izin sumber tetap 1 baris & tidak berubah | P2 |

## FE

| No | Skenario | Precondition / data | Langkah | Expected | Prio |
|---|---|---|---|---|---|
| TC-22 | Step 1 menyimpan ID Lokasi | Akun PU, matra Darat | Form 2B Step 1 pilih lokasi → Selanjutnya | `id_proyek_lokasi` tersimpan & dipakai di Step 2 (cek payload + `t_nib_proyek.id_proyek_lokasi`) | P1 |
| TC-23 | Trigger validasi | KBLI+RL terisi di Step 2 | Klik "+ Tambah Kegiatan Usaha" | Request cek terkirim dgn id_permohonan, id_proyek_lokasi, kbli benar (Network tab) | P1 |
| TC-24 | Notifikasi satu eligible + auto assign | TC-01 | Isi Step 2 | Notifikasi Pasal 43 + Nomor NKU sumber; tanpa pilihan manual | P1 |
| TC-25 | Daftar >1 eligible, wajib pilih | TC-02 | Isi Step 2 | Daftar kandidat tampil; tombol lanjut disabled sampai memilih; yang tersimpan = yang dipilih (bukan item pertama) | P1 |
| TC-26 | Field KKPR disembunyikan | Eligible vs non-eligible | Bandingkan section KKPR | Eligible: penguasaan lahan, data bangunan, dokumen KKPR hilang, submit langsung bisa. Non-eligible: semua tampil | P1 |
| TC-27 | Hasil submit menampilkan info KKPR | TC-15 selesai | Buka detail kegiatan usaha | Nomor KKPR + id_permohonan_izin, Nomor NKU sumber, status Terbit, read-only | P1 |
| TC-28 | Unduh dokumen KKPR | TC-27 | Klik Unduh | PDF valid (`%PDF`), isi = dokumen KKPR sumber (nomor & lokasi sama) | P1 |
| TC-29 | Stale state saat data diubah | Sudah eligible lalu ganti lokasi/KBLI/RL | Tambah kegiatan usaha lagi | Status eligible di-reset & divalidasi ulang; form KKPR muncul kembali bila jadi non-eligible | P2 |
| TC-30 | Dua kegiatan usaha, satu eligible | 2 KBLI: satu flag `Y`, satu tidak | Tambah keduanya | Validasi per-baris KBLI, bukan per-form | P2 |

## Regresi

| No | Skenario | Precondition | Langkah | Expected | Prio |
|---|---|---|---|---|---|
| TC-31 | Form 2C normal | Proyek `04` hasil Pasal 43 | Lanjut ke Form 2C | Form 2C tampil & selesai seperti mekanisme existing | P1 |
| TC-32 | Perizinan Lingkungan tetap wajib | TC-15 | Lanjut ke tahap lingkungan | Tahap lingkungan tetap muncul & wajib, tidak ter-skip | P1 |
| TC-33 | PB & PB-UMKU terbit normal | TC-31/32 | Lanjut sampai PB / PB-UMKU | NIB + SS/Izin & PB-UMKU terbit sesuai mekanisme existing | P1 |
| TC-34 | Alur KKPR lama utuh | KBLI tanpa mapping `Y` | Jalankan alur KKPR/PD Darat biasa | Seluruh step KKPR berjalan tanpa regresi | P1 |
