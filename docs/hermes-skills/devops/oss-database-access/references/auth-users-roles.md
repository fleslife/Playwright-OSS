# Akun, role, instansi, kawasan (`oss_rba_auth`)

Untuk pertanyaan "siapa verifikator daerah X / KPBPB Y / KEK Z", "akun ini role apa", "ada admin KEK untuk kawasan ini?".

## Decode `kode_instansi`

`m_profile.kode_instansi` = **3 digit kode instansi + 6 digit awal `region_id`**, tanpa pemisah:

| Basis | Arti | Contoh |
|---|---|---|
| `604` | DPMPTSP daerah (provinsi/kab/kota) | `604217100` = DPMPTSP Kota Batam |
| `605` | Administrator KEK | `605110800` = KEK Arun Lhokseumawe (Kab. Aceh Utara) |
| `606` | KPBPB | `606117200` = KPBPB Sabang |

Balikkan ke `region_id` untuk mencari nama wilayah di `m_instansi`/`m_region_new`:

```sql
substring(trim(p.kode_instansi) from 4) || '0000' AS region_id
-- 604217100 -> 2171000000 ; 605350700 -> 3507000000
```

`m_instansi` menyimpan **dua baris kembar untuk region yang sama** (satu dengan spasi ekor di `nama_instansi`), jadi selalu `trim()` dan `SELECT DISTINCT`/`string_agg(DISTINCT …)` sebelum melaporkan nama instansi. Kolomnya `id_instansi`, `kode_instansi` (hanya basis 3 digit), `region_id`, `id_kawasan`, `nama_instansi` — **bukan** `nama`.

## Role: kode ada, nama tidak

Tidak ada tabel master nama role (`m_role`, `m_type_role` tidak ada; yang ada hanya `m_profile_role`, `m_menu_role`, `m_role_url`, `m_template_process_role` — yang terakhir 0 baris di staging). Nama peran **tidak tersimpan di DB**; turunkan dari irisan dua bukti: set menu di `m_menu_role` dan pola `nama`/`jabatan` pemilik role.

| role_user | Arti (inferensi dari menu + jabatan) |
|---|---|
| `11` | pelaku usaha / badan usaha (≈6,7 jt akun — populasi customer) |
| `49` | verifikator |
| `12` | penyetuju |
| `17` | pengelola hak akses (kawasan/KEK/KPBPB, biasanya kepala UPTD) |
| `40` | pengawasan |
| `78` | pengawasan insidental |
| `33` | pengelola PSE / dashboard PSE |
| `20` | admin/unit perizinan instansi (PTSP) |
| `10` | admin instansi pusat/daerah |
| `56` | account representative / perwakilan |
| `35` | staff / helpdesk |
| `94`, `96`, `97`, `98` | tools, tracking, user management (admin sistem) |
| `999` | direksi/pengurus badan usaha |

**"Akun Verifikator" versi user = `role_user IN ('49','12','17')`** (verifikator + penyetuju + pengelola hak akses). Jangan menjawab hanya dengan `49`: daftar akan kehilangan penyetuju dan pengelola, dan user menganggapnya tidak lengkap.

```sql
-- akun verifikator satu instansi (pola kode 3+6), lengkap dengan role gabungan
SELECT p.username, trim(coalesce(p.nama,'')) AS nama, trim(coalesce(p.jabatan,'')) AS jabatan,
       trim(p.kode_instansi) AS kode, p.status,
       string_agg(DISTINCT r.role_user, ',' ORDER BY r.role_user) AS roles
FROM oss_rba_auth.m_profile p
JOIN oss_rba_auth.m_profile_role r ON r.id_profile = p.id_profile
WHERE trim(p.kode_instansi) LIKE '606117%'      -- basis + 6 digit region
  AND r.role_user IN ('49','12','17')
GROUP BY p.id_profile, p.username, p.nama, p.jabatan, p.kode_instansi, p.status
ORDER BY roles, p.username;
```

`m_profile_role` berisi **6,7 juta baris** (satu baris per akun per role). Selalu sempitkan lewat `kode_instansi`/`id_profile` lebih dulu; `GROUP BY role_user` atas seluruh tabel hanya untuk pertanyaan "ada role apa saja" (≈1 menit, 162 kode role, 144 di antaranya punya mapping menu). Subquery korelasi `(SELECT string_agg(role_user) … WHERE id_profile = p.id_profile)` aman untuk puluhan akun, tapi menjadi lambat bila digabung dengan `EXISTS` ke `m_user_kawasan` dalam satu query — pecah jadi dua langkah.

## Ikatan kawasan: dua jalur, jangan salah satu

Akun bisa terikat ke KEK/KPBPB lewat **`m_user_kawasan`** (`id_profile` → `id_kawasan`) **atau** hanya lewat `kode_instansi`. Contoh terukur: KPBPB Sabang (`id_kawasan` 162) punya `m_user_kawasan` **0 baris** padahal ada 3 akun ber-`kode_instansi` `606117200`; sebaliknya beberapa akun ber-`m_user_kawasan` justru `kode_instansi` NULL. Cek keduanya:

```sql
WITH kek AS (SELECT uk.id_profile, string_agg(DISTINCT k.nama_kawasan, ' | ') AS kawasan
             FROM oss_rba_auth.m_user_kawasan uk
             JOIN oss_rba_master.m_kawasan k ON k.id_kawasan = uk.id_kawasan
             WHERE k.jenis_kawasan = '02'          -- 02 = KEK
             GROUP BY 1),
     jab AS (SELECT id_profile FROM oss_rba_auth.m_profile
             WHERE coalesce(jabatan,'') ILIKE '%administrator kek%'
                OR coalesce(jabatan,'') ILIKE '%verifikator kek%')
SELECT p.username, trim(coalesce(p.nama,'')) AS nama, trim(coalesce(p.jabatan,'')) AS jabatan,
       trim(p.kode_instansi) AS kode, coalesce(kek.kawasan,'') AS kawasan_kek,
       CASE WHEN jab.id_profile IS NOT NULL AND kek.id_profile IS NOT NULL THEN 'jabatan+kawasan'
            WHEN jab.id_profile IS NOT NULL THEN 'jabatan' ELSE 'kawasan' END AS sumber
FROM oss_rba_auth.m_profile p
LEFT JOIN kek ON kek.id_profile = p.id_profile
LEFT JOIN jab ON jab.id_profile = p.id_profile
WHERE jab.id_profile IS NOT NULL OR kek.id_profile IS NOT NULL
ORDER BY p.username;
```

Kode `m_kawasan.jenis_kawasan`: `01` Kawasan Industri, `02` KEK, `03` KPBPB (lengkapnya di `oss-data-model.md`). Cakupan staging: 25 kawasan KEK, 23 punya user terikat.

## Pitfalls

- **`jabatan` tidak bisa dipakai sebagai penentu wilayah.** Sepuluh akun "Kepala UPTD Administrator KEK Arun Lhokseumawe" sebenarnya milik Malang, Bitung, Kendal, Palu, Sorong, dsb. (copy-paste massal). Tentukan daerah dari `kode_instansi`/`m_user_kawasan`, dan sebut jabatan hanya sebagai teks apa adanya.
- **Nama akun juga menyesatkan.** `kek.5171-2` ber-`kode_instansi` `606217100` (Batam) dan `kek.3100-1` justru di Denpasar; `batam01-10` bernama "Verifikator Test" dengan jabatan "Verifikator" tetapi `role_user='12'` (penyetuju). Laporkan role dari DB, bukan dari nama.
- **`m_profile.status` bukan `Y`/`N` murni**: ada `NULL` dan string kosong (di daftar akun KEK, 10 akun ber-status kosong). Filter "aktif" harus eksplisit `status='Y'`; jangan sebut "semua aktif" hanya karena tidak ada `'N'`.
- **Akun pelaku usaha bisa nyasar ke daftar admin.** Dua akun ber-`role 11` terikat `m_user_kawasan` KEK (Kura Kura Bali, Industropolis Batang) dengan `kode_instansi` NULL — mereka pemilik/pelaku usaha, bukan pengelola. Sertakan `roles` di keluaran supaya salah golong terlihat.
- **Satu instansi bisa punya beberapa entitas di region yang sama** (DPMPTSP, DPMPTSP Naker, KPBPB, OPD teknis). Daftar akun harus menyebut instansi mana yang dipakai sebagai filter, karena "ada verifikator?" bisa berarti dua jawaban berbeda untuk wilayah yang sama.
