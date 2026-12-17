---
name: oss-actor-lookup
description: Use when resolving OSS accounts, verifikator, or kewenangan.
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, akun, verifikator, role, instansi, kewenangan, staging]
    category: devops
    related_skills: [oss-database-access, oss-workflow-step-timer, oss-add-kbli-manual]
---

# Menjawab "akun/verifikator/instansi/kewenangan mana" di OSS

## When to Use

- "Ada akun verifikator untuk <instansi/kawasan>?", "siapa penyetujunya?", "akun administrator KEK mana saja?"
- "Kewenangan izin `<I-…>` itu pusat, daerah, atau kawasan?"
- "Username dari `<email>`?", "proyek `<R-…>` milik akun siapa?"

## Terminologi user (WAJIB dipakai)

**"Akun Verifikator" = role `49` (verifikator) + `12` (penyetuju) + `17` (pengelola hak akses).**
Kalau user minta daftar verifikator, sertakan ketiga role dan sebut role masing-masing akun; hanya
role 49 = jawaban yang dianggap kurang. Kalau user menyebut satu role spesifik (mis. "penyetuju"),
baru batasi ke role itu.

## Model data (staging `oss_rba_test`)

| Tabel | Peran |
| --- | --- |
| `oss_rba_auth.m_profile` | akun: `username`, `nama`, `jabatan`, `kode_instansi`, `status` (`Y`/`N`/NULL), `email` |
| `oss_rba_auth.m_profile_role` | `id_profile` → `role_user` (satu baris per role) |
| `oss_rba_master.m_instansi` | `kode_instansi` (3 digit), `region_id`, `id_kawasan`, `nama_instansi` |
| `oss_rba_auth.m_user_kawasan` ⨝ `oss_rba_master.m_kawasan` | ikatan akun → kawasan; `jenis_kawasan='02'` = KEK |
| `oss_rba_perizinan.t_nib_proyek` | `id_kbli_kewenangan` — kewenangan yang BENAR-BENAR dipakai proyek |
| `oss_rba_master.m_kbli_resiko_kewenangan` | `id_kbli_kewenangan` → `kode_kewenangan`, `flag_pma`, `flag_lintas_daerah`, `parameter_kewenangan` |
| `oss_rba_master.m_table` grup `jns_kewenangan` | label kode kewenangan |

**Tidak ada tabel master role.** Yang ada hanya `m_profile_role`, `m_menu_role`, `m_role_url`,
`m_template_process_role` (kosong). Keterangan role harus disimpulkan (lihat tabel di bawah) dan
disebut sebagai inferensi, bukan label resmi.

## Kode role (inferensi dari menu + jabatan + populasi; bertahan di sesi ini)

| role | arti | role | arti |
| --- | --- | --- | --- |
| `11` | pelaku usaha (populasi ±6,7 jt) | `49` | **verifikator** |
| `12` | **penyetuju** | `17` | **pengelola hak akses** (kawasan/instansi) |
| `40` | pengawasan | `20` | admin/unit perizinan instansi (PTSP) |
| `10` | **pengelola hak akses instansi — read-only** (nama akun di DPMPTSP memang "Pengelola Hak Akses"; memanggil `submitNotifikasi`/pemrosesan → 403 `"user ini tidak dapat memproses data"`) | `78` | pengawasan insidental |
| `35` | staff/helpdesk | `999` | direksi/pengurus badan usaha |
| `56` | account representative/perwakilan | `93`/`94`/`96`–`98` | admin sistem, tools, user management |

### Kalau user minta daftar role + keterangannya

```sql
-- populasi role
SELECT (SELECT count(DISTINCT role_user) FROM oss_rba_auth.m_profile_role) AS role_dipakai_user,
       (SELECT count(DISTINCT role_user) FROM oss_rba_master.m_menu_role)   AS role_punya_menu;

-- petunjuk arti role: menu yang boleh diakses + jabatan pemiliknya
SELECT r.role_user, count(DISTINCT m.menu_id) AS jml_menu,
       (array_agg(DISTINCT m.name))[1:4] AS contoh_menu
FROM oss_rba_master.m_menu_role r
LEFT JOIN oss_rba_master.m_menu m ON m.menu_id = r.menu_id
GROUP BY 1 ORDER BY 2 DESC;
```

Skala staging: **162 kode role dipakai user, 144 punya mapping menu**; 5 role hanya ada di menu
(belum ber-user), 23 dipakai user tapi tanpa menu sama sekali. Sajikan arti role sebagai inferensi
(menu + jabatan pemilik), bukan label resmi — dan sebutkan role tanpa menu karena akun itu praktis
tidak punya akses apa pun di FE.

## Decoding `kode_instansi`

Bentuk: `<3 digit jenis instansi><6 digit awal region_id>`. Region lengkap = `substring(kode from 4) || '0000'`.

| prefix | instansi |
| --- | --- |
| `604` | DPMPTSP daerah (provinsi/kab/kota) |
| `605` | KEK (instansi kawasan, mis. Administrator KEK) |
| `606` | KPBPB (Batam, Bintan, Karimun, Sabang) |

Contoh: `606217100` → KPBPB Batam (region `2171000000`); `604360300` → DPMPTSP Kab. Tangerang.

## Kewenangan: jangan baca dari baris izin

`oss_rba_perizinan.t_permohonan_izin.id_kewenangan` **hampir selalu NULL** — bukan tempat menjawab.
Jalurnya: `t_nib_proyek.id_kbli_kewenangan` → `m_kbli_resiko_kewenangan` → `kode_kewenangan`,
lalu label dari `m_table` grup `jns_kewenangan`:

| kode | kewenangan |
| --- | --- |
| `00` | Menteri/Kepala Badan (pusat) |
| `01` | Gubernur (provinsi) |
| `02` | Bupati/Walikota (daerah) |
| `03` | KPBPB (Batam, Bintan, Karimun) |
| `04` | Administrator KEK |

Kode yang sama bisa punya beberapa baris per `id_resiko`; pembedanya `flag_pma` (PMA → `00`) dan
`flag_lintas_daerah`. Cek juga `t_nib_proyek_lokasi.flag_kawasan`: `'N'` berarti **di luar kawasan**,
walau nama proyeknya mengandung `#KEK#` — nama proyek hanyalah label uji, bukan bukti.

## Routing ke instansi: `m_kewenangan_criteria`, bukan `kode_kewenangan`

`kode_kewenangan` hanya menyebut **tingkat**; instansi yang benar-benar menerima izin ditentukan
pasangan `oss_rba_master.m_instansi_kewenangan` ⨝ `m_kewenangan_criteria`. Kolom `criteria` adalah
**jsonb** berisi `Op.and`/`Op.or` dengan kunci `jenis_perizinan`, `left(id_lic,3)`, `jenis_kawasan`,
`region_id_kawasan`, `id_kawasan`, `kewenangan`.

```sql
SELECT i.id_instansi, trim(i.nama_instansi), trim(i.kode_instansi), c.keterangan, c.criteria::text
FROM oss_rba_master.m_instansi_kewenangan ik
JOIN oss_rba_master.m_kewenangan_criteria c ON c.id_kewenangan_criteria = ik.id_kewenangan_criteria
JOIN oss_rba_master.m_instansi i ON i.id_instansi = ik.id_instansi
WHERE ik.is_active AND c.criteria::text LIKE '%<region_id>%';
```

- Baca `criteria` sebagai aturan **inklusi untuk instansi itu dan eksklusi untuk yang lain**. Kriteria
  DPMPTSP/KLD memuat `left(id_lic,3): {"Op.notIn": ["032","018","043","019",…]}`: sektor `019`
  (Sertifikat Standar) **tidak** dialirkan ke KLD/DPMPTSP daerah walau `kode_kewenangan='02'`,
  melainkan diterima KPBPB (`jenis_perizinan IN ('02','04','K03')` + sektor `019`).
- Karena itu `kode_kewenangan='02'` **bukan** jawaban "DPMPTSP kab/kota". Rantai lengkapnya:
  `m_izin.jenis_perizinan` + `left(id_lic,3)` + lokasi (`flag_kawasan`, `kawasan`,`region_id_kawasan`)
  + `kode_kewenangan` → instansi pemenang kriteria → role `49` pada `m_profile.kode_instansi`
  instansi itu (role `12` untuk persetujuan).
- Lokasi bisa belum tertaut ke izin (`t_permohonan_izin.id_proyek_lokasi` NULL): ambil dari izin lain
  di proyek yang sama (biasanya `id_lic` PKKPR `056…`), lalu sebut `kawasan` + `region_id_kawasan`nya
  — itu yang menentukan kawasan vs daerah.
- **Sebut tingkat keyakinannya:** bila `t_permohonan_izin.id_kewenangan` NULL dan `step_journal`
  hanya berisi notifikasi (`A27`/`A28`), routing adalah **inferensi dari kriteria master**, belum
  ada instansi yang "mengklaim" izin itu di DB. Sampaikan sebagai inferensi, bukan penugasan.

## Prosedur

1. **Petakan instansi dulu**, jangan mencari user per nama instansi:

```sql
SELECT id_instansi, trim(kode_instansi) AS kode, region_id, id_kawasan, trim(nama_instansi)
FROM oss_rba_master.m_instansi WHERE nama_instansi ILIKE '%<kata>%' ORDER BY 1;
```

2. **Ambil akun per prefix kode instansi** (role 49/12/17 sesuai definisi "Akun Verifikator"):

```sql
SELECT p.username, trim(coalesce(p.nama,'')) AS nama, trim(coalesce(p.jabatan,'')) AS jabatan,
       p.status, string_agg(DISTINCT r.role_user, ',' ORDER BY r.role_user) AS roles
FROM oss_rba_auth.m_profile p
JOIN oss_rba_auth.m_profile_role r ON r.id_profile = p.id_profile
WHERE trim(p.kode_instansi) LIKE '606217100%' AND r.role_user IN ('49','12','17')
GROUP BY p.id_profile, p.username, p.nama, p.jabatan, p.status
ORDER BY roles, p.username;
```

3. **Cek ikatan kawasan terpisah** (`m_user_kawasan`) — sebagian akun terikat lewat kawasan,
   sebagian hanya lewat `kode_instansi`; dua jalur ini bisa tidak sinkron.

4. **Untuk proyek/izin**: ambil `id_proyek` → `id_kbli_kewenangan` → baris mapping, plus
   `flag_kawasan` lokasinya. Sertakan `id_daerah` (dan namanya) supaya jawabannya konkret.

5. **Untuk pemilik proyek**: `t_nib_proyek.id_permohonan` → `oss_rba_perizinan.t_nib.id_profile`
   → `m_profile.username` (tabel `t_permohonan` tidak ada di schema ini).

## Pitfalls

- **`m_profile_role` hanya punya dua kolom: `id_profile` + `role_user`.** Tidak ada kolom instansi,
  wilayah, atau nama role di situ — `SELECT pr.id_instansi` langsung gagal. Cakupan wilayah selalu
  dari `m_profile.kode_instansi` (9 digit: 3 prefiks jenis + 6 awal region) atau `m_user_kawasan`.
- **`m_instansi_kewenangan` bisa memuat lebih dari satu baris kriteria per instansi** (mis. KPBPB
  Batam punya dua: "kriteria 04/02/K03" dan "termasuk Izin Dasar KKPRL & PPKH"). Baca semuanya dan
  sebut baris mana yang cocok; memilih satu baris sembarang membuat instansi lain terlihat menangani
  sektor yang sebenarnya dikecualikan.
- **`jabatan` tidak bisa dipakai sebagai penentu wilayah.** Banyak akun berjabatan
  "Kepala UPTD Administrator KEK Arun Lhokseumawe" padahal `kode_instansi`-nya Malang, Bitung, Kendal,
  Palu, Sorong, Sabang — hasil copy-paste. Wilayah = `kode_instansi`, bukan jabatan/nama akun.
- **Nama akun juga tidak menentukan instansi.** Ada akun `kek.5171-2` yang terdaftar di Batam dan
  `kek.3100-1` di Denpasar. Verifikasi lewat `kode_instansi` + `m_user_kawasan`.
- **`m_instansi` menyimpan baris kembar per `region_id`** (nama beda trailing space / duplikat
  id). Selalu `trim()` dan agregasi `DISTINCT`, jangan pilih satu baris sembarang.
- **Role 11 (pelaku usaha) bisa ikut terikat ke kawasan KEK** dan tidak punya `kode_instansi`;
  kalau user minta akun admin, keluarkan role 11 atau tandai eksplisit.
- **`status` bisa NULL**, bukan hanya `Y`/`N` — akun ber-`status` NULL perlu dilaporkan sebagai
  "status belum ditetapkan" (potensi tidak bisa login), jangan dianggap aktif.
- **Jangan agregasi role lewat subquery scalar per baris** ke `m_profile_role` (±6,7 jt baris) —
  timeout 60 detik. Selesaikan dulu himpunan `id_profile` (70–90 id), lalu agregasi dengan
  `WHERE id_profile IN (…)`. Detailnya ada di catatan quirks DBX pada skill `oss-database-access`.
- **Jumlah kawasan vs akun tidak sama**: kawasan KEK terdaftar bisa 25 sementara yang punya user
  terikat 23 — selalu sebut cakupannya (mis. "KEK `<X>` belum punya admin/pengelola") daripada
  menyiratkan semua kawasan terlayani.
- **`role_user` adalah teks, bukan angka.** Nilainya bercampur lebar (`'00'`, `'0'`, `'999'`, dan ada
  string kosong untuk 38 akun), jadi `ORDER BY role_user` mengurutkan leksikal — jangan laporkan
  urutan itu sebagai prioritas role, dan jangan bandingkan dengan literal angka tanpa tanda kutip.
- **Akun instansi tidak otomatis terikat ke kawasan.** KPBPB/KEK bisa punya akun lengkap di
  `m_profile.kode_instansi` sementara `m_user_kawasan` untuk kawasannya 0 baris; sebutkan jalur mana
yang dipakai (instansi vs kawasan) karena fitur yang membaca relasi kawasan tidak akan menemukannya.
