# UI baru `beranda-stg`: Detail Usaha & Perpanjangan KKPR

Alur perpanjangan KKPR tinggal di aplikasi terpisah dari `perizinan-stg`, dan rute ini tidak bisa
dicapai lewat header lama.

## Rute & sifat aplikasi

- Host: `https://beranda-stg.oss.go.id` (Nuxt — respons `x-powered-by: Nuxt`).
- Urutan yang dipakai: `/detail-usaha` → `/perpanjangan-kkpr`.
- Menu ini **tidak ada** di header `perizinan-stg`: item navbar-nya komponen `div` (class
  `... border-b-4 ...`), bukan `v-menu`; JS click, `mouseMoved` CDP, maupun klik CDP penuh tidak
  membuka submenu. Jangan habiskan siklus di situ — langsung pakai rute di atas.

## Sesi: sebab navigasi "balik ke dashboard lama"

| Kondisi browser | Yang terjadi |
| --- | --- |
| Tanpa sesi | mendarat di `https://ui-login-stg.oss.go.id/login` |
| Sesi `perizinan-stg` sudah aktif | redirect ke `perizinan-stg.oss.go.id/#/dashboard`, UI baru tidak terbuka |

Itu redirect aplikasi, bukan blokir jaringan: `curl -I https://beranda-stg.oss.go.id/detail-usaha`
→ 200 dan `fetch(url, {mode:'no-cors'})` dari halaman sukses. Jadi jangan simpulkan host-nya mati
atau "browser tool rusak". Untuk alur ini pakai Chrome asli (chrome-devtools) dan minta user login
sekali di jendela itu — `browser_vault fill` tidak menyentuh jendela chrome-devtools.

## Precondition data sebelum membuat permohonan perpanjangan

Cek di `oss_rba_test` (semantik lengkap: `oss-database-access` →
`references/permohonan-izin-and-kkpr.md`):

1. Permit target ada di `oss_rba_perizinan.t_permohonan_izin` dengan `id_lic = '056000000002'`
   (PKKPR Darat) dan status terbit/disetujui — `status_respon` 50/51/58.
2. `flag_perpanjangan`: `N` = belum pernah, `P` = perpanjangan diajukan, `Y` = perpanjangan sudah
   disetujui. **`Y` berarti permit itu sudah dipakai sekali** → permohonan berikutnya menguji
   aturan "hanya boleh sekali", bukan alur normal.
3. Jejaknya bisa dipastikan di `oss_rba_perizinan_log.t_permohonan_izin_perpanjangan`
   (`id_perpanjangan` berawalan `PR-`). Ada baris di sini + `flag_perpanjangan='Y'` = sudah pernah.
4. `tgl_terbit` pada baris perpanjangan mewarisi tanggal izin lama (bisa bertahun sebelumnya)
   karena trigger menyalinnya — expected, jangan dilaporkan sebagai data rusak.
5. Satu `id_proyek` bisa menampung beberapa permit KKPR sekaligus dengan status berbeda — pilih
   permit yang precondition-nya cocok, jangan ambil baris pertama yang muncul.

## Bukti di layar

- Tombol `Unduh KKPR Perpanjangan` di baris hasil perpanjangan adalah bukti AC "tombol cetak KKPR
  lama tetap muncul".
- Status di tabel UI terpotong ellipsis → assert prefix teks, bukan kalimat penuh.

## Form `Ajukan Perpanjangan` (panel di halaman yang sama)

Klik `Ajukan Perpanjangan` pada baris permit → panel `FORM PERPANJANGAN KKPR` terbuka di halaman
`/perpanjangan-kkpr`; URL tidak berubah, jadi jangan tunggu navigasi.

| Field | Tipe | Isi |
| --- | --- | --- |
| `Luas Lahan yang Disetujui` | text, **disabled** | prefilled dari service (mis. `8.323,68`) — angka inilah pembanding gate |
| `Luas Lahan yang Dikuasai` | text | diisi PU, format Indonesia (`5.000`); di bawahnya muncul `Persentase luas lahan yang dikuasai: 60.1%` |
| `Dokumen Bukti Penguasaan Lahan` | file `accept=.pdf` | PDF max 5 MB |
| `Lampiran File Polygon Dikuasai` | file `accept=.zip` | **wajib** — zip berisi shp/shx/dbf/prj |
| `Upload Data Pendukung Lainnya` | file `accept=.zip` | opsional |

Tombol `Batalkan` / `Kirim`.

Gate yang terbukti di staging:

1. `Kirim` **disabled** bila persentase ≤ 30%. Jadi assertion AC "di atas 30%" adalah state tombol
   (`button.disabled` + teks `Persentase luas lahan yang dikuasai`), bukan klik lalu menunggu toast.
2. Tanpa `Lampiran File Polygon Dikuasai`, `Kirim` tetap disabled walau luas valid → ZIP polygon
   wajib, PDF saja tidak cukup.
3. `Kirim` dengan luas manual memunculkan dialog **`Terdapat Perbedaan Data Luas Lahan`**:
   - `Lanjutkan` → luas di form **ditimpa** luas hasil hitung SHP. Kalau hasil SHP < 30% × luas
     disetujui, `Kirim` mati lagi **tanpa pesan apa pun** → user buntu; laporkan sebagai temuan
     UX/validasi (dialog menawarkan jalan yang membuat form tidak bisa disubmit).
   - `Batalkan` → user harus mengganti file SHP dulu.
4. Karena itu **hitung dulu sebelum mengisi form**: luas SHP harus > 30% × angka `Luas Lahan yang
   Disetujui` yang tampil. Contoh nyata: disetujui 8.323,68 → ambang 2.497,10 m²; SHP 2.235,68 m²
   = 26,9% → permit+SHP itu tidak akan pernah bisa disubmit, apa pun isian manualnya.

Kolom DB terkait (`oss_rba_perizinan.t_izin_pkkpr`): `luas_tanah_disetujui`, `luas_lahan_dikuasai`,
`luas_persentase`, `polygon_perpanjangan`, `id_polygon_perpanjangan`. **Angka DB tidak selalu sama
dengan yang tampil di form** (observasi: DB `luas_tanah_disetujui` 487.713,44 vs form 8.323,68).
Untuk menghitung gate pakai angka yang tampil di form; bedanya dilaporkan sebagai pertanyaan sumber
data, bukan dipakai sebagai pengganti.

Status baris yang terlihat di tabel: `Belum Diperpanjang`, `Menunggu Verifikasi`, `Ditolak`,
`Disetujui`. Setelah perpanjangan disetujui, `Masa Berlaku KKPR` bergeser **+2 tahun** dan aksi
berubah jadi `Unduh KKPR Perpanjangan` — itulah bukti visual AC "aktif 2 th", "hanya sekali", dan
tombol cetak KKPR lama.

## Upload file di browser headless (CDP)

`browser_exec` tidak menyediakan `setInputFiles`; pakai CDP dan verifikasi hasilnya:

```python
doc = cdp('DOM.getDocument', depth=-1, pierce=True)
nids = cdp('DOM.querySelectorAll', nodeId=doc['root']['nodeId'], selector='input[type=file]')['nodeIds']
cdp('DOM.setFileInputFiles', files=[r"C:\path\dokumen.pdf"], nodeId=nids[0])
print(js("[...document.querySelectorAll('input[type=file]')].map(f=>f.files.length?f.files[0].name:null)"))
```

Urutan `nodeIds` mengikuti urutan DOM; petakan lewat atribut `accept` sebelum menaruh file. Input
kosong mengembalikan `None` (bukan string kosong) — itu cara membuktikan field mana yang belum terisi.

## Ketahanan sesi di UI ini

Override viewport, cookie login, dan hook network **hilang saat daemon browser restart** (gejalanya:
`page_info()` kembali ke 762×428 dan URL jadi login). Setelah itu ulangi seluruh rantai:
`Emulation.setDeviceMetricsOverride` → login (`fill_input` identifier + `browser_vault fill`) → klik
menu → halaman tujuan. Batch langkah-langkah itu dalam **satu** panggilan `browser_exec` (vault fill
satu-satunya langkah yang harus terpisah) supaya satu restart tidak memaksa mengulang dari awal
tengah-tengah alur.

## Submit & efek DB (terverifikasi)

- Submit: `POST /stg/v1/izin/nonpesorangan/submitPkkprPerpanjangan` →
  `{"status":200,"keterangan":"Berhasil proses data pkkpr perpanjangan"}`.
- Efek terukur di `oss_rba_test`: `t_permohonan_izin.status_respon` `50`→`48` (label `m_table` grup
  `status_respon` = "Persetujuan Perizinan"), `flag_perpanjangan` `Y`→`P`,
  `t_izin_pkkpr.luas_lahan_dikuasai` terisi luas SHP, `id_polygon_perpanjangan` = id upload (`U-…`).
- `t_permohonan_izin_perpanjangan` (`PR-…`) baru terisi saat `P`→`Y` (approve), jadi tabel log kosong
  ≠ submit gagal.
- Luas final selalu dari SHP: `POST /stg/v1/file/setUploadSHP` mengembalikan `{"0":{"area":<m²>,…}}`,
  dan FE menghitung `Persentase luas lahan yang dikuasai` dari `area` ÷ `luas_tanah`
  (`GET /stg/v1/izin-read/nonpesorangan/getDataFormProyek/<P-…>/<R-…>`); input manual tidak bisa dipakai
  menembus gate.
- Baris yang sudah diperpanjang pindah dari halaman 1 (list per permit, 10/hal) dan berubah jadi
  `Unduh KKPR Perpanjangan`; temukan lagi lewat filter `Cari Nomor Kegiatan Usaha` atau periksa
  `recordsTotal` pada `GET /izin-read/nonpesorangan/dataTablePkkprPerpanjangan`.
- **Data uji SHP yang luasnya kurang**: skala koordinat poligonnya (`pyshp`, `scale = sqrt(target/luas)`
  dengan target > 30% × luas disetujui) supaya layak submit, dan catat di laporan bahwa luas hasil =
  luas SHP.
