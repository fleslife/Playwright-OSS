# Elemen data satu proyek (review "minta informasi KBLI, risiko, izin, dll")

Dipakai saat user menyebut satu `R-…`/`I-…` lalu minta gambaran lengkapnya. Prinsipnya: **satu query per topik**, semuanya ber-anchor pada primary key (`id_proyek`, `id_permohonan_izin`). Jangan menggabungkan semuanya dalam satu JOIN lebar — `t_nib_kbli`, `t_nib_proyek_produk`, dan `t_permohonan_izin` masing-masing fan-out, jadi join bersamaan menduplikasi baris dan/atau menembus timeout 60 s.

## 1. Header proyek + lokasi

```sql
SELECT p.id_proyek, p.nama_proyek, p.status, p.status_proyek, p.versi,
       p.id_proyek_lokasi, p.luas_tanah, p.satuan_luas_tanah,
       p.id_komitmen_lokasi, p.created,
       l.alamat_usaha, l.proyek_daerah_id, l.flag_kawasan, l.jenis_kawasan,
       l.kawasan, l.flag_rdtr
FROM oss_rba_perizinan.t_nib_proyek p
LEFT JOIN oss_rba_perizinan.t_nib_proyek_lokasi l ON l.id_proyek_lokasi = p.id_proyek_lokasi
WHERE p.id_proyek = 'R-…';
```

- **`luas_tanah`/`satuan_luas_tanah` ada di `t_nib_proyek`, bukan di lokasi.** `l.luas_tanah` gagal `column l.luas_tanah does not exist` (hint ke `p.luas_tanah`). Yang di lokasi: `alamat_usaha`, `proyek_daerah_id`, `kawasan`, `jenis_kawasan`, `flag_kawasan`, `flag_rdtr`, `polygon`.
- Label yang perlu diterjemahkan: `status` = `step_proyek_v2` (bukan grup `status`); satuan `01` = M² (`m_table.grup='satuan_luas_tanah'`); `jenis_proyek` dari `m_table.grup='jenis_proyek'` (`01` Utama, `02` Pendukung, `04` Perluasan, `06` Satu Lini Produksi/Jasa).

## 2. KBLI + judul + ruang lingkup

```sql
SELECT k.kbli, m.judul, k.jenis_kegiatan_usaha, k.id_ruang_lingkup, k.kbli_child,
       rl.uraian AS ruang_lingkup, rl.sektor, rl.jenis_proyek AS jenis_proyek_rl,
       rl.flag_skpbki, rl.flag_tanpa_kkpr, rl.flag_tanpa_pd, rl.flag_aktif,
       k.flag_migrasi
FROM oss_rba_perizinan.t_nib_kbli k
LEFT JOIN oss_rba_master.m_kbli m ON m.kode = k.kbli
LEFT JOIN oss_rba_master.m_kbli_ruang_lingkup rl ON rl.id_ruang_lingkup = k.id_ruang_lingkup
WHERE k.id_proyek = 'R-…' AND k.flag_cabut IS DISTINCT FROM 'Y'
ORDER BY k.kbli;
```

- Master ruang lingkup bernama **`m_kbli_ruang_lingkup`** — `oss_rba_master.m_ruang_lingkup` **tidak ada**.
- Kolom `jenis_proyek` di master itu berupa **JSON array kode** (`["01","02","04"]`) = proyek yang boleh memakai KBLI/lingkup tersebut; `flag_skpbki='Y'` menandai KBLI yang lahir dari jalur SKPBKI (cocok dipakai untuk menjelaskan proyek bernama "…SKPBKI…").
- **`t_nib_kbli.jenis_kegiatan_usaha` kadang berisi kode `jenis_proyek`, bukan kode grupnya.** Grup `jenis_kegiatan_usaha` hanya `01` Utama / `02` Pendukung / `07`–`08` WIUP; nilai seperti `06` (= *Satu Lini Produksi/Jasa* di grup `jenis_proyek`) adalah data finding — laporkan apa adanya, sebutkan kode itu tidak ada di master grupnya, dan jangan diterjemahkan sebagai "Tambahan".

## 3. Risiko per skala usaha

```sql
SELECT r.kbli, r.kd_skala_usaha, r.kd_resiko,
       (SELECT mt.uraian FROM oss_rba_master.m_table mt
         WHERE mt.grup = 'kd_skala_usaha' AND mt.kode = r.kd_skala_usaha) AS skala
FROM oss_rba_master.m_kbli_resiko r
WHERE r.kbli = ANY(ARRAY['15201v2025','15202v2025'])
ORDER BY r.kbli, r.kd_skala_usaha;
```

`m_kbli_resiko` **menerima kode ber-`v2025`** apa adanya (barisnya ada dua set: `15201` dan `15201v2025`). Tabel ini **tidak punya kolom `versi`** — versi melekat pada nilai `kbli`. Jawab sebagai tabel skala → kode (`R`/`MR`/`MT`/`T`), bukan satu angka, karena satu KBLI punya 4 baris skala.

## 4. Produk

```sql
SELECT id_produk, kbli, id_nib_kbli, jenis_produksi, kapasitas, satuan,
       id_kbli_ta, tipe_cakupan, komoditas, id_proyek_satu_lini
FROM oss_rba_perizinan.t_nib_proyek_produk
WHERE id_proyek = 'R-…' ORDER BY created;
```

`satuan` sering NULL pada data uji; `komoditas` JSON `{"value":[],"flag_disable":false}` = belum dipilih. `id_proyek_satu_lini` terisi = proyek satu lini (berpasangan dengan `jenis_proyek='06'`).

**Kalau titik masuknya sebuah izin (`I-…`), bukan `id_proyek`:** `t_permohonan_izin.id_produk` hampir
selalu NULL — produknya ada di `t_nib_proyek_produk` dan dihubungkan lewat `id_proyek`. Sekalian
bawa `id_lic` + `m_izin.nama_dokumen` karena pertanyaan biasanya berbunyi "id_produk dari izin/proyek X":

```sql
SELECT i.id_permohonan_izin, i.id_lic, mi.nama_dokumen, i.status_respon,
       i.id_proyek, p.id_produk, p.kbli, p.jenis_produksi, p.kapasitas, p.satuan, p.created
FROM oss_rba_perizinan.t_permohonan_izin i
LEFT JOIN oss_rba_master.m_izin mi ON mi.id_lic = i.id_lic
LEFT JOIN oss_rba_perizinan.t_nib_proyek_produk p ON p.id_proyek = i.id_proyek
WHERE i.id_permohonan_izin = 'I-…'   -- atau: WHERE p.id_proyek = 'R-…' untuk arah sebaliknya
ORDER BY p.created;
```

- **Satu produk fan-out ke setiap izin proyek itu.** Query arah `id_proyek` untuk satu proyek dengan 4
  izin mengembalikan 4 baris ber-`id_produk` sama (Sertifikat Standar, SPPL, Persetujuan Lingkungan,
  PKKPR) — itu bukan duplikat: laporkan "1 produk, N izin" dan jangan dedupe `id_produk` tanpa
  menyebutkan jumlah izinnya.
- `id_produk` juga dipakai tabel produk modul lain (`t_permohonan_ia_proyek_produk`,
  `t_permohonan_ta_proyek_produk`, `t_permohonan_th_investasi_produk`) — kalau kode izinnya IA/TA/TH,
  cari di sana, bukan di `t_nib_proyek_produk`.

## 5. Izin + nama dokumen + label status

```sql
SELECT i.id_permohonan_izin, i.id_lic, mi.nama_dokumen, i.jenis_perizinan,
       i.status_respon, i.status_ds, i.tgl_terbit, i.tgl_terbit_oss, i.flag_perpanjangan,
       coalesce(
         (SELECT d.uraian_keterangan FROM oss_rba_master.m_izin_keterangan_status_respon d
           WHERE d.id_lic = i.id_lic AND d.status_respon = i.status_respon LIMIT 1),
         (SELECT s.uraian_respon_pelaku_usaha FROM oss_rba_master.m_status_respon_detail s
           WHERE s.id_lic = i.id_lic AND s.status_respon = i.status_respon LIMIT 1)
       ) AS status_uraian
FROM oss_rba_perizinan.t_permohonan_izin i
LEFT JOIN oss_rba_master.m_izin mi ON mi.id_lic = i.id_lic
WHERE i.id_proyek = 'R-…'
ORDER BY i.created;
```

- Nama dokumen ada di **`m_izin.nama_dokumen`** — `m_izin.nama_izin` tidak ada.
- **`flag_webform` hanya ada di `t_permohonan_izin` (per izin), tidak di `t_nib_proyek`.** Pertanyaan
  berbentuk "flag_webform dari R-…" harus dijawab dengan **seluruh izin proyek itu** (satu baris per
  `I-…` + `id_lic` + `nama_dokumen`), bukan satu nilai: satu proyek lazim punya 4 izin dan keempatnya
  bisa `Y` semua (diproses lewat webform, bukan integrasi API instansi). `SELECT flag_webform FROM
  t_nib_proyek` gagal `column does not exist` — jangan menebak nama kolom proyek, cari dulu di
  `information_schema.columns WHERE column_name='flag_webform'`.
- `jenis_perizinan` dari `m_table.grup='jenis_perizinan'`: `K02` Persyaratan Dasar (PKKPR Darat, SPPL), `K03` UMKU, `K05` Pra-Persyaratan Dasar (mis. *Pengecualian Berlokasi di Kawasan Industri*).
- Label `status_respon` **tidak selalu ada**: `m_izin_keterangan_status_respon` hanya mengisi beberapa `id_lic` (banyak yang 0 baris), jadi jatuhkan ke `m_status_respon_detail`, dan bila keduanya kosong katakan kodenya belum berlabel untuk `id_lic` itu.
- Kalau `t_permohonan_izin` mengembalikan 0 baris untuk sebuah `I-…`, jangan simpulkan id salah — cek `oss_rba_perizinan_log.hist_t_permohonan_izin` (`dt_deleted`).

## Pitfalls

- **"Ada berapa KBLI?" = `count(DISTINCT kbli)`.** `t_nib_kbli` menyimpan satu baris per proyek/KBLI, jadi `count(*)` (atau `count(*) GROUP BY golongan`) menghitung *pemakaian*, bukan jumlah kode — pada satu akun angka baris 1.131 sementara kode uniknya 176 (golongan 10: 297 baris vs 66 kode). Sebut metrik mana yang dipakai ("N kode unik, M baris pemakaian").
- **Kategori industri = dua digit awal `kbli`**: `left(kbli,2)::int BETWEEN 10 AND 33`. Jangan pakai `m_kbli.kategori` untuk filter ini karena nilainya ber-sufiks (`Cv2025`).
- **Penamaan file/laporan**: review elemen proyek biasanya dijawab sebagai beberapa tabel pendek (header, KBLI, risiko, produk, izin) + satu blok "catatan temuan" untuk anomali (kode di luar master, satuan/kapasitas kosong, `flag_kawasan` vs `kawasan` tidak konsisten). Jangan mencampur temuan ke dalam tabel data tanpa kolom khusus.
