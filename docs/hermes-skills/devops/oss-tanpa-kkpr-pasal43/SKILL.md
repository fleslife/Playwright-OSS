---
name: oss-tanpa-kkpr-pasal43
description: "Use when testing OSS Tanpa KKPR Pasal 43 (KKPR reuse) flow."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, staging, kkpr, pasal43, perizinan, qa]
    category: devops
    related_skills: [oss-database-access, oss-rdtr-pd-pb-e2e, jira-backlog-qa, oss-add-kbli-manual]
---

# OSS Tanpa KKPR Pasal 43 (numpang KKPR existing)

## When to Use

- Backlog/story berjudul **"Tanpa KKPR Pasal 43"** / "Kemudahan Perizinan Berusaha Tanpa Kesesuaian
  Kegiatan Pemanfaatan Ruang" — biasanya sepasang BE + FE (plus clone `QA - BE` yang dipegang user).
- Menyusun skenario, menyiapkan data uji, atau mengeksekusi uji alur pemakaian ulang KKPR di OSS staging.
- Bukan untuk: alur KKPR/PD Darat biasa → `oss-rdtr-pd-pb-e2e`; cetak dokumen PKKPR → `playwright-oss-kkpr`.

## Mekanisme yang diuji

NKU baru di **Matra Darat** boleh memakai KKPR **Terbit** milik NKU lain pada **ID Lokasi yang sama**
kalau **KBLI 5 digit + Ruang Lingkup**-nya sama dan kombinasi itu ditandai di master mapping
(`flag_tanpa_kkpr='Y'`). NKU sumber harus **PB Terbit** dan sudah **Declare Commercial** di modul
Pengawasan. Kalau eligible: FK form KKPR disembunyikan, submit Form 2B loncat ke tahap berikutnya, dan
Form 2C / Perizinan Lingkungan / PB / PB-UMKU tetap jalan seperti biasa.

Tiga skenario inti: 0 kandidat (flow KKPR normal), 1 kandidat (notifikasi + auto-assign), >1 kandidat
(daftar, PU wajib pilih salah satu sebelum bisa lanjut).

## Data & mapping (staging `oss_rba_test`)

| Objek | Lokasi |
|---|---|
| Master mapping Pasal 43 | `oss_rba_master.m_kbli_ruang_lingkup.flag_tanpa_kkpr` (`Y` / `N` / `NULL`) |
| Relasi NKU baru → izin sumber | `oss_rba_perizinan.t_permohonan_izin.id_permohonan_izin_utama` varchar(30) (juga di `_temp`, `_log`) |
| Flag tambahan KKPR | `oss_rba_perizinan.t_izin_pkkpr.flag_rdtr` varchar(1) |
| KKPR Terbit | `t_permohonan_izin.status_respon = '58'` + baris `t_izin_pkkpr` pada `id_proyek_lokasi` yang sama |
| Status proyek | `t_nib_proyek.status`: `01` lokasi, `02` jenis kegiatan, `03` bangunan, `04` kelengkapan PD tata ruang, `05` data usaha |

Cek mapping sebelum apa pun (angkanya bergerak, tapi bentuknya stabil):

```sql
SELECT flag_tanpa_kkpr, count(*) jml, count(DISTINCT kbli) kbli_unik
FROM oss_rba_master.m_kbli_ruang_lingkup GROUP BY 1;
```

Pada satu run staging: `Y` ≈160 baris / 74 KBLI, `N` ≈25 baris / 15 KBLI, `NULL` ≈7.000 baris / ±2.900
KBLI — jadi mayoritas KBLI **tidak** bertanda. Contoh `Y`: `75002v2025` (ruang lingkup 28059–28064),
`07101v2025`, `07291v2025`, `05200`. Contoh `N` (untuk kontrol negatif): `38211v2025` (31210/31211),
`71202v2025` (34533), `91429v2025`, `55909v2025`.

## Kontrak API

```
POST /stg/v2/izin/proyek/checkEligibleTanpaKkprPasal43
  body: {id_permohonan, id_proyek_lokasi, kbli}
  resp: {success, data:{is_eligible, total_eligible, auto_assign,
         data_kkpr:[{id_proyek, kbli, uraian_kbli, id_ruang_lingkup, uraian_ruang_lingkup,
                     id_proyek_lokasi, nama_proyek, id_permohonan_izin, id_komitmen_pkkpr,
                     nomor_kkpr, tgl_terbit_kkpr, status_respon_kkpr, alamat_usaha}]}}
```

`POST /stg/v2/izin/proyek/prosesProyek` saat submit Form 2B (`status:"02"`, `is_draft:"N"`) menerima
field tambahan **`id_permohonan_izin_utama`** berisi `id_permohonan_izin` KKPR sumber. Tanpa field itu
flow normal. Perilaku BE yang diklaim pengembang dan harus diverifikasi di DB:

- izin KKPR sumber **disalin** ke baris `t_permohonan_izin` baru milik proyek baru dengan
  `id_permohonan_izin_utama` terisi; baris izin **sumber tidak berubah**.
- `status_proyek` loncat ke `'04'` — melewati `'03'` (Data Bangunan).
- Berlaku juga untuk pengajuan **Izin Lama Sebelum UU CK** (`status_proyek:'02'`).
- Penyalinan/relasi hanya saat `is_draft:'N'`; draft tidak membuat relasi.

## Procedure

1. **Gate deploy.** Komentar "merge ke develop/staging" bukan bukti build ada di environment uji. Tanya
   atau cek versi sebelum menjalankan skenario; uji di build lama = FAIL yang dijamin.
2. **Baca tiket + komentar** (`connectors__jira__GET_ISSUE` + `LIST_ISSUE_COMMENTS`). Kontrak endpoint dan
   aturan bisnis biasanya ada di komentar BE, bukan di description; description BE dan FE sering identik
   (satu BRD, FE hasil clone) — jangan menganggap FE punya AC tambahan.
3. **Siapkan data uji dulu di DB, jangan cari lewat klik-klik.** Butuh: lokasi `L` (Darat) yang punya
   KKPR `58`, KBLI+RL ber-flag `Y`, plus NKU baru di akun yang sama pada lokasi `L`. Kontrol negatif:
   KBLI flag `N`, KBLI flag `NULL`, RL berbeda, lokasi berbeda.
4. **Uji layer API lebih dulu** (curl dengan token sesi FE), baru UI. Endpoint cek bisa dinilai tanpa
   menyentuh form, dan hasilnya memisahkan bug BE dari bug FE.
5. **Verifikasi persistensi di DB** setelah submit: baris izin baru + `id_permohonan_izin_utama`,
   `status_proyek='04'`, dan **izin sumber identik** (bandingkan `status_respon`, `tgl_terbit`, `updated`
   sebelum/sesudah).
6. **Jalankan daftar skenario** di `references/skenario-uji.md` (34 baris, dikelompokkan per layer),
   tandai PASSED/FAILED/Blocked per baris.

## Deliverable skenario (bentuk yang dipakai user)

Saat diminta "susun skenario", hasilnya **xlsx**, bukan tabel panjang di chat:

- Sheet **`Skenario`**: `No | Layer | Skenario | Precondition/Data | Langkah ringkas | Expected Result |
  Ref UAT | Prioritas | Status` — kolom `Status` sengaja kosong untuk diisi saat eksekusi.
- Sheet **`Data & Precondition`**: mapping + KBLI contoh + kolom DB + catatan temuan, supaya pembaca
  tidak perlu menanyakan sumber angkanya.
- Simpan di `C:\Users\flesp\Documents\OSS` dan kirim `MEDIA:<path>`; di chat cukup ringkasan
  per-kelompok (BE endpoint / BE submit / FE / regresi) plus temuan data dan pertanyaan terbuka.

## Pitfalls

- **`flag_tanpa_kkpr` mayoritas `NULL`, dan `NULL` ≠ `Y`.** Endpoint yang memperlakukan NULL sebagai
  eligible akan meloloskan hampir semua KBLI. Skenario flag NULL wajib ada; kalau hasilnya eligible,
  itu temuan data mapping, bukan perilaku fitur.
- **`nomor_kkpr` bisa `null` walau `status_respon_kkpr` sudah `50`/`58`.** Jangan menganggap response
  rusak; catat sebagai pertanyaan "apa yang ditampilkan FE saat nomor kosong" — AC menuntut nomor KKPR
  tampil, jadi ini titik uji UI, bukan bug endpoint yang pasti.
- **Contoh id di komentar BE sering bukan dari `oss_rba_test`.** Cek keberadaan `id_proyek` /
  `id_permohonan_izin` dulu; 0 baris berarti datanya dari environment lain — cari data uji sendiri,
  jangan melaporkan "data tidak ada".
- **"Declare Commercial" tidak punya kolom/tabel bernama declare/commercial di schema `oss_rba_pengawasan*`.**
  Sebelum menilai aturan itu, minta BE menyebut sumber datanya; jangan mengarang tabel pengganti dan
  jangan menandai FAILED hanya karena tidak menemukan kolomnya.
- **Mapping `Y` hanya puluhan KBLI dan didominasi pertambangan/veteriner** — akun uji sering belum punya
  KBLI tersebut. Tambahkan lewat `oss-add-kbli-manual` atau minta seed; jangan menyimpulkan fitur tidak
  jalan dari dropdown kosong.
- **Status loncat ke `04` adalah perilaku yang diminta.** "Data Bangunan kosong / step 03 terlewat" pada
  proyek hasil Pasal 43 bukan bug; yang diuji justru apakah Form 2C dan seterusnya tetap bisa dilanjutkan.
- **Endpoint cek adalah read-only.** Kalau pemanggilan dua kali mengubah baris (atau memunculkan
  `t_permohonan_izin` baru), itu temuan, bukan efek samping wajar.
- **Validasi `id_permohonan_izin_utama` harus ada di BE, bukan hanya FE.** Kirim id izin yang bukan KKPR
  Terbit pada lokasi itu (atau id palsu) langsung ke `prosesProyek`; kalau diterima, relasi bisa dibuat
  ke izin sembarang.

## Verification

- [ ] Mapping dibaca dari `oss_rba_master.m_kbli_ruang_lingkup.flag_tanpa_kkpr`, bukan dari tabel lain.
- [ ] 0 / 1 / >1 kandidat masing-masing punya bukti response endpoint.
- [ ] Setelah submit: `id_permohonan_izin_utama` terisi, `status_proyek='04'`, izin sumber identik.
- [ ] Skenario non-eligible tetap menjalankan alur KKPR/PD lama tanpa regresi.
