# Bersih-bersih data akun (staging) — Level-1 / Level-2

Dipakai saat user minta "bersih-bersih akun" sebelum testing ulang.

**Definisi level (berlaku sekarang, tanpa filter versi):**

- **Level-1** = proyek `status IN ('01','02','03')` + izinnya.
- **Level-2** = proyek `status IN ('04','05','06')` + izinnya.
- **Semua versi ikut** (`003` OSS_PP28, NULL, 001, 002). Filter `versi='003'` sudah **tidak** dipakai lagi — user memutuskan data pra-PP28 juga dibersihkan. (Dulu `versi='003'` hanya mencakup ~4% baris: 97 dari 2.171 proyek status 01–03, sisanya `versi IS NULL`.)
- **Jangan menyentuh `status '07'/'08'`.** `status` NULL diputuskan terpisah.

> **Arti `t_nib_proyek.status` = kode `step_proyek_v2`, bukan status akhir.** `01` data lokasi · `02` jenis kegiatan & bidang usaha · `03` data bangunan · `04` persyaratan dasar tata ruang · `05` data usaha · `06` validasi risiko · `07` **NIB terbit** · `08` **step perizinan lingkungan** · `09` pernyataan mandiri (mikro). Jadi `07`/`08` bukan "terbit/berjalan" sebagai satu kategori: `07` = NIB sudah terbit, `08` = lanjut ke izin lingkungan **setelah** NIB. Keduanya tetap dikecualikan dari Level-1/2 karena sudah melewati titik komitmen. Grup `m_table.grup='status'` (01 Pendaftaran … 07 Perubahan IUMK) adalah pengkodean OSS **pra-PP28** — abaikan, jangan dipakai sebagai label.
- **Sample data lama wajib dipertahankan** (lihat tabel di bawah) — user minta data pra-PP28 tetap ada untuk uji kompatibilitas.

## Sample data lama yang dilindungi (akun pandu2257)

14 proyek `versi IS NULL`, 2 per status, dipilih yang punya lokasi/produk:

| status | id_proyek |
|---|---|
| 00 | R-202112141357472224336 · R-202209071029439349539 |
| 01 | R-202206241654456284048 · R-202206302115498722097 |
| 02 | R-202403261616136439839 · R-202404251026094521721 |
| 03 | R-202509161317470877234 · R-202509170324243116807 |
| 04 | R-202310121405187982927 · R-202507181642160851967 |
| 05 | R-202311211711209389198 · R-202410021111208953650 |
| 06 | R-202509210848158351744 · R-202509270555591116090 |

Izin lama yang ikut dipertahankan: `I-202608081323389223418` (HPK, `id_lic 026000000117`) pada `R-202112141357472224336`.

Cara mengecualikan: satu `DELETE` per status dengan `id_proyek NOT IN ('<sampel1>','<sampel2>')`. Akun lain → pilih ulang sampelnya dengan aturan yang sama (2 per status, utamakan yang punya lokasi), lalu perbarui tabel ini.

### Sample data yang dilindungi (akun badan1436)

Akun `badan1436` (`id_akta AKTA15UKVB9IWM2E0FCK`, `id_permohonan P-202210280509571137368`, NIB 0111220000312). Akun ini juga punya 2 sampel per status `00`–`06`; yang jatuh di populasi Level-1:

**Resolusi akun dulu, jangan menebak:** tabel `t_nib_permohonan` **tidak ada**; pemetaan nama badan → permohonan lewat `select id_permohonan, nib, nama_perusahaan from oss_rba_perizinan.t_nib where id_akta = '<id_akta>'` (akun badan hukum sering bernama generik `BADAN HUKUM`, jadi cari dari `id_akta`, bukan nama). Setelah itu semua statement memakai `id_permohonan` itu.

| status | id_proyek |
|---|---|
| 01 | R-202510161327401197145 · R-202510310931022174968 |
| 02 | R-202505061011148339763 · R-202506260926141278915 |
| 03 | R-202509181416453175322 · R-202509181513083602130 |

Ambil kandidatnya dengan `row_number() OVER (PARTITION BY status ORDER BY (id_proyek_lokasi IS NULL), created)` dan `versi IS NULL`, filter `rn <= 2`. **Himpunan sampel ini harus dipakai di SEMUA langkah**, bukan hanya di `DELETE t_nib_proyek`: izin, KBLI, dan PKKPR milik proyek sampel jangan ikut terhapus, dan daftar “bukan target” pada cek lokasi bersama juga memakai himpunan yang sama.

## Urutan eksekusi

1. **Cek lokasi yang dipakai bersama — WAJIB, sebelum menghapus proyek mana pun.**

```sql
SELECT l.id_proyek_lokasi, count(*) AS proyek_lain
FROM oss_rba_perizinan.t_nib_proyek_lokasi l
JOIN oss_rba_perizinan.t_nib_proyek p2 ON p2.id_proyek_lokasi = l.id_proyek_lokasi
WHERE l.id_proyek IN (<proyek target>)
  AND p2.id_proyek NOT IN (<proyek target>)
GROUP BY 1;
```

   Tidak kosong = menghapus proyek target akan CASCADE menghapus lokasi yang **masih dipakai proyek lain**, dan proyek lain itu menjadi menggantung (`id_proyek_lokasi` menunjuk baris yang lenyap) tanpa error apa pun. Pernah terjadi: 63 lokasi dipakai bersama → 172 proyek menggantung, termasuk 76 berstatus `07`/`08` dan 15 izin.

   **Cara termurah mengamankannya: kosongkan PEMILIK dulu, jangan menunggu restore.** `UPDATE oss_rba_perizinan.t_nib_proyek_lokasi SET id_proyek = NULL, updated = now() WHERE id_proyek_lokasi IN (<lokasi bersama>)` — pemilik NULL membuat CASCADE tidak menyentuh baris itu (terukur: 6 lokasi, dipakai 8 proyek `04/07/08`, semuanya selamat). Sesudah delete, verifikasi dua angka: `count(*)` lokasi yang diamankan masih 6, dan `count(*)` proyek yang masih menunjuk ke sana masih 8. Restore dari arsip hanya untuk lokasi yang terlanjur hilang (`INSERT … SELECT` dan `INSERT` ke `…_log` sama-sama diblokir, jadi ini pekerjaan user di klien SQL-nya).

   **Daftar pengecualian harus sama dengan himpunan yang benar-benar dihapus.** Cek ini hanya menangkap lokasi yang dipakai proyek *di luar* `<proyek target>`; kalau `<proyek target>` masih memuat sampel yang dilindungi, lokasi milik proyek yang dihapus tapi dipakai sampel itu lolos dari cek — jadi pakai himpunan target final (sudah dikurangi sampel) di kedua sisi query, dan sertakan juga proyek berstatus `00`/NULL (bukan hanya `04–08`).

   **Ukur rujukan menggantung Sebelum delete, bukan hanya sesudah.** Jalankan query verifikasi "proyek/izin menunjuk lokasi yang tidak ada" sebelum eksekusi: angka awalnya bisa bukan nol (terukur 4 proyek menggantung sebelum Level-1 dijalankan, sisa 1 sesudahnya). Tanpa angka awal, sisa 1 itu akan terbaca sebagai kerusakan baru padahal warisan; laporkan sebagai `sebelum → sesudah` beserta id sisa dan ketersediaan arsipnya.
2. **Ukur kolateral dan profil anak dalam SATU query sebelum menyentuh apa pun.** Satu `with t as (<proyek target>)` lalu scalar subquery per tabel: `proyek`, `izin`, `kbli`, `lokasi_owned`, `lokasi_laut`, `produk`, `syarat`, `lingkungan`, `kemitraan`, `pernyataan`, `catatan`, `pkkpr`. Profil normal proyek kerangka (dibuat FE di step 01 lalu ditinggal) = **kbli + izin + proyek** saja, semua anak lain 0 (terukur pada Level-1 akun uji: 112 proyek, 29 kbli, 4 izin, sisanya 0). Angka per tabel ini sekaligus jadi prediksi `affected_rows` tiap statement; yang bukan nol tapi tak terduga = alasan menunda delete, bukan menjalankannya.
3. **Hitung target per status SETELAH sampel dikecualikan.** Sebuah status bisa seluruhnya berisi sampel `versi IS NULL` → target 0 (terukur: status `03` = 2 proyek, keduanya sampel). Ambil `status, count(*), string_agg(quote_literal(id_proyek), ',') … GROUP BY status` untuk himpunan target final, dan sebut di laporan bahwa status itu targetnya nol **karena dilindungi** — jangan dibaca sebagai "gagal hapus".
4. **Izin dihapus dulu, proyek kemudian.** Izin: kunci **`id_permohonan_izin`**, bukan `id_permohonan` (`WHERE id_permohonan IN (SELECT …)` menghapus **semua** izin akun — bug pada skrip awal user). Bagian Level-1 adalah izin milik proyek target; izin yatim (`id_proyek IS NULL OR NOT EXISTS …`) adalah populasi terpisah — bersihkan hanya bila user memintanya, kalau tidak laporkan angkanya.
5. **`t_nib_kbli` milik proyek target dihapus eksplisit sebelum proyeknya.** Tidak ada FK ke `t_nib_proyek` (lihat "Audit sisa data"), jadi setiap proyek yang dihapus tanpa langkah ini menambah yatim permanen. Pakai daftar `id_nib_kbli IN (…)`, **bukan** `WHERE id_proyek IN (…)` telanjang: kolom itu juga berisi `''` tingkat NIB, sehingga guard `id_proyek` berisiko menyapu KBLI milik NIB.
6. **Proyek target** (FK anak CASCADE: lokasi, lokasi_laut, produk, syarat, lingkungan, kemitraan, pernyataan_mandiri; izin CASCADE ke `t_permohonan_izin_syarat`).
7. **PKKPR** hanya bila lokasinya tidak dipakai siapa pun — resep `EXCEPT` di bawah.
8. **Verifikasi** (bagian akhir file ini) + laporkan sisa yang tidak bisa dibersihkan.

Level-2 skrip awal user tidak menghapus proyek `04–06` (736 proyek tertinggal tanpa izin) — versi benar selalu menghapus proyek setelah izinnya.

### Resep ringkas Level-1 (terbukti pada akun 1.142 proyek target)

Empat kalimat DML, masing-masing memakai `= ANY(ARRAY(SELECT …))` sehingga satu statement menutup satu tabel tanpa mengetik ribuan id (bentuk guard-nya: `references/bulk-dml-and-export.md`). Semua subquery membawa `p.id_permohonan = :id` **dan** `p.id_proyek NOT IN (<sampel>)`:

| # | target | hasil terukur |
|---|---|---:|
| 0 | `UPDATE t_nib_proyek_lokasi SET id_proyek = NULL` untuk lokasi bersama | 6 |
| 1 | `t_permohonan_izin` (join proyek target) | 1.396 |
| 2 | `t_nib_kbli` (join proyek target → `id_nib_kbli`) | 155 |
| 3 | `t_izin_pkkpr` (join proyek target → `id_komitmen_pkkpr`, hanya bila komitmen campuran = 0) | 792 |
| 4 | `t_nib_proyek` — tiga statement per status dengan `id_proyek NOT IN (<2 sampel status itu>)` | 1.136 (336 + 798 + 2) |

Total batch yang di-merge `dbx_execute_batch` harus sama dengan jumlah baris tabel ini; anggap selisih sebagai statement yang tidak mengenai apa pun.

**Efek samping yang wajib dilaporkan:** setiap lokasi yang ter-CASCADE menambah yatim di `t_nib_proyek_lokasi_posisi` (tanpa FK) — pada run ini 177 → **957** setelah 780 lokasi hilang, sementara `t_nib_kbli` yatim (411) dan `t_izin_pkkpr` yatim (178) berasal dari pembersihan sebelumnya dan **tidak** bertambah oleh run ini. Sebut angka sebelum/sesudah per tabel; jangan menyebut satu lonjakan sebagai akibat delete yang sedang dijalankan tanpa membandingkan angka awalnya.

## Restore lokasi dari arsip (setelah CASCADE yang tidak diinginkan)

Arsip `oss_rba_perizinan_log.hist_t_nib_proyek_lokasi` menyimpan satu baris per `L-…` (polygon, lat/long, kawasan, alamat, flag) → geometry dan flag bisa dibangun ulang, **tetapi `alamat_usaha` bisa tersimpan sebagai string kosong**, jadi arsip bukan jaminan nama lokasi bisa dipulihkan.

- **Jangan sertakan `id_history`.** Kolom itu hanya ada di tabel arsip, **tidak** di `t_nib_proyek_lokasi`; menyertakannya menggagalkan `INSERT` dengan `column "id_history" of relation "t_nib_proyek_lokasi" does not exist`. Ambil daftar kolom dari `information_schema.columns` **satu tabel saja** — daftar yang digabung antar tabel akan mencampur kolom arsip ke tabel tujuan.
- `id_proyek` diisi **NULL** saat restore: baris arsip menunjuk proyek yang sudah dihapus, jadi FK akan menolak. NULL juga normal untuk tabel ini.
- Ambil arsip terbaru per lokasi: `DISTINCT ON (id_proyek_lokasi) … ORDER BY id_proyek_lokasi, dt_deleted DESC NULLS LAST` (bisa ada 2–3 arsip per `L-…`).
- Restore menyasar **dua populasi berbeda**: lokasi yang dirujuk proyek (`t_nib_proyek.id_proyek_lokasi`) dan lokasi yang hanya dirujuk izin (`t_permohonan_izin.id_proyek_lokasi`). Jalankan dua statement terpisah; satu lolos berarti masih ada sisa menggantung pada populasi lainnya.
- **`INSERT … SELECT` diblokir DBX MCP** → serahkan file `.sql` ke user untuk dijalankan di DBeaver/Navicat (dia memang mengeksekusi sendiri), lalu verifikasi ulang dari sisi kita. Template siap pakai: `templates/restore-lokasi-dari-arsip.sql`.
- **Untuk satu lokasi, `INSERT … VALUES` adalah jalan yang lolos guard dan tidak perlu user.** Ambil dulu nilainya dari arsip (satu `SELECT` dengan `length(polygon)` + kolom yang dipakai), lalu tulis satu statement `INSERT INTO oss_rba_perizinan.t_nib_proyek_lokasi (id_proyek_lokasi, id_proyek, proyek_daerah_id, polygon, alamat_usaha, status_lokasi, jenis_lokasi, posisi_lokasi, id_permohonan, flag_kawasan, flag_rdtr, flag_daratan, kode_pos, created, updated) VALUES (…, NULL, …)`. `id_proyek` tetap NULL — pemilik asli di arsip biasanya sudah dihapus, dan FK akan menolaknya; NULL juga mencegah lokasi ter-CASCADE lagi di pembersihan berikutnya. `polygon` disalin apa adanya (teks WKT-ish, bukan geometry). Tutup dengan `proyek_menggantung = 0` + `izin_menggantung = 0` + `count(*)` lokasi naik tepat 1.

## Batasan teknis DBX MCP

| pernyataan | DBX MCP |
|---|---|
| `SELECT`, `EXPLAIN …` | lolos |
| `UPDATE … SET … WHERE` (satu tabel, PK + nilai lama) | lolos |
| `DELETE … WHERE kolom IN ('id','id')` eksplisit / `DELETE … WHERE status='01' AND id_proyek NOT IN (…)` | lolos |
| `INSERT … VALUES` | lolos |
| `INSERT … SELECT`, `UPDATE … SET … FROM …`, `DELETE … IN (SELECT …)`, `CREATE TEMP TABLE` | **`SQL_BLOCKED: High-risk SQL is disabled`** (termasuk `WHERE false`) |

Konsekuensi: pembersihan massal disusun dari daftar id eksplisit (`string_agg(quote_literal(id), ',')`), dan pemulihan/backup dari arsip dikerjakan user di klien SQL-nya.

- **Panen semua daftar id dalam satu baris.** Izin, KBLI, dan proyek bisa diambil sekaligus dengan scalar subquery `string_agg(quote_literal(col), ',')` dalam satu `SELECT`, lalu ditempel apa adanya ke `IN (…)`. Naikkan `cell_char_limit` (mis. 10000) dan ingat cap keras 4000 char per sel: 112 id ≈ 3,5 KB masih satu sel, himpunan ribuan id harus dipecah per ~150 id. Nilai sel sudah berisi kutip — jangan menambahkan kutip sendiri saat menempel.

- **`pg_constraint.confdeltype` kembali sebagai kode ASCII, bukan huruf.** `99` = `c` = **CASCADE**, `97` = `a` = NO ACTION, `114` = `r` = RESTRICT, `110` = `n` = SET NULL. Membacanya sebagai teks `'99'` membuat CASCADE terbaca seperti "tidak ada aksi" — persis kebalikannya saat menilai risiko hapus lokasi. Kalau ingin hurufnya, minta `confdeltype::text` dan bandingkan dengan kode ASCII.

- `DELETE … WHERE id_permohonan=… AND (status IN (…) OR status IS NULL)` (predikat tanpa daftar id eksplisit) **gagal** dengan `value too long for type character varying(23)` — bukan salah logika; pecah jadi `DELETE … id_x IN ('…','…')` per tabel.
- Filter `t_permohonan_izin`/`t_nib_proyek` memakai `id_proyek_lokasi IN (…)` atau `id_permohonan_izin LIKE 'prefix%'` **timeout 60 s** (kolom tidak ter-index). Selalu sertakan `id_permohonan = :id_permohonan`; hitungan pemakai lokasi per akun dan di luar akun harus dipecah dua query.

- Role `qa_fajar`: DML bebas di `oss_rba_perizinan`, **tidak bisa DELETE** `oss_rba_services.t_permohonan_izin_postbox` → sisa postbox dilaporkan, bukan dipaksakan.
- **Arsip `hist_*` tidak universal.** `t_nib_proyek`, `t_nib_proyek_lokasi`, dan `t_permohonan_izin` punya arsip di `oss_rba_perizinan_log`; **`t_nib_kbli` tidak punya** — `hist_t_nib_kbli` tidak ada di `information_schema.tables`, jadi setiap `DELETE` KBLI bersifat permanen (lihat "Hapus `t_nib_kbli` masal"). "Bersih" hanya berlaku di skema `oss_rba_perizinan`.
- Selalu dry-run `count(*)` dengan predikat identik, lalu bandingkan `affected_rows` dengan prediksi (mis. 7 izin + 97 proyek = 104).

## Menganggur vs aktif — ukur sebelum menghapus lokasi

`t_nib_proyek_lokasi.id_proyek IS NULL` **bukan** bukti lokasi menganggur: alur RDTR tidak mengisi kolom balik itu, sementara proyek memakai lokasi lewat `t_nib_proyek.id_proyek_lokasi`. Pakai satu CTE himpunan + `EXCEPT` (bukan `NOT EXISTS` per baris — timeout):

```sql
WITH d AS (
  SELECT id_proyek_lokasi FROM oss_rba_perizinan.t_nib_proyek_lokasi
  WHERE id_permohonan = :id_permohonan AND id_proyek IS NULL
    AND created >= DATE '2025-01-01'),
u AS (
  SELECT p.id_proyek_lokasi FROM oss_rba_perizinan.t_nib_proyek p
    JOIN d ON d.id_proyek_lokasi = p.id_proyek_lokasi
  UNION
  SELECT k.id_proyek_lokasi FROM oss_rba_perizinan.t_izin_pkkpr k
    JOIN d ON d.id_proyek_lokasi = k.id_proyek_lokasi
  UNION
  SELECT i.id_proyek_lokasi FROM oss_rba_perizinan.t_permohonan_izin i
    JOIN d ON d.id_proyek_lokasi = i.id_proyek_lokasi
   WHERE i.id_permohonan = :id_permohonan)
SELECT (SELECT count(*) FROM d) AS kandidat,
       (SELECT count(*) FROM u) AS terpakai,
       (SELECT count(*) FROM d EXCEPT SELECT id_proyek_lokasi FROM u) AS menganggur;
```

Terukur di akun uji (2025+): 1.062 kandidat → 897 terpakai → **165 menganggur**, **0** PKKPR menempel di yang menganggur. Hapus hanya himpunan `EXCEPT` (`DELETE … USING idle`) dan sebut angkanya dulu.

`t_nib_proyek_produk.created` bertipe **varchar** (`2020-12-16 15:41:26.826568+07`) → filter tanggal harus `(created)::timestamptz >= TIMESTAMPTZ '2025-01-01 00:00:00+07'`.

## Audit sisa data (orphan) setelah hapus manual

Jawab per tabel anak yang tidak punya FK; semua query di-scope `id_permohonan` (ter-index), jangan join global ke `t_nib_proyek` (12 jt baris, timeout 60 s).

**Anti-join orphan wajib membuang string kosong.** `t_nib_kbli.id_proyek` berisi `''` (bukan hanya NULL): anti-join mentah `NOT EXISTS (SELECT 1 FROM t_nib_proyek p WHERE p.id_proyek = k.id_proyek)` menghitung semua baris `''` sebagai yatim dan melaporkan angka palsu (terukur di akun pandu2257: **2.388** vs **2.099** yang benar; total 5.994 baris = 2.153 NULL + 289 `''` + 2.099 benar yatim). Pakai `id_proyek IS NOT NULL AND id_proyek <> '' AND NOT EXISTS (…)` dan pecah hitungan per kategori sebelum melapor. Setelah itu cek `min/max(created)` himpunan yatim untuk membuktikan apakah ia warisan pembersihan lama atau akibat operasi yang baru dijalankan (contoh: max `created` 2026-12-02 04:37 saat pembersihan berjalan 2026-12-03 → warisan, bukan efek delete hari itu).

**`t_nib_kbli` tidak punya foreign key ke `t_nib_proyek`** — hanya PK `id_nib_kbli` (cek `pg_constraint` per tabel, jangan asumsikan CASCADE seperti `t_nib_proyek_lokasi`). Karena itu setiap penghapusan proyek yang tidak menyertakan `DELETE t_nib_kbli` menambah yatim permanen, dan baris hanya hilang bila daftar `id_nib_kbli`-nya dihapus eksplisit.

**CASCADE hanya menyentuh lokasi yang DIMILIKI proyek target.** Lokasi bersama yang ber-`id_proyek` NULL (normal di staging) tidak ikut terhapus walau dipakai 17–32 proyek; yang berbahaya hanya baris `t_nib_proyek_lokasi` dengan `id_proyek` = proyek target. Sebelum delete, baca `id_proyek` pemilik tiap lokasi bersama, bukan hanya jumlah pemakainya.

| objek | cara deteksi | teramati (akun uji) |
|---|---|---|
| lokasi ber-`id_proyek` NULL | `t_nib_proyek_lokasi WHERE id_permohonan=… AND id_proyek IS NULL` | 1.062 (2025+); hanya **165 menganggur** |
| lokasi laut draft | `t_nib_proyek_lokasi_laut` predikat sama | 127 |
| posisi yatim | `t_nib_proyek_lokasi_posisi` anti-join ke lokasi | 400 → **2.274** setelah 2.234 proyek dihapus |
| produk yatim | `t_nib_proyek_produk` anti-join ke proyek | 2 |
| izin yatim | `id_proyek IS NULL OR NOT EXISTS (…)` | 3 |
| PKKPR pada lokasi ber-`id_proyek` NULL | join `t_izin_pkkpr` ke lokasi itu | 830 — semua di lokasi yang masih dipakai; **0** di yang menganggur |
| `step_journal` yatim | id dari `hist_t_permohonan_izin` anti-join permohonan | 2.526 dari 12.223 izin terhapus |
| postbox yatim | id yang sama → `oss_rba_services.t_permohonan_izin_postbox` | 3.022 (tidak bisa dihapus `qa_fajar`) |
| laporan perizinan yatim | `oss_rba_pengawasan_laporan.t_laporan_perizinan.id_permohonan_izin` | 20 |
| izin IMB/SLF yatim | `t_izin_imb_slf` where `id_proyek` terisi + tanpa baris di `t_nib_proyek` | 82 |
| PKKPR Pasal 181 yatim | `t_nib_proyek_lokasi_pasal_181` anti-join `id_proyek_lokasi` ke lokasi | 68 |
| akumulasi investasi yatim | `t_nib_proyek_akumulasi_investasi` anti-join `id_proyek` | 1 |

**Satu putaran audit tidak cukup untuk bilang "sudah bersih".** Tabel yang biasa dicek
(`kbli`, `izin`, `pkkpr`, `posisi`, `produk`, `syarat`) bisa semuanya 0 sementara **151 baris**
masih yatim di `t_izin_imb_slf`, `t_nib_proyek_lokasi_pasal_181`, dan
`t_nib_proyek_akumulasi_investasi` — ketiganya baru ketahuan saat user bertanya ulang. Sebelum
menyatakan akun bersih, jalankan **satu** query dengan scalar subquery untuk seluruh daftar tabel
di atas (semua bisa di-scope `id_permohonan`) dan laporkan angka per tabel, bukan satu total.

**Tabel tanpa kolom `id_permohonan` hanya bisa dihitung DB-wide, jangan dibebankan ke akun.**
`t_nib_proyek_kbli`, `t_nib_proyek_catatan`, dan `t_nib_proyek_merger` tidak punya kolom itu;
anti-join globalnya (terukur 139 / 1.000 / 1 baris) adalah angka seluruh staging. Sebut sebagai
"tidak bisa diatribusikan ke akun ini" atau jangan disebut sama sekali — mencampurnya dengan angka
akun membuat laporan bersih/ tidak bersih jadi salah.

Mekanisme yang harus disebut saat melapor:

- **`t_nib_proyek_lokasi_posisi` tidak punya FK** → setiap lokasi terhapus (termasuk CASCADE) meninggalkan `LP-…` yatim. Volume melonjak mengikuti jumlah proyek yang dihapus: 74 → 2.274 setelah satu pembersihan besar. Bukan kerusakan, tapi sebutkan angkanya dan tawarkan file pembersihnya.
- **`t_izin_pkkpr` tidak punya FK** ke proyek/lokasi; menempel di `id_proyek_lokasi`. Dampaknya ke gate `tgl_terbit_perpanjangan` (lihat `permohonan-izin-and-kkpr.md`). Hapus hanya dengan `NOT EXISTS` dua arah.
- **195 izin yang menunjuk lokasi ber-`id_proyek` NULL ternyata konsisten** — 195/195 sama dengan `id_proyek_lokasi` proyeknya. Jangan repoint; yang penting lokasinya jangan ikut terhapus.
- **`hist_*` adalah sumber daftar id yang sudah dihapus**, bukan sampah; jangan usulkan menghapusnya kecuali user minta audit trail ikut bersih.

## Populasi pembersihan: yang lolos guard belum tentu benar

Guard DBX hanya melihat **bentuk** statement, jadi predikat satu kolom (`created`, `jenis_*`, `flag_*`) selalu lolos — dan itulah jebakannya: filter waktu/kategori tidak memisahkan yatim dari data hidup.

| cara potong | lolos guard | kolateral terukur (akun uji, PKKPR) |
|---|---|---|
| per tahun `created` | ya | 2022 30 · 2023 43 · 2024 148 · 2025 **598** · 2026 199 = **1.018 baris valid** ikut terhapus (total 3.624, yatim 2.606) |
| per kode tak terdaftar (`jenis_kkpr='00'`) | ya | 852 baris, hanya **295** yang yatim — 557 masih menempel di lokasi hidup |
| anti-join `NOT EXISTS (…)` | **tidak** | tepat sasaran, nol kolateral |

Aturannya:

1. **Hitung dua angka per bucket sebelum menawarkan potong-per-kategori**: total baris dan baris yang benar-benar target. Tidak ada bulan/tahun yang 100% yatim di akun uji, jadi potong-per-tahun tidak pernah bisa dipakai untuk pembersihan yatim.
2. **"Kode tidak ada di master" bukan sinonim "baris yatim".** Kode yang tidak terdaftar (mis. `jenis_kkpr='00'`, `'06'`) biasanya juga dipakai baris yang sah; irisan dengan himpunan yatim harus eksplisit. Ambil id dari query yatim (`SELECT string_agg(quote_literal(id), ',') … NOT EXISTS …`), lalu `DELETE … WHERE id_permohonan=… AND id_komitmen_pkkpr IN ('…')` — 295 id ≈ 9 KB, aman untuk satu statement.
3. **Kalau hanya anti-join yang benar dan guard memblokir**, dua jalan sah: minta user mengaktifkan opsi high-risk SQL di DBX lalu jalankan satu statement, atau kirim daftar id eksplisit. Jangan menggantinya dengan filter tahun/kode dan menyebutnya "bersih" — dan jangan mengarang kolom bantu, `CREATE TEMP TABLE`, atau `DELETE … USING` sebagai jalan pintas: `CREATE TEMP TABLE … AS SELECT` juga diblokir, begitu pula `dbx_execute_and_show`. **Ukuran yang terbukti:** ~300 id ≈ 9 KB per statement masih nyaman (295 dan 279 id masing-masing satu statement, `use_transaction=true`), jadi pecah himpunan 2–3 ribu id menjadi potongan ~300–900 id. Kirim per potong (jangan menggabung dua populasi berbeda dalam satu daftar), lalu hitung ulang himpunan yatim (`NOT EXISTS`) setelah tiap potong: angka sisa per tahun adalah satu-satunya bukti progres — `affected_rows` per potong saja tidak membuktikan cakupan. Setelah potongan pertama, laporkan `sebelum → sesudah` total yatim dan tabel sisa per tahun, bukan hanya "N baris terhapus".
4. **Verifikasi dengan angka, bukan dengan `affected_rows` saja**: setelah delete, hitung ulang himpunan yatim (`NOT EXISTS`) dan sebutkan sisa + populasi lain yang tidak ikut (mis. baris `id_proyek_lokasi IS NULL`).

## Hapus PKKPR yatim masal (per `id_komitmen_pkkpr`)

`t_izin_pkkpr` satu baris per (komitmen, lokasi), jadi daftar id komitmen yang berasal dari query yatim bisa tetap memuat baris yang lokasinya **masih hidup** bila komitmen itu punya dua baris. Urutannya:

1. **Cek komitmen campuran (wajib, sekali per akun):**

```sql
WITH x AS (
  SELECT k.id_komitmen_pkkpr,
         count(*) FILTER (WHERE l.id_proyek_lokasi IS NOT NULL) AS hidup,
         count(*) FILTER (WHERE l.id_proyek_lokasi IS NULL)     AS yatim
  FROM oss_rba_perizinan.t_izin_pkkpr k
  LEFT JOIN oss_rba_perizinan.t_nib_proyek_lokasi l ON l.id_proyek_lokasi = k.id_proyek_lokasi
  WHERE k.id_permohonan = :id_permohonan
  GROUP BY 1)
SELECT count(*) AS komitmen_total,
       count(*) FILTER (WHERE hidup > 0 AND yatim > 0) AS komitmen_campuran
FROM x;
```

`komitmen_campuran = 0` → aman menghapus per id komitmen. Bila tidak nol, hapus per pasangan (komitmen, lokasi) atau batasi ke `id_proyek_lokasi` spesifik.
2. **Ukur populasi sebelum menghapus:** `count(*)` baris vs `count(DISTINCT id_komitmen_pkkpr)` pada himpunan yatim, plus berapa yang `id_proyek_lokasi IS NULL`. Baris > komitmen unik berarti ada baris kembar (kadang identik sampai mikrodetik) — sebutkan, karena satu `DELETE … IN (komitmen)` menghapus semuanya.
3. **Potong ~260–330 id per statement** (≈7,5–9,5 KB SQL), `use_transaction=true`, guard `id_permohonan=…`. Tiga statement untuk 788 baris berjalan ~0,2 s masing-masing; prediksi total per potong dan cocokkan dengan `N row(s) affected.`
4. **Verifikasi dua angka setiap selesai:** (a) himpunan yatim per tahun kembali 0/berkurang sesuai potongan, (b) `count(*)` PKKPR yang lokasinya **masih ada** — harus identik dengan angka sebelum penghapusan. Angka (b) yang membuktikan tidak ada data hidup yang ikut terhapus.
5. **Prefix id bukan penanda jenis.** `id_komitmen_pkkpr` berawalan `RDTR-`, `ILP-`, atau `KO-`, tetapi jenis sebenarnya ada di `jenis_kkpr` (`01` KKKPR RDTR, `02` PKKPR Pasal 181, `03` PKKPR Penilaian, `04` KKPR UMK, `05` Pasir Laut; `00` dan `06` tidak terdaftar di master). Pada satu akun, hampir semua baris berawalan `RDTR-` sementara hanya sebagian kecil `jenis_kkpr='01'` — jangan menyimpulkan "semua RDTR" dari prefix maupun sebaliknya; tampilkan tabulasi keduanya.
6. **Arsip tidak bisa dipakai audit waktu.** `oss_rba_perizinan_log.t_izin_pkkpr` ada, tetapi kolomnya hanya `id_history`, `created`, `updated` — tidak ada `dt_deleted`. Baris yang salah terhapus tidak bisa direkonstruksi berdasarkan waktu, jadi langkah 1 dan 4 adalah satu-satunya pengaman.

## Nama pada daftar baris yatim (lokasi & proyek)

Himpunan yatim punya **tiga bentuk** — petakan semuanya, jangan satu angka:

| bentuk | cara kenali | `nama_lokasi` |
|---|---|---|
| tidak pernah punya lokasi | `id_proyek_lokasi IS NULL` (proyek juga NULL) | `(tanpa lokasi)` |
| lokasinya sudah dihapus | `id_proyek_lokasi` terisi, tanpa baris di `t_nib_proyek_lokasi`; sering `jenis_kkpr='02'` | `(nama kosong di arsip)` bila arsip tidak menyimpan nama |
| kerangka kosong (proses KKPR gagal) | `id_proyek`, `id_proyek_lokasi`, `jenis_kkpr`, zona, luas **semua NULL**; `status='00'`, `status_kkpr='0'`, `updated` NULL | `(tanpa lokasi)` |

**Kenali kerangka kosong dari jejak waktunya, bukan dari kolomnya saja.** `created` baris itu
sama detik dengan satu baris `t_permohonan_izin` (`PKKPR Darat`, `jenis_perizinan` K02) yang
`status_respon`-nya tertahan `00` dan `tgl_terbit` NULL: artinya user menekan "Proses KKPR"
lalu prosesnya berhenti sebelum record dilengkapi. Tidak ada zona/luas/alamat yang bisa
diselamatkan dari baris seperti itu — laporkan sebagai proses gagal, bukan sebagai PKKPR yang
pernah diverifikasi.

Kalau user minta kolom tambahan `nama_lokasi` pada daftar yatim, resolusinya berurutan: tabel hidup → `oss_rba_perizinan_log.hist_t_nib_proyek_lokasi` (`DISTINCT ON (id_proyek_lokasi) … ORDER BY dt_deleted DESC NULLS LAST`) → lalu **penanda eksplisit** per bucket. Jangan biarkan sel kosong tanpa keterangan, dan jangan mengarang nama dari `t_nib_proyek.nama_proyek` — nama proyek bukan nama lokasi. Sebut hitungan per penanda (mis. 33 baris = 27 `(tanpa lokasi)` + 6 `(nama kosong di arsip)`) supaya pembaca tahu kenapa kolomnya tidak berisi nama.

### `nama_proyek` pada daftar KBLI yatim

Untuk daftar yatim yang barisnya milik **proyek** (`t_nib_kbli`), nama yang dicari justru nama
proyek — dan proyeknya sudah hilang, jadi sumbernya arsip, bukan `t_nib_proyek`:

```sql
SELECT k.id_proyek,
       coalesce(nullif(string_agg(DISTINCT coalesce(h.nama_proyek,''), ' | '), ''), '') AS nama_proyek,
       count(h.id_history) AS baris_arsip
FROM oss_rba_perizinan.t_nib_kbli k
LEFT JOIN oss_rba_perizinan_log.hist_t_nib_proyek h ON h.id_proyek = k.id_proyek
WHERE k.id_permohonan = :id_permohonan
  AND k.id_proyek IS NOT NULL AND k.id_proyek <> ''
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek p WHERE p.id_proyek = k.id_proyek)
GROUP BY 1 ORDER BY 1;
```

- `hist_t_nib_proyek` **punya** `nama_proyek`, tetapi nilainya sering string kosong
  (terukur: 1.130 baris bernama vs **969** kosong, 0 tanpa arsip, dari 2.043 proyek hilang).
  Cetak `(nama kosong di arsip)` untuk yang kosong dan sebut hitungannya; jangan biarkan sel
  kosong dan jangan pinjam nama dari `t_nib_kbli.uraian_usaha`.
- Halaman mapping-nya sendiri bisa >1000 baris: tarik per `OFFSET 0/1000/2000` sebagai
  `id_proyek → nama`, rakit di `execute_code`, baru gabungkan ke CSV KBLI-nya. Lebih murah
  daripada memanggil resolusi nama per baris.
- Kolom tambahan masuk **setelah** kolom kunci (`id_nib_kbli; id_proyek; nama_proyek; kbli; …`),
  dan jumlah baris akhir harus tetap sama dengan himpunan yatim sebelum kolom ditambah.

### `nama_usaha` pada daftar KBLI

Kalau yang diminta "nama usaha" (bukan nama proyek) pada daftar baris `t_nib_kbli`, sumber per barisnya
adalah master, bukan kolom akun: `LEFT JOIN oss_rba_master.m_kbli m ON m.kode = k.kbli` → `m.judul`.
Join harus **equality termasuk sufiks** (`56101` vs `56101v2025` adalah dua baris master berbeda);
sebagian kode tidak punya judul (`05101`, `53101`, `53102`) → cetak `(tidak ada di master)` dan sebut
hitungannya. Jangan isi kolom itu dari `uraian_usaha` (sering kosong; terukur 509 terisi dari 2.442)
dan jangan dari `hist_t_nib_proyek.nama_proyek` (itu nama proyek). Kalau ambigu antara nama perusahaan
pemilik akun (kolomnya konstan di semua baris) dan judul master, jangan blokir pekerjaan dengan
pertanyaan: pakai judul master sebagai default yang informatif, sebut asumsinya satu baris, dan
tawarkan ganti sumbernya.

## Hapus `t_nib_kbli` masal (yatim & tanpa proyek)

Dua populasi berbeda — jangan digabung angkanya, dan jangan pakai anti-join mentah (baris `''` ikut terhitung yatim):

| populasi | predikat | arti |
|---|---|---|
| KBLI yatim | `id_proyek IS NOT NULL AND id_proyek <> ''` + tanpa baris di `t_nib_proyek` | KBLI milik proyek yang sudah dihapus (tanpa FK → tertinggal) |
| KBLI tanpa proyek | `id_proyek IS NULL` atau `id_proyek = ''` | baris **tingkat NIB**: tampil di daftar KBLI akun, bukan milik proyek mana pun |

1. **Tidak ada arsip, jadi ekspor dulu.** `oss_rba_perizinan_log.hist_t_nib_kbli` tidak ada (beda dengan proyek/lokasi/izin). Tulis himpunan target ke CSV (`id_nib_kbli; kategori; kbli; uraian_usaha; versi; created`) **sebelum** delete, dan sebut file itu di laporan sebagai satu-satunya sumber restore — kolom itu cukup untuk `INSERT` ulang (`id_nib_kbli`, `id_permohonan`, `kbli`).
2. **Chunk memakai id dari CSV yang sudah direview user**, bukan query baru: himpunan yang dieksekusi harus identik dengan yang disetujui (staging berubah selama sesi). Persetujuan user sering datang sebagai "Ok hapus saja" tanpa objek — jangan bertanya ulang: sebut satu baris populasi yang dimaksud beserta angkanya (mis. "2.442 baris: 289 `''` + 2.153 NULL"), lalu langsung jalankan potongan dari CSV yang barusan direview dan tutup dengan verifikasi.
3. **Ukuran potongan ~500–620 id per statement.** Terukur: 2.442 baris selesai dalam 4 statement (620/620/620/582), masing-masing 0,26–0,36 s, `use_transaction=true`, guard `id_permohonan=… AND id_nib_kbli IN (…)`. Cocokkan `affected_rows` tiap potong dengan panjang potongannya.
4. **Verifikasi penutup satu query:** `count(*)` total turun tepat sebesar jumlah yang dihapus, lalu `tanpa_proyek = 0` dan `yatim = 0` — pada akun yang bersih semua baris KBLI menempel ke proyek yang masih ada.
5. **Sebut konsekuensinya sebelum menghapus bucket tanpa proyek:** baris `''`/NULL adalah KBLI tingkat NIB, jadi menghapusnya membuat KBLI itu hilang dari daftar KBLI akun walau tiap proyek menyimpan barisnya sendiri.

## Verifikasi setelah eksekusi

```sql
-- sisa target per status: HARUS sama dengan jumlah sampel yang dilindungi (mis. 01=2, 02=2, 03=2), bukan 0
-- status di luar level (04–08, 00, NULL) tidak boleh berubah sama sekali
-- sisa target per status (harus 0 untuk status yang dibersihkan)
SELECT coalesce(status,'(NULL)') AS status, coalesce(versi,'(NULL)') AS versi, count(*)
FROM oss_rba_perizinan.t_nib_proyek WHERE id_permohonan = :id_permohonan GROUP BY 1,2 ORDER BY 1,2;

-- rujukan menggantung: proyek dan izin (keduanya harus 0)
SELECT count(*) FROM oss_rba_perizinan.t_nib_proyek p
WHERE p.id_permohonan = :id_permohonan AND p.id_proyek_lokasi IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = p.id_proyek_lokasi);

SELECT count(*) FROM oss_rba_perizinan.t_permohonan_izin i
WHERE i.id_permohonan = :id_permohonan AND i.id_proyek_lokasi IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = i.id_proyek_lokasi);

-- izin yatim, produk yatim, posisi yatim
```

Arsip harus bertambah sebesar yang dihapus (`hist_t_nib_proyek`, `hist_t_permohonan_izin`, `hist_t_nib_proyek_lokasi`) — angka arsip adalah bukti tidak ada baris yang hilang tanpa jejak. **`t_nib_kbli` tidak punya arsip**: untuk tabel itu buktinya adalah CSV pra-hapus yang Anda tulis sendiri. Sisa yang harus disebut: postbox, `step_journal`, `izin_col_logs`, LKPM (`l_lkpm.*`, `t_laporan_perizinan`).

**Selisih yang tidak bisa dijelaskan bukan milik Anda — verifikasi lewat himpunan target, bukan total akun.** Staging dipakai bersama. Setelah transaksi yang `affected_rows`-nya cocok dengan prediksi per tabel (mis. 29 izin + 29 KBLI + 29 proyek = 87), total akun bisa tetap bergeser tidak sesuai hitungan: proyek turun 23 bukan 29, sampel yang dilindungi tiba-tiba tidak ada, status lain bertambah. Jangan mengklaim penyebabnya delete Anda, dan jangan pula membacanya sebagai kegagalan parsial: buktikan efek sendiri dengan **query ulang id target secara langsung** (`count(*) … WHERE id_proyek IN (<id target>)` harus 0, `id_nib_kbli IN (…)` harus 0) lalu laporkan selisih total sebagai aktivitas sesi/proses lain, lengkap dengan angkanya, sebagai peringatan sebelum user menguji lagi. Kaidahnya: himpunan id eksplisit + `affected_rows` = bukti; total level akun hanya konteks.

**Premis user soal umur/populasi data diverifikasi dengan cross-tab, bukan disetujui.** Pertanyaan seperti "data lama semua ya? tidak ada yang dari tahun ini" dijawab dengan `GROUP BY extract(year from created), <bentuk bucket>` sebelum menyimpulkan. Pada bucket tanpa proyek akun uji: baris `id_proyek IS NULL` berhenti di 2024 (1.757 baris) sedangkan baris `''` baru muncul 2025 (204) dan 2026 (85) — jadi "semuanya data lama" salah, dan yang benar adalah 85 baris 2026 semuanya dari bucket `''`.

Untuk memvalidasi `DELETE` tanpa mengeksekusi: `EXPLAIN DELETE …` (tanpa `ANALYZE`) cukup — sintaks dan rencana keluar, baris tidak tersentuh.
