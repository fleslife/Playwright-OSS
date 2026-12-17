# Berkas & dokumen OSS: registry upload, dokumen dari SIINAS, unduh PDF

Byte berkas **tidak pernah ada di Postgres** — DB hanya menyimpan registry + path object storage. Jadi
pertanyaan "apakah ada dokumen X" selalu berarti "adakah baris registry yang menunjuk berkas itu",
bukan "adakah blob".

## Peta tabel

| Tabel | Peran |
| --- | --- |
| `oss_rba_services.t_upload_file` | registry utama: `id_upload` (`U-…`), `nama_modul` (`perizinan`/`webform`/`pengawasan`/`shp`), `file_type`, `nama_file_asli`, `nama_file`, `path`, `str_key`, `str_subkey`, `id_profile` pengunggah |
| `oss_rba_file.f_file` | registry versi baru: `id_file`, `id_permohonan`, `file_size`, `f_metadata`, `source`, `str_key`/`str_subkey`, `deleted_at` — **`permission denied for schema oss_rba_file`** untuk role QA, jadi hanya bisa dibaca kolomnya lewat `information_schema` |
| `oss_rba_perizinan.t_permohonan_izin` | `file_respon`, `file_lampiran`, `file_peta`, `file_pemutakhiran` (text) + `flag_base64` |
| `oss_rba_perizinan.t_permohonan_izin_syarat` | `id_upload` (text) — bisa berisi **URL eksternal**, lihat bagian SIINAS |
| `oss_rba_services.t_permohonan_izin_inbox` | jalur masuk respons instansi (`file_respon`, `file_pemutakhiran`) |
| `oss_rba_services.t_logs` | log HTTP integrasi (`uri`, `method`, `response_code`, `response_body`) |
| `oss_rba_services.log_send_file_ds` | pengiriman file **OSS → instansi** (`receiveFileDS`), bukan sebaliknya |
| `oss_rba_services.log_ds` | pertukaran dokumen DS |

Kunci: `str_key` = `id_permohonan` (`P-…`), `str_subkey` = `id_proyek` (`R-…`) **atau** `id_permohonan_izin`
(`I-…`) tergantung modul. `path` selalu memuat ketiganya sehingga paling aman untuk pencarian bebas.

## Menemukan berkas satu proyek/izin

```sql
SELECT id_upload, nama_modul, file_type, nama_file_asli, path, str_key, str_subkey, id_profile
FROM oss_rba_services.t_upload_file
WHERE str_subkey = '<R-… atau I-…>'
   OR path ILIKE '%<R-…>%'
   OR id_upload = '<U-… dari file_lampiran/id_upload>'
ORDER BY id_upload;
```

Lengkapi dari sisi pemilik: `t_permohonan_izin.id_upload`/`file_lampiran` memberi `U-…` yang harus
dicari dengan cara yang sama. `id_profile` pengunggah menentukan asal berkas — cocokkan ke
`m_profile.username`: akun pelaku usaha = unggahan user, akun instansi (`ptsp_…`, role `20`) = unggahan
verifikator/PTSP, `id_profile` yang tidak ada di `m_profile` (mis. `77177`) = akun sistem (cetakan OSS).

## Dokumen dari instansi (SIINAS / Kemenperin): URL, bukan berkas

`t_permohonan_izin_syarat.id_upload` bertipe **text** dan pada jalur integrasi berisi URL, bukan `U-…`:

```text
https://www.kemenperin.go.id/vsku-staging/persyaratan/?t=<token>
```

Ciri barisnya: `tipe_syarat='01'` (dokumen dari instansi), `status_pemenuhan_syarat='01'`, `id_upload`
berawalan `http`. Artinya instansi menyimpan dokumennya sendiri dan OSS hanya menyimpan tautan — **tidak
ada byte PDF yang masuk ke storage OSS**, dan FE tidak punya salinan lokal bila token kedaluwarsa.

Cara membuktikan "instansi tidak mengirim berkas" (semua harus dicek, jangan simpulkan dari satu tabel):

| cek | hasil yang diharapkan bila tidak ada kiriman |
| --- | --- |
| `t_permohonan_izin.file_respon` / `file_pemutakhiran` | kosong, `flag_base64='N'` |
| `t_permohonan_izin_inbox` per `id_permohonan_izin` | 0 baris |
| `t_logs` per `id_permohonan_izin` / `params LIKE '%<R-…>%'` | 0 baris |
| `log_ds` per `id_permohonan_izin` | 0 baris |
| `log_send_file_ds` per `nib` | hanya baris lama, arah OSS → instansi |
| `t_upload_file` | hanya berkas buatan OSS/user, tanpa modul instansi |

Interaksi satu arah tetap terekam di `t_permohonan_izin_postbox` (`status_kirim`, `keterangan`
`{"status":"1","keterangan":"Berhasil menyimpan data"}`, `tgl_terkirim`) — itu **OSS mengirim data ke
instansi**, jangan dibaca sebagai kiriman masuk.

## Mengunduh berkas (endpoint file service)

```text
GET https://api-stg.oss.go.id/stg/v1/file/download/<id_upload>
Headers: Authorization: Bearer <localStorage 'auth'>
         user_key: f9c53f291ab3b47251ef5b001b4f6dcc
         Accept: */*
```

- **Hanya Bearer → 403 `Authentication parameters missing`.** `user_key` = konstanta milik FE, **bukan**
  `profile_id`, `nib`, atau kunci akun.
- **`user_key` salah → 403 `Authentication failed`.** Jangan iterasi nilai; ambil konstantanya dari bundle.
- Konstanta bisa berubah antar rilis. Cara menemukannya lagi: buka SPA `perizinan-stg.oss.go.id`, ambil
  `document.scripts` → `/assets/index-*.js`, lalu cari `headers.user_key`; di sekitarnya ada
  `USER_KEY_PROD:"…"` yang dipakai sebagai nilai header.
- Token: `localStorage.getItem('auth') || localStorage.getItem('user_token')` (JWT). **Jangan cetak atau
tempel ke chat/log** — simpan di variabel dan pakai langsung.
- Tanpa sesi login: buka `ui-login-stg.oss.go.id`, isi lewat `browser_vault` (jangan pernah mengetik
  password), submit, lalu baca token dari `localStorage`. Bila profil Chrome asli tidak tersedia,
browser baru + vault sudah cukup.
- Unduh dengan `urllib`/`curl` **di luar** halaman (bukan `fetch` di page) agar file utuh ditulis ke disk,
lalu salin ke `C:\Users\flesp\Documents\OSS\pdf-uploads`.

## Verifikasi hasil unduhan

1. `head -c 5` harus `%PDF-`; ukuran wajar (>10 KB). Halaman kosong bukan PDF rusak.
2. `md5sum` seluruh berkas: dua `id_upload` berbeda dengan MD5 sama = **unggahan duplikat**, laporkan.
3. `pdftotext -f 1 -l 1 file.pdf -` untuk memastikan identitas isi (nomor KKKPR, nama pelaku usaha,
disclaimer BSrE).
4. Bandingkan isi dengan status DB: PDF izin dapat sudah terbit di storage sementara
`status_respon` masih `45`/`tgl_terbit` NULL — sebutkan keduanya, jangan pilih salah satu sebagai
kebenaran.

## Pitfalls

- **Berkas kosong tetap dihitung sebagai lampiran.** Template `blank3.pdf` (25 KB, 1 halaman tanpa teks)
  terpasang sebagai `id_upload` sebuah SPPL — laporkan "lampiran kosong" sebagai temuan, bukan sebagai
  berkas valid.
- **Lampiran persyaratan bisa terisi "Sample Document".** Berkas uji yang diunggah ke aplikasi nyata akan
  dipakai sebagai `file_lampiran` izin; cek nama & isi sebelum menyimpulkan alur dokumen normal.
- **Jangan menyimpulkan isi berkas dari nama file.** `IZIN-R-….pdf` bisa berupa sertifikat, `KKKPR_…` bisa
  dokumen konfirmasi ruang; konfirmasi dengan `pdftotext`.
- **`file_lampiran` berisi `id_upload`, bukan base64**, kecuali `flag_base64='Y'`. Membaca kolom itu sebagai
  isi dokumen akan menampilkan string `U-…` sepanjang 23 karakter.
- **Path storage tidak bisa ditebak sebagai URL.** `path` (`perizinan/<P-…>/<I-…>/<nama>.pdf`) adalah kunci
  object storage; satu-satunya jalan resmi adalah endpoint `file/download/<id_upload>`.
