---
name: oss-workflow-step-timer
description: Use when tracing OSS SLA timers or fiktif positif.
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, workflow, sla, fiktif-positif, step-config, timer]
    category: devops
    related_skills: [oss-database-access, oss-add-kbli-manual, oss-satu-lini]
---

# OSS workflow timer (step_config / step_journal)

## When to Use

- Status izin berubah sendiri tanpa ada aksi verifikator (`status_respon` loncat 00 → 45 → 57).
- Mau tahu "FIKPOS" / SLA otomatis: kapan timer jatuh tempo, step apa yang jalan, siapa aktornya.
- Menyiapkan data uji lalu statusnya berubah sebelum diuji; atau ingin mempertahankan status tertentu.

## Model data (staging `oss_rba_test`, schema `oss_rba_common`)

| Tabel | Peran |
| --- | --- |
| `step_config` | definisi step: `config_id`, `varians` (kondisi pencetus: `id_lic`, `status_respon`, `kewenangan`, `conditions`), `targets` (aksi + `delay`) |
| `step_journal` | jurnal eksekusi: `object_id` (= `I-…`/`R-…`), `step_id`, `varian_id`, `status`, `description`, `actor`, `expired_at`, `executed` |
| `step_postbox` | antrean kirim (`object_id`, `send_status`) — **tidak** menyimpan role/user |
| `step_dur_logs`, `step_journal_open/_closed`, `step_config_taint` | pendukung |

`step_config` staging: ±991 step, semua berstatus `active` **huruf kecil** (query `WHERE status='ACTIVE'` mengembalikan 0).

**`delay` satuannya MENIT**, bukan hari. Bukti: `delay: 2` → `expired_at - created` = **118 detik** (15–16 baris `A685_*`). `B46` `delay: 1440` → ±24 jam; `V01` `delay: 1` → ±1 menit; `Z01`/`A28` `delay: 0` → langsung.

**`work_day: "true"`** tidak mengubah menit jadi hari; ia membatasi hitungan ke jam kerja sehingga `expired_at` bergeser ke jendela kerja berikutnya (terbukti: rata-rata 42–54 menit, maksimum **421,98 menit ≈ 7 jam** untuk step 2 menit).

## Lapisan SLA terpisah: `m_izin_sla` vs `step_config`

Pertanyaan "berapa lama SLA izin X" dijawab oleh tabel lain, bukan `step_config`:

| tabel | isi |
| --- | --- |
| `oss_rba_master.m_izin_sla` | SLA per `id_lic` × `status_respon` × `kewenangan`: `sla`, `sla_satuan` (`01` = Hari, lihat `m_table` grup `satuan_waktu`), `prev_state` → `next_status`, `jenis_status` |
| `oss_rba_perizinan.t_permohonan_izin_sla` | timer berjalan per izin: `tanggal_terbit`, `tanggal_berakhir`, `tanggal_berakhir_aktual`, `tgl_pause_sla`, `status`, `flag_proses`, `flag_aktif` |

Contoh Sertifikat Standar `019000000003`: 8 baris untuk status `00`/`45`/`48` × kewenangan `00`/`01`/`02`, semuanya `sla=7` hari dengan `next_status='57'`. Izin yang timernya belum dibuat **tidak punya baris** di `t_permohonan_izin_sla` — jangan simpulkan "tanpa SLA" dari ketiadaan baris; master tetap menyatakan durasinya. Worker/scheduler yang mengeksekusi auto-issue tidak tersimpan di DB (sisi aplikasi).

## Contoh: rantai fiktif positif Sertifikat Standar (`id_lic 019000000003`)

| varian | kondisi | target |
| --- | --- | --- |
| `A685_1` | `status_respon='00'`, kewenangan `01`, `conditions.id_resiko = 15201v2025-04-04` | `delay: 2` → status **45** |
| `A685_2` | `status_respon='45'` | `delay: 2` → status **57** |
| `B46_1` / `B46_2` | status `00` / `45` | reminder SLA 1440 menit ke verifikator (`role_user 20`/`33`) dan penyetuju (`08`/`10`) |
| `A28_*` | hasil `50/57/58/90`, dst | notifikasi pelaku usaha |
| `V01_1` | `50|51|57|58` + `jenis_perizinan 02|04` | hook `back-cetakan` (cetak SS) |
| `Z01` | NIB terbit | kirim status ke `form-gateway` |

Siklus terverifikasi (2× pengulangan, konsisten): tulis `00` → `A685_1` DELAYED 2 menit → `45` → `A685_2` DELAYED 2 menit → **`57`**, selesai dalam ±4 menit. `tgl_terbit` dan `tgl_respon` tetap NULL (tidak ada dokumen nyata), `status_final` tetap `00`.

**Varian fikpos SS berbeda per KBLI/risiko — jangan hafal satu config.** Untuk `id_lic 019000000003` ada `A628`
dengan `conditions.id_resiko IN ('10723v2025-01-01','10723v2025-02-02','10723v2025-03-03','10723v2025-04-04')`,
`kewenangan '01|02'`: `A628_1` `00 → 45` dan `A628_2` `45 → 57`, keduanya `delay: 2`, `work_day: true`. Jadi saat
mendiagnosis "kenapa naik sendiri", cari dulu `step_config` yang cocok dengan `id_lic` **dan** `conditions.id_resiko`
proyeknya (`t_nib_proyek.id_resiko`), jangan menyimpulkan "bukan A685 berarti bukan fikpos". Terukur: izin SS di proyek
KBLI `10723v2025` naik `00 → 45` pukul 21:02 → `45 → 57` pukul 21:04 oleh `service-step-worker`.

**`flag_webform='Y'` tidak menghentikan fikpos.** `A628_2` hanya membaca `status_respon='45'`; pada izin yang sama
Webform sudah `Y` (hasil callback SIINAS) dan status tetap bergerak ke `57`. Jadi jangan pakai `flag_webform` sebagai
bukti alur berhenti atau sebagai pengaman agar status bertahan.

**`t_permohonan_izin.id_kewenangan` sering NULL sementara rantainya tetap jalan.** Kewenangan efektif dibaca dari proyek — `t_nib_proyek.id_kbli_kewenangan` ⨝ `m_kbli_resiko_kewenangan.kode_kewenangan` — bukan dari kolom izin. Terukur: izin Sertifikat Standar `019000000003` di `id_daerah` `3217000000` dan `2101000000` ber-`id_kewenangan` NULL tetap naik `00 → 45 → 57`; jangan coret kemungkinan `A685` hanya karena kolom itu kosong.

## PKKPR (`id_lic 056000000002`): status berakhir per jawaban "Penguasaan Lahan"

Ekspektasi QA (dipakai saat menulis skenario Playwright):

| jawaban | jalur | rantai status | status akhir |
| --- | --- | --- | --- |
| **Ya** (lahan sudah dikuasai; data Pasal 181 terisi) | konket otomatis, `A557` | `45` → delay 2 menit → **`58`** | **`58` = Terbit Otomatis** |
| **Ya**, lalu radio berikutnya **"Tidak termasuk kondisi di atas"** | **KKPR Penilaian** (`jenis_kkpr='03'`) → verifikator/penilai | `45` → penilaian → **`50`** | **`50` = terbit lewat persetujuan** |
| **Tidak** (lahan belum dikuasai) | verifikasi/penilaian oleh verifikator → disetujui | `45` → verifikasi → **`50`** | **`50` = izin terbit lewat persetujuan** |
| Tidak, ditolak | `A666` (`status_respon='47'` → `90`, delay 2 menit) | `47` → **`90`** | `90` = Ditolak |

**Transisi ke `47` memicu DUA journal sekaligus**, keduanya `delay` 2 menit: `A666_<n>` (menulis target `90`) dan `A381_<n>` (job pendamping). Terukur: keduanya DELAYED pada detik yang sama, lalu `A666` COMPLETED dan menulis `90`, sementara `A381` berakhir **ABORTED**. Konsekuensinya: **status `47` tidak bisa dipertahankan lebih dari ±2 menit** lewat SQL — begitu di-set, `90` akan datang sendiri. Kalau user ingin mengamati `47` di FE, lakukan segera dan catat bahwa ia akan berubah; untuk menahannya, satu-satunya jalan adalah transisi status lain sebelum `expired_at` (mengubah kolom non-status seperti `flag_webform`/`flag_perpanjangan` **tidak** membatalkan job).

Skenario Playwright untuk kasus kedua: **`Darat_PenguasaanLahan_NonKondisi.spec.js`** — "Penguasaan Lahan: Ya" **tidak otomatis** berarti 58; nilai radio setelahnya yang menentukan: memenuhi kondisi → konket (`A557`) → `58`, memilih "Tidak termasuk kondisi di atas" → KKPR Penilaian → `50`.

Bukti arah Penilaian: pada `id_lic 056000000002`, izin berstatus `50` dengan `jenis_kkpr='03'` (PKKPR Penilaian) berjumlah **784** — kelompok terbesar di antara semua `jenis_kkpr` yang berakhir `50` (`02`: 446, `05`: 13, `00`: 8, `01`: 5, `06`: 1).

**Contoh terverifikasi (skenario user, 2026-12-09) — jalur Penilaian/NonKondisi:**

| aspek | nilai |
| --- | --- |
| izin | `I-202612092049532092685` (`id_lic 056000000002`) |
| proyek / lokasi | `R-202612092040506566888` (`#Darat#PenguasaanLahan_NonKondisi`, KBLI `56101v2025`, status `04`) / `L-202603111344555978262` (`TestDARAT-NonRDTR_Lembang`, daerah `3217012003`, `flag_kawasan='N'`) |
| hasil | `status_respon='50'`, `status_final='01'`, `tgl_respon` 2026-12-09 20:50:44, **`tgl_terbit` = 2026-12-09 (terisi)** |
| jejak status | `izin_col_logs`: `00` → **`50` langsung**, `updated_by='oss_rba'`, `app_name='ext-ws'` — **artefak tembakan langsung via Postman/DB**, bukan alur normal |
| step_journal | hanya `A28_5`, `A28_1` (notifikasi) dan `V03_1` (cetak) — **tidak ada `A557` maupun `A666`** |
| tabel lain | **tidak ada** baris `t_izin_pkkpr` maupun `t_nib_proyek_lokasi_pasal_181` untuk proyek/lokasi ini |

Pelajaran untuk assertion: pada jalur `50`, `tgl_terbit` **terisi** dan `status_final='01'` — berbeda dari jalur konket `58` yang `status_final` tetap `00` dan `tgl_terbit` bisa NULL. Jangan pakai `A557` sebagai syarat umum "sudah terbit"; ketiadaannya justru penanda jalur Penilaian.

**Jangan tiru `00 → 50` langsung sebagai ekspektasi uji.** Itu terjadi karena izin ditembak langsung lewat Postman/SQL, sehingga lapisan orkestrasi BE dilewati. Pada real case / FE, izin **melewati status antara** — paling tidak `45` (menunggu verifikasi/penilaian) sebelum akhirnya `50` — dan bisa juga mampir `47` bila perlu perbaikan. Saat menulis skenario Playwright, assert alur `00 → 45 → … → 50`, bukan lompatan langsung dari `00`; kalau butuh membuat kondisi `50` secepat mungkin untuk data uji, tembak langsung boleh, tapi jangan dijadikan acuan perilaku sistem.

Master `m_status_respon_detail`: `58` Terbit Otomatis, `50` terbit/disetujui, `90` Ditolak, `57` Terbit fiktif positif. Step `V03` (`ready_cetakan_pd`) menembak untuk `50|51|57|58`.

**Cara membedakan jalur per proyek — jangan pakai hitungan agregat.** Distribusi global tidak bisa memisahkan keduanya: pada `id_lic 056000000002`, status `58` muncul **220.966** kali tanpa data `pasal_181` (jalur RDTR/otomatis lain) dan **3.919** kali dengan data 181, sementara `50` muncul 3.186 kali tanpa 181 dan 5 kali dengan 181. Jadi membuktikan lewat `count(*) group by status_respon` akan menyesatkan. Buktikan per objek:

```sql
-- 1) ada data penguasaan lahan (Pasal 181) untuk lokasi proyek?
SELECT * FROM oss_rba_perizinan.t_nib_proyek_lokasi_pasal_181
WHERE id_proyek_lokasi = '<L-…>';

-- 2) jalur mana yang ditempuh: konket (A557) atau verifikasi manual?
SELECT step_id, varian_id, status, actor, created, expired_at
FROM oss_rba_common.step_journal
WHERE object_id = '<I-…>' ORDER BY journal_id;
-- A557_1 ada  → jalur konket  → berakhir 58
-- tidak ada A557, ada aksi verifikator/penyetuju di izin_col_logs → jalur verifikasi → berakhir 50
```

**Lokasi dan KBLI tidak menentukan jalur.** Dua izin PKKPR dengan `id_proyek_lokasi` yang sama, KBLI sama, dan akun sama bisa berakhir berbeda — satu `50`, satu `58` — karena penentunya jawaban skenario penguasaan lahan, bukan geografi atau jenis kegiatan. Jadi bila user bertanya "kenapa ini 50 sedangkan itu 58 padahal lokasinya sama", jawab dari jalur per izin (`step_journal` + `izin_col_logs`), jangan dari kesamaan lokasi; dan jangan menyimpulkan satu izin mengikuti izin lain hanya karena berbagi `L-…`.

**`58` tidak menjamin `tgl_terbit` terisi** (contoh: `I-202611271125033857641` → `58`, `tgl_respon` terisi, `tgl_terbit` NULL, `status_final` tetap `00`, tapi `V03` sudah mencetak). Assert skenario harus memakai `status_respon`/`tgl_respon`, bukan `tgl_terbit`.

## Arti `status_respon` yang sering ditanya (43 / 45 / 48 / 99)

Dua lapis master harus dibaca bersamaan:

| kode | label pendek (`m_table` grup `status_respon`) | detail per izin (`m_status_respon_detail`) |
| --- | --- | --- |
| **43** | Re-Konfirmasi Persyaratan | **tidak ada baris detail sama sekali** (0 baris); hanya dipakai di data (sektor 024/090/020), tidak ada `step_config` |
| **45** | Persyaratan terverifikasi | bervariasi per `id_lic`/kewenangan: "Proses ke Tahap Persetujuan (DPMPTSP/KEK/K/L/KPBPB/OIKN)" 12+ baris, tetapi ada juga "Menunggu Verifikasi Administrasi dan Substansi" (9) dan "Menunggu Validasi" (6) |
| **48** | Persetujuan Perizinan | "Proses ke Tahap Penerbitan oleh Kepala DPMPTSP" (6), "Menunggu Persetujuan dan Penandatanganan Dokumen HPK" (3) |
| **99** | Belum melengkapi persyaratan | "Tidak diterbitkan melalui OSS" (75), "Belum Melengkapi Persyaratan" (19), "Draft" (6) |

Cara membaca yang aman:

- **45 bukan satu arti.** Untuk antrean pemrosesan (`/list-disetujui` role 12 vs `/list-pemenuhan` role 49) `45` berperilaku sebagai **tahap persetujuan** — `45` tidak pernah masuk himpunan status `/list-pemenuhan`. Tapi untuk sebagian izin master menulisnya "Menunggu Verifikasi Administrasi dan Substansi"; selalu sebut `id_lic` saat menjelaskan.
- **99 adalah status awal/draft**, bukan penolakan. Izin baru hasil submit masih `99` sampai syarat lengkap; "Tidak diterbitkan melalui OSS" juga memakai `99`.
- **43 tidak punya workflow**: tidak ada di `m_status_respon_detail` dan tidak ada step `A*`/`V*` yang menyentuhnya — jangan cari timer untuk status ini.
- Untuk `id_lic` yang diuji sehari-hari: `019000000003`/`019000000030`/`029000000010` **tidak punya** baris detail untuk 43/45/48, jadi labelnya jatuh ke `m_table`; `056000000002` punya 6 baris `45` (semua "Proses ke Tahap Persetujuan", `role_user_pemroses=["79"]`).

## Apakah `45` wajib lewat `48` sebelum `50`? Tidak.

Bukti terukur dari `oss_rba_perizinan_log.izin_col_logs` (seluruh staging):

| transisi | jumlah |
| --- | --- |
| **`45 → 50` langsung** | **17.775** |
| `48 → 50` | 1.239 |
| `45 → 57` (fikpos) | 1.277 |
| `48 → 57` (fikpos) | 331 |

Jadi `48` **bukan tahap wajib**. `48` = sub-tahap persetujuan/penandatanganan (mis. "Proses ke Tahap Penerbitan oleh Kepala DPMPTSP", "Menunggu Penandatanganan Dokumen HPK") yang dipakai alur pemrosesan dua langkah (`service-pemrosesan` 45→48, lalu 48→50). Kalau aksi persetujuan langsung menerbitkan, atau penerbitan dipicu callback/integrasi, jalur `45 → 50` sah dan lazim. Pada sektor `019` pun kedua jalur ada (`45→50` dan `48→50` sama-sama tercatat oleh `service-pemrosesan`).

Tidak ada `step_config` yang memaksa rantai `45→48→50`; config yang memetakan `45 → 50` hanya milik `033000000015` (timer `A13`/`A16`). Jadi untuk SS `019000000003`, `48` bersifat **opsional** tergantung jalur aksi, bukan syarat.

## Fikpos kawasan (KEK/KPBPB) & pusat: dijalankan SIINAS, bukan OSS

**Koreksi penting (konfirmasi PO):** kewenangan **kawasan (KEK, KPBPB)** dan **pusat** memang punya fikpos, tetapi karena integrasinya penuh, fikpos berjalan di **sisi SIINAS**. OSS tidak menjalankan timer fikpos untuk mereka — OSS hanya menerima **push `status_respon`** dari SIINAS. **Push itu tidak hanya `57`**: bisa juga **`50`** (disetujui/terbit) dan **`90`** (ditolak), plus `45`/`48` sebagai tahap antara. Yang OSS urus hanya **kewenangan daerah**, dan itu pun hanya saat di **Unit Perizinan** dan **Penyetuju DPMPTSP** (role yang masih memakai hak akses OSS).

Terukur di `izin_col_logs` (Sep–Des 2026, `app_name='ext-ws'`): `50` = **975** transisi, `45` = 151, `90` = **44**, `57` = 20, `48` = 4 — jadi jalur push memang dominan berakhir `50`, bukan `57`.

Konsekuensi saat menguji:

- **Jangan mengharapkan** journal `A628`/`A685` berjalan untuk izin kawasan/pusat di produksi — kalau status menjadi `57` tanpa journal OSS, itu normal: datang dari callback (`app_name='ext-ws'`). Terukur Nov–Des: transisi ke `57` tercatat 103× oleh `service-step-worker` (daerah/OSS) dan **20× oleh `ext-ws`** (push eksternal).
- **Artefak staging yang harus disadari:** pada data uji, proyek ber-lokasi KEK/KPBPB tetap menyimpan `t_nib_proyek.id_kbli_kewenangan` yang berkode **`02` (kab/kota)**. Karena varian `A628` mencakup `kewenangan = 01|02`, timer OSS **ikut menyala** di staging (`45 → 57`) meski seharusnya tidak di produksi. Jangan simpulkan perilaku produksi dari kejadian ini — catat sebagai selisih data staging.

Konfigurasi `019000000003` sendiri (hasil urai `step_config`) hanya punya varian fikpos dari `00` dan `45`, tanpa varian dari `48`, dan tanpa varian `kewenangan` `03`/`04`. Itu **konsisten dengan desain**: `48` dan kawasan/pusat bukan wilayah OSS.

## Fikpos SS `45`/`48` berbasis SLA: aturan ada, tapi `48` tidak pernah di-arm (temuan 2026)

Master `oss_rba_master.m_izin_sla` untuk `019000000003` **memang punya aturan fikpos di `48`**: `status_respon=48`, `sla=7`, `next_status=57`, berlaku untuk `kewenangan` `01` dan `02` (baris `45` tersedia untuk `00`, `01`, `02`). Artinya secara desain, izin daerah yang berhenti di `48` semestinya gugur ke `57` setelah 7 hari.

Yang terjadi di data:

- `t_permohonan_izin_sla` untuk izin 2026 berstatus `48` **tidak pernah terisi**: `status_respon` NULL, `tanggal_berakhir` NULL, `flag_proses='N'` (contoh: `I-202612140325269458774`). Tanpa `status_respon`/`tanggal_berakhir`, worker tidak punya dasar menghitung jatuh tempo → tidak ada journal `A628`/fikpos yang dibuat.
- Seluruh 20 baris `t_permohonan_izin_sla` ber-`status_respon='48'` berasal dari **2023–2024** (`status='02'`), tidak ada satu pun dari 2026 → gap ini sistemik, bukan kasus tunggal.
- `step_config` untuk `019000000003` hanya punya varian dari `00` dan `45`; **tidak ada varian dari `48`** — jadi selain SLA, tidak ada jalur timer kedua yang bisa membuat journal di `48`.
- Asimetri tambahan di master: kewenangan `00` punya baris `45 → 57` tetapi **tidak punya** baris `48 → 57`.

Cara memeriksa saat QA bilang "daerah di 48 seharusnya ada fikpos":

```sql
SELECT status_respon, flag_proses, flag_aktif, tanggal_terbit, tanggal_berakhir
FROM oss_rba_perizinan.t_permohonan_izin_sla
WHERE id_permohonan_izin = '<I-…>';
-- status_respon NULL / tanggal_berakhir NULL → SLA 48 tidak ter-arm (gap sisi dev)
```

## Aturan yang menentukan diagnosis

- **Setiap penulisan ke `status_respon='00'` pada `id_lic 019000000003` otomatis meng-arm ulang `A685_1`.** Jadi status `00` **tidak bisa dipertahankan** lewat SQL saja; 2 menit kemudian naik sendiri ke 45 lalu 57.
- **`status_final='00'` adalah konvensi normal**, bukan tanda gagal. Dari 1,7 juta baris `id_lic 029000000010`, 1.684.603 ber-`status_final='00'` dan hanya 21.061 NULL — tidak ada nilai lain. Jangan "perbaiki" ke nilai karangan.
- **Role `qa_fajar` hanya SELECT di `oss_rba_common`** (`has_table_privilege(…,'UPDATE')=false`), jadi timer/journal tidak bisa dihentikan atau diubah dari DBX: `step_config.delay` maupun pembatalan journal butuh DBA/role lain.
- **Tidak ada menu admin** untuk step/workflow: pencarian `m_menu` untuk `%step%`/`%workflow%` = 0 baris.
- **"FIKPOS" bukan konfigurasi**: tidak ada tabel/kolom bernama `fikpos`. Yang ada hanya menu FE `0929/0930/0931` (`…/verifikasi-fikpos`, `…/persetujuan-fikpos`, `…/terbit-fikpos`) di bawah induk `09` (data permohonan DPMPTSP).

## Cara membaca jejak perubahan status

```sql
-- siapa mengubah status (dan lewat aplikasi apa)
SELECT colname, oldval, newval, updated_at, updated_by, app_name
FROM oss_rba_perizinan_log.izin_col_logs
WHERE keyname='id_permohonan_izin' AND keyval='<I-…>' ORDER BY updated_at;

-- step apa yang jalan + jadwalnya
SELECT journal_id, step_id, varian_id, status, description, actor, expired_at, executed
FROM oss_rba_common.step_journal WHERE object_id='<I-…>' ORDER BY journal_id;

-- log respons resmi (sering 0 baris walau status berubah)
SELECT * FROM oss_rba_perizinan_log.t_permohonan_izin_log_respon
WHERE id_permohonan_izin='<I-…>' ORDER BY created;
```

Tanda tangan yang membedakan penyebab: `updated_by='qa_fajar'` + `app_name='CloudBeaver …'` = intervensi manual SQL; `updated_by='oss_rba'` + `app_name='service-step-worker'` = timer yang mengeksekusi; `id_profile` NULL di `t_permohonan_izin_log_respon` = bukan aksi user.

**Format jawaban untuk "minta log/history" — `status_respon` dan `flag_webform` WAJIB ada.** Bentuk yang dipakai user: satu tabel ringkas berkolom `Waktu | status_respon | flag_webform | app_name`, nilai status ditulis `lama → baru`, tiap baris sukses diberi ✔, dengan judul `History/Log <nama dokumen> — <I-…>`. Jangan hanya menyajikan tabel itu tanpa dua kolom wajib tersebut, dan jangan mengganti `status_respon` dengan label naratif.

Sumbernya tiga dan harus dibedakan: transisi status dari `izin_col_logs` (`app_name` penentu asal perubahan), label/ttd per tahap dari `t_permohonan_izin_log_respon` (`ttd_nama` sering berisi label status atau nama penanda tangan, `keterangan` adalah **teks bebas** — jangan dipakai sebagai penanda jalur, karena isinya berbeda antar kasus dan bisa kosong/`-`), eksekusi engine dari `step_journal`. **`flag_webform` tidak pernah muncul sebagai `colname` di `izin_col_logs`** (terukur: 4 baris log = 4 transisi `status_respon` saja), jadi kolom itu diisi per tahap dari `t_permohonan_izin_log_respon` — cocokkan `status_respon` yang sama dalam jendela ±5 detik dari `updated_at` baris log — dan nilai kininya dari `t_permohonan_izin.flag_webform`. Saat user minta "tambahkan kolom flag_webform", jangan mengarang riwayat perubahannya: nyatakan kolom itu tidak punya audit trail, tampilkan nilai per tahap + nilai kini, dan sebut bahwa `NULL` pada tahap `48`/`50` berbeda arti dari `N`.

## Pitfalls

- **Loncatan status bukan bukti alur sistem.** `izin_col_logs` dengan `app_name='ext-ws'` + `updated_by='oss_rba'` menandakan status ditembak langsung (Postman/API/DB), sehingga `status_respon` bisa melompat, mis. `00` → `50` tanpa melewati `45`. Alur nyata lewat FE/BE selalu melewati status antara (`00` → `45` → `50`, kadang mampir `47`). Saat merancang assert atau menjelaskan bug, sebutkan dulu asal perubahannya; jangan menyimpulkan "sistem melewati 45" dari data hasil injeksi manual.

- **Satu UPDATE manual bisa menyeret izin LAIN di proyek yang sama.** `gen_hook`/`gen_hook_status` mengevaluasi objek terkait, bukan hanya baris yang Anda tulis: mengubah `status_respon` pada satu `I-…` pernah menurunkan izin saudara (satu `id_proyek`) dari `99` → `00` atas nama user DB, yang lalu memicu rantai `A685` sendiri. Setelah setiap penulisan status manual, baca ulang **semua** `t_permohonan_izin` dengan `id_proyek` yang sama dan bandingkan `status_respon` sebelum/sesudah — jangan hanya cek baris yang Anda targetkan. **Dan tunggu rantai fikposnya selesai sebelum melapor:** pada satu kasus izin saudara (SS `019000000003`) berjalan `99 → 00 → 45 → 57` dalam ±4 menit dan mencetak dokumen via `V01`, sehingga laporan "hanya baris target yang berubah" jadi salah. Cek ulang setelah ±140 detik + ±140 detik lagi, lalu sebut izin saudara itu beserta status akhirnya di laporan.
- **Perubahan `step_config` hanya berlaku untuk journal baru.** Journal yang sudah ada menyimpan `expired_at` sendiri, jadi menaikkan/menurunkan `delay` tidak menggeser jadwal yang sudah ter-arm — dan sebaliknya, journal lama tetap jalan walau config dinonaktifkan. Untuk menghentikan satu siklus, yang harus dibatalkan adalah journal-nya, bukan config-nya.
- **Buktikan dengan dua kali tunggu, bukan satu pembacaan.** Setelah menulis `00`, jadwal `A685_1` biasanya ±2 menit ke depan: `sleep 140` sebelum cek pertama (harus `45`), `sleep 140` lagi untuk cek kedua (harus `57`). Membaca terlalu cepat menghasilkan `00` dan terbaca sebagai "timer tidak jalan".
- **Jangan janjikan status bisa "dikembalikan" ke 00 tanpa syarat timer.** Sebut dulu bahwa `A685` akan jalan lagi; itu yang membuat hasilnya mengejutkan user.
- **Perbedaan jam:** `created/updated` pada tabel `oss_rba_perizinan` kadang tersimpan UTC (mis. 04:44) sementara `step_journal`/`now()` WIB (11:44). Bandingkan dengan `now()` sebelum menyimpulkan "jurnal lebih baru dari baris".
- **`tgl_respon`/`tgl_terbit` bisa berisi tanggal LAMPAU yang tidak terkait waktu kejadian.** Nilainya diisi dari payload pemanggil (callback/push), bukan `now()` server: pada satu izin `tgl_respon` & `tgl_terbit` = `2026-07-07` padahal transisinya 14 Des; izin lain `2026-03-01` padahal transisi Des. Jadi **jangan pakai kolom `tgl_*` sebagai bukti kapan status berubah** — pakai `updated` pada `t_permohonan_izin` atau `updated_at` baris `izin_col_logs`, dan sebutkan anomali tanggalnya bila relevan untuk laporan.
- **`A27_3` CANCELED "pasten_relation is in the past"** adalah normal untuk permohonan yang diajukan melewati tenggat — bukan error yang perlu diperbaiki.
- **`V01` (hook cetakan) tetap ditembak walau `tgl_terbit`/`tgl_respon` NULL.** Pada rantai fiktif positif, `V01_1` COMPLETED ±1 menit setelah status `57` meski tidak ada nomor/dokumen yang terbit — jangan pakai "ada hook cetakan" sebagai bukti izin benar-benar terbit, dan jangan heran bila log cetak muncul untuk izin yang tanggal terbitnya kosong.
- **Workflow hanya sebagian izin.** SPPL (`029000000010`) tidak punya baris `step_journal` sama sekali; jangan simpulkan "timer mati" dari object_id yang memang tidak pernah masuk engine.
- **`step_config.targets`/`varians` bertipe `json`, bukan `jsonb`.** Mengubah `delay` butuh roundtrip cast: `jsonb_agg(jsonb_set(e,'{delay}','3'))` dari `jsonb_array_elements(targets::jsonb)`, lalu `::json`. Perubahan tetap ditolak role QA (SELECT-only di `oss_rba_common`), jadi siapkan skripnya untuk DBA — jangan mencoba berulang lewat MCP.
- **Menetapkan izin "terbit" lewat SQL cukup tiga kolom.** Pola yang konsisten dengan data staging: `status_respon` = `50` (SPPL: `51`/`58` sesuai master `m_status_respon_detail`), `tgl_respon = now()`, `tgl_terbit = current_date`; `status_final` dibiarkan `'00'` dan `status_kirim` tidak diisi. `nomor` izin tetap kosong karena penomoran dikerjakan step `V01`/`Z01` yang tidak terpicu oleh UPDATE SQL — sampaikan itu sebagai sisa pekerjaan, jangan klaim dokumen sudah lengkap. Kalau `tgl_terbit` lama berisi tanggal lampau, bandingkan dulu dengan baris sejenis (`id_lic` + `status_respon` sama) sebelum mengubah: mayoritas baris sehat memakai tanggal hari terbit, bukan tanggal warisan.
- **Hanya tulisan ke `status_respon` yang meng-arm timer.** UPDATE kolom lain (mis. `flag_webform` `N` → `Y`) memunculkan NOTICE `gen_hook`/`gen_hook_status` tetapi `step_journal` tidak bertambah — NOTICE membuktikan trigger jalan, bukan bahwa ada step baru terjadwal.
- **NOTICE trigger bukan error.** Setiap UPDATE pada `t_permohonan_izin` memunculkan rangkaian NOTICE `gen_hook`/`gen_hook_status` (kadang menyebut `journal_id`/`object_id` lain). `affected_rows: 1` + NOTICE itu artinya sukses; jangan baca NOTICE sebagai kegagalan, tapi catat journal baru yang disebut karena itu timer yang baru ter-arm.
