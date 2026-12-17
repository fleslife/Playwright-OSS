# Workflow step engine (timer FIKPOS) & id_produk / id_lic resolution

Scope: staging `oss_rba_test`. Read when the question is about "timer SLA / FIKPOS",
"kenapa izin ini tiba-tiba jadi 57", "delay bisa diubah?", atau "id_produk / id_lic dari
sebuah izin atau proyek".

## 1. Timer FIKPOS = step engine, bukan tabel `fikpos`

Tidak ada tabel/kolom bernama `fikpos` di seluruh schema (dicek lewat `information_schema`).
"FIKPOS" hanya penamaan menu FE — `oss_rba_master.m_menu`: `0929` DALAM PROSES VERIFIKASI
(SLA FIKPOS), `0930` SUDAH VERIFIKASI MENUNGGU PERSETUJUAN (SLA FIKPOS), `0931` PENERBITAN
IZIN OTOMATIS (SLA FIKPOS), semuanya submenu induk `09` (`/datapermohonandpty/*-fikpos`).

Timer sesungguhnya tiga lapis:

| lapis | objek | isi |
|---|---|---|
| master durasi | `oss_rba_master.m_izin_sla` | `id_lic`, `status_respon`, `prev_state` → `next_status`, `sla` + `sla_satuan` (`01` = Hari, `m_table` grup `satuan_waktu`), `jenis_status`, `kewenangan` (`00` pusat / `01` prov / `02` kab-kota) |
| mesin step | `oss_rba_common.step_config` (+ `step_config_taint`) | `config_id`, `taint`, `name`, `table_name`, `primary_key`, `varians` (JSON), `targets` (JSON: `delay`, `work_day`, `status_respon`, `url`, `app_template_name`, `role_user`) |
| eksekusi / deadline | `oss_rba_common.step_journal` | `object_id`, `step_id`, `varian_id`, `job_id`, `status`, `description`, `actor`, `acknowledged`, `executed`, `expired_at` |

`step_config` terukur: 991 step, 20 `taint`, 13 tabel target, **semua `status='active'` huruf
kecil** (`status='ACTIVE'` = 0 baris — jangan simpulkan "tidak ada step aktif").
`step_journal`: 222.443 baris (16 Jul 2024 – 7 Des 2026), 57.595 objek, 421 step; status
`COMPLETED` 205.008, `ERROR` 8.499, `CANCELED` 4.222, `ABORTED` 2.729, `ONGOING` 1.129,
`FAILED` 819, `DELAYED` 33, `PAUSED` 4. Aktor hanya 4 nilai: `SYSTEM-WORKER`, `SYSTEM-LISTENER`, dst.

Contoh `step_config` yang menjawab "kenapa statusnya 57" untuk Sertifikat Standar
(`id_lic 019000000003`, SPPB/`id_resiko 15201v2025-04-04`, `kewenangan 01`):

| config | nama | varian | target |
|---|---|---|---|
| `A685` | `019000000003-15201v2025-2025` (taint `T11T`) | `status_respon 00` | `delay 2`, `work_day true` → **45** |
| | | `status_respon 45` | `delay 2`, `work_day true` → **57** (terbit fiktif positif) |
| `B46` | `notif-reminder-sla` | `00` | reminder verifikator `role_user 33`, `delay 1440` menit, template `reminder_permohonan_verifikator_fiktif_positif` |
| | | `45` | reminder penyetuju `role_user 08`, `delay 1440`, `…penyetujuan_fiktif_positif` |
| `A28` | `notif-terbit-penolakan` | `50/57/58/90` → pelaku usaha, `00` → verifikator | notifikasi hasil |
| `V01` | `ready_cetakan_izin_ss` | `50|51|57|58`, `jenis_perizinan 02|04` | panggil `back-cetakan:5000/sertifikat_standar/:id_proyek` |
| `Z01` | `nib_send_core_t_nib` | NIB terbit | kirim ke `form-gateway/send-status` / Kemendag |

Mengubah `delay`: nilainya elemen JSON di `targets`, bukan kolom —

```sql
UPDATE oss_rba_common.step_config
SET targets = (SELECT jsonb_agg(jsonb_set(e, '{delay}', '3'))
               FROM jsonb_array_elements(targets::jsonb) e)::json,
    updated = now()
WHERE config_id = 'A685' AND status = 'active';
```

### Satuan `delay` = MENIT, bukan hari

`delay: 2` pada `A685` berarti **2 menit**, bukan 2 hari, walaupun variansnya membawa `work_day: true`.
Bukti terukur dari `step_journal` (`expired_at - created`): `A685_1`/`A685_2` = **118 detik ≈ 2 menit**
(15–16 baris), `V01_1` (`delay 1`) ≈ 60 detik, `B46` (`delay 1440`) = 24 jam, `Z01`/`A28` (`delay 0`) = 0.

```sql
SELECT step_id, varian_id, count(*) AS baris,
       (avg(extract(epoch FROM (expired_at - created)))/60)::numeric(10,2) AS rata2_menit,
       (min(extract(epoch FROM (expired_at - created)))/60)::numeric(10,2) AS min_menit,
       (max(extract(epoch FROM (expired_at - created)))/60)::numeric(10,2) AS max_menit
FROM oss_rba_common.step_journal
WHERE expired_at IS NOT NULL AND step_id IN ('A685','V01','B46','Z01','A28')
GROUP BY 1,2 ORDER BY 1,2;
```

`work_day: true` tidak mengubah menit menjadi hari — ia membatasi hitungan ke jam kerja, sehingga journal
yang dibuat di luar jam kerja punya `expired_at` yang bergeser jauh (A685 terukur maksimum ~422 menit ≈ 7 jam)
walaupun mayoritas tetap ~2 menit. Saat user menanyakan satuan, jawab dengan angka `expired_at - created`
ini, bukan dari namanya.

**Hambatan yang sudah terbukti:** role `qa_fajar` punya `SELECT` tetapi **tidak** `UPDATE`/`INSERT`
pada `oss_rba_common.step_config` (`has_table_privilege` = true/false/false) → `permission denied`.
Tidak ada menu admin untuk step config (`m_menu` tanpa nama/path `%step%`/`%workflow%`), jadi perubahan
harus lewat DBA/migrasi. Dampak perubahan: berlaku untuk **semua** izin yang match varians (bukan satu
`I-…`); hanya journal baru yang terpengaruh (journal lama menyimpan `expired_at` sendiri); `work_day true`
= hari kerja; worker kemungkinan meng-cache config saat start (tidak bisa diverifikasi dari DB).

## 2. `step_journal` bukan audit perubahan data

Isinya hasil eksekusi step (`description` = "Target status_respon updated with value 57",
"Hook sent successfully", "Notification sent successfully"), **tanpa nilai before/after kolom**.
Untuk "status sebelumnya berapa" tetap pakai `oss_rba_perizinan_log.izin_col_logs`
(`keyname`/`keyval`/`colname`/`oldval`/`newval`/`app_name`), dan untuk riwayat respon izin
`oss_rba_perizinan_log.t_permohonan_izin_log_respon` (keterangan `DISETUJUI by <username>`,
penanda `(Hit by Postman)` bila diubah lewat API tanpa user). `hist_t_permohonan_izin` sering
**0 baris** untuk izin baru — jangan klaim "tidak ada log" sebelum cek `t_permohonan_izin_log_respon`.

## 3. `id_produk` — di mana sebenarnya

`t_nib_proyek` **tidak punya** kolom `id_produk`, dan `t_permohonan_izin.id_produk` hampir selalu NULL.
Sumbernya `oss_rba_perizinan.t_nib_proyek_produk` (PK `id_produk` = `O-…`, di-key `id_proyek`; kolom:
`kbli`, `id_nib_kbli`, `jenis_produksi`, `kapasitas`, `satuan`, `merk_dagang`, `id_satuan_produk`, `tkdn`).
Satu proyek bisa punya banyak produk, dan **satu produk dipakai bersama beberapa izin** proyek itu.

```sql
-- dari id_permohonan_izin
SELECT i.id_permohonan_izin, i.id_lic, COALESCE(m.nama_dokumen, i.nama_izin) AS dokumen_izin,
       i.id_proyek, p.id_produk, p.kbli, p.jenis_produksi, p.kapasitas, p.satuan
FROM oss_rba_perizinan.t_permohonan_izin i
LEFT JOIN oss_rba_master.m_izin m ON m.id_lic = i.id_lic
LEFT JOIN oss_rba_perizinan.t_nib_proyek_produk p ON p.id_proyek = i.id_proyek
WHERE i.id_permohonan_izin = 'I-…';

-- dari id_proyek (semua izin + produknya)
SELECT p.id_produk, p.id_proyek, i.id_permohonan_izin, i.id_lic,
       COALESCE(m.nama_dokumen, i.nama_izin) AS dokumen_izin, i.status_respon,
       p.kbli, p.jenis_produksi, p.kapasitas
FROM oss_rba_perizinan.t_nib_proyek_produk p
LEFT JOIN oss_rba_perizinan.t_permohonan_izin i ON i.id_proyek = p.id_proyek
LEFT JOIN oss_rba_master.m_izin m ON m.id_lic = i.id_lic
WHERE p.id_proyek = 'R-…' ORDER BY p.created, i.created;
```

Produk untuk izin turunan ada di tabel terpisah: `t_permohonan_ia_proyek_produk`,
`t_permohonan_ta_proyek_produk`, `t_permohonan_th_investasi_produk` (semua `oss_rba_perizinan`).

## 4. `id_lic` vs `id_permohonan_izin`

`I-2026…` adalah **`id_permohonan_izin`** (instance izin), bukan `id_lic`. `id_lic` adalah kode jenis
dokumen yang menunjuk `oss_rba_master.m_izin.id_lic` (`nama_dokumen`, `jenis_perizinan`, `aktif`,
`flag_integrasi`, `flag_hybrid`). Saat user menulis "id_lic I-…", koreksi pelan-pelan dan tampilkan
keduanya. Contoh staging: Sertifikat Standar = `019000000003`, Persetujuan Lingkungan = `029000000100`,
SPPL = `029000000010`, PKKPR Darat = `056000000002`.

## 4b. Flag per-izin yang ditanyakan sebagai atribut proyek (`flag_webform`)

`t_nib_proyek` **tidak punya** `flag_webform` — kolomnya milik `oss_rba_perizinan.t_permohonan_izin`
(dan salinan `_log`/`_temp`/`pencabutan`/`pengawasan_rutin`/`v_izin_efektif`). Saat user menulis
"flag_webform dari `R-…`", tampilkan **semua izin proyek itu** beserta flag-nya, bukan satu nilai:

```sql
SELECT i.id_permohonan_izin, i.id_lic, COALESCE(m.nama_dokumen, i.nama_izin) AS dokumen,
       COALESCE(i.flag_webform,'(NULL)') AS flag_webform, i.status_respon, i.created
FROM oss_rba_perizinan.t_permohonan_izin i
LEFT JOIN oss_rba_master.m_izin m ON m.id_lic = i.id_lic
WHERE i.id_proyek = 'R-…' ORDER BY i.created;
```

Satu proyek uji rutin membawa 3–4 izin sekaligus (SPPL `029000000010`, Persetujuan Lingkungan
`029000000100`, PKKPR Darat `056000000002`, Sertifikat Standar `019000000003`) dengan status berbeda
per baris, jadi satu pertanyaan "flag X" berujung pada tabel 4 baris — itu jawaban yang benar, bukan
satu nilai. Kalau user sebenarnya menanyakan flag level proyek, tawarkan padanannya di `t_nib_proyek`
(`flag_migrasi`, `flag_satu_lini`, `flag_berbantuan`, `flag_pernyataan_mandiri`) dan sebut `flag_webform`
tidak ada di sana.

## 5. Status `48` = proses ke tahap penerbitan

`m_status_respon_detail` untuk kode `48`: "Proses ke Tahap Penerbitan oleh Kepala DPMPTSP"
(keterangan "Permohonan telah diverifikasi dan sedang diteruskan ke tahap penerbitan oleh
:nama_verifikator", pemroses role `20`/`10`) atau "Menunggu Persetujuan dan Penandatanganan Dokumen
HPK" ("Proses validasi telah dilakukan"). Rantai yang teramati di staging: `00` → `45` → `48` → `57`/`58`,
dengan `id_kewenangan` NULL dan `id_daerah` 2171000000 (Batam) pada salah satu kasus.
