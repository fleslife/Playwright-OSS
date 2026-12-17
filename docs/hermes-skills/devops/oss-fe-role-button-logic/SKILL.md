---
name: oss-fe-role-button-logic
description: Use when a pemrosesan-stg button differs per role.
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [oss, frontend, role, button, pemrosesan, list-disetujui]
    category: devops
    related_skills: [oss-workflow-step-timer, oss-database-access]
---

# OSS pemrosesan-stg: kenapa tombol beda antar role

## When to Use

- Satu permohonan tampil di menu yang sama untuk beberapa user, tapi tombolnya beda: **"Lihat Data"** vs **"Proses Persetujuan"**.
- Perlu memastikan apakah sebuah role *tidak berhak* atau hanya *label tombolnya* yang read-only.
- Menjelaskan temuan QA "user X cuma bisa lihat, user Y bisa proses" tanpa menebak.

## Fakta dasar

- Aplikasi `pemrosesan-stg.oss.go.id` menyimpan konteks user di **localStorage**: `role`, `kode_instansi`, `id_kawasan`, `kantor`, `auth`. Semua percabangan tombol memakai nilai itu, bukan query DB saat render.
- **Satu path bisa dimiliki beberapa `menu_id`** di `oss_rba_master.m_menu` (path `/list-disetujui` dipakai `0907`, `0908`, `0909`), dan `m_menu_role` memetakan role per `menu_id`. Contoh nyata: `0907` = role 12 (+07/08/17/24/33/…), `0908` = role 10/20/135, `0909` = role 49. Jadi "menu muncul" ≠ "punya aksi".
- Label resmi role ada di `oss_rba_master.m_table` grup **`role_user`**: `10` PTSP - Pengelola Hak Akses, `12` Pengelola Hak Akses BP Batam, `17` **Administrator KEK**, `20` PTSP - Unit Perizinan, `40` DPMPTSP - Dalak, `49` OPD Teknis. Jangan menebak dari username: akun `batam01` bernama "Pengelola Hak Akses KPBPB BATAM" tapi role-nya tetap `17`.

## Sumber kebenaran: bundle FE

Label tombol tidak ada di DB. Ambil dari bundle (butuh akses jaringan internal user):

```bash
curl -sk https://pemrosesan-stg.oss.go.id/ -o pem.html
grep -o 'src="[^"]*\.js[^"]*"' pem.html            # → ./assets/index-*.js
curl -sk https://pemrosesan-stg.oss.go.id/assets/index-<hash>.js -o pem.js
grep -o '"[^"]*\.js"' pem.js | tr -d '"' | sort -u   # daftar chunk
grep -o 'list-disetujui.\{0,300\}' <chunk-homeKld>.js  # → ./list-<hash>.js
curl -sk https://pemrosesan-stg.oss.go.id/assets/list-<hash>.js -o list.js
```

Halaman `/list-disetujui` = chunk `list-<hash>.js` (judul `DAFTAR PERMOHONAN DISETUJUI`). Cari `roleButton` dan rantai `Proses Persetujuan` di chunk itu — semuanya satu ekspresi panjang, jadi baca berurutan.

## Rantai keputusan tombol (chunk `list-*`, dievaluasi berurutan)

1. role in (`49`,`20`,`135`) **dan** `id_lic='043000000108'` → status `45` & role (`20`,`135`) = "Lihat Data", selain itu "Proses Persetujuan".
2. **`roleButton.includes(role)` → "Lihat Data"**, dengan `roleButton = ["82","83","84","33","92","07","64","81","73","127","126","49","60","77","79","143"]`.
3. role `20` + `id_lic='056000000002'` → "Lihat Data"; `kode_instansi='019000000'` + `id_lic='019000000030'` → "Lihat Data".
4. `status_respon` in (`48`,`40`) & role in (`20`,`12`,`135`) → "Lihat Data".
5. **`status_respon` in (`45`,`40`) & (role in (`109`,`10`) atau (role `17` & `id_kawasan='140'`)) → "Lihat Data"** ← inilah jalur pengelola hak akses KPBPB Batam.
6. `checkIsJenisPerizinanWiup(t) && !isActionsAllowed(t)` → "Lihat Data"; `id_lic='056000000005'` + role `243` → "Detail KKKPR Pasal 48".
7. **Selain semua di atas → "Proses Persetujuan"** (default untuk role `12`).

Konsekuensi yang sering bikin salah paham:

- Role 49 dapat "Lihat Data" bukan karena statusnya, tapi karena **masuk daftar `roleButton`** (aturan 2).
- Role 17 **tidak** ada di `roleButton`; ia dapat "Lihat Data" lewat **aturan 5** yang mensyaratkan `id_kawasan='140'` (KPBPB Batam) dan status `45`/`40`. Role 17 di kawasan lain akan jatuh ke default "Proses Persetujuan".
- Role 12 tidak pernah masuk `roleButton`, jadi default-nya "Proses Persetujuan" — kecuali id_lic/status khusus pada aturan 1/3/4.

## Kenapa barisnya muncul untuk semua role

`getDataPemrosesan()` memilih filter status berdasarkan role:

| role | status yang diambil |
| --- | --- |
| default | `45,82,33,38` |
| `82` / `83` | `84` / `85` |
| `84`,`47`,`48` | `86` |
| **`49`,`20`,`10`,`109`,`12`,`17`,`135`** | **`45,48,33,40,38`** |
| `179`,`79`,`143`,`243` | `45` |

Karena `45` (menunggu verifikasi) ada di himpunan role 49/12/17, permohonan yang sama tampil di ketiga akun — perbedaannya hanya tombol, bukan visibilitas baris.

## Cara menjawab pertanyaan "kenapa tombolnya beda"

1. Tentukan `id_lic`, `status_respon`, `id_daerah`/`id_kawasan` dari `t_permohonan_izin` + `t_nib_proyek_lokasi`.
2. Tentukan `role_user` tiap akun dari `oss_rba_auth.m_profile_role` ⨝ `m_profile` (ingat: `m_profile_role` hanya punya `id_profile` + `role_user`; instansi ada di `m_profile.kode_instansi`).
3. Jalankan rantai aturan di atas secara manual — jangan menyimpulkan "role tidak berhak memproses" hanya dari label tombol; yang berubah adalah **label/route**, bukan hak akses menu.
4. Bila perlu bukti baru, ambil chunk `list-<hash>.js` di staging dan cek ulang `roleButton` — daftar ini bisa berubah antar rilis.

## Menu verifikasi (`/list-pemenuhan`) vs persetujuan (`/list-disetujui`)

Jangan tertukar: **status `45` = "Proses ke Tahap Persetujuan DPMPTSP Unit Perizinan"** (`m_status_respon_detail`), jadi izin ber-status `45` sudah lolos verifikasi dan hanya menunggu persetujuan. Konsekuensinya:

| menu | route | status yang diambil (role 49) | aksi |
| --- | --- | --- | --- |
| verifikasi | `/list-pemenuhan` | `00,10,20,32,35,39` (default `00,81,32,40,35,20`) | "Proses Verifikasi" (`textVerifikasiProses`) |
| persetujuan | `/list-disetujui` | `45,48,33,40,38` | "Lihat Data" untuk role 49, "Proses Persetujuan" untuk role 12 |

`45` **tidak** masuk himpunan `/list-pemenuhan`, jadi mencari aksi verifikasi pada izin `45` akan sia-sia — aksi itu milik role 12 di `/list-disetujui`.

`textVerifikasiProses()` di chunk `/list-pemenuhan` (role 49): default "Proses Verifikasi", kecuali status `31` → "Lihat Data", `id_lic='043000000108'` (hanya role 20/status 39 yang memproses), role 49 + `flag_perubahan/flag_perpanjangan ∈ (Y,P)` + `id_lic='056000000002'` → "Lihat Data", `id_lic='056000000005'` → "Review Permohonan" (status `00`) / "Detail KKKPR Pasal 48" (status `10`), atau role di `formSetujui` / `jenis_perizinan='08'` tanpa `allowed_actions` → "Lihat Data".

## Siapa verifikatornya: tidak tersimpan per izin

Instansi ditentukan dari **kawasan/lokasi**, bukan hanya `kode_kewenangan` KBLI. Contoh terukur: `029000000010` di `#Darat#KEK#SIINAS` (lokasi `L-202604201321517399326`, `flag_kawasan='Y'`, `kawasan=156` → **KEK Kendal**, `jenis_kawasan='02'`) — meski `m_kbli_resiko_kewenangan.kode_kewenangan='02'`, aktornya adalah instansi KEK dengan `kode_instansi` **`605332400`** (pola `605` = kawasan + `332400` = region). Akunnya: `kendal01` (role 17 Administrator KEK), `kendal02`/`kendal03` (role 40 DPMPTSP-Dalak), `kendal04` (role 49 verifikator layer 1). Tidak ada role 12 di KEK ini — jadi persetujuan jatuh ke role 17 (tombol default "Proses Persetujuan" karena `id_kawasan≠140`).

Cara cepat menemukan instansi kawasan: `oss_rba_auth.m_user_kawasan` (`id_kawasan` = kolom `kawasan` di lokasi) → `m_profile.kode_instansi`; lalu daftar akunnya `m_profile_role` ⨝ `m_profile` dengan prefix `kode_instansi` itu.

## Penugasan verifikator tidak tersimpan per izin

**403 `"user ini tidak dapat memproses data"` = murni otorisasi role, bukan token.** Terukur pada `POST /stg/v1/webform/submitNotifikasi` yang dipanggil dengan JWT role `10` (Pengelola Hak Akses, `ptsp_oss3217-1`): JWT masih valid (`exp` 3 jam), `verification_token` mencocokkan izin & profile, tetapi backend tetap menolak dengan keterangan itu. Role `10` hanya boleh *Lihat Data*; aksi pemrosesan (`submitNotifikasi`, Proses Persetujuan, verifikasi) milik role `20` (Unit Perizinan), `49`/`135` (verifikator) dan penyetuju terkait.

Jangan salah diagnosis ke arah token kedaluwarsa. Token basi biasanya berbunyi lain ("token tidak valid"/"token expired"); pesan **"user ini tidak dapat memproses data"** selalu soal role ↔ tahap izin. Cek juga `status_respon` izin: `submitNotifikasi` untuk tahap verifikasi (`45`); pada `48` tahapnya sudah persetujuan/penerbitan.

**Verifikasi bisa dua lapis (istilah user: "2 Layers verifikator HakAkses"):** layer-1 = **verifikator unit perizinan** (role 49), layer-2 = **verifikator pengelola hak akses** (role pengelola/10/17 tergantung instansi). Skenario SIINAS daerah yang PASSED (`KI_PuloGadung`, `Lembang`) melewati dua akun verifikator berbeda — jadi saat menelusuri "siapa yang harus memverifikasi", sebutkan lapisnya, bukan hanya role 49. di `oss_rba_perizinan` (tidak ada `%verifikator%`, `%lock%`). Penugasan terjadi saat verifikator **membuka** permohonan: FE memanggil `POST pemrosesan/lock-verifikator-181` (`{id_permohonan_izin, id_profile}`), jadi siapa pun role 49 di instansi itu yang lebih dulu mengunci — first-come. Yang bisa dijawab dari DB hanya **instansi + role** (via `m_instansi_kewenangan`/`m_kewenangan_criteria` + `m_profile_role`), bukan nama orang.

## Format jawaban yang dipakai user: "perlu diverifikasi/disetujui oleh instansi apa?"

User (QA) memakai kalimat itu dan mengharapkan **instansi + role + tahap**, bukan nama orang. Jawab dengan urutan ini:

1. Tahap sekarang dari `status_respon` — verifikasi (`00/10/20/32/35/39`) atau persetujuan (`45/48`) atau terbit (`50/51/57/58`).
2. Instansi tujuan dari `id_kbli_kewenangan` → `m_kbli_resiko_kewenangan.kode_kewenangan`, lalu `m_instansi_kewenangan` + `m_kewenangan_criteria` (perhatikan `jenis_perizinan` dan `left(id_lic,3)`; sektor `019` dikecualikan dari KLD sehingga jatuh ke KPBPB Batam bila kawasan).
3. Role yang beraksi: role **49** = verifikasi, role **12** / **17** = persetujuan tergantung kawasan (12 = Pengelola Hak Akses BP Batam yang memproses persetujuan KPBPB; 17 = Administrator KEK yang memproses persetujuan di kawasan KEK). Role 40 (DPMPTSP-Dalak) tidak punya menu pemrosesan.
4. Daftar akun role tersebut di instansi itu (`m_profile.kode_instansi`, contoh KPBPB Batam = `606217100`, DPMPTSP Kota Batam = `604217100`).
5. Kalau ditanya "siapa orangnya": jelaskan tidak tersimpan di DB (lihat bagian lock di atas).

Jangan campur istilah: **verifikasi ≠ persetujuan**. Verifikasi oleh verifikator (role 49) di `/list-pemenuhan`; persetujuan oleh penyetuju (role 12) di `/list-disetujui`.

## Diagnosa 403 pada `POST /stg/v1/webform/submitNotifikasi`

Endpoint ini dipakai tombol verifikasi/persetujuan webform. Bila 403, periksa **tiga hal berurutan** — jangan langsung menyalahkan payload:

1. **`verification_token` kedaluwarsa (penyebab tersering).** Body berisi `verification_token` yang base64-nya adalah `<id_permohonan_izin>:<id_profile>:<exp_epoch>:<hash>`. Decode dan bandingkan `exp` dengan waktu sekarang. Token ini **berumur ±40 menit dan sekali pakai**, sedangkan **JWT `Authorization` hidup ±3 jam** — jadi kondisi paling menipu adalah **JWT masih valid tapi `verification_token` sudah basi**. Solusi: buka ulang halaman detail izin (FE menerbitkan token baru), submit ulang, jangan replay cURL lama.
2. **Role akun tidak berwenang untuk aksi itu.** Baca `roles` pada payload JWT. Role `10` (Pengelola Hak Akses) hanya mendapat "Lihat Data" (aturan 5 pada rantai tombol di atas) — submit verifikasi/persetujuan dari akun role 10 akan ditolak. Pakai akun sesuai tahap: role **49** untuk verifikasi (`/list-pemenuhan`), role **20**/`12`/`17` untuk persetujuan (`/list-disetujui`).
3. **Status izin tidak cocok dengan tahap endpoint.** `submitNotifikasi` dipakai pada tahap verifikasi (`status_respon` kecil / `45`); izin yang sudah `48` berada di tahap persetujuan/penerbitan, jadi kiriman verifikasi untuknya wajar ditolak.

Catatan payload: seluruh nilai `dataWebform` (`id_permohonan_izin`, `id_proyek`, `status_respon`) dienkripsi CryptoJS (`U2FsdGVkX1…`) dengan passphrase milik FE — **jangan mencoba mendekripsinya**; untuk tahu izin mana yang dikirim dan kapan tokennya mati, cukup pakai `verification_token`. Jangan pula menyimpulkan nilai `status_respon` dari body.

Siapkan bukti sebelum menyalahkan backend: minta **body respons 403** (`kode`/`keterangan`). Ia membedakan token kedaluwarsa vs role tidak berwenang vs status tidak sesuai. Skrip bantu: `scripts/decode_oss_tokens.py` (cetak payload JWT, `iat`/`exp` WIB, dan isi `verification_token`).

## Pitfalls

- **Status `45` hasil injeksi `back-perizinan`/`ext-ws` tidak otomatis masuk antrean instansi.** Contoh terukur: `I-202612102014177283531` (SPPL `029000000010`, proyek `#Darat#KEK#SIINAS`) berubah `99 → 45` oleh `updated_by='oss_rba'`, `app_name='back-perizinan'`, **tanpa** baris `step_journal`, **tanpa** baris `t_permohonan_izin_sla`, `id_kewenangan` NULL, dan `id_proyek_lokasi` NULL. Akibatnya izin tidak terikat ke instansi mana pun: akun KEK Kendal (`kendal01` role 17, `kendal04` role 49) **tidak melihatnya**, dan tidak ada tombol verifikasi/persetujuan yang bisa diklik. Sebelum menjawab "instansi X", cek dulu ketiga hal ini: `step_journal` ada/tidak, `id_kewenangan` terisi/tidak, dan `id_proyek_lokasi`/`t_nib_proyek_lokasi.id_proyek` terhubung/tidak.
- **SPPL (`029000000010`) tidak punya workflow sama sekali.** Terukur: **36.260 dari 36.260** izin SPPL ber-`status_respon='45'` tidak punya baris `step_journal`, dan seluruhnya `id_proyek_lokasi` NULL. Rantai normal SPPL di data lain adalah `05 → 20 → 50` lewat `ext-ws`, jadi `45` pada SPPL adalah anomali integrasi, bukan tahap verifikasi.
- **Kawasan pada izin hanya bisa dibaca kalau lokasinya terhubung.** Untuk proyek di atas, `t_nib_proyek_lokasi.id_proyek` = NULL dan satu-satunya izin yang membawa `id_proyek_lokasi` adalah PKKPR (`056000000002`); SPPL dan SS tidak. Tanpa anchor itu, penentuan KEK vs kab/kota tidak bisa dilakukan dari DB — jangan mengklaim instansi kawasan hanya karena `nama_proyek` mengandung `#KEK#`.

- **`/list-disetujui` bukan satu menu.** Tiga `menu_id` berbeda berbagi path itu; kesimpulan "menu ada = aksi ada" salah.
- **Label "Lihat Data" bukan berarti user tidak bisa apa-apa** — untuk role 49 tombol itu tetap membuka detail permohonan; aksi verifikasi ada di menu lain (`/list-pemenuhan`).
- **Jangan cari label tombol di DB.** `m_menu`, `m_menu_role`, `m_role_url` tidak menyimpan teks tombol; `m_role_url` hanya memetakan domain aplikasi per role.
- **Bundle ber-hash berubah tiap deploy** — cari nama lewat `index-*.js`, jangan menebak `list-uRLodBMY.js` di sesi berikutnya.
- **`role` dibaca dari localStorage**, bukan dari token server; akun yang salah login role akan menampilkan tombol sesuai role di localStorage-nya.
