---
name: oss-add-kbli-manual
description: Use when adding a KBLI (v2025) to an OSS account via DB.
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [oss, staging, postgres, dbx, qa, kbli]
    related_skills: [oss-database-access]
---

# Tambah KBLI manual ke akun OSS (staging)

## When to Use

Pakai skill ini kalau harus menambahkan KBLI ke sebuah akun OSS (level akta) langsung lewat database — mis. untuk menyiapkan data uji ketika alur FE tidak mengizinkan atau gagal, atau ketika user minta "tambahkan KBLI X ke akun Y". Berlaku untuk staging `oss_rba_test` saja.

Prosedur uji QA untuk menambahkan KBLI ke sebuah akun (level akta) langsung di database, karena alur FE tidak menyediakan/menggagalkan penambahan. Semua query dijalankan lewat DBX MCP ke database **`oss_rba_test`** (lihat skill `oss-database-access` untuk aturan koneksi; jangan pakai `oss_rba_stg`, `oss_rba_pre_release`, `oss_rba_restore*`, `oss_rba_sample`).

## Aturan kolom (penting, jangan tertukar)

| kolom | isi | catatan |
|---|---|---|
| `kbli` | **harus NULL** | dipakai OSS versi lama |
| `kbli_2020` | kode KBLI ber-versi, mis. `06202v2025` | kolom yang dibaca OSS versi sekarang |
| `id_maksud_tujuan` | `<id_akta>-<kbli>`, mis. `506376-06202v2025` — **maks 25 karakter** (`varchar(25)`). Bila user minta format seragam per akun, pakai `<username>-<kbli_2020>` (`pandu2257-68111v2025` / `pandu2257-68111`, maks 20 char) — tapi rename massal hanya boleh **sesudah** duplikat `kbli_2020` dibersihkan | format bebas, **wajib unik**. **Rule bila `id_akta` terlalu panjang:** pakai 14 karakter pertama akta → `left(id_akta,14) || '-' || '<kbli>v2025'` = tepat 25 char, mis. `AKTA52GDVUUI0A-46902v2025` / `AKTA15UKVB9IWM-07295v2025`. Kolom `id_akta` tetap diisi akta utuh |
| `maksud_kbli` | kategori tanpa sufiks versi (`Bv2025` → `B`), opsional | isi bila tahu nilai benar |
| `tujuan_kbli` | 2 digit awal kode (`06202v2025` → `06`), opsional | isi bila tahu nilai benar |
| `kbli_judul` | judul KBLI dari `oss_rba_master.m_kbli.judul` | isi bila tahu; boleh `Add manual by QA with AI` |
| `created` / `updated` | `now()` | jangan hardcode tanggal |
| `flag_migrasi` | biarkan default `N` | jangan set `Y` (itu penanda baris migrasi 2020) |

Hanya KBLI **ber-sufiks `v2025`** yang dipakai OSS versi sekarang; data 2020 hanya historis. **Pengecualian: instruksi user yang eksplisit.** Kalau user menulis kode tanpa sufiks dan menegaskan "ini v2020, jangan ditambah akhiran", insert apa adanya (`kbli_2020 = '52215'`, `id_maksud_tujuan = '<14 akta>-52215'`) — jangan "membetulkan" kode mereka menjadi `v2025`. Sebelum insert, cek master untuk kembarannya (`SELECT kode, judul, kategori FROM m_kbli WHERE kode ILIKE '<kode>%'`): bila `v2025`-nya ada, sebutkan di laporan — judulnya bisa identik (mis. `52215` dan `52215v2025` sama-sama *Aktivitas Perparkiran di Luar Badan Jalan*), jadi di dropdown FE keduanya tampil dengan teks sama dan hanya dibedakan penanda **KBLI 2025**. User sering lalu minta baris `v2025`-nya juga; kedua baris boleh berdampingan karena `id_maksud_tujuan`-nya berbeda (20 vs 25 karakter), dan tidak perlu menghapus baris 2020-nya.

## Langkah

### 1. Cari `id_akta` dari username

```sql
SELECT a.id_permohonan, a.id_akta, b.username
FROM oss_rba_perizinan.t_nib a
LEFT JOIN oss_rba_auth.m_profile b ON a.id_profile = b.id_profile
WHERE b.username IN ('<username>');
```

### 2. Audit dulu: klasifikasikan setiap kode yang diminta

Satu query untuk seluruh daftar, bukan satu query per kode. **Dedupe dulu** — daftar yang ditempel user hampir selalu berisi kode berulang:

```sql
WITH req(kode) AS (VALUES ('46100'),('46201'),('47301'))   -- kode unik
SELECT r.kode,
       max(CASE WHEN t.kbli_2020 ILIKE r.kode||'v2025' THEN 'v2025'
                WHEN t.kbli_2020  = r.kode            THEN '2020' END) AS terdaftar,
       string_agg(DISTINCT t.kbli_2020, ',') AS varian
FROM req r
LEFT JOIN oss_rba_perizinan.t_legal_maksud_tujuan t
       ON t.id_akta = '<id_akta>' AND t.kbli_2020 ILIKE r.kode||'%'
GROUP BY r.kode ORDER BY r.kode;
```

Laporkan hasilnya dalam **tiga keranjang terpisah**, karena tindakannya berbeda:

1. **sudah `v2025`** — jangan disentuh; sebut variannya (`kbli_2020` bisa punya baris 2020 *dan* `v2025`).
2. **ada di master, belum di akta** — siap di-insert.
3. **hanya baris 2020, tanpa `v2025`** — kode bergeser versi; cari padanannya di `kbli_migration_bridge` (langkah 3) dan tampilkan pemetaannya, jangan menempel `v2025` ke kode 2020.

Sekalian cek ketersediaan master (`SELECT kode, kategori, judul FROM oss_rba_master.m_kbli WHERE kode IN ('<kode>v2025', …)`): kode yang tidak ada di master tidak bisa didaftarkan sama sekali — laporkan sebagai "tidak eksis, tanpa padanan", jangan menebak penggantinya. Kalau user memberi tabel pemetaan 2020 → 2025, yang diperiksa adalah **kode 2025-nya**.

Kalau sudah ada versi 2020 (mis. `06202`) → **tetap tambahkan** baris versi `v2025`, jangan update baris lama.

### 3. Resolusi + validasi kode KBLI 2025 (sebelum insert)

Jangan menebak dengan menempel `v2025` pada kode 2020. Sebagian kode bergeser, sebagian hanya ada di versi 2025, dan kategorinya bisa berubah:

```sql
-- a. kode 2020 vs 2025 (bila kode 2025 berbeda, baris 'v2025' tidak akan muncul)
SELECT kode, kategori, judul, versi_kbli FROM oss_rba_master.m_kbli
WHERE kode IN ('<kbli>', '<kbli>v2025');

-- b. pemetaan resmi 2020 → 2025
SELECT old_key, new_key, jenis_mapping, mapping_status
FROM oss_rba_master.kbli_migration_bridge
WHERE table_name='oss_rba_master.m_kbli' AND old_key = '<kbli>';
```

Kalau kode yang diminta **tidak ada sama sekali** di `m_kbli` (tidak ada baris 2020 maupun `v2025`) dan juga tidak muncul di `kbli_migration_bridge`, jangan menebak penggantinya. Laporkan "kode tidak eksis" lalu tampilkan saudara kodenya agar user bisa memilih: `SELECT kode, judul, versi_kbli FROM oss_rba_master.m_kbli WHERE kode LIKE '<2–3 digit prefix>%' ORDER BY kode` (mis. `86%` untuk aktivitas rumah sakit, `433%` untuk penyelesaian konstruksi). Sebutkan mana yang punya pasangan `v2025` dan mana yang hanya 2020.

Contoh yang sudah terbukti: `15202 → 15202v2025`, `33119 → 33119v2025` (kode sama), tetapi `46637 → 46737v2025` (kode bergeser; `46631v2025`/`46632v2025` justru sudah dipakai “Perdagangan Besar Sepeda Motor”), dan `38309v2025` tidak punya padanan 2020 sama sekali.

`kategori` di master mengandung sufiks versi (mis. `Bv2025`); untuk kolom `maksud_kbli` pakai huruf kategorinya saja (`B`), dan **ambil dari baris 2025** — kategori bisa berpindah versi (`86104`/`86105`: `Q` pada 2020 → `R` pada 2025).

### 4. Insert satu baris per KBLI 5 digit

```sql
INSERT INTO oss_rba_perizinan.t_legal_maksud_tujuan
  (id_maksud_tujuan, id_akta, maksud_kbli, tujuan_kbli, kbli_judul,
   maksud_uraian, tujuan_uraian, created, updated, kbli_2020)
VALUES
  ('<14 char id_akta>-<kbli>v2025', '<id_akta>', '<huruf kategori v2025>', '<2 digit kode>',
   '<judul v2025>', 'Add manual by QA with AI', 'Add manual by QA with AI',
   now(), now(), '<kbli>v2025');
```

Isi dari baris `v2025` di `m_kbli`: `maksud_kbli` = huruf kategorinya saja (`Gv2025` → `G`), `tujuan_kbli` = dua digit awal kode, `kbli_judul` = `judul` apa adanya. Baris buatan aplikasi membawa ketiganya; baris bulk/seed membiarkannya NULL — isi nilai nyata supaya baris barumu tidak terbaca sebagai sisa migrasi yang belum lengkap. `maksud_uraian`/`tujuan_uraian` tetap memakai wording QA.

Jalankan lewat `dbx_execute_batch` dengan `use_transaction: true` (guard DBX menolak DML multi-statement di jalur lain). Boleh beberapa KBLI sekaligus dalam satu batch — satu statement per KBLI, masing-masing plain `VALUES`.

**Jangan memakai `INSERT … SELECT … WHERE NOT EXISTS`** untuk anti-duplikat: DBX menolaknya dengan `SQL_BLOCKED: High-risk SQL is disabled`. Pola yang lolos: baca dulu apakah baris sudah ada (langkah 2), lalu `INSERT … VALUES` biasa.

### 4b. Insert massal dari `kbli_migration_bridge` (ratusan–ribuan kode)

Permintaan "daftarkan semua KBLI v2025 yang belum ada di akun X" bukan pekerjaan `INSERT` per baris. Alurnya:

**a. Hitung cakupan dulu** — satu query, bukan satu per kode (`new_key` = KBLI 2025, `old_key` = kode 2020 asal; satu `old_key` bisa memecah ke beberapa `new_key`):

```sql
SELECT count(DISTINCT b.new_key) AS new_key_total,
       count(DISTINCT b.new_key) FILTER (WHERE EXISTS (
         SELECT 1 FROM oss_rba_perizinan.t_legal_maksud_tujuan t
         WHERE t.id_akta='<id_akta>' AND t.kbli_2020=b.new_key))       AS sudah_terdaftar,
       count(DISTINCT b.new_key) FILTER (WHERE NOT EXISTS (
         SELECT 1 FROM oss_rba_perizinan.t_legal_maksud_tujuan t
         WHERE t.id_akta='<id_akta>' AND t.kbli_2020=b.new_key))       AS belum_terdaftar
FROM oss_rba_master.kbli_migration_bridge b WHERE b.table_name='oss_rba_master.m_kbli';
```

Laporkan tiga angka itu apa adanya — hasilnya bisa ekstrem dua arah (satu akun `belum=0`, akun lain `belum=1.229` dari 1.361), dan jangan menyimpulkan "akun sudah lengkap" dari jumlah `v2025` total: kode `v2025` non-bridge juga terhitung di sana.

**b. CSV review sebelum insert** (user hampir selalu minta): `new_key`, `old_key_asal` (`string_agg(DISTINCT old_key, ', ' ORDER BY old_key)`), `jml_old_key`, `judul_2025`. Sebutkan sebarannya (mis. 918 dari 1 `old_key`, 311 gabungan, maksimum 18) supaya user tahu mana yang hasil pecahan/gabungan. `old_key` **tidak** disimpan di tabel akun — hanya konteks laporan.

**c. Insert sebagai file `.sql`.** `INSERT … SELECT` diblokir guard MCP, jadi serahkan skrip ke DBX desktop user: `BEGIN` → `INSERT … SELECT` dari `kbli_migration_bridge` ⨝ `m_kbli` dengan `NOT EXISTS` sebagai anti-duplikat → `SELECT` verifikasi → `COMMIT`. Isi kolomnya: `id_maksud_tujuan = left(id_akta,14) || '-' || m.kode` (akta 20 char → 15+10 = tepat 25), `maksud_kbli = left(m.kategori,1)`, `tujuan_kbli = left(m.kode,2)`, `kbli_judul = m.judul`, `maksud_uraian`/`tujuan_uraian` = `Add manual by QA with AI`, `flag_migrasi='N'`, `id_cv_usaha=0`, `created`/`updated = now()`.

**d. Ukur target sebelum menyerahkan file.** Baca kondisi akun lebih dulu (`total`, `v2025`, `v2020`, baris `kbli_2020 IS NULL`, duplikat) dan tulis angka sebelum → sesudah di komentar file + di balasan. User mencocokkan sendiri, dan sesudah ia menjalankan skrip kamu verifikasi lewat MCP dengan hitungan nilai yang sama — bukan dari `updated`.

### 5. Verifikasi

```sql
SELECT id_maksud_tujuan, id_akta, kbli, kbli_2020, maksud_kbli, tujuan_kbli, flag_migrasi, created
FROM oss_rba_perizinan.t_legal_maksud_tujuan
WHERE id_akta = '<id_akta>'
ORDER BY created DESC;
```

Pastikan: `kbli IS NULL`, `kbli_2020 = '<kbli>v2025'`, `flag_migrasi = 'N'`, `created` hari ini, dan tidak ada duplikat `id_maksud_tujuan`. **Hitung baris yang kembali dan bandingkan dengan jumlah KBLI yang diminta** — batch 3 KBLI yang hanya menghasilkan 2 baris berarti satu statement gagal tanpa menggagalkan yang lain, jadi laporkan "N dari N baris" alih-alih "sudah diinsert".

### 6. Verifikasi di FE

Buka form pengajuan proyek baru → langkah **Persyaratan Dasar Tata Ruang** → dropdown **Bidang Usaha**: KBLI yang baru diinsert harus muncul sebagai `<kode> - <judul>` dengan penanda **KBLI 2025**. Ini sudah terbukti untuk `grace1676` / `06202v2025` (18 Nov 2026).

### 7. Normalisasi massal baris sisa migrasi (satu akun bisa ratusan)

Setelah menambah KBLI, akun uji sering menyimpan ratusan baris seed: `flag_migrasi='Y'`, `maksud_kbli` NULL, dan `kbli_judul='Add manual by QA'` (placeholder tanpa "with AI"). Jangan normalisasi satu-satu, dan jangan menunggu user menanyakannya: hitung dulu `count(*)` + `count(DISTINCT kbli_2020)` untuk predikat `flag_migrasi='Y' OR maksud_kbli IS NULL OR kbli_judul ILIKE '%manual by%'`, plus berapa di antaranya punya baris di `m_kbli`, lalu laporkan. **Placeholder judul punya dua ejaan: `Add manual by QA` dan `Add manual by PO`** — filter `%manual by QA%` saja meninggalkan baris PO yang tetap tampil sebagai judul palsu (terukur: 5 baris lolos dari normalisasi pertama, lalu 2 lagi baru ketahuan dari hitungan sisa). Pakai `%manual by%`, dan tutup dengan re-count `kbli_judul ILIKE '%manual by%'` = 0 sebelum menyatakan bersih; sisa > 0 berarti ada ejaan lain.

Dua statement yang lolos guard DBX (terukur: 201 baris / 191 kode → 191 flag + 184 judul):

```sql
-- 1) aktifkan baris yang kodenya ada di master (kode tanpa master dikecualikan)
UPDATE oss_rba_perizinan.t_legal_maksud_tujuan
SET flag_migrasi='N', updated=now()
WHERE id_akta='<id_akta>'
  AND (flag_migrasi='Y' OR maksud_kbli IS NULL OR kbli_judul ILIKE '%manual by%')
  AND kbli_2020 IS NOT NULL AND kbli_2020 NOT IN ('<kode tanpa master>', …);

-- 2) isi judul dari master lewat literal CASE (UPDATE … FROM / subquery diblokir)
UPDATE oss_rba_perizinan.t_legal_maksud_tujuan
SET kbli_judul = CASE kbli_2020 WHEN '01121' THEN 'Pertanian Padi Hibrida' … ELSE kbli_judul END,
    updated=now()
WHERE id_akta='<id_akta>' AND kbli_judul ILIKE '%manual by%';
```

Pecah CASE menjadi ~90 cabang per statement; `affected_rows` statement pertama = jumlah baris placeholder saat itu, jadi jalankan berurutan dan hitung sisa (`flag_migrasi='Y'`, `judul placeholder`, `kbli_2020 IS NULL`) sebagai verifikasi penutup. **Kode yang tidak ada di `m_kbli` sengaja tidak diaktifkan** — biarkan `flag_migrasi='Y'` supaya tetap terlihat belum lengkap, dan laporkan daftarnya sebagai kode tanpa master. **Baris dengan `kbli_2020 IS NULL` adalah baris level kategori** (judulnya kalimat kategori, mis. `PERDAGANGAN BESAR DAN ECERAN; …`), bukan KBLI: jangan disentuh. `maksud_kbli`/`tujuan_kbli` boleh tetap NULL sesudah normalisasi (baris buatan aplikasi juga NULL) — sebut itu di laporan alih-alih memaksakan isinya.

### 8. Kode tersimpan yang tidak ada di master (salah sufiks versi)

Baris lama sering menyimpan kode yang **tidak eksis** di `m_kbli`. Deteksi satu query:

```sql
SELECT t.kbli_2020, count(*) AS baris
FROM oss_rba_perizinan.t_legal_maksud_tujuan t
LEFT JOIN oss_rba_master.m_kbli m ON m.kode = t.kbli_2020
WHERE t.id_akta = '<id_akta>' AND t.kbli_2020 IS NOT NULL AND m.kode IS NULL
GROUP BY 1 ORDER BY 1;
```

Dua bentuk yang terbukti di staging:

- sufiks ditambahkan padahal master hanya punya versi 2020 (`10110v2025`, `19291v2025`, `47872v2025`);
- kode 2020 dipakai padahal master hanya punya versi 2025 (`49231` sementara yang ada `49231v2025`).

Resolusi hanya atas instruksi user (mengubah arti baris): cek `m_kbli WHERE kode ILIKE '<kode>%'` (muncul 2020 dan/atau `v2025`) dan `kbli_migration_bridge`, lalu **tawarkan pilihan, jangan pilih sendiri** — (a) kembalikan ke kode yang benar-benar ada (kode 2020-nya), (b) pecahan `v2025` dari bridge, (c) ubah ke `<kode>v2025` bila hanya versi itu yang ada. Pada satu akun user memilih (a) untuk tiga kode dan (c) untuk satu, bukan pecahan bridge-nya.

Penulisan satu statement per kode:

```sql
UPDATE oss_rba_perizinan.t_legal_maksud_tujuan
SET kbli_2020='<kode benar>', kbli_judul='<judul master>', maksud_kbli='<huruf>',
    tujuan_kbli='<2 digit>', flag_migrasi='N', updated=now()
WHERE id_akta='<id_akta>' AND kbli_2020='<kode lama>';
```

**Retarget kode tidak ikut memperbaiki `kbli_judul`.** Setelah `kbli_2020` diubah (§8), judul sering masih milik kode lama: baris `kbli=53103` yang `kbli_2020`-nya diubah ke `68111` tetap berjudul "Real Estat …" sampai judulnya diambil ulang dari master. Bila kode baru **tidak ada di master**, judul tidak bisa dikoreksi otomatis → baris menjadi tidak koheren (kode tidak eksis + judul milik kode lain); tawarkan dua jalan dan tunggu pilihan: kembalikan kodenya ke nilai yang cocok dengan judul, atau hapus barisnya. Jangan biarkan baris seperti itu ikut dihitung sebagai "judul sudah benar" di laporan.

**Cek dulu kode tujuan belum dipakai baris lain di akta itu** (§9) — mengubah `19291v2025` → `19291` saat `19291` sudah ada menghasilkan dua baris berkode sama.

### 9. Dedupe `kbli_2020` per akta

Tabel ini **tidak punya unique constraint pada `(id_akta, kbli_2020)`**, jadi satu kode bisa muncul dua kali: baris seed aplikasi (`id_maksud_tujuan` = `KBLI` + hash) dan baris input manual (`<prefix akta>-<kode>`).

```sql
SELECT kbli_2020, count(*), string_agg(id_maksud_tujuan, ' | ')
FROM oss_rba_perizinan.t_legal_maksud_tujuan
WHERE id_akta='<id_akta>' GROUP BY 1 HAVING count(*) > 1;
```

Abaikan `kbli_2020 IS NULL` pada hasil itu — baris level kategori, bukan KBLI. **Jangan memilih penyintas sendiri.** Komposisi grup berbeda antar akun: kebanyakan grup berisi satu baris `<username>-<kode>`/`K-<timestamp><kode>` plus satu baris `KBLI<hash>`, sebagian hanya dua varian manual, dan satu kode bisa muncul 3× (termasuk varian id berakhiran `V` dengan `created` identik). Audit dulu `GROUP BY kbli_2020` + pola id + `created`, laporkan komposisinya sebagai tabel, lalu tawarkan dua aturan dan tunggu pilihan user: **(A) simpan yang tertua** = pendaftaran asli, hapus insert ulang; **(B) simpan baris format aplikasi `KBLI…`**. Keduanya menghapus jumlah baris yang sama tetapi menyisakan baris berbeda, dan pada satu akun user memilih A (baris seed aplikasi justru yang dihapus). Sajikan CSV per baris dengan kolom keputusan untuk kedua aturan sebelum DELETE. Sesudahnya verifikasi `count(*) = count(DISTINCT kbli_2020)` untuk baris berkode. Dedupe dicek **sesudah** retarget kode (§8), bukan hanya sebelum insert — retarget adalah cara paling umum memunculkan duplikat baru. Sesudah dedupe, `id_maksud_tujuan` bisa diseragamkan ke `<username>-<kbli_2020>`; rename itu wajib dilakukan **setelah** duplikat habis (kalau tidak, `duplicate key`) dan lewat dua tahap `tmp.` → final (resep: skill `oss-database-access` → file `legal-maksud-tujuan-normalization.md` di skill `oss-database-access`).

**Ukur duplikat hanya dari baris berkode.** `count(*) - count(DISTINCT kbli_2020)` menghitung baris `kbli_2020 IS NULL` (level kategori) sebagai kelebihan — 6 baris kategori membuat laporan membaca `duplikat=6` padahal nol duplikat. Pakai `SELECT count(*) FROM (SELECT kbli_2020 FROM … WHERE id_akta='…' AND kbli_2020 IS NOT NULL GROUP BY 1 HAVING count(*)>1) x`.

**Jangan menghitung baris per batch `created` lewat join ke `kbli_migration_bridge`.** Satu `new_key` ber-`old_key` banyak menggandakan baris (satu batch 1.225 baris terbaca 1.865), sehingga `count(*)` per batch salah meski `count(DISTINCT new_key)` benar — hitung tabel target saja, atau hitung `count(DISTINCT …)`.

Ringkasan versi untuk laporan: `count(*) FILTER (WHERE kbli_2020 NOT ILIKE '%v2025')` = baris v2020, `FILTER (WHERE kbli_2020 ILIKE '%v2025')` = v2025, `FILTER (WHERE kbli_2020 IS NULL)` = baris kategori.

### 10. Baris level kategori (`kbli_2020 IS NULL`)

Akun lama menyimpan baris **maksud/tujuan** tanpa kode 5 digit: `kbli` dan `kbli_2020` NULL, `maksud_kbli` = huruf kategori (`C`/`G`), `tujuan_kbli` = 2 digit (`10`, `20`, `21`, `25`, `46`, `47`), dan `kbli_judul` berisi rantai hierarki kategori → golongan → subgolongan yang dipisah `|` (mis. `INDUSTRI PENGOLAHAN|INDUSTRI MAKANAN`), dengan `maksud_uraian` = nama kategori induk. Semuanya biasanya satu bulk load (`created` identik, `flag_migrasi='Y'`). Baris ini **tidak bisa dipakai di dropdown Bidang Usaha** dan **tidak bisa direkonstruksi** menjadi satu kode 5 digit — isinya hanya golongan.

Kalau user bertanya "KBLI yang cocok apa?", jawab dengan himpunan kandidat, bukan satu kode: hitung `count(*) FILTER (WHERE kode ~ '^[0-9]{5}v2025$')` per `left(kode,2)` di `m_kbli` (satu golongan bisa 9–107 kode; terukur 97/37/9/22/92/107 untuk 10/20/21/25/46/47), sebut bahwa pemilihan spesifik hanya sah dari usaha yang sebenarnya, lalu tawarkan tiga opsi: biarkan (penanda riwayat maksud/tujuan), hapus, atau ganti dengan kode 5 digit yang user tentukan. Jangan menebak satu kode wakil.

### 11. Normalisasi massal kolom lain (`maksud_kbli`, `tujuan_kbli`, `*_2020`, `*_uraian`, `flag_migrasi`, kolom legacy `kbli`)

Sesudah `kbli_judul` rapi, user sering minta kolom sisanya juga. Semua sumbernya ada di `m_kbli` — jangan menebak, dan jangan mengisi `maksud_kbli` dari prefix kode.

| kolom | sumber |
|---|---|
| `maksud_kbli` / `tujuan_kbli` | baris master yang cocok `kbli_2020`: `left(kategori,1)`, `left(kode,2)` |
| `maksud_uraian` / `tujuan_uraian` | **judul baris kategori** (`C`, `Cv2025`) dan **judul baris golongan** (`47v2025`) — master menyimpan keduanya sebagai baris tersendiri |
| `maksud_kbli_2020` / `tujuan_kbli_2020` / `maksud_uraian_2020` / `tujuan_uraian_2020` | baris master versi 2020: `regexp_replace(kbli_2020,'v2025$','')`, dibatasi `kode ~ '^[0-9]{5}$'` |
| `tipe_kegiatan_kbli` | `oss_rba_master.m_table` grup `tipe_kegiatan_kbli`: `01` Utama, `02` Pendukung, `03` Tambahan | baris seed mengosongkannya; isi hanya atas instruksi user |
| `id_cv` / `id_cv_usaha` | **tidak ada master** — kolom ini hanya muncul di salinan `t_legal_maksud_tujuan` sendiri (perizinan, _log, _temp, oss_db) | biarkan NULL / `0` |
| `flag_migrasi` | `'N'` |
| `kbli` (legacy) → `kbli_2020` | `UPDATE … SET kbli_2020 = kbli, kbli = NULL WHERE kbli <> ''` |

- **`tipe_kegiatan_kbli` bermaster, `id_cv` tidak — jangan samakan perlakuan.** Nilai sah `tipe_kegiatan_kbli` ada di `m_table` grup `tipe_kegiatan_kbli` (`01` Utama, `02` Pendukung, `03` Tambahan); kolom `id_cv`/`id_cv_usaha` tidak punya tabel referensi sama sekali (yang ada hanya salinan tabelnya sendiri), jadi NULL/`0` adalah nilai normal, bukan data hilang. Mengisi `tipe_kegiatan_kbli` adalah keputusan bisnis: tanyakan dulu (satu akun 1.976 baris semuanya NULL), dan bila user memutuskan "semua Utama", jalankan satu UPDATE literal `SET tipe_kegiatan_kbli='01' WHERE id_akta='…' AND tipe_kegiatan_kbli IS DISTINCT FROM '01'` (bentuk ini lolos guard).
- **Kategori v2025 sudah berpindah huruf, jadi kolom 2020 dan 2025 punya sumber berbeda.** Di master 2020: `K` keuangan, `L` real estat, `M` profesional; di 2025: `Kv2025` telekomunikasi/informasi, `Lv2025` keuangan, `Mv2025` real estat. Isi `maksud_kbli` dari baris yang cocok versi kodenya dan `maksud_kbli_2020` dari baris 2020 — bukan dari satu baris yang sama.
- **Tidak ada bentuk UPDATE ber-join yang lolos guard DBX** (`UPDATE … FROM`, `SET col = (SELECT …)`, `MERGE … USING (VALUES)` semuanya `SQL_BLOCKED`, sudah diuji dengan `WHERE false`). Untuk mengisi kolom dari master, serahkan file `.sql` ke user: `BEGIN` → statement → `SELECT` verifikasi → `COMMIT`, dengan target hasil ditulis sebagai komentar di akhir file supaya user bisa mencocokkan angkanya sendiri. Guard itu ada di kanal MCP; klien SQL user tidak terkena.
- **Sebelum memindahkan `kbli` → `kbli_2020`, baca baris yang kedua kolomnya sama-sama terisi dan tidak sinkron** (terukur: `kbli=52292` dengan `kbli_2020='77100'`, `kbli=53103` dengan `'68111'`). Sebut nilai mana yang akan dipertahankan (nilai `kbli`, karena `kbli_judul`-nya cocok dengan kode itu) dan beri user kesempatan membatalkan sebelum skrip dijalankan.
- **Verifikasi dari sisi MCP sesudah user menjalankan skrip, dan jangan bersandar ke `updated`.** Sesi DBX desktop user bisa menulis timestamp UTC sementara sesi MCP menulis waktu lokal (terukur: 05:36 vs 12:36 di hari yang sama), sehingga filter `updated >= '<hari ini> 12:00'` membalas 0 padahal 2.303 baris berubah. Pakai hitungan keadaan nilai (NULL / placeholder / beda dari master) sebagai bukti, dan kutip `updated` hanya sebagai rentang.
- **Skrip berlangkah opsional bisa dijalankan semuanya.** Kalau langkah 2 (samakan wording) dikomentari tapi sesudahnya `masih_beda_dari_master = 0`, berarti user menjalankannya juga — laporkan langkah mana yang benar-benar jalan, jangan mengasumsikan hanya langkah 1 (pada satu akun langkah 2 menimpa 201 judul lama).

## Pitfalls

- **Join `kbli_migration_bridge` tanpa `DISTINCT`/`GROUP BY` menghasilkan baris kembar dan menabrak primary key.** Satu `new_key` bisa berasal dari beberapa `old_key` (terukur: 2.039 baris bridge untuk 1.361 `new_key`; `47246v2025` ← `47245`, `47825`, `47911`, `47992`), jadi `SELECT … FROM bridge b JOIN m_kbli m ON m.kode=b.new_key` untuk 1.229 kode target mengembalikan **1.865 baris** → `duplicate key value violates unique constraint "t_legal_maksud_tujuan_pkey"` di baris pertama yang multi-`old_key`, dan seluruh transaksi rollback. Selalu `SELECT DISTINCT` (atau `GROUP BY m.kode, m.kategori, m.judul`) + `ON CONFLICT (id_maksud_tujuan) DO NOTHING`. Bandingkan `count(*)` vs `count(DISTINCT new_key)` **sebelum** menyerahkan skrip ke user.
- **Cek duplikat dengan pola kode, bukan hanya `kbli_2020 = '<kbli>'`.** Satu akta biasanya sudah punya belasan baris; pakai `WHERE id_akta = '<id_akta>' AND kbli_2020 ILIKE '<kode>%'` supaya varian 2020 dan `v2025` sama-sama terlihat sebelum insert.
- **Kolom `updated` yang ditulis klien SQL user bukan bukti update berjalan, dan bisa beda zona waktu dari sesi MCP.** Sesudah user mengeksekusi skrip `.sql` di DBX desktop, buktikan dengan hitungan nilai (mis. `judul_null = 0`, `placeholder = 0`, `masih_beda = 0`, `kbli <> '' = 0`) bukan dengan filter jam hari ini; baru sebut rentang `updated` sebagai konteks. Jangan menyimpulkan "skrip tidak jalan" hanya karena filter waktu kosong.
- **Dedupe dan rekonsiliasi daftar permintaan sebelum insert.** Daftar 46 baris bisa berisi 27 kode unik, dan permintaan lanjutan ("12 kode + `<kode>`") sering menyebut kode yang sudah termasuk di dalam 12 itu. Insert dobel gagal di `id_maksud_tujuan` unik, sementara melaporkan 13 baris padahal 12 adalah laporan yang salah — hitung kode unik, buang tumpang tindih, dan sebutkan "N baris, bukan N+1".
- **Baris `id_maksud_tujuan` berawalan `KBLI` (mis. `KBLIAF7B90CE0E6E2A33`) adalah baris aplikasi/seed, bukan input manual.** Ribuan baris seperti itu biasanya punya `created` identik sampai mikrodetik = satu bulk load, dengan `kbli_judul`/`maksud_kbli`/`tujuan_kbli` NULL. Jadi "sudah terdaftar" bisa berarti sudah diisi lewat UI/migrasi sebelumnya — pakai langkah 2 untuk memastikan, jangan menambah baris kedua untuk kode yang sama.
- **`id_maksud_tujuan` = `varchar(25)`.** `INSERT` dengan `<id_akta lengkap>-<kode>v2025` gagal `value too long for type character varying(25)` bila `id_akta` alfanumerik panjang (mis. `AKTA52GDVUUI0ATDOKLX` 20 char + `-` + 10 = 31). Cek `length(id_akta)` dulu; kalau lebih dari 14, potong akta ke 14 karakter dan tetap simpan `id_akta` asli di kolom `id_akta`.
- **`INSERT … SELECT … WHERE NOT EXISTS` diblokir DBX** (`High-risk SQL is disabled`), dan `INSERT`/`UPDATE` ke `oss_rba_master` ditolak `permission denied for table …` (user staging `qa_fajar` read-only di schema master — cek `has_table_privilege`). Anti-duplikat dilakukan dengan `SELECT` cek dulu, bukan subquery di `INSERT`. Jalur lain yang juga ditolak: `DO $$ … $$`, `CREATE TEMP TABLE … AS SELECT`, dan `dbx_execute_and_show`. Yang lolos hanya `INSERT … VALUES`, dan nilai boleh berupa subquery skalar (mis. judul dari `m_kbli`) untuk beberapa baris; puluhan–ribuan kode → file `.sql` (§4b). Tabel bentuk lolos/blokir ada di skill `oss-database-access`, file `dbx-dml-allowed-forms.md` (folder references).
- **Kode sama belum tentu isi sama antar versi.** `78104` 2020 = *Aktivitas Penempatan Tenaga Kerja Daring (Job portal)* kategori `N`, sedangkan `78104v2025` = *Aktivitas Penempatan Awak Kapal* kategori `O` — nomor identik, subjek dan kategori berubah. Saat audit, kutip judul 2025 (bukan mengandalkan kode) dan sebutkan perbedaannya kalau user memakai judul versi lama sebagai acuan; jangan menyimpulkan "kode sudah ada berarti KBLI yang dimaksud sudah terdaftar".
- Menaruh kode di kolom `kbli` (bukan `kbli_2020`) membuat baris dianggap data OSS lama — FE tidak memakainya.
- Menyalin `kategori` master apa adanya (`Bv2025`) ke `maksud_kbli` salah; data sah memakai huruf kategori (`B`). Data aplikasi terbaru membiarkan `maksud_kbli`/`tujuan_kbli` NULL — keduanya opsional.
- **Jangan menurunkan `maksud_kbli` dari 2 digit awal kode.** Pemetaan prefix → huruf kategori tidak 1:1 di master: prefix `61`–`82` masing-masing memuat dua kategori berbeda (mis. `68` = `L` untuk baris 2020 dan `M` untuk baris `v2025`) karena KBLI 2025 memindahkan sebagian golongan. Saat mengisi `maksud_kbli` massal, ambil hurufnya per kode persis dari baris master yang cocok (`left(kategori,1)`), bukan dari `left(kode,2)`; kalau butuh bukti, jalankan `SELECT left(kode,2), string_agg(DISTINCT left(kategori,1), ',') FROM m_kbli GROUP BY 1 HAVING count(DISTINCT left(kategori,1)) > 1`.
- `KBLI` + 16 karakter acak adalah format ID yang dibuat aplikasi, bukan keharusan; format `<id_akta>-<kbli>` sudah terbukti aman dipakai selama unik.
- Cukup insert ke `t_legal_maksud_tujuan` (dikonfirmasi pemilik prosedur). `t_nib_kbli` tidak punya `id_akta` — relasinya lewat `id_permohonan`/`id_proyek`. Kalau KBLI tetap tidak muncul di FE setelah insert, cek `t_nib_kbli` untuk `id_permohonan` terkait sebelum menyimpulkan prosedur gagal.
- Wording uraian standar QA: **`Add manual by QA with AI`** (bukan `Add manual by QA`).
- Query `t_nib_proyek`/`t_permohonan_izin` dengan filter non-index (mis. `created`, `id_proyek_lokasi`) mudah kena timeout 60 detik; selalu filter lewat kolom ber-index (`id_permohonan`, `id_proyek`, `id_akta`) bila memungkinkan.
- **"Sudah terdaftar" belum tentu siap pakai.** Sebuah kode bisa hanya punya baris sisa migrasi: `id_maksud_tujuan` berawalan `KBLI` + hash, `maksud_kbli`/`tujuan_kbli` NULL, `kbli_judul = 'Add manual by QA'` (placeholder, tanpa "with AI"), dan `flag_migrasi='Y'`. Baris itu lolos cek duplikat tetapi berisiko tidak tampil di dropdown FE yang menyaring baris migrasi atau menyaring judul placeholder. Laporkan apa adanya — "kode terdaftar, tetapi sebagai baris migrasi" — lalu tawarkan normalisasi satu baris (`UPDATE … SET maksud_kbli=…, tujuan_kbli=…, kbli_judul=<judul master>, flag_migrasi='N' WHERE id_maksud_tujuan='…'`); jangan diam-diam melewatinya dan jangan menambah baris kedua untuk kode yang sama.
- **Satu kode 2020 bisa memecah jadi beberapa kode 2025 — sebut pecahannya sebelum insert.** `55110` → 5 kode (`55101`–`55105`), `46900` → 2 kode (`46901`, `46902`), jadi permintaan "tambahkan N kode padanan" berarti N+M baris. Tulis di laporan ("7 kode sumber → 12 kode target"), insert **seluruh** pecahannya, dan jangan memilih satu wakil secara acak atau menahan sisanya. Bila satu target pecahan sudah terdaftar (mis. `55103v2025`), lewati hanya kode itu dan hitung ulang jumlah baris yang harus masuk; sebut kode yang dilewati beserta alasannya.
