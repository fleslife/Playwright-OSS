# PSE / BULN / KP3A (TDPSE) — melacak permohonan dan pengiriman ke K/L

Domain PSE punya tabel sendiri. Jangan mulai dari `t_nib_proyek`/`t_nib_kbli`; rantai id-nya beda.

## Rantai id

| Prefix | Kolom pemilik | Arti |
| --- | --- | --- |
| `P11-…` | `oss_rba_perizinan.t_nib_pse.id_permohonan` | aplikasi PSE (header) |
| `PSE-…` | `t_nib_pse_detail.id_pse` | detail sistem elektronik; untuk izin, nilai ini duduk di `t_permohonan_izin.id_proyek` |
| `I-…` | `t_permohonan_izin.id_permohonan_izin` | satu baris per izin (`id_lic` menentukan jenis) |
| `PMS-…` | `t_nib_pmse_detail.id_pmse` | detail KP3A/PMSE |
| TDPSE terbit | `t_nib_pmse_tdpse` (`id_permohonan`, `id_pse`, `nomor_tdpse`) | nomor tanda daftar yang terbit |

## Kode izin yang sering muncul (staging)

| `id_lic` | `nama_dokumen` | `flag_integrasi` |
| --- | --- | --- |
| `059000000067` | Tanda Daftar PSE (TDPSE) Asing — Kirim ke Komdigi | Y |
| `090000000102` | SIUPMSE — Kemendag (`ws.kemendag.go.id`) | Y |
| `065000000003` / `065000000002` | NIB / Tembusan | N |
| `090000000001` | Tanda Daftar Perusahaan | N |
| `026000000010` | WLKP | Y |
| `600000000001` / `601000000001` | BPJS Kesehatan / Ketenagakerjaan | Y |

`flag_integrasi='N'` = tidak pernah masuk postbox, jadi "tidak ada baris postbox" bukan bug untuk izin ini.

## Postbox — di sinilah bukti pengiriman K/L

`oss_rba_services.t_permohonan_izin_postbox`: `id_permohonan_izin`, `status_kirim`, `flag_kirim`,
`tgl_terkirim`, `jml_kirim`, `keterangan` (JSON balikan K/L), `dt_added`, `dt_updated`.

| `flag_kirim` | Arti |
| --- | --- |
| `11`–`14` | antrean kirim baru ke K/L (per lane) |
| `00` | selesai diproses |
| `69` | bukan data integrasi (tidak dikirim) |

| `status_kirim` | Arti |
| --- | --- |
| `00` | menunggu pengiriman |
| `02` | telah terkirim |
| `03` | pengiriman gagal |
| `69` | bukan data integrasi |

## Resep

```sql
-- 1) Semua izin satu aplikasi PSE
SELECT id_permohonan_izin, id_proyek, id_lic, status_respon, status_final, created
FROM oss_rba_perizinan.t_permohonan_izin
WHERE id_permohonan = '<P11-…>' ORDER BY created DESC;

-- 2) Status kirim per izin
SELECT p.id_permohonan_izin, p.id_lic, pb.status_kirim, pb.flag_kirim, pb.tgl_terkirim, pb.jml_kirim, pb.keterangan
FROM oss_rba_perizinan.t_permohonan_izin p
LEFT JOIN oss_rba_services.t_permohonan_izin_postbox pb
       ON pb.id_permohonan_izin = p.id_permohonan_izin
WHERE p.id_permohonan = '<P11-…>' ORDER BY p.created DESC;

-- 3) TDPSE sudah terbit?
SELECT id_permohonan, id_pse, nomor_tdpse, sektor, created
FROM oss_rba_perizinan.t_nib_pmse_tdpse
WHERE id_permohonan = '<P11-…>' OR id_pse IN ('PSE-…');

-- 4) Sejak kapan TDPSE berhenti terbit (menentukan awal outage)
SELECT count(*), max(created) FROM oss_rba_perizinan.t_nib_pmse_tdpse;
```

## Jebakan

- **Tiket menyebut `id_proyek` untuk nilai `P11-…`** — `P11-` adalah `id_permohonan`; `id_proyek` berisi
  `PSE-…`. Query by kolom yang salah menjawab "0 baris" dan terbaca sebagai bug yang tidak ada.
- **`t_nib_pmse_tdpse` kosong bukan otomatis bug satu kasus.** Bandingkan dengan `max(created)` global:
  kalau tidak ada baris baru sejak tanggal tertentu, itu outage yang berlaku untuk semua pendaftaran —
  jauh lebih kuat sebagai temuan.
- **Retry user menggandakan permit.** Satu aplikasi bisa punya belasan `I-…` untuk `id_lic` yang sama
  (satu per percobaan). Hitung per `id_permohonan` + `id_lic` sebelum menyebut duplikasi.
- **`t_permohonan_izin_postbox` tidak bisa di-DELETE role DBX** — lihat `references/account-cleanup.md`.
- **Simpan pesan K/L apa adanya**: `{"status":2,"keterangan":"Perizinan dengan kode OSS … tidak ditemukan"}`,
  `{"message":"no response"}`, atau `{"status":1,"keterangan":"Sukses menerima NIB"}` — ini yang
  membedakan masalah mapping kode izin di sisi K/L dari masalah jaringan.

## Akun uji

Staging PSE memakai username `QA898226102026y` (bukan email yang tertulis di tiket). Password disimpan
user di vault — jangan disalin ke skill atau chat.
