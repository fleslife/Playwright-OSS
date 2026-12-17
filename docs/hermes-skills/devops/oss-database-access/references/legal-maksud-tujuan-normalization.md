# Rapih-rapih `t_legal_maksud_tujuan` (daftar Bidang Usaha per akun)

Tabel ini yang dibaca dropdown **Bidang Usaha** di FE, satu baris per KBLI per akun (`id_akta`). Permintaan khasnya: "rapihkan kolom X di akun Y" / "isi yang NULL" / "perbaiki judul yang belum sesuai".

## Sumber nilai tiap kolom

| Kolom | Diisi dari |
|---|---|
| `kbli_2020` | kode ber-versi: `46100` (2020) atau `46100v2025` |
| `kbli` | **harus NULL** — kolom warisan OSS lama; pindahkan isinya ke `kbli_2020`, jangan dipakai untuk kode baru |
| `kbli_judul` | `m_kbli.judul` baris yang `kode = kbli_2020` |
| `maksud_kbli` | `left(m_kbli.kategori,1)` dari baris `kbli_2020` (`Cv2025` → `C`) |
| `tujuan_kbli` | `left(kbli_2020,2)` (golongan 2 digit) |
| `maksud_uraian` | `m_kbli.judul` baris **kategori** (`Iv2025` → "Aktivitas Penyediaan Akomodasi") |
| `tujuan_uraian` | `m_kbli.judul` baris **golongan** (`56v2025` → "Aktivitas Penyediaan Makanan dan Minuman…") |
| `maksud_kbli_2020`, `tujuan_kbli_2020` | derivasi yang sama dari `regexp_replace(kbli_2020,'v2025$','')` |
| `flag_migrasi` | `N` untuk baris baru/aplikasi, `Y` menandai baris hasil migrasi 2020 |
| `id_maksud_tujuan` | `left(id_akta,14) || '-' || kode` (varchar(25)); akta pendek dipakai utuh (`399692-06202v2025`). Bila user minta format seragam per akun: `<username>-<kbli_2020>` (lihat "Rename id massal") |
| `tipe_kegiatan_kbli` | `oss_rba_master.m_table` grup `tipe_kegiatan_kbli`: `01` Utama, `02` Pendukung, `03` Tambahan. Masternya ada, tapi pembagian per KBLI adalah keputusan bisnis — jangan isi `01` untuk semua baris tanpa persetujuan user |
| `id_cv`, `id_cv_usaha` | **tidak ada master.** Kedua nama kolom hanya muncul di salinan `t_legal_maksud_tujuan` (`oss_rba_perizinan`, `_log`, `_temp`, `oss_db`); tidak ada tabel referensi maupun entri `m_table` bergrup `cv`. Warisan OSS lama — laporkan sebagai tak bersumber dan biarkan NULL/`0` |

## Pindah `kbli` → `kbli_2020`: judulnya tidak ikut pindah

Saat `kbli` (legacy) dan `kbli_2020` sama-sama terisi, memindahkan `kbli` → `kbli_2020` mengubah **kodenya** tetapi `kbli_judul` tetap judul milik kode lama — dan bila kode baru tidak ada di master, tidak ada yang bisa mengoreksinya otomatis (terukur: baris `kbli=53103` / `kbli_2020='68111'` berakhir sebagai kode `53103` dengan judul *Real Estat Yang Dimiliki Sendiri Atau Disewa* milik `68111`, sementara `53103` tidak ada di `m_kbli`).

Jadi sesudah pemindahan, jalankan pemeriksaan ini dan laporkan hasilnya:

```sql
SELECT t.kbli_2020, t.kbli_judul
FROM oss_rba_perizinan.t_legal_maksud_tujuan t
LEFT JOIN oss_rba_master.m_kbli m ON m.kode = t.kbli_2020
WHERE t.id_akta = '<id_akta>' AND t.kbli_2020 IS NOT NULL AND m.kode IS NULL;
```

Tawarkan dua penyelesaian per baris, jangan pilih sendiri: (a) kembalikan `kbli_2020` ke kode asal yang judulnya cocok, atau (b) hapus barisnya bila kode tersimpan memang tidak eksis di master (kode seperti itu tidak bisa dipakai dropdown FE). Baris level kategori (`kbli_2020 IS NULL`) bukan temuan — jangan diikutkan.

## Join ke master: master bukan hanya kode 5 digit

`m_kbli` menyimpan seluruh hierarki: **kategori** (`A`, `Av2025`), **golongan** (`47v2025`), **subgolongan** (`101v2025`), dan **kode 5 digit** (`46100`, `46100v2025`). Jadi:

- Batasi join dengan regex `m.kode ~ '^[0-9]{5}(v2025)?$'`.
- **Jangan pakai `length(m.kode) >= 6`** untuk membuang baris kategori/golongan — kode versi 2020 panjangnya 5 digit dan ikut terbuang, hasilnya ratusan baris tetap NULL padahal ada di master (gejala: `maksud_kbli`/`tujuan_kbli` NULL hanya untuk kode tanpa sufiks `v2025`).
- **Huruf kategori bergeser di v2025** untuk golongan 61–82 (2025: `Kv2025` telekomunikasi, `Lv2025` keuangan, `Mv2025` real estat, `Nv2025` profesional). Karena itu maksud harus diambil dari baris master, bukan diturunkan dari 2 digit pertama kode.
- Beda versi juga bisa mengubah judul (`38302` 2020 "Bukan Logam" vs 2025 "Plastik") dan sebagian kode hanya ada di 2025 — baris tanpa padanan 2020 bukan cacat; `maksud_kbli_2020`/`tujuan_kbli_2020` NULL di sana memang final.

## Placeholder judul

Nilainya bukan hanya satu: `Add manual by QA` **dan** `Add manual by PO` (juga muncul di `uraian` sebagai `Add manual by QA with AI`). Filter dengan `kbli_judul ILIKE '%manual by%'`, jangan `'%manual by QA%'` — varian PO lolos dan tetap tampil sebagai judul palsu.

## Verifikasi setelah perapian (selalu jalankan)

```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE maksud_kbli IS NULL)   AS maksud_null,
       count(*) FILTER (WHERE tujuan_kbli IS NULL)   AS tujuan_null,
       count(*) FILTER (WHERE kbli_judul IS NULL)    AS judul_null,
       count(*) FILTER (WHERE maksud_uraian IS NULL) AS maksud_uraian_null,
       count(*) FILTER (WHERE kbli IS NOT NULL AND kbli <> '') AS kbli_lama,
       count(*) FILTER (WHERE flag_migrasi = 'Y')    AS flag_y
FROM oss_rba_perizinan.t_legal_maksud_tujuan WHERE id_akta = '<id_akta>';

-- uji kebenaran, bukan sekadar keterisian
SELECT count(*) AS terjoin,
       count(*) FILTER (WHERE t.maksud_kbli IS DISTINCT FROM left(m.kategori,1)) AS maksud_beda,
       count(*) FILTER (WHERE t.tujuan_kbli IS DISTINCT FROM left(m.kode,2))     AS tujuan_beda
FROM oss_rba_perizinan.t_legal_maksud_tujuan t
JOIN oss_rba_master.m_kbli m ON m.kode = t.kbli_2020
WHERE t.id_akta = '<id_akta>' AND m.kode ~ '^[0-9]{5}(v2025)?$';
```

`maksud_beda = 0` adalah bukti yang diminta user. Kalau ada 1–2 sisa, perbaiki baris itu dengan `UPDATE ... SET` literal (lolos guard) dan sebutkan id-nya.

## Duplikat (sering diminta setelah perapian)

Pola id menunjukkan asal baris — tidak ada kolom audit siapa pun:

| pola `id_maksud_tujuan` | asal |
|---|---|
| `KBLI` + 16 hex | aplikasi/seed bulk; `created` identik sampai mikrodetik |
| `K-<yyyymmddhhmmssmi><kode>` | migrasi bulk lama |
| `<username>-<kode>` / `<id_akta>-<kode>` | insert manual/QA/script |

Setelah perapian, isi kolom antar-baris satu kode biasanya **identik**, jadi yang membedakan hanya `created` + pola id. Audit: `GROUP BY kbli_2020 HAVING count(*) > 1`, lalu tawarkan dua aturan pembersihan (keduanya menghapus jumlah baris yang sama, beda penyintas):

- **A — simpan yang tertua** = pendaftaran asli; yang dihapus adalah insert ulang.
- **B — simpan baris format aplikasi (`KBLI…`)** = mengikuti format id terkini.

Sajikan komposisi tiap grup (pola mana + pola mana) sebagai tabel, plus CSV per baris berisi kolom keputusan untuk kedua aturan, lalu **tunggu pilihan user** sebelum DELETE.

**Kecualikan baris anomali dari hapus massal:** bandingkan 5 digit di ekor id dengan `kbli_2020` (baris `KBLI…` tidak punya semantik kode, lewati). Ketidakcocokan = kode tersimpan salah, mis. `pandu2257-03111` duduk di `02103v2025` atau `K-…1585441` di `85541v2025` — periksa satu per satu, jangan ikut disapu.

Setelah user memilih aturan, eksekusi hapusnya sebagai statement `DELETE … WHERE id_akta='…' AND id_maksud_tujuan IN ('…','…')` (±170–330 id per statement) dan laporkan `affected_rows` per statement; `count(*) - count(DISTINCT kbli_2020) = 0` adalah bukti duplikat habis.

## Rename id massal ke `<username>-<kbli_2020>`

Format yang diminta user untuk baris milik satu akun: `pandu2257-68111v2025` (v2025) / `pandu2257-68111` (v2020) — id diturunkan langsung dari `kbli_2020`, panjang maks 20 karakter.

1. **Dedupe dulu, rename belakangan.** Selama satu kode masih punya 2–3 baris, rename pasti gagal `duplicate key`: semuanya menuju id yang sama. Urutannya hapus duplikat → verifikasi `count(*) = count(DISTINCT kbli_2020)` → baru rename.
2. Rename dua tahap dalam satu `dbx_execute_batch` (transaksi): `SET id_maksud_tujuan = 'tmp.' || kbli_2020` lalu `SET id_maksud_tujuan = '<username>-' || kbli_2020`. Ekspresi `||` tanpa subquery lolos guard; dua tahap menghindari tabrakan dengan id lama yang belum diproses.
3. Verifikasi: `count(*)`, `count(*) FILTER (WHERE id_maksud_tujuan = '<username>-' || kbli_2020)` harus sama; `count(*) FILTER (WHERE id_maksud_tujuan NOT LIKE '<username>-%')` = 0; `count(DISTINCT id_maksud_tujuan)` = total; `max(length(id_maksud_tujuan))` di bawah 25.
4. Sebutkan efek sampingnya: baris ber-id tidak sinkron (id menunjuk kode lain) ikut terkoreksi sendiri karena id sekarang diturunkan dari `kbli_2020`.
