---
name: oss-satu-lini
description: Use when triaging Satu Lini 404s or UU dropdown rules.
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, satu-lini, nib_kbli, data-integrity, 404, triage]
    category: devops
    related_skills: [oss-database-access, jira-backlog-qa, playwright-oss-kkpr]
---

# Skenario Satu Lini — data kegiatan usaha & triage 404

## When to Use

- Proyek ber-`flag_satu_lini='Y'`: "Tambah Bidang Usaha" / daftar bidang usaha error 404,
  `POST /stg/v2/izin/proyek/dataTableDataUsaha` gagal, atau KBLI "hilang" setelah dihapus.
- Menentukan apakah 404 itu salah id, salah akun, atau **relasi data yang putus**.

## Model data (staging `oss_rba_test`)

| Tabel | Peran |
| --- | --- |
| `t_nib_proyek` | satu baris per proyek: `flag_satu_lini`, `id_nib_kbli` (FK logis), `kbli`, `id_upload_lini` |
| `t_nib_kbli` | daftar bidang usaha **non**-satu-lini — inilah yang dibaca endpoint v2 |
| `t_nib_kbli_satu_lini` | daftar lini: `id_nib_kbli_satu_lini` (`SN-…`), `id_nib_kbli` (`N-…`), `urutan_lini`, `flag_utama` |
| `t_permohonan_izin` | izin turunan per `id_proyek` |

Aturan yang menentukan diagnosis:

- `id_nib_kbli` (`N-…`) ≠ `id_nib_kbli_satu_lini` (`SN-…`) ≠ `id_proyek` (`R-…`).
- `t_nib_proyek.id_nib_kbli` menunjuk ke `N-…` yang seharusnya ada di **`t_nib_kbli`**.
- Untuk proyek Satu Lini, baris kegiatan **utama** sering hanya ada di `t_nib_kbli_satu_lini`
  (`flag_utama='01'`) dan tidak pernah dibuat di `t_nib_kbli` → relasi menggantung.
- `jenis_kegiatan_usaha`: `01` Utama dan `02` Pendukung ada di `oss_rba_master.m_table`;
  **`06` = "Satu Lini Produksi/Jasa"** (khusus proyek Satu Lini, uraiannya dipetakan BE — **tidak ada** di
  `m_table` grup `jenis_kegiatan_usaha`). Jangan menyebut `06` sebagai kode invalid hanya karena tidak
  ditemukan di master.

## Dropdown "Kegiatan Usaha Utama": tiga syarat (aturan final dari user)

Proyek boleh tampil di dropdown **hanya bila ketiganya terpenuhi**:

1. **`t_nib_proyek.status = '04'`** — belum terbit. `05`, `06`, `07`, `08`, dan **`status` NULL** tidak boleh tampil.
2. **Punya izin `K02` untuk PKKPR** — `jenis_perizinan = 'K02'` dan `id_lic` berawalan **`056`**. Keluarga PKKPR di master: `056000000002` PKKPR Darat, `056000000003` KKPR Darat UMK, `056000000004` Pernyataan Mandiri Skala Mikro, `056000000005` Konfirmasi KKPR Berita Acara.
3. **Izin PKKPR (`056…`) itu sudah terbit** — `status_respon` **`50`, `51`, `57`, atau `58`** (`51` ikut dihitung terbit). `99` (draft) tidak memenuhi.

```sql
SELECT p.id_proyek, p.status, p.nama_proyek, p.kbli, p.flag_satu_lini
FROM oss_rba_perizinan.t_nib_proyek p
WHERE p.id_permohonan = '<P-…>'
  AND p.status = '04'
  AND EXISTS (SELECT 1 FROM oss_rba_perizinan.t_permohonan_izin k
                JOIN oss_rba_master.m_izin mi ON mi.id_lic = k.id_lic
               WHERE k.id_proyek = p.id_proyek
                 AND mi.jenis_perizinan = 'K02'
                 AND k.id_lic LIKE '056%'
                 AND k.status_respon IN ('50','51','57','58'))
ORDER BY p.created DESC;
```

Catatan:

- Syarat (2) dan (3) menyatu: **izin K02 ber-`id_lic 056…` yang sudah terbit**. Jangan longgarkan ke semua izin `K02` (lingkungan/lokasi/kehutanan) — user menegaskan **K02 ini khusus PKKPR**.
- **Ini MEMBALIK aturan sebelumnya** yang sempat mencatat "`04` + KKPR terbit = sudah terbit, sembunyikan". Aturan yang berlaku sekarang: KKPR terbit justru **syarat tampil**.
- Jangan pakai `status_respon` izin sebagai pengganti `t_nib_proyek.status`; keduanya dipakai bersama.
- Basis uji akun pandu2257: **593** proyek `status='04'`, dan **58** lolos syarat (PKKPR `056…` terbit dengan `50`/`51`/`57`/`58`) — itulah kandidat dropdown (±58). Kalau dropdown menampilkan jauh lebih banyak, filter belum diterapkan.

Cara menguji/melaporkan:

1. Bandingkan isi dropdown dengan query di atas — hitung selisih **dua arah**: proyek `05`/`06`/`07`/`08`/NULL atau `04` yang PKKPR-nya belum terbit tapi masih tampil = cacat; proyek yang lolos ketiga syarat tapi tidak tampil = cacat.
2. Sebutkan jumlah per kelompok, bukan hanya "ada yang salah" (pandu2257: `05`=18, `06`=18, `07`=907, `08`=381, NULL=13, `04` tanpa PKKPR terbit=543).

## Triage 404 `POST /stg/v2/izin/proyek/dataTableDataUsaha`

1. **Baca `message` di body**, bukan cuma status:
   - `"Data proyek tidak ditemukan!"` → id proyek salah atau bukan milik akun tersebut.
   - **`"Data nib kbli tidak ditemukan!"`** → proyek ADA; relasi `t_nib_proyek.id_nib_kbli` →
     `t_nib_kbli` yang putus.
2. **Kontrol dulu**: panggil endpoint yang sama untuk 1–2 proyek normal (`flag_satu_lini='N'`, punya
   baris `jenis_kegiatan_usaha='01'`). Kalau kontrol 200 dengan `jenis_kegiatan_usaha_uraian`
   "Kegiatan Usaha Utama", endpoint sehat dan masalahnya di data proyek yang diuji.
3. Query relasi + isi ketiga tabel (di bawah), baru simpulkan. Tanpa kontrol 200 jangan sebut "bug
   endpoint".

```sql
-- relasi proyek
SELECT id_proyek, flag_satu_lini, id_nib_kbli, kbli, id_upload_lini
FROM oss_rba_perizinan.t_nib_proyek WHERE id_proyek = '<R-…>';

-- 0 baris = relasi menggantung (inilah penyebab 404 "nib kbli")
SELECT count(*) FROM oss_rba_perizinan.t_nib_kbli WHERE id_nib_kbli = '<N-…>';

SELECT id_nib_kbli, kbli, jenis_kegiatan_usaha, id_bidang_usaha, created
FROM oss_rba_perizinan.t_nib_kbli WHERE id_proyek = '<R-…>';

SELECT id_nib_kbli_satu_lini, id_nib_kbli, kbli, flag_utama, jenis_kegiatan_usaha, urutan_lini, created
FROM oss_rba_perizinan.t_nib_kbli_satu_lini WHERE id_proyek = '<R-…>' ORDER BY urutan_lini;
```

Skala sistemik (berat, ±20 detik — jalankan sekali, jangan diulang per kasus):

```sql
SELECT count(*) FILTER (WHERE NOT EXISTS (
         SELECT 1 FROM oss_rba_perizinan.t_nib_kbli k WHERE k.id_nib_kbli = np.id_nib_kbli)) AS dangling,
       count(*) AS total
FROM oss_rba_perizinan.t_nib_proyek np
WHERE np.flag_satu_lini='Y' AND np.id_nib_kbli IS NOT NULL;
```

Saat diperiksa ±22% proyek Satu Lini punya relasi menggantung. Laporkan **rasio**, bukan satu kasus —
ini pola sistemik, bukan kecelakaan satu proyek.

## Penyebab yang sudah terbukti

- **Hapus KBLI di "Daftar Bidang Usaha" menghapus baris `t_nib_kbli` (termasuk kegiatan utama) tanpa
  menghapus baris `t_nib_kbli_satu_lini` dan tanpa memperbarui `t_nib_proyek.id_nib_kbli`** → semua
  pemanggilan endpoint v2 untuk proyek itu jadi 404.
- Tidak ada FK constraint, dan **tidak ada jejak audit**: `oss_rba_perizinan_log.t_nib_kbli` /
  `t_nib_kbli_satu_lini` bisa 0 baris untuk id tersebut. Jangan menjanjikan audit trail pada user.

## Reparasi data (butuh izin user — jangan menulis DB atas inisiatif sendiri)

Ambil nilai dari baris `t_nib_kbli_satu_lini` ber-`flag_utama='01'` proyek tersebut:

```sql
INSERT INTO oss_rba_perizinan.t_nib_kbli
  (id_nib_kbli, id_proyek, id_permohonan, kbli, jenis_kegiatan_usaha, id_ruang_lingkup, id_bidang_usaha)
VALUES ('<N-…>', '<R-…>', '<P-…>', '<kbli>', '01', <id_ruang_lingkup>, 0);
```

Setelah INSERT, **panggil ulang endpoint-nya** dan tunjukkan 200 + satu baris jenis `01`. Jangan
mengklaim pulih hanya karena INSERT sukses.

Hasil terverifikasi (07/12/2026, proyek `R-202611241518195443354`): sebelum reparasi 404
`"Data nib kbli tidak ditemukan!"`; sesudah INSERT endpoint balik **200** dengan 4 baris — 3 baris
`jenis 06` ("Satu Lini Produksi/Jasa") + 1 baris hasil INSERT `jenis 01` ("Kegiatan Usaha Utama",
kbli `15201`). Bentuk response: `data[].{id_nib_kbli, kbli, jenis_kegiatan_usaha,
jenis_kegiatan_usaha_uraian, kbli_uraian, ruang_lingkup}`.

Verifikasi cepat memakai sesi login yang sudah ada (tanpa menyalin token ke chat):

```js
// di dalam halaman beranda/perizinan yang sudah login (browser)
const r = await fetch('https://api-stg.oss.go.id/stg/v2/izin/proyek/dataTableDataUsaha', {
  method:'POST',
  headers:{'content-type':'application/json','authorization':'Bearer '+TOKEN,'user_key':'<user_key>'},
  body: JSON.stringify({id_proyek:'<R-…>'})
});
await r.json();   // 404 "Data nib kbli tidak ditemukan!" = relasi masih putus
```

Token JWT dari cURL user hampir selalu sudah expired (respons `401`, bukan 404) — login ulang dulu,
ambil token dari localStorage, baru reproduksi.

## Pitfalls

- **Salah kolom = false negative.** `id_proyek`, `id_nib_kbli`, `id_nib_kbli_satu_lini`, dan
  `id_permohonan` saling tertukar; tiket/QA sering menyebut satu nama untuk nilai yang tersimpan di
  kolom lain. Cek `information_schema.columns` sebelum menyimpulkan "data tidak ada".
- **404 punya dua arti.** Selalu kutip `message`; "404" saja tidak bisa dibedakan antara proyek tidak
  ada dan nib_kbli tidak ada.
- **Retry pengguna menumpuk baris.** Setiap klik "Tambah Bidang Usaha" yang gagal bisa menambah baris
  `t_nib_kbli_satu_lini` dengan kbli sama dan `urutan_lini` terus naik — hitung duplikat, jangan
  laporkan sebagai "banyak bidang usaha".
- **Jangan menyimpulkan isi dari label UI** (mis. status yang tampil) — cocokkan ke baris DB.
