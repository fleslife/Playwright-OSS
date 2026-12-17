---
name: oss-rdtr-scenario-submit
description: "Replay OSS RDTR scenario submission until PD/PB issued."
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [oss, staging, rdtr, replay, browser, pd, pb]
    related_skills: [oss-rdtr-pd-pb-e2e, workflow-record-capture]
---

# Replay: ajukan skenario RDTR sampai PD & PB terbit (OSS staging)

## When to Use

Pakai saat diminta **menjalankan sendiri** alur pengajuan skenario RDTR di OSS staging sampai
**PD (Persyaratan Dasar)** dan **PB (Perizinan Berusaha)** terbit — mis. "buatkan skenario RDTR
Jakarta untuk uji", "jalankan alur PD/PB end-to-end", "replay rekaman login-oss".

Diturunkan dari rekaman `login-oss-20261127-115849.json` (108 langkah). Peta alur, lingkungan, dan
konteks bisnis ada di skill `oss-rdtr-pd-pb-e2e`; skill ini yang mengeksekusi.

## Parameters (tanyakan yang berubah tiap run)

| Parameter | Contoh dari rekaman | Catatan |
|---|---|---|
| `username` | (akun uji QA) | identifier login, satu-satunya login yang diinput |
| `password` | `{SECRET:input-33}` | **jangan diminta di chat** — ambil dari `browser_vault` |
| `skenario_rdtr` | `Darat - #Darat#RDTR_Jakarta#TelkomKBB` | opsi dropdown, bukan teks bebas |
| `kode_kegiatan` | `01` | |
| `kbli` | `56101 - Restoran` | harus KBLI `v2025` |
| `ruang_lingkup` | `Rumah / Warung Makan` | field **Ruang Lingkup Kegiatan**; alternatif `Restoran` |
| `nama_usaha` | `Test scenario RDTR_Jakarta` | field **Nama Usaha** (`Masukan nama Usaha, Kegiatan, atau Merek/Brand…`), muncul setelah bidang usaha masuk tabel |
| `modal` | `100.000.000` | dipakai di 3 field modal berbeda |
| `satuan_produk` / `kapasitas` | `Kursi` / `123` | |
| `dok_rtb`, `dok_persyaratan` | `SampleDoc_RTB_RIK.pdf`, `SampleDocument.pdf` | upload via `DOM.setFileInputFiles`; di mesin ini fixture-nya ada di `<OneDrive>\QA-AutomationTest\Playwright-OSS\tests\UploadFile\` (ada juga `Sample25MB.pdf` untuk uji batas 5 MB) |

## Procedure

**Kalau yang diminta dokumen, bukan eksekusi** ("minta md terkait scenario RDTR"): salin
`templates/scenario-uji-rdtr.md`, sesuaikan parameter skenario/KBLI/akun, tulis ke
`C:\Users\<user>\Documents\OSS\scenario-rdtr-<varian>.md`, lalu kirim ke user sebagai
`MEDIA:<path absolut>`. Isi: tujuan, prasyarat, tabel data skenario, langkah A–G, hasil yang
diharapkan (PD/PB), checklist verifikasi, catatan teknis — tanpa password/token/JWT.

Tool yang dipakai: `browser_exec` (`new_tab`, `js`, `fill_input`, `page_info`) dan `browser_vault`.
Alternatif bila MCP `chrome-devtools` aktif: `mcp__chrome_devtools__navigate_page` / `take_snapshot` /
`click` / `fill`. Jangan pakai ID `#input-v-0-NNN` dari rekaman — ID itu digenerate per render.

**Kalau user mungkin mengambil alih, pakai browser yang TERLIHAT.** `browser_exec` menjalankan Chromium
headless tanpa jendela: user tidak bisa melihat atau menyentuhnya, padahal alur ini rutin berhenti di
field yang harus diisi manual. Buka Chrome sungguhan lewat CDP (resep launch ada di
`workflow-record-capture`) memakai profil `chrome-rec` — profil itu menyimpan cookie sesi dari rekaman,
sehingga jendela langsung terbuka dalam keadaan sudah login. Munculkan ke depan dengan
`(New-Object -ComObject WScript.Shell).AppActivate('OSS Berbasis Risiko - Google Chrome')` sebelum
menyuruh user bertindak, lalu sebutkan judul jendelanya.

Alternatif terlihat lain: panel preview (`desktop_preview` + `drive_preview`, vault `target=preview`) —
login berhasil di sana, tapi panel itu **tidak bisa mengikuti handoff menu**: membuka
`beranda-stg.oss.go.id/detail-usaha` langsung memantul ke `perizinan-stg.oss.go.id/#/dashboard`, dan
item menu bertipe `div` tidak muncul di inventaris `elements` sehingga tidak bisa diklik lewat ref.

### A. Login
1. `new_tab("https://ui-login-stg.oss.go.id/login")`, lalu `page_info()` — pastikan judul
   `Login - OSS Berbasis Risiko`.
2. Isi identifier ke field pertama (`fill_input('input#input-31', <username>)` atau field `type=text`
   pertama).
3. Password: `browser_vault(action="list")` → `fill` dengan handle yang cocok. Kalau belum ada,
   `save_login` supaya **user** mengetik sendiri di prompt termask. Jangan pernah meminta atau
   mengetik password.
4. Klik **Masuk**. Verifikasi: URL berpindah ke `https://perizinan-stg.oss.go.id/`.

### B. Masuk modul Perizinan Berusaha
5. Klik **Perizinan Berusaha** → **Kelola Usaha** → **Kegiatan Usaha** (klik berdasarkan teks tombol,
   bukan selector rekaman).
6. Verifikasi: URL `beranda-stg.oss.go.id/detail-usaha…` dan muncul tombol **Tambah Kegiatan Usaha**.
   Perpindahan ini membawa `auth-code`/`refresh-code` di query string — jangan dicatat ke log/skill.

### C. Tambah Kegiatan Usaha
7. Klik **Tambah Kegiatan Usaha**.
8. Field pencarian skenario: ketik kata kunci (mis. `kbb`), tunggu opsi muncul, lalu pilih opsi
   `skenario_rdtr`. Ini combobox — klik opsinya, jangan hanya mengisi teks.
9. Isi `kode_kegiatan` pada field berikutnya → klik **Selanjutnya**.

### D. Bidang usaha
10. Pilih radio **Kegiatan Usaha Utama**.
11. Field pencarian KBLI: ketik `rest` → pilih `kbli`. Tutup dialog info dengan **Mengerti**.
12. Pilih `bidang_usaha` → **Tambah Bidang Usaha** → konfirmasi **OK**.

### E. Skenario RDTR
13. Isi `nama_skenario` → **Selanjutnya**.
14. **Pilih Dokumen** → unggah `dok_rtb` (lihat Pitfalls: upload tidak bisa direplay otomatis).
15. Klik **Proses**, tunggu hasil, klik **Unduh** bila perlu, lalu **Kembali**.

### F. Data Bangunan → PD (Tata Ruang) terbit
16. Unggah rencana teknis (`dok_rtb`) lewat `DOM.setFileInputFiles`, lalu pilih radio **Apakah
    Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini?** (`Tidak` bila memakai lokasi yang sudah ada),
    lalu klik **Proses**.
17. **Proses di sini bukan langkah 4 wizard.** Aplikasi pindah ke `/detail-kegiatan` (*Detail
    Perizinan*): NKU, ID Lokasi, dan tabel **Konfirmasi KKPR (Utama)**. **Status `Terbit` pada baris
    KKPR itulah artefak PD/Tata Ruang** — catat nomor permohonannya sebagai bukti, dan berhenti di
    titik ini bila yang diminta hanya PD.

### G. PB: wizard Data Usaha → Validasi Risiko → Perizinan Lingkungan
18. Klik tab **Perizinan Berusaha** → **Lanjut** → URL `…/data-kegiatan-usaha` dengan tiga langkah:
    **1. Data Usaha → 2. Validasi Risiko → 3. Perizinan Lingkungan**.
19. Isi Data Usaha mengikuti urutan field di `references/data-usaha-form.md` (status kegiatan, jangka
    waktu, tujuh field rupiah, checkbox sumber pembiayaan, radio ekspor, tenaga kerja).
20. Tiga hal yang paling sering menolak **Selanjutnya**, dan semuanya sudah punya aturan pasti:
    **jangka waktu** hanya bisa dipilih lewat pemilih **bulan** (nilai tampil `NOV`; ketikan manual
    hilang), **Tambah Produk/Jasa** wajib satu baris (dialognya terbuka normal saat tombol diklik
    dengan event mouse asli), dan **setiap field tenaga kerja** harus `1` — bukan hanya satu kolom.
    `Investasi Lain-lain`, `Modal Kerja 3 Bulan`, dan `Hasil Penjualan Tahunan` juga wajib terisi.

### H. Pernyataan & penerbitan
21. Setelah Data Usaha lolos: **Selanjutnya** → **Validasi Risiko** (hanya menampilkan hasil risiko,
    skala usaha, dan jenis perizinan + satu field wajib **Parameter**) → **Perizinan Lingkungan**
    → centang pernyataan → **Terbitkan** dan tunggu (± 30 detik).
21a. **Perizinan Lingkungan punya radio `Sudah` / `Belum`, dan `Belum` sudah terpilih sejak awal.**
    Klik radio yang diminta **secara eksplisit** sebelum menekan **Proses**; kalau tidak, jalur
    `Belum` yang terpakai. Jalur `Belum` tidak menampilkan input file sama sekali (penapisan DLH
    dialihkan ke AMDALNET), jadi bila tugasnya menyebut unggah dokumen persetujuan lingkungan, `Sudah`
    yang benar — unggah `dok_persyaratan` baru muncul setelah radio itu dipilih. Verifikasi dengan
    membaca `checked` per radio, bukan dari teks yang tampak.
21b. **Proses di langkah ini MENGAKHIRI pengajuan.** Muncul dialog *"Yakin Memproses Permohonan Ini?"*
    dengan tombol **Kembali** / **Ya, Lanjut**; setelah **Ya, Lanjut** status berubah menjadi
    *Menunggu Verifikasi Persyaratan Dasar*, dan tombol **Lanjut** di baris Perizinan Berusaha menjadi
    `v-btn--disabled` — jawaban lingkungan tidak bisa diubah lagi. Jadi konfirmasi jawaban radio
    (`Sudah`/`Belum`) dan seluruh field sebelum menekan **Ya, Lanjut**; kalau keputusan itu salah,
    satu-satunya jalan adalah mengajukan Kegiatan Usaha baru dan sebutkan draft lama tetap tertinggal.
22. Jalur rekaman bisa berbeda di bagian ini (rekaman 108 langkah langsung ke tab **Perizinan
    Berusaha** → **Lanjut** tanpa mampir ke wizard risiko); ikuti tombol yang benar-benar ada di layar
    dan verifikasi tiap perpindahan lewat teks, bukan URL.
23. Verifikasi akhir: buka tab **Persyaratan Dasar** (PD) dan **Perizinan Berusaha** (PB). Keduanya
    harus memuat dokumen/izin terbit. Jika masih kosong atau berstatus menunggu, **berhenti dan
    laporkan** — jangan mengulang **Terbitkan** tanpa memeriksa dulu.

## Teknik interaksi form (Vuetify + CDP)

Lima pola ini menentukan berhasil/gagalnya replay; semua sudah terbukti di form OSS.

1. **Dropdown butuh ketikan asli, bukan setter.** `fill_input` / `element.value = …` tidak memfilter
   `v-select`/`v-autocomplete` — daftar opsi tetap lengkap atau kosong. Klik field-nya, lalu
   `cdp('Input.insertText', text='rest')`, tunggu 2–3 detik, baru klik `[role=option]`. Cari opsi
   dengan regex jangkar (`/^56101 - Restoran$/`) supaya tidak memilih baris yang mirip.
2. **Jangan baca `input.value` untuk v-select.** Nilainya selalu kosong walau sudah dipilih; label
   pilihan ada di teks pembungkus. Baca `e.closest('.v-input,.v-field').innerText`. Salah membaca ini
   membuat form yang terisi terlihat "reset" dan memicu pengisian ulang yang merusak state.
3. **`click_at_xy` di luar viewport = tidak terjadi apa-apa, tanpa error.** Ambil rect, cek
   `0 < y < innerHeight`, `scrollIntoView({block:'center'})` lalu ukur ulang sebelum klik. Perhatikan
   efek sampingnya: `block:'center'` menaruh **setiap** elemen di y yang sama (semua field jadi ±y=430),
   jadi koordinat milik field A tidak bisa dibedakan dari field B. Ukur ulang per elemen tepat sebelum
   klik dan **verifikasi hasilnya** — setelah klik, pastikan menu/opsi yang terbuka memang milik field
   itu, jangan mengandalkan koordinat lama atau menganggap klik berhasil karena tidak ada error.
4. **Menu top-nav terbuka karena hover, bukan klik.** `element.click()` pada `div` menu tidak membuka
   dropdown; kirim `cdp('Input.dispatchMouseEvent', type='mouseMoved', x, y, buttons=0)`, tunggu, baru
   klik item. Kalau `getBoundingClientRect()` menghasilkan `0×0`, elemen itu **hidden** — cari elemen
   visible berikutnya dengan teks yang sama, jangan klik koordinat 0,0.
5. **Petakan form lewat screenshot + vision sebelum menyentuh apa pun.** Inventaris DOM di form ini
   sering tidak berguna: field punya id generated dan `label` kosong, radio group hanya terbaca sebagai
   `name` acak, dan tombol tanpa teks tidak muncul di inventaris. Ambil `Page.captureScreenshot`, minta
   vision menyebutkan **label tiap field secara berurutan** beserta nilai/opsi yang aktif, baru susun
   langkahnya. Ini juga satu-satunya cara cepat memastikan field mana yang benar-benar kosong setelah
   validasi async mereset form.

Alur menu rekaman yang sudah dipetakan: **Perizinan Berusaha** (hover) → **Kelola Usaha** →
**Kegiatan Usaha** → `Tambah Kegiatan Usaha` → form 4 langkah (Data Lokasi Usaha → Jenis Kegiatan &
Bidang Usaha → Data Bangunan → Kelengkapan Persyaratan). Handoff menu ini **wajib**: membuka
`beranda-stg.oss.go.id/detail-usaha` langsung selalu memantul kembali ke dashboard karena token
`auth-code` hanya dibawa oleh perpindahan dari menu.

## Quick Reference — selector terekam (hint saja)

| Elemen | Selector rekaman |
|---|---|
| identifier | `input#input-31` |
| password | `input#input-33` |
| tombol Masuk | `button` berisi teks `Masuk` |
| skenario RDTR | `input#input-v-0-123` |
| kode kegiatan | `input#input-v-0-137` |
| pencarian KBLI | `input#input-v-0-151` |
| bidang usaha | `input#input-v-0-157` |
| nama skenario | `input#input-v-0-165` |
| modal | `input#input-v-0-234`, `input#input-v-0-241` |
| investasi/tenaga kerja | `input#input-v-0-264`, `-276`, `-282`, `-285` |
| produk | `input#input-v-0-318` (kapasitas), `-322` (satuan) |
| pernyataan | `checkbox#checkbox-v-0-418`, `checkbox#checkbox-v-0-421` |
| tab PD/PB | `div[data-testid="tab-label…"]` |

## Alur PB yang benar (terverifikasi di staging)

Setelah PD/KKPR terbit, klik tab **Perizinan Berusaha** → tombol biru **Lanjut**. Wizard PB punya
**4 langkah**, bukan 3:

1. **Data Usaha** — status (Belum Berjalan), bulan mulai operasional, modal, tenaga kerja, produk/jasa.
2. **Validasi Risiko** — hasil otomatis + field **Parameter** wajib dipilih (`Seluruh`).
3. **Perizinan Lingkungan** — pertanyaan "sudah memiliki persetujuan lingkungan?" **Sudah / Belum**.
4. **Pernyataan Mandiri** — dua checkbox, lalu **Proses**, lalu **Terbitkan**.

**Cabang Persetujuan Lingkungan menentukan hasil akhirnya:**

| Pilihan | Konsekuensi |
|---|---|
| **Belum** (default!) | Sertifikat Standar jadi *"Belum Melengkapi Persyaratan"*, PB berhenti di *Menunggu Verifikasi Persyaratan Dasar* (verifikasi pihak luar, tombol Lanjut `disabled`). |
| **Sudah** + Jenis Dokumen **SPPL** + lampiran PDF + Pernyataan | Sertifikat Standar **Terbit Otomatis**; setelah **Terbitkan** muncul NIB *Terbit*, Sertifikat Standar *Terbit Otomatis*, Pernyataan Mandiri K3L *Terbit*, Pernyataan Mandiri Kesediaan Memenuhi Standar Usaha *Terbit*. |

Radio **Belum terpilih secara default** — selalu klik radio **Sudah** eksplisit sebelum menekan Proses.

### Nilai yang dipakai pada uji yang berhasil

| Field | Nilai |
|---|---|
| Nama Usaha | `AutomationTest …` (wajib berawalan `AutomationTest`) |
| Jangka waktu operasional | picker bulan → `11/2026` (nilai tampil `NOV`) |
| Investasi Lain-lain, Modal Kerja 3 Bulan, Hasil Penjualan Tahunan | `100000000` masing-masing (Total Investasi jadi Rp200.000.000) |
| Sumber pembiayaan | **Modal Sendiri** |
| Ekspor | **Tidak** |
| Tenaga kerja | `1` tiap field; field agregat (Jumlah/Total) dihitung aplikasi sendiri |
| Parameter (Validasi Risiko) | **Seluruh** |
| Dokumen lingkungan | Jenis **SPPL**, Kewenangan **Kabupaten/Kota**, lampiran `SampleDocument.pdf` |
| Dokumen bangunan | `SampleDoc_RTB_RIK.pdf` |

## Pitfalls

- **Pindah tab butuh urutan event pointer lengkap.** Tab strip halaman ini (`Persyaratan Dasar` /
  `Perizinan Berusaha` / `PB-UMKU`) sering **tidak bereaksi** terhadap satu klik mouse di tengah tombol
  maupun `element.click()`: konten lama tetap tampil, tanpa error. Yang bekerja: temukan tombol tab,
  lalu kirim berurutan `pointerdown → mousedown → pointerup → mouseup → click` ke elemen itu
  (`dispatchEvent`), dan cocokkan tab lewat **substring** — labelnya membawa badge, mis.
  `Perizinan Berusaha Perlu Tindakan`, sehingga regex jangkar `^Perizinan Berusaha$` tidak menemukan
  apa pun. Verifikasi isi tab yang benar-benar tampil (mis. cari teks `Sertifikat Standar`), jangan
  menganggap tab sudah pindah karena kliknya terkirim.
- **Klik tanpa efek hampir selalu tombol `disabled`, bukan selector salah.** Sebelum mengulang klik
  atau menuduh koordinatnya keliru, periksa `disabled`, `className.includes('v-btn--loading')`, dan
  `document.elementFromPoint(x, y)` vs elemen target. `v-btn--disabled` menjelaskan "tidak terjadi
  apa-apa" pada **Lanjut** setelah pengajuan dikirim, dan `v-btn--loading` menjelaskan tombol yang
  diam beberapa detik saat validasi async. Bedakan tiga keadaan itu sebelum menyimpulkan bug.
- **Autocomplete `Parameter` di Validasi Risiko:** daftar opsinya **lambat terisi** — sering tampak
  satu baris `role=option` tanpa teks atau overlay kosong pada detik-detik pertama. Klik field, lalu
  poll `[role=option]` tiap 2 detik sampai 30 s; begitu opsi berteks `Seluruh` muncul, klik dan baca
  teks pembungkus field untuk memastikan sudah terpasang. Baru kalau 30 s tetap kosong, serahkan ke
  user: menu yang belum terender berbeda dari menu yang benar-benar tanpa data, dan menyimpulkan
  "kosong" terlalu dini adalah cara paling cepat membuat user harus mengulanginya manual.
- **ID `#input-v-0-NNN` tidak stabil.** Vuetify membuat ulang ID tiap render; jangan pernah
  menganggapnya kontrak. Klik berdasarkan teks/label, isi field berdasarkan urutan atau `placeholder`.
  User sendiri memakai **XPath `starts-with()`** untuk locator yang tahan perubahan DOM — itu gaya
  locator yang diharapkan saat menulis spec, bukan rantai `nth-of-type`.
- **Upload file tidak bisa direplay.** Rekaman menyimpan `C:\fakepath\…`, dan tool browser tidak bisa
  menulis ke input file. **Preferensi user: pakai `DOM.setFileInputFiles` lewat CDP.** Ambil objectId
  dulu — `Runtime.evaluate` dengan `expression="document.querySelector('input[type=file]')"` dan
  `returnByValue=false` — lalu `DOM.setFileInputFiles(files=[<path absolut>], objectId=<objectId>)`.
  Ini bekerja juga untuk input file yang hidden. Verifikasi dua kali: `input.files[0].name` lewat JS
  **dan** nama file + ukuran yang muncul di UI. `input.value = …` biasa ditolak browser. Path absolut
  harus ada di mesin ini — minta atau cari dulu (folder `Downloads`/`Documents`, fixture Cypress
  `*/cypress/fixtures/*.pdf`), jangan mengarang nama file.
- **Pemilihan KBLI memicu validasi async.** Setelah KBLI dipilih, tombol **Tambah Bidang Usaha**
  berubah `v-btn--loading` lalu `disabled` selama beberapa detik; daftar **Ruang Lingkup Kegiatan**
  bisa balik ke satu opsi nyasar yang tidak relevan dan tidak mau refresh walau diketik ulang. Deteksi
  loading lewat `b.className.includes('v-btn--loading')`, tunggu sampai selesai, lalu isi ruang
  lingkup. Item dropdown yang "hilang" di OSS hampir selalu **belum termuat**, bukan tidak ada: poll
  daftar sampai 30 detik dan buka ulang field sebelum menyimpulkan rusak, baru serahkan ke user
  (reload + ulangi langkah 2) kalau tetap stale. Validasi ulang ini juga bisa **mengosongkan ketiga field**
  (Jenis, Bidang Usaha, Ruang Lingkup) sekaligus, bukan hanya merusak ruang lingkup: perlakukan state
  setelah loading sebagai belum tentu sama, dan verifikasi ketiganya sebelum menekan **Tambah Bidang
  Usaha**. Kalau kosong lagi, serahkan blok itu ke user — memperbaikinya manual jauh lebih cepat.
- **Serahkan setelah macet ~5 detik.** User lebih suka mengambil alih satu field yang macet daripada
  agent mengulang percobaan; sebutkan field mana yang macet, state terakhir yang berhasil, dan biarkan
  browser tetap terbuka di titik itu supaya bisa dilanjutkan.
- **Jangan terima password dari chat.** `browser_vault(action="list")` dulu — entri untuk
  `ui-login-stg.oss.go.id` biasanya sudah ada dan cukup dipakai dengan `fill(handle)`. Kalau user
  menempel password di pesan, jangan dipakai: minta `/save` lewat prompt termask (`save_login`), dan
  sarankan ganti password karena sudah masuk transkrip.
- **Routing SPA tidak menghasilkan `navigate`.** Rekaman hanya punya 2 navigasi; perpindahan antar
  layar internal terjadi tanpa URL baru. Karena itu verifikasi tiap fase lewat **teks yang tampak**
  (`page_info()`), bukan lewat perubahan URL.
- **Klik `div`/ikon tanpa label.** Banyak langkah di rekaman tidak punya teks, jadi pemetaannya
  berasal dari posisi. Kalau satu langkah tidak ketemu, ambil `page_info()` + snapshot lalu cari
  elemen lewat peran/teks — jangan menebak dengan klik koordinat acak.
- **`auth-code`/`refresh-code` JWT** ikut di URL setelah login. Jangan mencetak URL lengkap itu ke
  log, skill, atau pesan; token setara sesi login.
- **Combobox vs teks bebas.** Skenario RDTR, KBLI, bidang usaha, satuan, komitmen, dan kewenangan
  semuanya dropdown. Mengetik lalu langsung **Selanjutnya** tanpa memilih opsi membuat field kosong
  dan validasi gagal.
- **KBLI wajib `v2025`.** Bila dropdown KBLI kosong, tambahkan dulu via `oss-add-kbli-manual`.
- **Field terakhir perlu blur** sebelum membaca nilai; `change` baru terpicu saat fokus berpindah.
- **Halaman butuh hidrasi SPA.** Segera setelah `new_tab`, `document.getElementById('input-31')` masih
  `null` dan judul masih `🐴 OSS Berbasis Risiko`; beberapa detik kemudian baru `Login - OSS Berbasis
  Risiko` dengan 3 input. Tunggu sampai field ada (poll `document.getElementById('input-31')` tiap 2
  detik), jangan memeriksa judul saja — judul berubah lebih dulu daripada form.
- **Tunggu sampai 30 detik untuk opsi yang “belum ada”.** Klik field lalu poll
  `[role=option]` tiap 2 detik sampai 30 s sebelum menyimpulkan dropdown kosong; `Tambah Bidang
  Usaha` khususnya memanggil layanan di luar OSS dan bisa lama. Opsi juga bisa muncul hanya setelah
  validasi async selesai.
- **Isi field Vuetify dengan fokus + `Input.insertText`, bukan set `.value`.** `fill_input` gaya JS
  setter tidak memicu model Vue: nilai tetap `0`. Pola yang bekerja:
  `el.focus()` → Ctrl+A (`Input.dispatchKeyEvent`, modifiers=2) → `Input.insertText` → `Tab`.
- **Radio & checkbox perlu klik mouse pada label**, bukan `element.click()` JS. Ambil rect label
  (`closest('label')`) lalu `Input.dispatchMouseEvent` pressed+released di tengahnya.
- **Picker bulan** hanya menerima klik, bukan ketikan: klik field → cari elemen ber-teks `Nov` →
  klik; hasilnya `11/2026`. Jangan tekan Escape sesudahnya (nilai ikut terhapus).
- **Error `Tidak boleh 0`** muncul pada field yang tampak ber-placeholder `[object Object]` (field
  modal/penjualan); isi `100000000` untuk membersihkannya.
- **Tanggal Terbit / Habis Masa Berlaku Persetujuan Lingkungan** tidak wajib (tanpa tanda `*`) and
  tidak menerima ketikan `DD/MM/YYYY` — biarkan kosong.
- **Langkah terakhir butuh tombol biru `Lanjut` di tab Perizinan Berusaha**, bukan `Selanjutnya`.
  Setelah submit, kembali ke tab itu, klik `Lanjut` (biru), centang 2 pernyataan, `Proses`, lalu
  `Terbitkan`.
- Tombol **Masuk** nonaktif sampai identifier + password terisi.

## Verification

- [ ] Tab **Persyaratan Dasar** memuat dokumen PD terbit.
- [ ] Tab **Perizinan Berusaha** memuat PB terbit.
- [ ] Nama skenario di daftar sama dengan `nama_skenario` yang diminta.
- [ ] Tidak ada password, token, atau JWT yang tertulis di transkrip maupun di skill.
