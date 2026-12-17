---
name: oss-terbitkan-kkpr
description: "Terbitkan KKPR Darat via receiveLicenseKKPR + verifikasi."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, kkpr, pkkpr, api, staging, terbitkan, izin]
    category: devops
    related_skills: [oss-database-access, oss-actor-lookup, oss-workflow-step-timer]
---

# Terbitkan KKPR Darat / KKPR Penilaian lewat API

## When to Use

User says **"Terbitkan KKPR Penilaian id_proyek R-…"**, "terbitkan izin darat", "panggil receiveLicenseKKPR".
Istilah user untuk `id_lic = 056000000002` (master `m_izin.nama_dokumen` = **"PKKPR Darat"**, `jenis_perizinan='K02'`):
**KKPR Darat / KKPR Penilaian / Izin Darat / PKKPR (Persetujuan KKPR Penilaian)** — semuanya endpoint yang sama.

Skenario "Penguasaan Lahan **Ya** + **bukan** kondisi tertentu" berakhir sebagai **Persetujuan KKPR Penilaian**, diterbitkan dengan
`kd_status = 50`. (Penguasaan Lahan Ya + kondisi tertentu = `58`, lihat skill `oss-workflow-step-timer`.)

## Endpoint (terverifikasi dari mesin QA)

```text
POST https://api-stg.oss.go.id/stg/v1/kl/rba/receiveLicenseKKPR
headers: user_key: f9c53f291ab3b47251ef5b001b4f6dcc   +   Content-Type: application/json
```

- Host resolve ke IP internal (`10.2.238.x`) — tool pengambil URL/context akan memblokirnya sebagai "private network", tapi `curl` dari `terminal` jalan normal.
- **Cookie sesi TIDAK perlu.** `OPTIONS` tanpa header = 403; `OPTIONS` + `user_key` = 200; `POST {}` = 400 `{"responreceiveLicenseKKPR":{"kode":400,"keterangan":"Parameter tidak ditemukan","dataNIB":{}}}`. Jadi cukup `user_key`.

**Respons sukses (terukur 2026-12-10, `I-202612101157319973141`):**

```json
{"responreceiveLicenseKKPR":{"kode":200,"keterangan":"Sukses","nomor_izin":"10122610313217001"}}
```

**Efek terukur di DB setelah POST** (status awal `00`): `t_permohonan_izin` → `status_respon` `50`, `status_final` `01`,
`tgl_terbit` dan `tgl_terbit_oss` = tanggal eksekusi, `tgl_respon` = **jam server saat request diproses** — bukan salinan
`tgl_status` (terukur dua kali: payload `15:32:35` tersimpan `15:32:36`, sedangkan baris log terbentuk `15:32:38`; run lain
kebetulan sama persis, jadi jangan klaim `tgl_respon` = `tgl_status`), `updated` bergerak ~3 detik setelah POST.
Baris `t_izin_pkkpr` lokasi itu ikut ter-`updated` walau
`status` tetap `00` dan `status_kkpr` `99`. **`nomor_izin` dari respons tidak tersimpan di `t_permohonan_izin.nomor`
(kolom itu berisi nama proyek) dan `t_izin_pkkpr.nomor_dokumen_oss` tetap NULL** — laporkan `nomor_izin` sebagai nilai
dari respons saja, jangan mengklaim tersimpan di DB.

Penanda sukses yang dipakai user tetap **`status_respon = 50` dibaca dari DB**, bukan kode HTTP/body.

## Procedure

1. **Turunkan seluruh body dari `id_proyek`** (staging `oss_rba_test`, DBX connection `8981dad1-c89b-4a0d-8ca2-5d7fe76f56ba`):

```sql
SELECT i.id_permohonan_izin AS id_izin, i.id_proyek_lokasi,
       i.id_permohonan AS oss_id, trim(n.nib) AS nib,
       i.status_respon, i.tgl_terbit, i.tgl_terbit_oss, p.status AS status_proyek
FROM oss_rba_perizinan.t_permohonan_izin i
JOIN oss_rba_perizinan.t_nib n ON n.id_permohonan = i.id_permohonan
JOIN oss_rba_perizinan.t_nib_proyek p ON p.id_proyek = i.id_proyek
WHERE i.id_proyek = '<R-…>' AND i.id_lic = '056000000002';
```

Verifikasi contoh (proyek `R-202612092040506566888`): `I-202612092049532092685` / `L-202603111344555978262` /
`P-202012161013480797397` / nib `254010211968` (akun `pandu2257`) — cocok dengan curl Postman user.

**Kalau hasilnya 0 baris:** izinnya belum ada → jangan kirim API, lapor bahwa proyek belum punya baris `t_permohonan_izin`
(`id_lic='056000000002'`) dan izin harus dibuat lewat flow FE dulu. Kalau akun lain yang diminta, `nib`/`oss_id`
ikut dari join ini (jangan pakai hardcode pandu2257) — cek `website`/`username` bila perlu memastikan pemilik.

2. **Kalau `status_respon` sudah `50` → JANGAN kirim, lapor apa adanya** (aturan user: sudah terbit). Sebut nilai
`status_respon`, `tgl_terbit`, `tgl_terbit_oss`, dan `status_proyek`-nya.

3. **Ambil `data_teknis` dari `t_izin_pkkpr`** — dicari lewat **`id_proyek_lokasi`**, bukan `id_proyek`
(baris PKKPR milik lokasi dan dipakai bersama proyek lain; di contoh nyata `id_proyek`-nya beda).

| field body | kolom sumber | catatan |
| --- | --- | --- |
| `luas` | `luas_tanah_disetujui` | 487713.44 |
| `satuan_luas_tanah` | `satuan_luas_tanah` | `'01'` |
| `jenis_peruntukan` | `jenis_peruntukan` | |
| `persyaratan_pelaksanaan_kegiatan` | `persyaratan_pelaksanaan` | |
| `jaringan_utilitas_kota` | `jaringan_utilitas_kota` | |
| `indikasi_program_pemanfaatan_ruang` | `indikasi_program_pemanfaatan_ruang` | |
| `koefisien_dasar_bangunan_list` / `_lantai_` | `koefisien_*_list::text` | kolom `json` — cast ke text lalu jadikan array |
| `garis_sempadan_bangunan` | `garis_sempadan_bangunan_minimum` | JSON `{"":12}` → ambil angkanya |
| `jarak_bebas_bangunan` | `jarak_bebas_bangunan_minimum` | numeric |
| `koefesien_dasar_hijau_minimum` | `koefisien_dasar_hijau_minimum` | JSON `{"":2.9}` |
| `koefesien_tapak_basement_maksimum` | `koefisien_tapak_basement_maksimum` | JSON `{"":5}` |
| `koefesien_dasar_bangunan` / `_lantai_bangunan` (angka tunggal) | `koefisien_*_maksimum` | sering NULL → pakai default `0` |

Kolom yang NULL di DB **ambil nilai default template** (jangan kirim null/0 hasil karangan). `polygon`/`polygon_batas_bidang`
tidak dipakai body ini.

4. **`koordinat` tidak bisa diturunkan dari DB** untuk lokasi baru: `oss_rba_services.t_upload_file` (kolom `path`, `nama_file_asli`,
`str_key`=P-…, `str_subkey`=L-…) sering 0 baris untuk `L-…`, dan path di template milik proyek lain yang lebih tua.
Pertahankan nilai default template — jangan mengarang path. **`url_peta` dikirim kosong (`""`)** — user meminta URL lampiran peta
bawaan template (PDF tataruang proyek lama) tidak dipakai lagi; `url_keterangan_peta` tetap `"test"` selama belum ada arahan lain.

5. **`tgl_status` = `now()` WIB** (`TZ=Asia/Jakarta date '+%F %T'`), bukan tanggal template. **`keterangan` = `"DISETUJUI by AI"`**
   — ini **hanya konvensi milik user saat testing**, bukan nilai baku produk. Ia tersimpan di
   `oss_rba_perizinan_log.t_permohonan_izin_log_respon.keterangan`, tapi **jangan dipakai sebagai patokan** untuk
   menyimpulkan jalur mana yang dipakai: di real case teksnya bisa berbeda. Untuk audit, andalkan `status_respon`,
   `flag_webform`, dan `app_name` di `izin_col_logs`.
   `kd_izin` `056000000002`, `kd_status` `50`, `detail_kd_status` `0`, `persetujuan` `50` tetap.

6. **Kirim** dengan `curl` (body lengkap: `templates/receive-license-kkpr.json`):

```bash
curl -sS -X POST 'https://api-stg.oss.go.id/stg/v1/kl/rba/receiveLicenseKKPR' \
  -H 'user_key: f9c53f291ab3b47251ef5b001b4f6dcc' -H 'Content-Type: application/json' \
  --data @body.json -w '\nhttp=%{http_code}\n'
```

Bangun body dengan Python (`json.dumps`) dan tulis ke file scratch, jangan menyusun JSON panjang di satu baris shell —
path geojson dan list KDB/KLB mengandung karakter yang mudah merusak quoting.

7. **Verifikasi wajib dari DB, bukan dari respons:** baca ulang `t_permohonan_izin` (`status_respon`, `tgl_terbit`,
`tgl_terbit_oss`, `updated`) + `t_izin_pkkpr.id_komitmen_pkkpr`/`status` untuk lokasi itu, dan laporkan sebelum → sesudah.
Kalau body menjawab sukses tapi `status_respon` masih bukan `50`, katakan itu dan jangan mengklaim terbit.

## Otomasi dari spec Playwright API (terbukti 15 Des 2026)

Endpoint ini juga bisa dipanggil dari spec API (`tests/Staging_API/*.spec.js`) tanpa browser:

- **Header cukup `user_key`** (tanpa `authorization: Bearer`, tanpa cookie) — pakai
  `api.post("/stg/v1/kl/rba/receiveLicenseKKPR", { headers: { user_key, "content-type": "application/json" } })`.
- **`nib` diambil dari respons `POST /stg/v1/izin-read/main/getDetailPermohonan`** (body `{}` cukup).
  Nilainya **bersarang** di dalam objek data, bukan `data.nib` → cari rekursif dengan `nib` sebagai kunci,
  lalu `trim()` (bpchar punya spasi ekor).
- `data_teknis` tidak tersedia lewat API → tulis sebagai konstanta default dari baris `t_izin_pkkpr`
  lokasi uji (jenis_peruntukan `industri`, persyaratan `Diizinkan-Terbatas-Bersyarat`, gsb 12,
  jarak_bebas 2, KDH 2.9, KTB 5, list KDB/KLB `[]`), `luas` dari `luas_tanah` lokasi.
- `tgl_status` = WIB saat eksekusi; `nama_status`/`nip_status` kosong → DB menyimpan `ttd_nama='-'`.
- Verifikasi di spec: `detailPerizinan` → `status.code` harus berubah `00` → **`50` ("Disetujui")**.
- Jangan assert PDF di status 50 (cetak masih 500 "tangan digital" karena belum TTE).

## Field penandatangan: `nama_status` / `nip_status`

Bukan label status (label ada di `kd_status`); keduanya **identitas pejabat yang mengesahkan** status final dari K/L,
dan backend memakainya sebagai penandatangan pada baris izin.

| payload | padanan DB (terbukti) |
| --- | --- |
| `nama_status` | `oss_rba_perizinan.t_permohonan_izin.ttd_nama` + mirror `oss_rba_perizinan_log.t_permohonan_izin_log_respon.ttd_nama` |
| `nip_status` | `t_permohonan_izin.ttd_nip` + mirror `log_respon.ttd_nip` (**terbukti** 2026-12-10 15:32: `198001012005011001` tersimpan apa adanya) |
| – | `t_permohonan_izin.ttd_jabatan` tidak punya field payload, tetap NULL |

Bukti: `I-202612101157319973141` dengan `nama_status="TestNamaStatus"` → `ttd_nama='TestNamaStatus'`, `updated` 15:22:05 =
`created` baris log-nya; lalu `nama_status="Hermes NIP Test"` + `nip_status="198001012005011001"` → kedua kolom terisi
persis, `keterangan="DISETUJUI by AI"` ikut tersimpan di baris log baru. Kirim kosong → backend menyimpan `'-'` (bukan NULL).
`ttd_nama_instansi_penerbit` terisi **nama proyek**
(quirk yang sama dengan kolom `nomor`) — jangan kira itu nama instansi.

Master jalur FE/TTE (bukan padanan payload, tapi sumber nama/NIP saat alur normal): `oss_rba_master.m_ttd`
(`id_pejabat`, `nip`, `nama`, `jabatan`, `eselon`) ⨝ `oss_rba_master.m_ttd_izin` (`id_lic` → `id_pejabat`, `id_kewenangan`),
plus akun tanda tangan `oss_rba_perizinan.t_ds_user` (`nip`, `username_ds`, `passphrase`). **`m_ttd_izin` tidak punya baris untuk
`056…`** (prefix terdaftar hanya `032`, `060`, `025`, `090`, `065`) — PKKPR Darat memang tidak ditandatangani pejabat `m_ttd`,
melainkan lewat gateway TTE (log awal berisi `ttd_nama='Gateway Taru'`). `m_izin_pejabat_nomelatur` = nomenlatur instansi
penerbit (`instansi`, `pejabat`, `alamat`), **tanpa kolom NIP** — jangan pakai sebagai sumber `nip_status`.

## Cara melaporkan hasil

User menjalankan manual lewat Postman, jadi **sertakan cURL inline yang bisa langsung di-paste** (Postman: *Import → Raw text*),
bukan hanya bentuk `--data @file`:

- gaya yang dia pakai: `curl --location '…' \` + `--header 'user_key: …' \` + `--header 'Content-Type: application/json' \` +
  `--data '{ … }'` (JSON multi-baris di dalam kutip tunggal, indent 4 spasi, urutan field template);
- **tanpa header `Cookie`** dan **tanpa komentar `//`** (komentar bikin parser `curl -d`/Postman menolak body);
- sebutkan bahwa `tgl_status` di cURL replay masih nilai lama — ganti dulu kalau mau waktu kirim.

Laporan hasil = tabel sebelum → sesudah (`status_respon`, `status_final`, `tgl_respon`, `tgl_terbit`, `tgl_terbit_oss`, `updated`)
plus `nomor_izin` dari respons sebagai temuan (tidak tersimpan di kolom `nomor`).

## Syarat data masuk menu **Perpanjangan KKPR**

Menu Perpanjangan KKPR hanya memuat PKKPR yang memenuhi **semua** syarat berikut:

1. **`t_nib_proyek.status = '07'`** — proyek sudah terbit. Proyek `04` **tidak** muncul walau izinnya `50`.
2. **Masa berlaku habis:** `(tgl_terbit atau tgl_terbit_oss) + 3 tahun <= current_date + 1 hari`.
3. `status_respon = '50'` dan `status_final = '01'`, `flag_perpanjangan = 'N'`.

**Jangan memakai `flag_webform` sebagai syarat masuk menu Perpanjangan.** `flag_webform` adalah **hasil perjalanan KKPR Darat sejak awal** (ditentukan skenario), **bukan** filter menu perpanjangan — nilai `Y`/`N` harus konsisten dengan skenario yang dijalankan, mis.: **KKPR Penilaian → `N`**, **Penguasaan Lahan selain NonKondisi → `Y`**, dst. Memaksakan `N` untuk “supaya masuk menu” adalah kesalahan data.

### Pemetaan skenario → `flag_webform` (sebagian — daftar lengkap menyusul dari user)

| skenario | `flag_webform` |
| --- | --- |
| **KKPR Penilaian** | **`N`** |
| **Penguasaan Lahan selain NonKondisi** | **`Y`** |
| SKPBKI (KBLI Industri) | `N` (dikonfirmasi user) |

Daftar lengkap pemetaan **belum diterima**; user akan mengirimkannya. Jangan mengarang nilai untuk skenario yang belum terdaftar — tanyakan.

| `status_respon` izin | kolom yang diubah |
| --- | --- |
| **`50`** | **`tgl_terbit`** |
| **`58`** | **`tgl_terbit_oss`** |

Set nilainya ke **`(current_date + 1 - interval '3 years')::date`** (untuk 14 Des 2026 → `2023-12-15`), plus `status_final='01'`. Rumus ini membuat `habis_berlaku = current_date + 1` tepat di batas menu; memakai `current_date - interval '3 years'` (`2023-12-14`) juga lolos, tapi user menetapkan **hari ini + 1 dikurangi 3 tahun**. Izin dengan tanggal yang diubah masih hari ini **tidak akan muncul** karena masa berlakunya belum habis.

```sql
-- status_respon 50 → ubah tgl_terbit
UPDATE oss_rba_perizinan.t_permohonan_izin
   SET tgl_terbit = (current_date + 1 - interval '3 years')::date, status_final = '01'
 WHERE id_permohonan_izin = '<I-…>' AND status_respon = '50';

-- status_respon 58 → ubah tgl_terbit_oss
UPDATE oss_rba_perizinan.t_permohonan_izin
   SET tgl_terbit_oss = (current_date + 1 - interval '3 years')::date, status_final = '01'
 WHERE id_permohonan_izin = '<I-…>' AND status_respon = '58';

-- syarat status proyek
UPDATE oss_rba_perizinan.t_nib_proyek
   SET status = '07'
 WHERE id_proyek = '<R-…>' AND status = '04';
```

Cek kelayakan:

```sql
SELECT (coalesce(tgl_terbit, tgl_terbit_oss) + interval '3 years')::date AS habis_berlaku,
       (coalesce(tgl_terbit, tgl_terbit_oss) + interval '3 years')::date <= current_date + 1 AS lolos_menu
FROM oss_rba_perizinan.t_permohonan_izin WHERE id_permohonan_izin = '<I-…>';
```

**Terverifikasi end-to-end:** izin PKKPR `status_respon 50` + `status_final 01` yang proyeknya `status='07'` **muncul** di menu Perpanjangan KKPR setelah `tgl_terbit` digeser ke `(current_date + 1 - interval '3 years')::date` (dengan `tgl_terbit_oss` dibiarkan apa adanya). Izin yang tanggalnya **sudah** digeser tetapi proyeknya masih `04` **tidak** muncul. Maka urutan diagnosis saat data tidak tampil: (1) `t_nib_proyek.status = '07'`, (2) tanggal terbit ≈3 tahun lalu, (3) `status_final`/`flag_perpanjangan`.

Baris di `oss_rba_perizinan_log.t_permohonan_izin_perpanjangan` **bukan** syarat tampilnya menu — baris itu dibuat trigger `t_permohonan_izin_au_perpanjangan` hanya saat `flag_perpanjangan` berubah `P → Y` (aksi ajukan perpanjangan di FE).

### Keadaan izin SETELAH perpanjangan diajukan di FE

Begitu pengguna menekan ajukan perpanjangan, `t_permohonan_izin` berubah (terukur pada izin yang sama):

| kolom | sebelum | sesudah |
| --- | --- | --- |
| `status_respon` | `50` | **`48`** (menunggu persetujuan/penerbitan perpanjangan) |
| `flag_perpanjangan` | `N` | **`P`** |
| **`flag_webform`** | **`N`** | **`Y`** ← backend menulis ini sendiri saat pengajuan |
| `updated` | — | waktu klik di FE |

- **Aksi perpanjangan memaksa `flag_webform='Y'`** walau skenarionya `N`. Terukur pada dua izin SKPBKI: `50/N/N` → `48/P/Y` dalam satu transaksi `back-perizinan`. **Tidak ada jejak audit**: `oss_rba_perizinan_log.izin_col_logs` **tidak merekam kolom `flag_webform` sama sekali** (0 baris untuk kolom itu), jadi jangan cari log untuk menjelaskan perubahannya — buktikan lewat perbandingan nilai sebelum/sesudah. Kalau user minta dikembalikan ke `N`, lakukan sebagai keputusan terpisah dan **peringatkan** bahwa backend mungkin mensyaratkan `Y` selama perpanjangan berjalan.
- **Tidak ada baris baru** di `t_permohonan_izin_log_respon` untuk status `48` — perubahan itu hanya terlihat di kolom tabel izin, jadi jangan menyimpulkan "tidak ada aksi" hanya karena log respon kosong.
- **Tidak ada journal fikpos baru**; yang ada hanya journal notifikasi/hook (`A28`, `V03`) yang sudah COMPLETED. Jangan menjanjikan timer akan mengangkat `48 → 50`.
- `PR-…` **belum** muncul selama masih `P`; verifikasi keberhasilan perpanjangan = `flag_perpanjangan='Y'` **plus** baris `t_permohonan_izin_perpanjangan` dengan `id_perpanjangan` `PR-…`.
- **Saat perpanjangan selesai** izin kembali ke `status_respon='50'` dengan `flag_perpanjangan='Y'` (terukur), dan `flag_webform` **tidak** dipaksa balik ke `Y` — nilai yang Anda set sebelumnya bertahan. Jadi sesudah selesai, izin sudah "pernah diperpanjang" dan tidak lagi memenuhi syarat menu (`flag_perpanjangan` harus `N`).
- `tgl_terbit` hasil penyesuaian uji (mis. `2023-12-15`) **tetap** setelah pengajuan — jadi jangan mengembalikan tanggal selama perpanjangan masih berjalan; kalau user minta revert, kembalikan `tgl_terbit`/`tgl_respon` ke NULL dan `status_final` ke `00` **sekaligus** periksa `status_respon` (yang kini `48`).

## Pitfalls

- **`t_nib.nib` bertipe `bpchar`** (ada trailing space) — selalu `trim()`, kalau tidak body mengirim `"254010211968 "`.
- **`t_nib_proyek` tidak punya kolom `status_respon`** — status izin ada di `t_permohonan_izin`, status proyek di `t_nib_proyek.status` (`04` = step kelengkapan persyaratan).
- **`t_izin_pkkpr` di-key oleh lokasi**, bukan proyek: satu `L-…` dipakai beberapa proyek dan satu `RDTR-…` bisa melayani banyak izin.
  Jangan kesimpulan "data_teknis proyek X" dari `id_proyek` di baris itu.
- **`t_permohonan_izin.id_proyek` tidak ter-index bersama `id_proyek_lokasi`** — jangan query `WHERE id_proyek_lokasi = 'L-…'` di tabel itu (timeout 60 s). Mulai dari `id_proyek` (indexed) atau dari `t_izin_pkkpr` (kecil).
- **Jangan `UPDATE` apa pun untuk "membantu"** — endpoint ini yang menulis status. Kalau API gagal dan user ingin hasilnya, tawarkan jalur FE/`status_respon` sebagai keputusan terpisah.
- **Body template memakai data contoh (KDB/KLB label "badan air/sungai/PLN", `indikasi_program` "testing kkpr update");
  isi dengan nilai proyek bila ada, kalau tidak biarkan default — user menyatakan tidak ada field yang wajib diubah.**
- **Isi `data_teknis` tidak bisa dibuktikan tersimpan:** belum ada kolom tujuan yang jelas untuk `url_peta`, `koordinat`,
  atau list KDB/KLB (`t_izin_pkkpr` hanya menyimpan nilai sumbernya). Setelah POST, verifikasi yang bisa diklaim hanya
  `status_respon`/`status_final`/`tgl_*`/`ttd_*`; jangan bilang `url_peta` "berhasil masuk" tanpa menemukan kolomnya.

## Verification

- [ ] `id_izin`/`id_proyek_lokasi`/`oss_id`/`nib` berasal dari query join, bukan dari ingatan atau curl lama.
- [ ] `status_respon` sebelum dikirim dicatat; bila sudah `50`, tidak ada POST.
- [ ] `tgl_status` = waktu WIB saat eksekusi.
- [ ] Setelah POST: `status_respon`, `tgl_terbit`, `tgl_terbit_oss`, `updated` dibaca ulang dan dilaporkan.
