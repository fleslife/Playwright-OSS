# Integritas penghapusan & KBLI (staging `oss_rba_test`, skema `oss_rba_perizinan`)

## 1. Peta foreign key yang menentukan urutan delete

| tabel | FK ke `t_nib_proyek` | perilaku saat proyek dihapus |
|---|---|---|
| `t_nib_proyek_lokasi` | `id_proyek` → `t_nib_proyek` | **ON DELETE CASCADE** (confdeltype `c`) |
| `t_nib_kbli` | **tidak ada FK** — constraint hanya `t_nib_kbli_pk` | baris **tertinggal** → yatim |
| `t_permohonan_izin` | tidak cascade pada jalur yang dipakai | hapus manual lebih dulu |

Konsekuensi:

- Urutan aman: **izin → KBLI → proyek**, tiap langkah memakai **daftar id eksplisit** (guard MCP menolak `DELETE … IN (SELECT …)`).
- `t_nib_kbli` tidak terpangkas otomatis; akumulasi yatim nyata: akun pandu punya **2.099 baris yatim** (100% proyeknya ada di `hist_t_nib_proyek`), plus 2.153 `id_proyek` NULL dan 289 string `''`.
- Sebelum `DELETE` proyek, cek pemakai lokasi: `SELECT l.id_proyek_lokasi, l.id_proyek AS pemilik, count(p2.id_proyek) FROM …`. Kalau `l.id_proyek` **NULL**, CASCADE tidak menyentuh lokasi (aman walau dipakai ratusan proyek lain). Kalau `l.id_proyek` terisi dan lokasi dipakai proyek lain → CASCADE meninggalkan proyek yatim.

## 2. `t_permohonan_izin`: tidak ada kolom `status`

- Kolom yang benar: **`status_ds`** (varchar). `SELECT … status` gagal dengan `column "status" does not exist`.
- Baris yang sudah dihapus pindah ke **`oss_rba_perizinan_log.hist_t_permohonan_izin`** dengan `dt_deleted`.
- Pola diagnosis "izin hilang": `updated` ≈ `dt_deleted` (selisih < 1 detik) = nilai sempat di-update lalu baris dihapus, bukan gagal update. Proyek induk bisa tetap hidup → penghapusan tidak selalu bawaan CASCADE.

## 3. Batas performa query

- Subquery per baris ke `t_permohonan_izin.id_proyek_lokasi` **timeout 60 s** (kolom tidak terindeks). Ambil agregat per tabel terpisah, pakai daftar `IN (...)` eksplisit.
- `alamat_usaha ILIKE '%kata%'` di `t_nib_proyek_lokasi` masih ~2,4 s (aman).
- `id_permohonan_izin LIKE 'I-20261203%'` (prefix LIKE) juga timeout — selalu pakai match `=`.
- `string_agg` satu sel **dipotong keras di 4000 char** apa pun nilai `cell_char_limit` (tanpa error, hanya `[chars 0..4000]`). Bagi dump menjadi beberapa kolom `string_agg(...) FILTER (WHERE rn BETWEEN a AND b)` berisi ~50–60 baris per sel, atau ~138 id (29 char) per sel; rakit lokal, dedupe, urutkan, lalu verifikasi `md5` terhadap DB.
- Saat diminta "kenapa jadi yatim", buktikan sebabnya dengan data, bukan narasi: `pg_constraint` untuk tabel itu (hanya PK = tidak ada FK), lalu `LEFT JOIN oss_rba_perizinan_log.hist_t_nib_proyek` pada `id_proyek` untuk memisahkan `proyeknya_dihapus` vs `tak_ada_jejak`, dan `GROUP BY to_char(h.dt_deleted,'YYYY-MM-DD')` untuk menunjukkan penumpukan mengikuti batch pembersihan. Bandingkan juga `to_char(k.created,'YYYY-MM')` supaya terlihat baris yatim berasal dari proyek yang dulu dibuat, bukan dari operasi terakhir.

## 4. KBLI di akun (tabel `t_legal_maksud_tujuan`)

- Insert manual QA: `id_maksud_tujuan = left(id_akta,14) || '-' || kode || 'v2025'` → panjang **25** char (14 + 1 + 10). Isi juga `maksud_kbli` (huruf kategori tanpa `v2025`, mis. `C`, `K`), `tujuan_kbli` (2 digit, mis. `21`), `kbli_judul`, `created`/`updated = now()`, `kbli_2020 = kode`, `kbli` NULL, `flag_migrasi` default `N`.
- Baris hasil **bulk load/migrasi** memakai `id_maksud_tujuan = 'KBLI' + 16 hash` dan `created` identik sampai mikrodetik (contoh: 1.559 baris tanggal 2026-12-01 17:23:34.447902), dengan `kbli_judul`/`maksud_kbli`/`tujuan_kbli` NULL.
- Tabel ini **tidak punya kolom pembuat/audit** (`created_by` tidak ada) → asal-usul baris hanya bisa disimpulkan dari pola id + timestamp.
- Sebelum insert, cek duplikat: `kbli_2020 ILIKE '<kode>%' OR id_maksud_tujuan ILIKE '%<kode>%'` untuk `id_akta` tersebut.
- Pemetaan versi ada di `oss_rba_master.kbli_migration_bridge` (`table_name='oss_rba_master.m_kbli'`, `old_key` tanpa sufiks → `new_key` ber-`v2025`); satu kode 2020 bisa memetakan ke beberapa kode 2025 (mis. `55110` → 5 kode).

## 5. `m_kbli_resiko`

- **Tidak punya kolom `versi`**; versi melekat pada nilai `kbli` (`15201` vs `15201v2025`).
- Risiko bukan satu nilai per KBLI: satu baris per **`kd_skala_usaha`** (`01` Mikro, `02` Kecil, `03` Menengah, `04` Besar dari `m_table.grup='kd_skala_usaha'`). Nilai `kd_resiko`: `R`/`MR`/`MT`/`T`.

## 6. Satu transaksi: kosongkan lokasi → rename → set `flag_kawasan='N'`

Permintaan berbentuk "hapus proyek di lokasi-lokasi ini, rename jadi `…_1.._n`, lalu flag_kawasan N" dikerjakan sebagai satu `dbx_execute_batch` dengan urutan tetap:

1. **Inventaris dulu, satu query.** `SELECT p.id_proyek, p.nama_proyek, p.status, p.created, (SELECT count(*) … t_permohonan_izin) AS izin, (SELECT count(*) … t_nib_kbli) AS kbli FROM t_nib_proyek WHERE id_proyek_lokasi = ANY(ARRAY['L-…',…])`. Status `01` dan tanpa izin itu normal untuk proyek yang baru dibuat dari wizard.
2. **Jangan mengandalkan nama proyek** untuk mengenali target: proyek baru hasil wizard sering `nama_proyek` NULL. Target ditentukan oleh `id_proyek_lokasi`.
3. **Cek kepemilikan lokasi** (`SELECT id_proyek FROM t_nib_proyek_lokasi WHERE id_proyek_lokasi IN (…)`): NULL = CASCADE tidak menyentuh lokasi (aman), terisi = lokasi bisa ikut terhapus.
4. **Urutan statement:** `DELETE t_nib_kbli WHERE id_proyek IN (…)` → `DELETE t_nib_proyek WHERE id_proyek IN (…)` → satu `UPDATE t_nib_proyek_lokasi` per lokasi (`SET alamat_usaha='…', flag_kawasan='N', updated=now() WHERE id_proyek_lokasi='L-…'`). Izin hanya perlu statement sendiri bila `izin > 0`.
5. **Prediksi total batch** (kbli + proyek + jumlah lokasi) dan bandingkan dengan `N row(s) affected.` — kecocokan angka adalah bukti kelengkapan karena batch menggabungkan hitungan.
6. **Verifikasi pasca-batch dalam dua query:** per lokasi (`alamat_usaha`, `flag_kawasan`, `updated`, `count(*)` proyek) dan sisa (`count(*)` proyek + `count(*)` kbli untuk id yang dihapus = 0).

`jenis_kawasan` **tidak** ikut dinull-kan kecuali diminta — hasil yang sah adalah `flag_kawasan='N'` dengan `jenis_kawasan='03'`; sebutkan sisa nilai itu di laporan supaya tidak terbaca sebagai perubahan setengah jadi.

## 7. KBLI 2020 yang masih menempel di proyek PP28 (`versi='003'`)

Proyek `versi='003'` (OSS_PP28) **tidak menjamin** KBLI-nya berkode 2025: pada satu akun, 339 dari 1.433 proyek PP28 memakai kode tanpa sufiks `v2025` (80 kode unik), dan 240 di antaranya sudah berstatus `07` (NIB terbit) — jadi ini bukan draf yang belum divalidasi.

Ukur populasinya, jangan menebak:

```sql
select count(*) baris, count(distinct p.id_proyek) proyek, count(distinct k.kbli) kode
from oss_rba_perizinan.t_nib_proyek p
join oss_rba_perizinan.t_nib_kbli k on k.id_proyek = p.id_proyek
where p.id_permohonan = :id AND p.versi = '003' AND k.kbli not like '%v2025';
```

Menu ekspor yang berguna untuk review (satu baris per proyek): `id_proyek, nama_proyek, status, id_nib_kbli, kbli, judul_2020, judul_2025, kode_2025, kd_resiko, id_ruang_lingkup, created`, dengan padanan diambil `left join oss_rba_master.m_kbli m25 on m25.kode = k.kbli || 'v2025'` dan `kd_resiko` lewat `string_agg(distinct r.kd_resiko)` dari `m_kbli_resiko` pada `id_ruang_lingkup` baris itu.

Aturan yang wajib dipegang:

- **Jangan pernah "perbaiki" versi dengan menempel `v2025` pada kode.** Kode yang sama bisa berubah substansi: `38211` = *Treatment dan Pembuangan Limbah dan Sampah Tidak Berbahaya*, sedangkan `38211v2025` = *Pengolahan Sampah Tidak Berbahaya untuk Menghasilkan Energi* — dua kegiatan berbeda, bukan penamaan ulang.
- **Kelas risiko bisa ikut bergeser.** `56101` (Restoran) → `56101v2025` mengubah `kd_resiko` menjadi `MR,MT` (dua tingkat), jadi migrasi kode bisa memindahkan skala/risiko proyek yang sudah terbit.
- **`id_ruang_lingkup` terikat versi.** Ruang lingkup 23633 seluruhnya milik `kbli='38211'` di `m_kbli_resiko`; angka itu tidak bisa dipakai memvalidasi baris terhadap master 2025. Validasi selalu lewat join `m_kbli` pada kode persis.
- **Kode tanpa padanan adalah temuan, bukan tugas menebak.** Saat `m25.kode` NULL (pada akun uji: 95 baris, mis. `02111`, `03112`, `61100`, `68130`, `62011`), cek `oss_rba_master.kbli_migration_bridge` (`table_name='oss_rba_master.m_kbli'`, `old_key` → `new_key`, satu kode 2020 bisa pecah jadi beberapa 2025); kalau tetap kosong, laporkan sebagai belum terpetakan dan jangan mengarang kode pengganti.
- **Bedakan dua populasi saat melapor.** KBLI yatim (`id_proyek` menunjuk proyek yang sudah dihapus) dan KBLI berkode 2020 di proyek hidup adalah dua masalah berbeda; jangan gabungkan angkanya dalam satu tabel tanpa label.

## 8. Audit yatim lengkap per akun ("masih ada data yatim?")

Empat tabel inti (`t_nib_kbli`, `t_permohonan_izin`, `t_izin_pkkpr`, `_lokasi_posisi`) tidak cukup — dua pembersihan terpisah menemukan 151 baris lagi di tabel yang tidak pernah ikut diaudit. Pakai checklist tetap ini, semuanya di-scope `id_permohonan` (kolom terindeks) dan dijalankan sebagai satu `SELECT` berisi `count(*) FILTER (…)` per objek:

| tabel | kolom kunci untuk hapus | anti-join yang menentukan "yatim" |
|---|---|---|
| `t_nib_kbli` | `id_nib_kbli` | `id_proyek` terisi tapi `t_nib_proyek`-nya hilang (buang `''`/NULL — itu populasi lain) |
| `t_permohonan_izin` | `id_permohonan_izin` | `id_proyek` NULL/hilang; terpisah: `id_proyek_lokasi` → lokasi hilang |
| `t_izin_pkkpr` | `id_komitmen_pkkpr` | `id_proyek_lokasi` → lokasi hilang |
| `t_nib_proyek_lokasi_posisi` | `id_proyek_lokasi` | `id_proyek_lokasi` NULL/lokasi hilang — **melonjak tiap lokasi ter-CASCADE** |
| `t_nib_proyek` | `id_proyek` | `id_proyek_lokasi` → lokasi hilang (proyek menggantung) |
| `t_nib_proyek_lokasi` | `id_proyek_lokasi` | `id_proyek` → proyek hilang |
| `t_izin_imb_slf` | `id_komitmen_imb_slf` | `id_proyek` → proyek hilang |
| `t_nib_proyek_lokasi_pasal_181` | `id_proyek_pasal_181` | `id_proyek_lokasi` → lokasi hilang |
| `t_nib_proyek_akumulasi_investasi` | `id_proyek_akumulasi_investasi` | `id_proyek` → proyek hilang |
| `t_nib_proyek_produk`, `_syarat`, `_kbli_satu_lini`, `_satu_lini`, `_lingkungan`, `_kemitraan`, `_pernyataan_mandiri`, `t_nib_pertung`, `t_nib_permohonan_hpk`, `t_izin_lokasi`, `t_izin_lingkungan`, `t_nib_proyek_lokasi_laut`/`_bangunan`/`_pernyataan_mandiri` | id tabelnya | `id_proyek`/`id_proyek_lokasi` → induk hilang |

- **`t_izin_imb_slf` dan `t_nib_proyek_lokasi_pasal_181` paling mudah terlewat** dan biasanya yang terbesar setelah KBLI (82 dan 68 baris pada satu akun uji).
- **Tabel tanpa kolom `id_permohonan` tidak bisa dibebankan ke akun.** `t_nib_proyek_kbli`, `t_nib_proyek_catatan`, `t_nib_proyek_merger` tidak punya kolom itu; anti-join globalnya (ratusan–ribuan baris) milik seluruh DB. Laporkan sebagai temuan level-DB, jangan masukkan ke tabel akun — cek dulu `information_schema.columns WHERE column_name='id_permohonan' AND table_name IN (…)`.
- Hapus per tabel, satu statement per tabel (`WHERE <kunci> = ANY (ARRAY(SELECT … LEFT JOIN … WHERE induk.kunci IS NULL))`); batch gabungan beberapa tabel ditolak guard seluruhnya.

## 9. Reparasi proyek menggantung (lokasi sudah tidak ada)

`t_nib_proyek.id_proyek_lokasi` yang tidak lagi punya baris lokasi tidak bisa dibetulkan dengan UPDATE — lokasinya harus dihidupkan dari arsip.

1. **Ukur dulu dan catat angkanya sebelum pembersihan apa pun.** Kerusakan ini sering warisan: satu akun punya 4 proyek menggantung sebelum Level-1 dijalankan dan 1 sesudahnya (3 sisanya ikut terhapus sebagai anggota target).
2. Ambil baris arsip: `select * from oss_rba_perizinan_log.hist_t_nib_proyek_lokasi where id_proyek_lokasi='L-…' order by dt_deleted desc nulls last limit 1`. Baca `dt_deleted`-nya: kalau jauh sebelum hari ini, itu temuan warisan, bukan efek pembersihan sesi ini.
3. Cek pemilik aslinya: `select count(*) from t_nib_proyek where id_proyek='<arsip.id_proyek>'`. Kalau **0**, insert dengan `id_proyek = NULL` — FK ke proyek yang sudah mati akan ditolak, dan lokasi tanpa pemilik tidak bisa ter-CASCADE lagi di pembersihan berikutnya.
4. Tulis `INSERT … VALUES (…)` eksplisit (bukan `INSERT … SELECT`, diblokir guard) dengan kolom yang terisi di arsip: `id_proyek_lokasi, id_proyek, proyek_daerah_id, polygon, alamat_usaha, status_lokasi, jenis_lokasi, posisi_lokasi, id_permohonan, flag_kawasan, flag_rdtr, flag_daratan, kode_pos, created, updated`; salin `created`/`updated` apa adanya supaya jejak asli tidak hilang.
5. Verifikasi: proyek menggantung = 0, izin menggantung = 0, `count(*)` lokasi naik tepat 1.

## 10. "Apakah masih ada yang berelasi dengan lokasi `L-…`?"

Ini pertanyaan inventaris pemakai, bukan izin menghapus lokasi (pola `Automation_Darat_%` dilarang dihapus). Jawab dengan satu `SELECT` berisi `count(*) FILTER` / subquery skalar per objek, lalu sebut yang nol:

| objek | kunci | catatan |
|---|---|---|
| `t_nib_proyek.id_proyek_lokasi` | `id_proyek_lokasi` | proyek yang masih hidup di lokasi itu |
| `t_permohonan_izin.id_proyek_lokasi` | `id_proyek_lokasi` | **tidak terindeks** → batasi `created >= <t_nib_proyek_lokasi.created>`; izin pemakai tidak mungkin lebih tua dari lokasinya, jadi jendela ini menutup seluruh kemungkinan wajar (terukur: 1 izin) |
| `t_izin_pkkpr.id_proyek_lokasi` | `id_proyek_lokasi` | satu baris per (komitmen, lokasi); bisa menggantung kalau `id_proyek`-nya sudah dihapus |
| `t_nib_proyek_lokasi_pernyataan_mandiri` | `id_proyek_lokasi` | satu baris per pernyataan `01`–`07`, **tidak** ikut terhapus bersama proyek |
| `t_nib_proyek_lokasi_posisi`, `_bangunan`, `_hutan`, `_laut`, `_pasal_181`, `t_izin_reference` | `id_proyek_lokasi` | biasanya 0 pada lokasi fixture, tapi harus dibuktikan bukan diasumsikan |

- **Pemilik lokasi dan pemakai lokasi adalah dua hal berbeda.** `t_nib_proyek_lokasi.id_proyek IS NULL` hanya berarti lokasi itu tak bisa ter-CASCADE; proyek-proyek yang memakainya terbaca dari `t_permohonan_izin.id_proyek_lokasi` (jalur RDTR menyimpan `id_proyek` NULL di lokasi), jadi menjawab "tidak ada yang pakai" dari `t_nib_proyek_lokasi` saja itu salah.
- **Setelah proyek dihapus, dua sisa yatim baru muncul dan tidak dilaporkan oleh `affected_rows`:** `t_izin_pkkpr.id_proyek` (baris PKKPR tetap ada, lokasinya hidup) dan `t_nib_proyek_lokasi_pernyataan_mandiri.id_proyek`. Sebutkan keduanya di laporan akhir pembersihan, atau bersihkan pada statement berikutnya — jangan mengklaim pembersihan tuntas tanpa angka keduanya.
