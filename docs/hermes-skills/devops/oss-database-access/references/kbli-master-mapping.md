# KBLI master mapping: ruang lingkup → resiko → izin

Untuk pertanyaan jenis "carikan mapping `m_kbli_izin` dan resiko dari `id_ruang_lingkup` <n>". Semua tabel ada di `oss_rba_master`; jangan mulai dari nama KBLI, mulai dari id yang diberikan.

## Rantai

| Langkah | Tabel | Kunci | Kolom yang dipakai |
|---|---|---|---|
| 1 | `m_kbli_ruang_lingkup` | `id_ruang_lingkup` (int, PK) | `kbli`, `uraian` (lingkup: `Seluruh`, `Penunjang`, …), `sektor`, `subklasifikasi`, `flag_aktif`, `id_ruang_lingkup_utama` |
| 2 | `m_kbli_resiko` | `id_ruang_lingkup` (FK, int) | `id_resiko` = `<kbli>-<kd_skala_usaha>-<seq>` (mis. `49296v2025-01-01`), `kd_skala_usaha`, `kd_resiko`, `luas_lahan`/`satuan_luas_lahan`, `jangka_waktu`/`satuan_jangka_waktu`, `masa_berlaku`/`satuan_masa_berlaku` |
| 3 | `m_kbli_izin` | `kbli` + `id_resiko` | `id_lic`, `kbli_child`, `jenis_perizinan`, `sektor`, `id_bidang_spesifik`, `flag_mapping_old`, `flag_hide_kl` |
| 4 | `m_izin` | `id_lic` | `nama_dokumen` (label izin yang dicetak) |

`m_kbli_izin` tidak memakai `id_ruang_lingkup`; ia hanya menyimpan `kbli` dan `id_resiko`. Jadi cakupan satu ruang lingkup dipetakan lewat `m_kbli_resiko`, bukan lewat join langsung ke izin.

## Query inti

```sql
-- 1) ruang lingkup
SELECT id_ruang_lingkup, kbli, sektor, uraian, flag_aktif, subklasifikasi, created_at
FROM oss_rba_master.m_kbli_ruang_lingkup WHERE id_ruang_lingkup = :id;

-- 2) resiko per ruang lingkup
SELECT id_resiko, kbli, kd_skala_usaha, kd_resiko, luas_lahan, satuan_luas_lahan,
       jangka_waktu, satuan_jangka_waktu, masa_berlaku, satuan_masa_berlaku
FROM oss_rba_master.m_kbli_resiko WHERE id_ruang_lingkup = :id ORDER BY id_resiko;

-- 3) izin untuk kbli tersebut (dua bentuk kode: versioned dan tidak)
SELECT i.kbli, i.kbli_child, i.id_resiko, i.id_lic, i.jenis_perizinan, i.sektor,
       i.id_bidang_spesifik, i.flag_mapping_old, iz.nama_dokumen
FROM oss_rba_master.m_kbli_izin i
LEFT JOIN oss_rba_master.m_izin iz ON iz.id_lic = i.id_lic
WHERE i.kbli = '<kbli v2025>' OR split_part(i.kbli, 'v', 1) = '<kode 2020>'
ORDER BY i.id_resiko, i.id_lic;
```

Label kode dari `oss_rba_master.m_table` (`grup`/`kode`/`uraian`), bukan dari tebakan: `kd_resiko` `MR` = *Menengah Rendah*, `kd_skala_usaha` `01` = *Usaha Mikro*. Judul KBLI dari `m_kbli.judul` (`kode = '<kbli>'`).

## Aturan jawaban

- **Buktikan id ada di environment yang ditanyakan.** Staging bisa lebih maju dari Production: `id_ruang_lingkup = 34576` hanya ada di `oss_rba_test` (created beberapa hari sebelumnya) sementara `max(id_ruang_lingkup)` Production = 34573. Jawab dengan menyebut environment dan, bila beda, nilai maksimum di environment lain sebagai bukti bahwa barisnya belum dipromosikan.
- **`m_kbli_izin` kosong = mapping izin belum dibuat, bukan "tidak ada izin".** Sebelum menyimpulkan, coba tiga bentuk pencarian dan sebutkan ketiganya: `kbli = '<kbli>'`, `kbli = '<kode tanpa v2025>'`, dan `id_resiko LIKE '<kode>%'`. Bila semuanya 0 baris, laporkan sebagai temuan data (KBLI sudah punya ruang lingkup + resiko tetapi mapping `m_kbli_izin` belum diisi) dan tawarkan KBLI sekitarnya sebagai pembanding pola mapping.
- Satu ruang lingkup bisa punya banyak baris resiko (satu per skala usaha) dan satu `id_resiko` bisa punya banyak `id_lic`. Jangan meringkas "1 ruang lingkup = 1 izin" — hitung per `id_resiko` dan sebutkan jumlahnya.
- Ruang lingkup `uraian` (`Seluruh` vs turunan) menentukan cakupan usaha; bila yang ditanya hanya satu `id_ruang_lingkup`, jangan mencampurnya dengan kembaran `id_ruang_lingkup_utama` miliknya.
