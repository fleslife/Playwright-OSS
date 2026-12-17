---
name: oss-sinas-integration
description: Use when testing SINAS/OSS industrial licensing flow.
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, sinas, siinas, skpbki, dpmptsp, perizinan, qa, integrasi]
    category: devops
    related_skills: [oss-database-access, playwright-oss-kkpr, jira-backlog-qa]
---

# Integrasi SIINAS — Perizinan Sektor Industri Kewenangan DPMPTSP

## When to Use

- Backlog/flow menyebut **SINAS / SIINAS**, **SKPBKI**, "pemenuhan persyaratan", "verifikasi OPD",
  "receive licence status", atau status **43 / 45 / 50 / 57 / 90**.
- Menguji skenario perizinan sektor industri **kewenangan daerah** (DPMPTSP Kab/Kota & Provinsi),
  termasuk cabang lokasi **KI** vs **di luar KI**.
- Bukan skenario ini: KKPR darat murni (→ `playwright-oss-kkpr`), RDTR/PD-PB (→ `oss-rdtr-*`).

Flowchart asli: `assets/sinas-flow.png` (judul "Kewenangan DPMPTSP Kab/Kota & Provinsi").

## Aktor & sistem

| Pihak | Peran |
| --- | --- |
| Pelaku usaha (PU) | Mengajukan perizinan lewat OSS, pernyataan mandiri NIB, pemenuhan persyaratan |
| OPD DPMPTSP Provinsi & Kab/Kota | Diberi akses **SINAS** untuk verifikasi |
| Unit Perizinan | Verifikasi di **hak akses OSS** |
| Tombol SSO | Jembatan OSS → SINAS saat PB berstatus "Menunggu Pemenuhan Persyaratan" |

## Alur (hasil baca flowchart)

```
Start
 → PU mengajukan Perizinan Sektor Industri Kewenangan Daerah
 → ◇ Lokasi Proyek
    ├─ "Diluar KI" → PU mengajukan SKPBKI secara hak akses   [Fikpos total 5 hari kerja]
    │                 → ◇ Status SKPBKI
    │                     ├─ Ditolak  → End
    │                     └─ Diterima → PU melanjutkan pengajuan KKPR Darat & Perizinan Berusaha
    └─ "KI"        → PU mengajukan KKPR sampai terbit
 → (gabung) PU mengajukan Perizinan Berusaha Kewenangan Kawasan/Daerah
 → PU mengajukan Perizinan Lingkungan
 → PU melakukan Pernyataan Mandiri untuk penerbitan NIB
 → PB diajukan dengan status "Menunggu Pemenuhan Persyaratan"
 → Muncul Button SSO
 → Pemenuhan Persyaratan dilakukan di SINAS
 → Verifikasi OPD dilakukan di sisi SINAS                     [Fikpos total 5 hari kerja]
     ↺ Dikembalikan/Perbaikan "00 & Integrasi Y" → kembali ke Verifikasi OPD
 → 43 persetujuan_form (receive licence status)                        [callback SIINAS]
 → PU kirim ke OPD                                                      → status 00
 → Verifikasi OPD di sisi SINAS                                         → status 45  [Fikpos 5 HK]
 → Verifikasi Unit Perizinan di hak akses OSS                            → status 48  [Fikpos 1 HK]
 → Penyetuju (PTSP / BP KPBPB) memutuskan                                → 50 / 57 (fikpos) / 90 (ditolak) → End
```

## Status code (ground truth: `oss_rba_master.m_table`, grup `status_respon`)

| Kode | Uraian master | Peran di flow |
| --- | --- | --- |
| 00 | Belum diproses / kembali ke antrean OPD | PU mengirim ke OPD; juga muncul saat pengembalian-perbaikan |
| 43 | Re-Konfirmasi Persyaratan (master) | di flow SINAS = **persetujuan form / `receive licence status`**; label yang tampil di riwayat diambil dari `nama_status` payload, bukan dari master |
| 45 | Persyaratan terverifikasi | **keluar dari verifikasi OPD** → masuk antrean **Unit Perizinan** |
| 46 / 47 | Perlu perbaikan persyaratan | jalur pengembalian |
| 48 | Persetujuan Perizinan | **keluar dari verifikasi Unit Perizinan** → masuk antrean **Penyetuju** (PTSP/KPBPB); dipakai juga oleh perpanjangan KKPR |
| 50 | Izin terbit/SS terverifikasi | hasil akhir sukses |
| 57 | Disetujui otomatis (fiktif positif, Pasal 175 angka 6 UU 11/2020) | **= "Fikpos" / Terbit Otomatis**: sistem menerbitkan sendiri saat SLA habis tanpa aksi |
| 90 | Ditolak | End |

Panah terakhir di flowchart terbaca **`50/57/90`** — bukan `50/67/90` (67 tidak ada di master).

## Simulasi callback SIINAS — `POST /kl/rba/receiveLicenseStatus`

Tanpa akses aplikasi SINAS, status OSS bisa digerakkan lewat endpoint callback ini (terverifikasi
04/12/2026 di staging). Inilah cara "seolah-olah ada action dari SIINAS".

```
POST https://api-stg.oss.go.id/stg/v1/kl/rba/receiveLicenseStatus
Content-Type: application/json
user_key: <API key instansi KL>        # bukan JWT — kredensial, jangan di-commit

{ "IZINSTATUS": {
    "nib": "<NIB 12-13 digit>",
    "id_produk": "O-…",
    "id_proyek": "R-…",
    "oss_id": "P-…",              # id_permohonan, BUKAN id_permohonan_izin
    "id_izin": "I-…",             # id_permohonan_izin
    "kd_izin": "019000000001",
    "kd_instansi": "019",
    "kd_status": "43",            # nilai yang ditulis ke status_respon
    "persetujuan_form": true,
    "tgl_status": "YYYY-MM-DD",
    "nip_status": "",
    "nama_status": "Persyaratan terverifikasi",
    "keterangan": "Berkas Administrasi UKL-UPL Dinyatakan Lengkap dan Benar" } }
```

Efek pada `oss_rba_test` (rinci per kolom ada di §5):

1. `t_permohonan_izin.status_respon` ← `kd_status`; `flag_webform` ← `persetujuan_form` (`true` → `Y`, `false` → flag tidak disentuh); `updated` bergerak.
2. `t_permohonan_izin.tgl_respon` ← `tgl_status` + `07:00:00`; baris baru di `t_permohonan_izin_log_respon` menyimpan `tgl_respon` = tanggal apa adanya.
3. `status_final`, `tgl_terbit`, dan `tgl_terbit_oss` **tidak** diubah oleh callback ini.

Jebakan:

- `nama_status` bebas dikirim pemanggil, jadi label riwayat bisa beda dari `m_table` (contoh: `kd_status`
  43 dikirim dengan label "Persyaratan terverifikasi", padahal master menaruh label itu di 45) — jangan
  menyimpulkan status hanya dari master.
- `oss_id` = `id_permohonan` (`P-…`) dan `id_izin` = `id_permohonan_izin` (`I-…`); tertukar → request gagal.
- Endpoint ini menulis data nyata di staging: satu panggilan = satu baris riwayat. Konfirmasi dulu bila
  tujuannya bukan sekadar melanjutkan flow yang sedang diuji.
- **`kd_status` tidak harus 43.** `45` dan `48` diterima lewat endpoint yang sama; `50` dan `57` **ditolak**
  (`422 "Kode status izin tidak sesuai"`). Baris `status_respon=50` ber-`flag_webform='N'` di staging yang
  **tidak punya baris log sama sekali** berasal dari jalur lain (scheduler/flow lain), bukan callback —
  jangan dipakai sebagai bukti perilaku SIINAS. Baris riwayat hasil `00` tersimpan **tanpa `keterangan`**,
  jadi baris `00` belum tentu bug/aplikasi: bisa berasal dari simulasi/callback. Sebelum melaporkan anomali
  transisi status, pastikan dulu siapa yang menembak status tersebut (tanya user / cek log).

## Perintah replay: "Tolong Verifikasi SIINAS untuk I-…"

Ini prosedur baku saat user meminta verifikasi SIINAS dengan menyebut satu `id_permohonan_izin`.
Endpoin sama seperti di atas (`receiveLicenseStatus`). Dua field yang **independen**: `persetujuan_form` menentukan
`flag_webform`, sementara `kd_status` divalidasi sendiri oleh backend — baca §2 sebelum menyusun body.

### 1. Resolusi dari `id_izin` (semua bisa diturunkan, jangan tanya user)

```sql
SELECT i.id_permohonan_izin, i.id_proyek, i.id_permohonan AS oss_id, trim(n.nib) AS nib,
       i.id_lic, left(i.id_lic,3) AS kd_instansi, i.kewenangan, i.id_daerah,
       i.status_respon, i.flag_webform, i.tgl_respon
FROM oss_rba_perizinan.t_permohonan_izin i
JOIN oss_rba_perizinan.t_nib n ON n.id_permohonan = i.id_permohonan
WHERE i.id_permohonan_izin = '<I-…>';
```

`id_produk` **tidak** ada di `t_permohonan_izin` (NULL) — ambil dari `oss_rba_perizinan.t_nib_proyek_produk`:

```sql
SELECT id_produk, kbli, jenis_produksi, kapasitas FROM oss_rba_perizinan.t_nib_proyek_produk
WHERE id_proyek = '<id_proyek izin>' AND id_permohonan = '<oss_id>';
```

Tabel itu **tidak punya kolom `id_permohonan_izin`** — join lewat `id_proyek` + `id_permohonan`. Kalau produknya lebih dari
satu baris, tampilkan daftarnya dan minta user memilih; jangan menebak.

### 2. `persetujuan_form` dan `kd_status` adalah DUA hal terpisah

Jangan turunkan `kd_status` dari `persetujuan_form` — backend memvalidasi keduanya sendiri:

| `persetujuan_form` | efek ke `flag_webform` | bukti terukur |
| --- | --- | --- |
| `true` | `Y` — proses berikutnya dipegang webform OSS | `kd_status 45` dari status `00` berflag `N` → `45` + `Y` |
| `false` | flag tidak disentuh (tetap `N`) | `45` dari `00` (flag N) → `45` + `N`; `48` dari `45` (flag N) → `48` + `N` |

Pilih `true`/`false` dari kondisi lokasi/kewenangan — **aturan final dari user (mengoreksi asumsi lama)**:

| kondisi | `persetujuan_form` | `flag_webform` |
| --- | --- | --- |
| **KI Non-Batam** (daerah, kawasan industri di luar Batam), termasuk SKPBKI daerah | **`true`** | **`Y`** |
| **Kewenangan Pusat** (`00`) | `false` | `N` |
| **KPBPB Batam** (`03`, BP Batam) | `false` | `N` |
| **KPBPB Non-Batam** | `false` | `N` |
| **KEK Batam** | `false` | `N` |
| **KEK Non-Batam** | `false` | `N` |
| **KI Batam** | `false` | `N` |

Ringkasnya: **hanya KI Non-Batam yang `Y`**; semua kawasan Batam (KI/KPBPB/KEK), KPBPB/KEK non-Batam, dan pusat tetap `N`. Jangan lagi memakai aturan lama yang menyebut "KI, KPBPB Batam, daerah → `true`".

### Tombol `SSO_SIINAS` di PB: penentu apakah izin masuk skenario SIINAS

User memilah berdasarkan **muncul/tidaknya tombol `SSO_SIINAS` pada Perizinan Berusaha (PB)**, bukan hanya kewenangan:

| kondisi lokasi | KBLI | tombol `SSO_SIINAS` di PB | skenario | `flag_webform` |
| --- | --- | --- | --- | --- |
| **Bukan kawasan** | **KBLI Industri** (`id_lic 019…`) | **muncul** → jadi **SKPBKI** | **masuk SIINAS** (callback `receiveLicenseStatus`) | `Y` |
| **Bukan kawasan** | bukan KBLI Industri | **tidak muncul** | **bukan** skenario SIINAS (tidak ada callback) | `Y` (diset OSS sendiri) |
| **Kawasan** (KI Batam, KPBPB Batam/non-Batam, KEK Batam/non-Batam) | **KBLI Industri** | muncul | masuk SIINAS (integrasi penuh) | **`N`** |
| **Kawasan** | bukan KBLI Industri | tidak muncul | bukan skenario SIINAS (diproses penuh OSS) | **`Y`** |
| **Pusat** | **KBLI Industri** | muncul | masuk SIINAS | **`N`** |
| **Pusat** | bukan KBLI Industri | tidak muncul | bukan skenario SIINAS (diproses penuh OSS) | **`Y`** |

**Syarat tombol `SSO_SIINAS` berlaku di semua kewenangan — termasuk Pusat dan Kawasan:** izin harus memakai **KBLI Industri** (`id_lic 019…`). Kawasan/pusat tanpa KBLI Industri tidak memunculkan tombol, tidak masuk skenario SIINAS, dan `flag_webform` berakhir **`Y`** karena diproses penuh lewat hak akses OSS.

### Kapan tombol `SSO_SIINAS` hilang — ikut KEWENANGAN, bukan nama skenario

| kewenangan | tombol hilang pada `status_respon` | catatan |
| --- | --- | --- |
| **Daerah** (termasuk KI Non-Batam dan **SKPBKI ber-kewenangan daerah**) | **`45`** | proses lanjut ke verifikator hak akses; sudah bukan di sisi SIINAS |
| **Kawasan** (KEK, KPBPB, KI Batam) — termasuk **SKPBKI ber-kewenangan kawasan** | **`50` / `57` / `90`** | di `45` **dan** `48` tombol **masih wajib tampil** |
| **Pusat** — termasuk **SKPBKI ber-kewenangan pusat** | **`50` / `57` / `90`** | idem kawasan |

Jadi **SKPBKI tidak menentukan** titik hilangnya tombol: SKPBKI bisa berada di daerah, kawasan, atau pusat, dan perilakunya mengikuti kewenangan tempat ia berada. Saat menganalisis, tentukan kewenangan lebih dahulu, baru pakai tabel ini.

Konsekuensi untuk QA: kalau tombol `SSO_SIINAS` tidak tampil di PB, **jangan** mengirim callback `receiveLicenseStatus` dan jangan mengharapkan status berubah jadi `45` lewat SIINAS — izin itu diproses penuh di OSS. Sebaliknya, keberadaan tombol itu adalah penanda paling awal bahwa izin akan masuk skenario SIINAS.

### Tombol `SSO_SIINAS` = indikator `flag_webform`

Di layar PB, tombol biru **"Proses Pemenuhan Persyaratan Izin Di Sistem K/L"** — yang user sebut **tombol SSO_SIINAS** — **muncul justru ketika `flag_webform = N`**. Setelah callback `receiveLicenseStatus` menulis `flag_webform = Y` (jalur daerah/KI Non-Batam), tombol itu hilang. Jadi:

| `flag_webform` | tombol SSO_SIINAS | arti |
| --- | --- | --- |
| `N` | **tampil** | izin masih menunggu proses di K/L (SIINAS) |
| `Y` | **hilang** | proses berikutnya dipegang webform OSS |

Untuk memastikan apakah tombol berasal dari SIINAS atau OSS: **non-kawasan + bukan KBLI Industri** juga berakhir `Y`, tetapi penulisan `Y` itu dilakukan **OSS sendiri** — tidak ada keterlibatan SIINAS, tidak ada callback. Jadi `Y` pada kasus itu bukan bukti "sudah lewat SIINAS".

### Daftar KBLI kewenangan Pusat

Daftar **213 KBLI** berkewenangan Pusat (kolom `KBLI | Risiko | Kewenangan`) dari Google Sheet user ada di `references/kbli-kewenangan-pusat.md`. Jangan memakainya sendirian: satu KBLI di DB bisa punya baris `kode_kewenangan` `00`, `01`, dan `02` sekaligus (terukur pada `10723v2025`, `15201v2025`, `10222v2025`, `13131v2025`, `68130v2025`), sehingga kewenangan final tetap dibaca dari `t_nib_proyek.id_kbli_kewenangan`.

### Istilah `flag_webform` menurut user

| nilai | istilah | arti |
| --- | --- | --- |
| **`Y`** | **Hak akses** | proses verifikasi memakai **login aplikasi OSS** |
| **`N`** | **Integrasi** | proses verifikasi memakai **aplikasi di luar OSS / server lain** (K/L, SIINAS) |

Ini kosakata yang dipakai user saat bicara: kalau ia menyebut "hak akses", maksudnya `flag_webform='Y'`; "integrasi" = `flag_webform='N'`.

`kd_status` yang **diterima** endpoint ini (terukur): `45` (dari `00`) dan `48` (dari `45`). Yang **ditolak**
`422 {"kode":422,"keterangan":"Kode status izin tidak sesuai"}`: `50` dan `57` — diuji dari `00`, `45`, dan `48`,
`persetujuan_form` `true` maupun `false`. Jadi **jangan pernah mengirim `kd_status: 50`** ke endpoint ini untuk izin
sektor industri; kalau user minta cabang "N → 50", laporkan bahwa API menolaknya beserta matriks percobaannya,
jangan memaksakan payload lain sampai ada arahan baru.

**`status_respon = 50` user terapkan sendiri langsung ke database**, bukan lewat callback. Jangan tawarkan, apalagi
jalankan `UPDATE` untuk itu: ajukan SQL-nya dan tunggu perintah eksplisit.

**Staging banyak data kotor — verifikasi dulu sebelum menyimpulkan perilaku flow.** Baris `flag_webform='N'` +
`status_respon='50'` (mis. `I-202611120945039117299`, `I-202612041131071879736`) **tidak punya baris**
`t_permohonan_izin_log_respon` — itu hasil set DB, bukan bukti jalur SIINAS. Kalau sebuah status tidak punya baris log,
jangan pakai sebagai evidence dan jangan lanjutkan menguji di atas data itu; tunggu sample bersih dari user.

Bacaan DB: `kewenangan` = master `m_table` grup `jns_kewenangan` (`00` Menteri/Kepala Badan, `01` Gubernur,
`02` Bupati/Walikota, `03` KPBPB, `04` Administrator KEK). Untuk `03`, pisahkan Batam vs non-Batam lewat
`id_daerah` (Kota Batam = prefix `2171`, mis. `2171000000`) dan/atau `m_kawasan.nama_kawasan` — **`t_nib_proyek`
tidak punya kolom `id_lokasi`/`id_kawasan`** (yang ada: `t_nib.id_kawasan` → `oss_rba_master.m_kawasan`, dan
`t_nib_proyek_lokasi.kawasan`/`jenis_kawasan`; sering NULL). Kalau tidak bisa dipastikan, tanyakan — jangan menebak.

### 2b. `422` tidak selalu berarti tidak ada yang berubah

Di staging pernah terjadi: POST `kd_status 45` dibalas `422 {"kode":422,"keterangan":"Kode status izin tidak sesuai"}`, tetapi
`t_permohonan_izin.status_respon` **sudah menjadi `45`** dan muncul baris `log_respon` tanpa metadata (`tgl_respon`, `ttd_nama`,
`keterangan` NULL — bukan tanda tangan callback). Penyebab yang paling masuk akal: trigger/journal workflow (`gen_hook`,
step varian `A628`) yang terpicu saat izin lain di proyek yang sama diubah statusnya (mis. Persetujuan Lingkungan `99 → 50`)
sudah memajukan izin ini lebih dulu, sehingga POST berikutnya ditolak karena status tak lagi sesuai.

Aturan: **setiap kali dapat 422/500, baca ulang DB + `log_respon` sebelum menyimpulkan gagal atau mengulang.** Baris log tanpa
metadata = mesin/trigger yang menulis, bukan callback; jangan klaim hasilnya dari respons API saja. Dan ingat: satu `UPDATE
status_respon` di satu izin bisa menggerakkan izin lain dalam proyek yang sama — verifikasi semua izin proyek itu setelahnya.

## `flag_webform`: state, bukan audit trail

- `t_permohonan_izin.flag_webform` = kolom **state**, `column_default='Y'`. Hanya jalur callback/webform yang menulis `Y`; jalur persetujuan `service-pemrosesan` tidak menyentuhnya.
- `t_permohonan_izin_log_respon.flag_webform` = **payload per-event tanpa default (NULL)**; hanya terisi bila pemanggil mengirimkannya. Terukur: `45` → `Y` 246 vs NULL 9.583; `48` → `Y` 80 vs NULL 2.161; **`50` selalu NULL (19.106 baris)**; `57` NULL 679.
- `izin_col_logs` **tidak pernah** mencatat `flag_webform` (hanya `flag_umkm`, `flag_checklist`, `flag_umk`). Jadi jangan menyusun narasi "flag berubah per tahap" dari log: NULL pada baris `48`/`50` berarti event itu tidak membawa flag, bukan flag-nya kosong. Riwayat perubahan flag tidak tersedia di DB — ambil nilai akhir dari kolom utama.

### 3. Jangan kirim bila sudah final

**Matriks hasil yang diharapkan per kewenangan (dari notes QA, sudah PASSED untuk daerah):**

| kewenangan | alur | `flag_webform` | bukti |
| --- | --- | --- | --- |
| **Daerah** (KI non-Batam, SKPBKI) | `00` (+ tombol SSO_SIINAS, flag `N`) → callback → `45` | **`N → Y`** | `KI_PuloGadung` (Jakarta Timur) dan `Lembang` (Bandung Timur) — **PASSED**, 2 layer verifikator HakAkses |
| **Pusat / kawasan** (KI Batam, KEK, KPBPB) | `00` (flag `N`) → callback → `45` | **tetap `N`** | sesuai catatan QA (belum ada skenario PASSED tercatat) |

Jadi `flag_webform='Y'` hanya muncul pada jalur **KI Non-Batam** (dan SKPBKI daerah), karena hanya di situ `persetujuan_form = true`. Untuk **Kewenangan Pusat, KPBPB Batam, KPBPB Non-Batam, KEK Batam, KEK Non-Batam, dan KI Batam** kirim `false` — flag tetap `N`, jangan mengharapkan perubahan.

**"2 Layers verifikator HakAkses"** (istilah user) = dua lapis aksi verifikasi di OSS: **layer-1 verifikator unit perizinan** (role 49), lalu **layer-2 verifikator pengelola hak akses** (role pengelola/10 atau 17 tergantung instansi). Jadi skenario daerah yang PASSED (`KI_PuloGadung` Jakarta Timur, `Lembang` Bandung Timur) melewati dua akun verifikator berbeda, bukan satu akun dua kali.

`status_respon` ∈ {`45`, `50`, `57`, `90`} → **tidak dikirim**, laporkan nilai `status_respon`/`flag_webform`/`tgl_respon`
apa adanya. Selain itu baru kirim.

**Gejala `status` sudah final:** endpoint membalas
`400 {"responreceiveLicenseStatus":{"kode":400,"keterangan":"Id-izin sudah pada status final, harap check pada endpoint checkLicenseStatus","dataNIB":{}}}`.
Di staging ini hampir selalu berarti **fikpos sudah menembak lebih dulu**, bukan payload salah. Terukur pada
`I-202612102057231431430` (SS `019000000003`): `99 → 00` (manual) → **`00 → 45` pukul 21:02:23** → **`45 → 57` pukul 21:04:23**,
keduanya oleh `service-step-worker`. Jadi jendela untuk mengirim callback Verifikasi SIINAS pada izin yang sudah
berada di antrean fikpos hanya **±2 menit**; setelah `57`, callback selamanya ditolak.

Cara kerja yang benar: kirim callback **segera** setelah izin berstatus `00` (atau minta user menyiapkan izin baru),
jangan menunggu verifikasi manual. Kalau sudah terlanjur `57`, pilihannya hanya (a) user menyetujui reset `57 → 00`
lalu callback dikirim dalam <2 menit, atau (b) pakai izin lain yang masih `00` — jangan mengubah status sendiri tanpa
perintah eksplisit.

**Hasil terukur jalur (a) — reset lalu callback tidak mempertahankan `45`.** Urutannya: `57 → 00` (UPDATE manual) →
callback `kd_status 45`, `persetujuan_form true` dalam hitungan detik → **`200 Sukses`**, `status_respon='45'`,
`flag_webform='Y'`, `tgl_respon = <tgl_status> 07:00:00`, baris `t_permohonan_izin_log_respon` tertulis
(`ttd_nama` = `nama_status`, `ttd_nip` `-`, `keterangan` disalin) → **2 menit kemudian timer varian `45` menembak `57`**.
Jadi sampaikan ke user sejak awal: yang tersisa sebagai bukti Verifikasi SIINAS hanya **baris log + `flag_webform='Y'`**,
bukan statusnya; `status_respon` akan berakhir `57` (`tgl_terbit` ikut terisi saat fikpos) dan itu bukan kegagalan
callback. Jangan menjanjikan izin akan berhenti di `45`/`48` dari jalur ini — untuk berakhir `50` aktornya penyetuju di FE.

### 3b. Cari sample case di staging (kalau user bilang "praktek aja")

Jangan mengarang izin. Akun acuan `pandu2257` (`P-202012161013480797397`) punya banyak proyek uji bernama
`#Darat#KI#TestSIINAS`, `#Darat#KPBPB#TestSIINAS`, `#Darat#KEK_…#SIINAS`, `#Darat#SKPBKI#TestSIINAS` — pakai itu,
bukan proyek `#UAT#PENCABUTAN…#` (data uji tim lain). Cari kandidat yang masih bisa digerakkan:

```sql
SELECT i.id_permohonan_izin, i.id_proyek, p.nama_proyek, i.id_lic, i.status_respon,
       i.flag_webform, i.kewenangan, i.id_daerah, i.updated
FROM oss_rba_perizinan.t_permohonan_izin i
JOIN oss_rba_perizinan.t_nib_proyek p ON p.id_proyek = i.id_proyek
WHERE i.id_permohonan = '<P-…>' AND left(i.id_lic,3) = '019'
  AND i.status_respon = '00' ORDER BY i.updated DESC LIMIT 20;
```

Pilih yang `flag_webform='N'` untuk mendemokan sisi integrasi (callback diterima), dan catat bahwa izin berflag `Y`
hanya bisa dijawab dengan penolakan 422 — bukan bahan demo.

### 4. Body & default

- `tgl_status` = tanggal hari ini **WIB**, format `YYYY-MM-DD` (date saja, bukan datetime).
- `keterangan` = teks bebas; konvensi user saat testing: `"DISETUJUI by AI"`. **Jangan jadikan wording ini patokan** — di real case bisa berbeda, dan tidak ada nilai baku yang wajib. Untuk membuktikan jalur SIINAS, pakai `status_respon`, `flag_webform`, dan `app_name='ext-ws'`, bukan teks `keterangan`.
- `nama_status` = label status, mis. `"Persyaratan terverifikasi"`; `nip_status` = `""` kecuali user minta NIP tertentu.
- `kd_instansi` = 3 digit awal `id_lic` (`019` = sektor industri / Kemenperin).
- `oss_id` = `id_permohonan` (`P-…`), `id_izin` = `id_permohonan_izin` (`I-…`); tertukar → gagal.
- Bila user minta melihat body yang dipakai, kirim **satu blok `curl … --data '{…}'` inline** (bukan `--data-binary @file.json`)
  beserta tabel nilai yang berubah — user menempelkannya ke Postman lewat *Import → Raw text*, jadi JSON harus valid
  tanpa komentar `//`.

### 5. Efek terverifikasi (per kolom)

- `t_permohonan_izin.flag_webform`: `persetujuan_form=true` → `Y`; `false` → **flag dibiarkan apa adanya** (bukan dipaksa `N`).
  `status_respon` ← `kd_status`; `updated` bergerak.
- `t_permohonan_izin.tgl_respon` = `tgl_status` **+ `07:00:00`** (payload `2026-12-07` tersimpan `2026-12-07 07:00:00` — tanggal dibaca sebagai tengah malam WIB).
- Baris `oss_rba_perizinan_log.t_permohonan_izin_log_respon`: `status_respon` = `kd_status`, `tgl_respon` = tanggal saja,
  `ttd_nama` = `nama_status`, `ttd_nip` = `nip_status` (`-` bila kosong), `keterangan` disalin, `flag_webform` ikut ditulis,
  `status_final` **NULL** (tidak diubah callback ini).
- Body kosong → 400 `{"responreceiveLicenseStatus":{"kode":400,"keterangan":"Parameter tidak ditemukan",
  "meta":[{"message":"IZINSTATUS is required","field":"IZINSTATUS"}]}}`; `user_key` cukup, cookie sesi tidak perlu.

## Akun uji daerah (DPMPTSP)

Sumber: `C:\\Users\\flesp\\OneDrive\\Documents\\Supporting Documents OSS Staging (Login Daerah).xlsx`
(sheet `Login#Daerah`, ±1.644 akun = 548 daerah × 3 role).

| Kolom | Isi |
| --- | --- |
| Nama Kementerian/Lembaga/Daerah | mis. `Aceh`, `Kab. Bandung Barat`, `Jawa Barat` |
| Username | pola `ptsp_oss<kode4>-<n>` |
| Role | `Pengelola Hak Akses` (-1), `Unit Perizinan` (-2), `Organisasi Perangkat Daerah` (-3) = Verifikator OPD |

- Akhiran username: **-1 Pengelola Hak Akses**, **-2 Unit Perizinan**, **-3 OPD/Verifikator OPD**.
- Kode 2 digit provinsi + 2 digit kab/kota: mis. `3200` Jawa Barat (provinsi), `3217` Kab. Bandung Barat, `3204` Kab. Bandung, `3273` Kota Bandung.
- **Jangan pernah menyalin password dari file ini ke skill, chat, atau repo.** Untuk login otomatis, simpan
  akun ke vault (`hermes vault add`, origin halaman login) lalu pakai `browser_vault fill`; kalau belum di
  vault, minta user login sendiri di jendela Chrome.

## Kewenangan KPBPB ≠ kewenangan Daerah

`t_permohonan_izin.kewenangan` menentukan siapa yang berwenang (master `m_table` grup `jns_kewenangan`):
`01` Gubernur, `02` Bupati/Walikota, **`03` KPBPB (Batam, Bintan, Karimun)**, `04` Administrator KEK.

- Izin dengan `kewenangan='03'` **tidak muncul** di antrean Unit Perizinan/OPD DPMPTSP; yang berwenang
  adalah **BP Batam**, memakai akun berpola `batam01-*` (bukan `ptsp_oss*`).
  Contoh terverifikasi: `batam01-8` → profil "PERSETUJUAN KPBPB BATAM", `kode_instansi 606217100`.
- `id_daerah` memakai format `PPKK000000` (mis. `2171000000` = Kepulauan Riau).
- Label peran jangan diambil dari master saja: `role_user 12` berlabel "Pengelola Hak Akses BP Batam"
  padahal nama akunnya "PERSETUJUAN KPBPB BATAM" — sebutkan bukti perannya dari layar yang diuji,
  bukan dari label master.
- Akun daerah (`ptsp_oss<kode>-1/-2/-3`) hanya untuk `kewenangan` `01`/`02`. Sebelum menyimpulkan
  "data tidak muncul di verifikator", cek dulu `kewenangan` + `id_daerah` izinnya.

## Transisi status antar tahap (update 04/12/2026)

Urutan status per tahap verifikasi — pakai ini saat menentukan "data ada di antrean siapa":

| Dari → ke | status_respon |
| --- | --- |
| Pelaku Usaha → OPD | **00** |
| OPD selesai verifikasi → Unit Perizinan | **45** |
| Unit Perizinan selesai → Penyetuju (PTSP/KPBPB) | **48** |
| Penyetuju memutuskan | **50** terbit / **57** fikpos / **90** ditolak |

Implikasi uji: layar **Unit Perizinan** hanya mengantre izin berstatus **45**; layar **Penyetuju PTSP**
baru menerima izin berstatus **48**. Kalau izin masih `00`, yang harus bertindak adalah **OPD** — bukan Unit
Perizinan/Penyetuju, jadi jangan simpulkan "tidak masuk antrean" dari layar yang salah.

**Siapa yang menulis `50`/`57`/`90` bergantung kewenangan — jangan menyamakan "bukan callback" dengan "alur OSS".**
Endpoint `receiveLicenseStatus` menolak `50`/`57` (§2), tetapi untuk **kawasan (KEK/KPBPB/KI Batam) dan pusat** integrasi berjalan penuh di SIINAS: SIINAS yang menjalankan fikpos lalu **mem-push status akhir** ke OSS. Terukur di `izin_col_logs` dengan `app_name='ext-ws'` (Sep–Des): **`50` = 975**, `45` = 151, **`90` = 44**, **`57` = 20**, `48` = 4.

**`45` bukan hanya "antrean Unit Perizinan" — di kawasan, `45` sudah tahap persetujuan.** Bukti layar: izin
Sertifikat Standar ber-`status_respon='45'` di lokasi KEK/KPBPB Batam muncul di `/list-disetujui` dan role penyetuju
di sana mendapat tombol **"Proses Persetujuan"** (role `12` di KPBPB Batam; role `17` Administrator KEK di kawasan
KEK yang tidak punya akun role `12`/`20`). Master pun menamainya berbeda per `id_lic`: `m_status_respon_detail`
berisi "Proses ke Tahap Persetujuan DPMPTSP/KEK/K/L/KPBPB" **dan** "Menunggu Verifikasi Administrasi dan Substansi"
untuk kode yang sama, sementara `m_table` hanya menulis "Persyaratan terverifikasi" — jadi sebut `id_lic`-nya saat
menjelaskan arti `45`. Konsekuensi praktis: jangan menyuruh user "cari verifikasi dulu" untuk izin `45`; yang
menunggu adalah aksi **penyetuju** di `/list-disetujui`. Tahap `48` di jalur pemda = tanda tangan Kepala DPMPTSP, tetapi **`48` juga terjadi di KEK/KPBPB** lewat push SIINAS
(terukur: izin KEK Non-Batam `019000000003` sempat berhenti di `48`, lalu `ext-ws` menembaknya ke `50`; `48` juga tercatat
4× oleh `ext-ws`) — jangan menyimpulkan bahwa kawasan tidak pernah melewati `48`.

**Permohonan ber-`45` bisa tidak punya antrean sama sekali.** Bila `t_permohonan_izin` berstatus `45` tetapi baris
`step_journal` **0** dan `id_kewenangan`/`id_proyek_lokasi` NULL (khas SPPL `029000000010` yang di-set `99→45` oleh
`back-perizinan`), jangan menjanjikan instansi mana pun akan melihatnya: seluruh 36.260 izin SPPL ber-`45` di staging
tidak punya `step_journal`, jadi tidak ada aktor yang bisa menekan tombol. Cek ketiga kolom itu sebelum menjawab
"perlu diverifikasi instansi apa".

## Skenario uji minimum

1. **Cabang luar KI, SKPBKI ditolak** — proses berhenti (End), tidak ada KKPR/PB lanjutan.
2. **Cabang luar KI, SKPBKI diterima** — lanjut pengajuan KKPR Darat + Perizinan Berusaha.
3. **Cabang KI** — KKPR sampai terbit tanpa SKPBKI.
4. **PB "Menunggu Pemenuhan Persyaratan" + Button SSO** muncul di OSS.
5. **Pemenuhan persyaratan di SINAS** oleh PU, lalu **verifikasi OPD** (SLA 5 hari kerja).
6. **Jalur pengembalian** `Dikembalikan/Perbaikan · 00 & Integrasi Y` — kembali ke verifikasi OPD,
   status tidak boleh berubah ke 90.
7. **Verifikasi unit perizinan OSS** (SLA 1 hari kerja) → 45 → persetujuan → 50/57/90; jalur 90 → End.
8. **SLA**: SKPBKI 5 HK, verifikasi OPD 5 HK, verifikasi unit perizinan 1 HK.
9. **Fikpos (Terbit Otomatis, status 57)**: biarkan permohonan melewati SLA tanpa aksi OPD/unit
   perizinan → sistem menerbitkan sendiri (`status_respon` 57, `status_final` terbit). **Di staging
   SLA Fikpos biasanya diset hanya beberapa menit**, jadi cukup tunggu (tanpa perlu data mundur);
   di production SLA-nya 5/1 hari kerja. Catat jam mulai tunggu agar verdict bisa diverifikasi.

## Cara memverifikasi

- UI OSS: status permohonan + riwayat status, tombol SSO, halaman pemenuhan persyaratan.
- DB staging `oss_rba_test` (read-only): `oss_rba_perizinan.t_permohonan_izin.status_respon`, tabel log/
  riwayat; label lewat `oss_rba_master.m_table` grup `status_respon`. Query detail: `oss-database-access`.
- Jangan mengubah status via SQL; selesaikan lewat flow (endpoint replay hanya bila memang diminta).

## Jebakan

- **Ejaan bercampur**: dokumen memakai "SINAS" dan "SIINAS" — grep keduanya; SKPBKI sering salah
  tulis SKPKBJ/SKPBI.
- **SLA Fikpos berbeda antar environment**: staging disetel beberapa menit (mudah diuji), production
   memakai 5/1 hari kerja. Jangan simpulkan "fitur rusak" dari selisih waktu antar environment.
- **"Fikpos" = fiktif positif = Terbit Otomatis.** Bila OPD/unit perizinan tidak beraksi sampai batas
  waktu habis, sistem OSS sendiri yang menerbitkan dengan `status_respon` **57**. Label "Fikpos Total
  5/1 Hari Kerja" di flowchart adalah SLA pemicunya, bukan nama sistem/fitur.
- **Status 43 di flowchart ≠ label master** (master: Re-Konfirmasi Persyaratan). Konfirmasi ke tim bila
  jadi AC.
- **`id_update_ds` bukan kolom DB.** Tidak ada kolom bernama itu di `information_schema` staging —
  nilainya adalah field payload ke K/L. Padanan yang bisa diukur saat menguji "cetakan memicu update DS":
  `t_permohonan_izin.status_ds`, `status_ds_perubahan`, `id_upload_ds`, plus request yang keluar ke
  `url_send_file_ds` / `url_send_status` dari `oss_rba_master.m_izin`. Jangan laporkan "tidak ada
  datanya" untuk kolom yang memang tidak pernah ada.
- **Butuh minimal 3 konteks akses** (PU di OSS, OPD di SINAS, unit perizinan di OSS). Kalau salah satu
  tidak tersedia, laporkan `Blocked` + akses yang dibutuhkan — jangan `FAILED`.
- Alur ini **kewenangan daerah**; jangan campur dengan kewenangan pusat/BKPM atau skenario KKPR saja.
