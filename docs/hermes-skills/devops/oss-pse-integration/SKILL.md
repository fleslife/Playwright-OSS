---
name: oss-pse-integration
description: "Use when testing OSS PSE/TDPSE & SIUPMSE integration."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, pse, tdpse, siupmse, buln, pmse, postbox, komdigi, kemendag]
    category: devops
    related_skills: [oss-database-access, jira-backlog-qa, oss-sinas-integration]
---

# OSS PSE / BULN PMSE — pendaftaran SE & integrasi K/L

## When to Use

- Backlog menyebut **PSE, TDPSE, SIUPMSE, BULN PMSE, KP3A**, "sistem elektronik", atau sektor
  Komdigi (`059`) / Perdagangan (`065`, `090`).
- Menguji pengajuan SE sampai terbit, atau integrasi status ke K/L lewat **postbox**.
- Bukan domain ini: SINAS/industri daerah (`oss-sinas-integration`), KKPR (`playwright-oss-kkpr`).

## Peta data (staging `oss_rba_test`)

Query pelacakan per-aplikasi (rantai `P11-…` → `PSE-…` → `I-…`, JOIN yang aman, dan query mana yang
kena timeout 60 s) sudah dikumpulkan di skill `oss-database-access`, file referensi `pse-buln-trace.md`;
baca itu sebelum menulis join, lalu kembali ke sini untuk prosedur uji dan pembacaan UI.

| Tabel | Isi | Kunci |
| --- | --- | --- |
| `oss_rba_perizinan.t_nib_pse` | Data prinsipal/PJ pendaftaran PSE | `id_permohonan` (`P11-…`) |
| `oss_rba_perizinan.t_nib_pse_detail` | Per-sistem elektronik (sektor, sub sektor, domain) | `id_permohonan` + `id_pse` (`PSE-…`) |
| `oss_rba_perizinan.t_nib_pmse_tdpse` | TDPSE terbit + `nomor_tdpse` | `id_permohonan` / `id_pse` |
| `oss_rba_perizinan.t_permohonan_izin` | Izin hasil submit PSE | `id_permohonan` (`P11-…`); `id_proyek` = `PSE-…` |
| `oss_rba_services.t_permohonan_izin_postbox` | Antrean kirim status ke K/L | `id_permohonan_izin` (`I-…`) |
| `oss_rba_master.m_izin` | Nama izin + `url_send_status` + `flag_integrasi` | `id_lic` |

**`P11-…` = `id_permohonan`, bukan `id_proyek`.** Query `t_permohonan_izin` dengan
`WHERE id_proyek = 'P11-…'` selalu 0 baris — pakai `id_permohonan`, lalu `id_proyek` akan berisi
`PSE-…`. Salah kolom di sini = false negative yang mudah dilaporkan sebagai bug.

## `id_lic` yang sering muncul

| id_lic | Izin | Integrasi |
| --- | --- | --- |
| `059000000067` | TDPSE Asing (Komdigi) | Y |
| `090000000102` | SIUPMSE (Kemendag) | Y |
| `065000000003` / `065000000002` | NIB / Tembusan | N — tidak pernah masuk postbox |
| `090000000001` | Tanda Daftar Perusahaan | N |
| `026000000010`, `600000000001`, `601000000001` | WLKP, BPJS Kesehatan, BPJS TK | Y |

`flag_integrasi='N'` → tidak ada baris postbox sama sekali itu **normal**, bukan bug.

## Arti postbox (`m_table` grup `flag_kirim` / `status_kirim`)

| flag_kirim | Arti | | status_kirim | Arti |
| --- | --- | --- | --- | --- |
| 11–14 | antrean kirim baru ke K/L (lane) | | 00 | menunggu pengiriman |
| 00 | selesai diproses | | 02 | telah terkirim |
| 69 | bukan data integrasi | | 03 | gagal terkirim |

`jml_kirim` tinggi + `tgl_terkirim` NULL = sudah dicoba berulang tapi belum pernah sukses.

## Alur UI (staging)

```
perizinan-stg/#/dashboard
 → nav "Perizinan Berusaha" → "Daftar Permohonan"
 → perizinan-stg/#/permohonan/buln/pse-tracking     ("Tracking PSE Asing")
```

Halaman tracking menampilkan per permohonan: NIB, tabel **No | Data Sistem Elektronik | Status
SIUPMSE | Status**. Kolom Status berisi `NIB Terbit`, `TDPSE Terbit`, tombol `Unduh TDPSE`.
Desain yang diminta untuk kolom **Status SIUPMSE**: baris sektor Kemendag → `SIUPMSE Terbit` +
tombol `Unduh SIUPMSE`; sektor lain → `-` (strip).

## Prosedur uji (read-only dulu, UI belakangan)

1. Ambil `id_permohonan` + `id_pse` dari `t_nib_pse_detail`; catat `sektor_sistem`
   (`059` Komdigi, `065`/`090` Perdagangan).
2. Cek izin turunannya di `t_permohonan_izin` **per `id_permohonan`**: ada atau tidak, `id_lic`,
   `status_respon`, `status_final`.
3. Cek `t_nib_pmse_tdpse` untuk `id_permohonan`/`id_pse`: TDPSE benar-benar tercatat atau tidak.
4. Cek postbox per `id_permohonan_izin`: `status_kirim`, `flag_kirim`, `tgl_terkirim`, `jml_kirim`,
   dan **kutip `keterangan`** apa adanya — pesan balikan K/L adalah root cause terkuat.
5. Baru buka UI tracking untuk membandingkan kolom status dengan desain.

## Sinyal cepat

- `SELECT max(created) FROM t_nib_pmse_tdpse` **berhenti di tanggal lama** sementara ada pengajuan
  baru = penerbitan TDPSE macet secara sistemik, bukan satu akun. Laporkan tanggal terakhir terbit.
- Postbox `status_kirim='03'` dengan `keterangan` berisi **"Perizinan dengan kode OSS <id_lic> tidak
  ditemukan"** = K/L menolak karena kode izin tidak dikenali di sisi mereka (mapping/kode yang
  dikirim), bukan sekadar jaringan. Ini yang membuat SIUPMSE tidak pernah terbit.
- `keterangan` berisi `"no response"` untuk WLKP/BPJS = kegagalan koneksi gateway, beda kasus.

## Jebakan

- **Label kolom tidak sama dengan status izin.** Kolom Status SIUPMSE bisa menampilkan teks generik
  (`Terbit Otomatis`) untuk semua sektor walaupun izin SIUPMSE-nya sendiri masih `status_respon 00`.
  Jangan simpulkan "SIUPMSE terbit" dari label UI — cocokkan dengan `t_permohonan_izin`.
- **Tombol bergantung status izin.** `Unduh SIUPMSE` tidak akan muncul selama izin SIUPMSE belum
  terbit; kalau izinnya gagal terkirim ke K/L, verdict-nya `Blocked` (bukan FAILED) untuk baris UI-nya,
  dan FAILED untuk baris integrasi postbox-nya.
- **`id_update_ds` bukan kolom DB.** Field itu hidup di payload API; padanan yang bisa di-query:
  `status_ds`, `status_ds_perubahan`, `id_upload_ds` di `t_permohonan_izin`.
- **Satu sistem elektronik bisa punya beberapa PSE** (`PSE-…` berbeda) untuk `id_permohonan` yang sama;
  hitung per `id_pse`, jangan agregasi seluruh `id_permohonan` lalu mengklaim duplikasi.
