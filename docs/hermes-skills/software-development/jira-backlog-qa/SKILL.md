---
name: jira-backlog-qa
description: QA a Jira backlog item in the browser end to end.
version: 1.3.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [jira, qa, backlog, browser, evidence, test-result]
    category: software-development
    related_skills: [jira-ticket-review, playwright-oss-kkpr, oss-database-access, dogfood]
---

# Jira Backlog → QA Run

## When to Use

- User hands a Jira key/URL and wants it **tested** (bukan cuma dijelaskan), di-retest setelah fix,
  atau minta tabel TEST RESULT / komentar hasil uji.
- Menjelaskan maksud ticket saja → `jira-ticket-review`. Alur OSS + locator Playwright →
  `playwright-oss-kkpr`. Cari data uji di DB → `oss-database-access`.

## Pipeline (kerjakan berurutan)

1. **Baca ticket lewat connector** — `connectors__jira__GET_ISSUE` + `LIST_ISSUE_COMMENTS`
   (detail akses & flatten ADF: `jira-ticket-review`). Ambil summary, description (AC),
   comments, `issuelinks`, `attachment`.
   `GET_ISSUE` tanpa `fields` ikut menarik changelog/renderedFields + daftar attachment → respons
   bisa >200 KB dan masuk file spillover. **Minta `fields` minimal tidak menjamin respons kecil:**
   tiket dengan banyak attachment/issuelink tetap melampaui budget (satu tiket dengan ~5 lampiran
   masih ~145 KB), jadi anggap spillover itu normal — baca path di hasil, parse JSON-nya dengan
   `execute_code`, jangan kirim ulang request yang sama dan jangan memotong `fields` lebih jauh
   sampai `status`/`parent`/`issuelinks` ikut hilang.
   `description` dan body komentar adalah ADF (nested `doc.content`): ratakan dengan fungsi rekursif
   yang menangani `paragraph`, `heading`, `listItem`, `codeBlock`, dan `table` (sel di-join ` | `),
   lalu cetak sebagai markdown — blok `codeBlock` komentar BE biasanya berisi cURL + contoh response,
   yaitu kontrak API yang dicari.
   **URL di deskripsi tidak ikut ter-flatten** — `Figma Link`, dokumen spesifikasi, dan tautan lain
   disimpan sebagai mark `link` atau node `inlineCard`/`embedCard`. Ambil terpisah dari JSON mentah
   (`attrs.url` pada mark/node itu, atau regex `https?://` atas isi file) dan simpan berdampingan
   dengan teks AC; tanpa ini desain tidak pernah dibuka dan review UI jadi menebak.
2. **Bangun state of play dari komentar, bukan dari nol.** Komentar TEST RESULT sebelumnya
   mencatat AC mana PASSED/FAILED, environment, dan tanggalnya. Mulai dari situ: re-test yang
   FAILED + regresi cepat yang PASSED. Link `Cloners`/`Relates` sering berisi ticket QA clone,
   kembaran BE, dan bug terkait — baca sebelum menurunkan skenario.
3. **Gate deploy sebelum menguji.** Komentar "merge to develop" / "backlog sudah selesai, silakan
   QA" **bukan** bukti sudah ter-deploy. Cari catatan sync ke environment uji, atau tanya. Menguji
   fix yang belum sampai environment = FAIL yang dijamin dan satu siklus QA terbuang.
4. **Turunkan skenario = satu baris per AC**, memakai kalimat AC apa adanya supaya bisa
   dibandingkan dengan run sebelumnya. AC "berlaku untuk seluruh produk" butuh ≥2 varian produk
   sebagai bukti, bukan satu. Link Figma/desain jadi baris "compare UI" sendiri; kalau desainnya
   tidak bisa diakses, sebutkan — jangan dihapus diam-diam dari daftar. Cara membuka & membaca
   Figma lewat MCP serta aturan verdict-nya: `references/figma-compare.md`.
5. **Siapkan data uji sebelum menyentuh UI.** Precondition AC (mis. permit yang masa berlakunya
   membuka tombol perpanjangan) dicari di DB staging via `oss-database-access`, atau tanya akun
   mana yang dipakai. Query DB lebih cepat daripada klik-klik mencari baris yang memenuhi syarat.
6. **Eksekusi sesuai mode yang diminta.** Default uji backlog: `browser_exec` headless, dan
   lampirkan screenshot pada titik yang dicurigai jadi sumber issue — bukan screenshot tiap
   langkah. Chrome terlihat (chrome-devtools) hanya untuk demo/reproduksi atau saat alur butuh
   sesi yang tidak bisa dibuat headless; alur yang sudah punya spec → jalankan `--headed`.
   Password tidak pernah diketik: `browser_vault fill` hanya mengisi automation browser / desktop
   preview, di Chrome chrome-devtools user login sendiri.
7. **Kumpulkan bukti per baris**: screenshot titik uji, console error, request/response yang gagal.
   Status di tabel UI sering dipotong ellipsis → assert prefix-nya. Lampirkan `MEDIA:<path>`.
8. **Lapor dalam bentuk ticket itu sendiri** — `templates/test-result-comment.md` (header
   **`TEST RESULT by AI`** + tabel No/Test Scenario/Status/Test Evidence + baris Monitor/Cc).
   Header memakai sufiks `by AI` supaya reviewer bisa membedakan hasil uji buatan agen dari hasil
   uji manual; jangan menulis `TEST RESULT` saja. Data uji di Staging
   tidak perlu dibersihkan; di Production cleanup wajib. **Status ticket tidak pernah diubah oleh
   Hermes** — itu milik user; komentar hasil uji boleh, tapi posting setelah verdict final dan
   unggah bukti lebih dulu.
9. **Lampirkan artefak bukti ke tiket, jangan cuma tautkan path lokal.** Pola yang terbukti:
   `connectors__jira__ADD_ATTACHMENT` per file, nama `<KEY>-<ringkas isi>.pdf` (mis.
   `COMOSS-5338-PKKPR-RDTR.pdf`), lalu verifikasi dengan `GET_ISSUE(fields=['attachment'])` — jumlah
   harus naik tepat sebanyak file yang dikirim. Komentar sebutkan bahwa bukti dilampirkan.
   **Format bukti default di body: tautan, bukan lampiran telanjang** — sel tabel Evidence diisi
   `[screenshot API](https://<site>.atlassian.net/secure/attachment/<id>/<file>)` dan ditutup daftar
   bernomor berisi semua file. Klik tautan itu **mengunduh** (lihat bagian "Gambar bukti"), jadi
   sebutkan bahwa pratinjau tanpa unduh ada di panel **Attachments** — jangan menjanjikan inline.
   Menambah tautan belakangan cukup lewat **`UPDATE_COMMENT`** pada komentar yang sama (jangan posting
   komentar kedua yang menduplikasi hasil); setelah update, baca ulang ADF dan pastikan node `table`
   masih ada serta tautannya tersimpan sebagai mark `link`, bukan teks biasa.
10. **Tiket QA hasil clone (link `Cloners`) sering jadi tempat hasil seharusnya dibaca.** Kalau
    tiket implementasi punya clone bertipe QA (mis. `COMOSS-…` → `QUOSS-…`), posting hasil yang sama
    di sana saat user memintanya, dengan baris "Tiket implementasi: <KEY>" di kepala laporan —
    reviewer QA membuka tiket QA, bukan tiket dev. Kalau user minta review dulu, posting **hanya** di tiket QA clone itu dan jangan salin ke tiket implementasi sampai disetujui.

## Backlog BE / tiket "Feedback QA" (tanpa AC bernomor)

Tiket laporan QA BE tidak punya AC terstruktur: isinya daftar temuan + cURL + sample id. **Satu poin
temuan = satu claim dengan verdict sendiri** (`reproduksi` / `tidak tereproduksi` / `blocked`) — jangan
satu verdict untuk seluruh tiket, karena biasanya sebagian sudah beres setelah merge dan sebagian belum.

1. Ekstrak tiap poin, cURL, dan sample id dari description; terjemahkan ke tabel
   `No | Test Case | Cara verifikasi | Expected` sebelum menyentuh UI.
2. Verifikasi di layer yang diklaim tiket: query DB read-only dan/atau replay request yang benar-benar
   dipanggil. Untuk integrasi ke K/L, buktinya ada di tabel postbox/log kirim (`status_kirim`,
   `flag_kirim`, `tgl_terkirim`, `keterangan`) — bukan di `status_respon` saja.
3. **Cocokkan jenis id sebelum menyimpulkan "data tidak ada".** Tiket sering menyebut `id_proyek`
   padahal nilainya tersimpan di kolom lain (`id_permohonan`), sementara `id_proyek` berisi id yang
   berbeda. Cek `information_schema.columns` lalu query per kolom yang benar; "0 baris" dari kolom yang
   salah adalah false negative yang akan kamu laporkan sebagai bug.
4. Kutip pesan error dari tabel postbox apa adanya — pesan balikan K/L ("… tidak ditemukan",
   "no response") adalah root cause terkuat yang bisa dilaporkan, jauh lebih berguna daripada
   "postbox tidak terkirim".

## Mengisi kolom Test Case / Test Step di dokumen UAT

- Google Docs **publik bisa dibaca** tanpa login:
  `curl -sL "https://docs.google.com/document/d/<ID>/export?format=txt" -o doc.txt` — tabel muncul
  sebagai teks ber-tab; pakai `/mobilebasic` bila butuh batas sel dari HTML-nya.
- Agent **tidak punya jalur tulis** ke Google Docs tanpa kredensial Google: jangan mencoba mengedit
  dokumennya. Hasilkan file siap-tempel (`python-docx` untuk tabel berkolom sama, `openpyxl` untuk
  xlsx) lalu kirim `MEDIA:<path>`.
- Test Case = satu kalimat (`TC-nn – <ringkasan tujuan>`); Test Step = langkah bernomor yang bisa
  dijalankan QA (login → menu → aksi → observasi), satu langkah per baris. Kolom lain (Expected Result,
  Acceptance Criteria, Status) disalin apa adanya dari dokumen asli.
- Catat inkonsistensi dokumen di catatan (AC menyebut modul lain, rujukan "poin 4" yang salah nomor) —
  jangan diam-diam membetulkan isi dokumen user.

## Gambar bukti: attachments vs inline di body

`connectors__jira__ADD_COMMENT` **tidak bisa** menyematkan gambar di body komentar (terbukti 10 Des 2026):

- Markdown `![alt](url)` → **node gambar dibuang total**; komentar tersimpan hanya paragraf teksnya
  (tanpa link, tanpa gambar). Bukan error, jadi jangan dikira berhasil.
- Body ADF mentah (`{"type":"doc",...}` dengan `mediaSingle`/`media`) → disimpan sebagai **teks literal**.
  Connector selalu mengonversi markdown → ADF; tidak ada jalur passthrough ADF.

Yang bisa: `ADD_ATTACHMENT` lalu tautan `[nama](https://<site>.atlassian.net/secure/attachment/<id>/<file>)`
di body. Konsekuensi yang harus disebut ke user: tautan `secure/attachment` dikirim dengan
`Content-Disposition: attachment`, jadi klik = **unduh** (bukan pratinjau) — itu perilaku server Jira,
bukan setelan browser. Pratinjau tanpa unduh hanya lewat panel **Attachments** (thumbnail) atau node
`media` inline, dan node `media` butuh REST langsung (PAT/OAuth mentah) atau paste lewat UI Jira.

### REST langsung (API token) juga belum cukup untuk inline

Diuji 10 Des 2026 pada Jira Cloud dengan API token (Basic auth) — semua gagal:

- `media` `type:"file"` + `id:<attachment id>` (lampiran buatan connector maupun hasil upload ulang
  lewat `POST /rest/api/3/issue/<key>/attachments` dengan header `X-Atlassian-Token: no-check`)
  → `400 ATTACHMENT_VALIDATION_ERROR`; tanpa `collection` → `400 INVALID_INPUT`.
- `media` `type:"external"` + URL `secure/attachment/...` → `201`, tapi `expand=renderedBody`
  menampilkan teks literal (`!<a href=…>|alt=…!`), bukan `<img>`.

Artinya Jira Cloud butuh **media-services id (UUID)**, bukan attachment id, dan REST v3 tidak
mengekspos id itu (`GET /rest/api/3/attachment/<id>` hanya memberi `content`/`thumbnail`). Jalur yang
tersisa: alur media upload yang dipakai editor (belum terdokumentasi, perlu probing endpoint
`/gateway/api/media/...`) atau paste gambar di UI Jira. Selalu verifikasi hasil dengan
`?expand=renderedBody` + cek `<img` — jangan mengandalkan status 201.

**Membuat API token** (user yang membuat, agent tidak pernah memegang password):
`https://id.atlassian.com/manage-profile/security/api-tokens` → *Create API token* → salin sekali
(hanya tampil sekali). Verifikasi tanpa membocorkan token:
`curl -s -u "<email>:<token>" https://<site>.atlassian.net/rest/api/3/myself` → harus memuat
`accountId`; simpan token di `.env` sebagai `JIRA_API_TOKEN`, jangan di file laporan atau chat.

## Jalur Jira di Hermes: connector, bukan MCP

Sebut sumbernya dengan benar saat melaporkan ke user — panel Connections menampilkan connector dan
MCP server dalam satu daftar, jadi kartu "Jira" di sana gampang disalahartikan sebagai MCP.

- Tool yang dipakai agen: `connectors__jira__*` (connector hosted, eksekusi di sisi layanan; balikan
  memuat `composio_execution_message`). Tool MCP vendor akan berprefix `mcp__atlassian__*`.
- Cek cepat: `hermes connectors list` (baris `jira  connected`) vs `hermes mcp list` (server MCP saja,
  mis. `dbx`, `postman`, `chrome-devtools`, `figma`). Kartu di panel Connections = gabungan keduanya,
  jadi 5 kartu bisa berarti 1 connector + 4 MCP.
- Kalau user minta MCP Atlassian yang asli (Jira **+ Confluence**), daftarkan endpoint
  `https://mcp.atlassian.com/v1/mcp/authv2` lalu login OAuth; jangan mendaftarkan `/v1/sse` (deprecated).
  Keduanya menembak Jira yang sama — pilih satu supaya tidak dobel.

### Kalau connector Jira hilang di tengah sesi: pakai REST v3

Tool `connectors__jira__*` bisa tidak tersedia lagi saat sesi berganti (balikan "connectors are not
available in this session"). Jangan tunda update komentar — token yang sudah ada cukup:

1. `JIRA_API_TOKEN` di `.env` repo automation + email akun Atlassian yang sama dengan login browser.
   Jangan cetak token ke chat, laporan, atau log.
2. Cek auth: `curl -s -o /dev/null -w "%{http_code}" -u "<email>:<token>" https://<site>.atlassian.net/rest/api/3/myself`
   → `200`. `401` = email/token salah, bukan izin tiket.
3. Update komentar: `PUT /rest/api/3/issue/<KEY>/comment/<id>` body `{"body": <ADF doc>}`.
   REST v3 **tidak** menerima markdown (beda dengan connector yang mengonversi): susun ADF sendiri —
   `doc/version/content`, `heading`, `paragraph`, `table` (`tableRow` + `tableHeader`/`tableCell`, tiap
   sel wajib punya `paragraph`), `bulletList`, `orderedList`, mark `strong` dan `link`.
4. Verifikasi: `GET .../comment/<id>` lalu hitung `len(table.content)-1` dan baca sel statusnya.
   HTTP 200 saja bukan bukti tabelnya benar.

Pitfall ADF/REST: nomor manual ("1. …") di dalam `listItem` pada `orderedList` menghasilkan nomor
dobel — biarkan list yang menomori. Output `curl -o /tmp/x.json` tidak terlihat oleh python native di
Windows (MSYS `/tmp` ≠ `%TEMP%`); tulis ke path yang sama-sama terbaca, mis.
`$HOME/AppData/Local/hermes/cache/scratch/<dir>/x.json`.

## Kalau mentok, tanya 3 hal ini (jangan menebak)

1. Fix terakhir sudah ter-deploy ke environment uji atau belum.
2. Path/hash route menu yang diuji, kalau navigasinya tidak bisa dibuka dari otomasi.
3. Akun + data uji mana yang dipakai, dan boleh dibuat data baru.

## Pitfalls

- **Menu yang tidak terbuka jangan dilawan.** Header `perizinan-stg` dirender sebagai komponen div
  (bukan `v-menu`): di **headless** JS click, hover CDP, dan klik CDP sama-sama tidak membuka submenu.
  **Terbukti 10 Des 2026: di headful dengan `viewport: null` + `--start-maximized` rantai
  `Perizinan Berusaha → Kelola Usaha → Kegiatan Usaha` berhasil** dengan klik CDP nyata (koordinat
  tengah elemen hasil `getBoundingClientRect`, cari elemen ber-`textContent` persis dan `children`
  paling sedikit). Jadi urutannya: coba headful dulu bila butuh bukti UI; baru minta URL hash/urutan
  menu ke user bila headful pun gagal.
- **AC berbentuk "ada di cetakan/dokumen" dinilai dari isi dokumen, bukan dari label tombol atau screenshot.** Label tombol di UI sering berbeda dari istilah tiket (mis. tiket menyebut "Cetak PKKPR" sementara tombolnya `Unduh`); menandai FAILED karena labelnya beda adalah temuan palsu. Ambil dokumennya (PDF), ekstrak layer teksnya, dan bandingkan isi blok yang dimaksud AC. Kalau tombol memicu endpoint dan endpoint itu menolak (mis. 500 karena status belum terbit), hasilnya `Blocked` + gate yang terbukti — bukan FAILED. Resep verifikasi cetak PKKPR: skill `playwright-oss-kkpr`, bagian "Verifikasi cetak dokumen".
- **Field yang diminta tiket tapi tidak ada di UI: cek desain dulu sebelum menyebut defect FE.**
  Kalau Figma juga tidak memuat field itu, verdict-nya `Blocked` / need clarification ke BA-desainer —
  implementasi yang setia desain bukan bug implementasi, dan menandainya `FAILED` membuat dev mengejar
  requirement yang belum disepakati. Sertakan bukti pendukung (mis. kolom DB yang sudah disiapkan BE
  untuk field itu tapi selalu NULL) supaya keputusannya jelas. Resep lengkap: `references/figma-compare.md`.
  **Setelah PO mengonfirmasi bentuk final field itu, baris jangan ditinggal `Blocked`:** ubah ke
  `On Testing` dengan kalimat AC yang sudah benar (mis. "… — textarea"), sebut bahwa FE sedang
  mengerjakan, dan catat implikasi skema BE untuk bentuk yang dipilih (kolom `id_upload_…` tidak
  bisa menampung textarea → perlu kolom teks baru). Tanpa catatan itu, FE menambah field tanpa
  tempat menyimpannya dan isian hilang saat submit — baru ketahuan di retest.
- **Screenshot bukti harus terbaca, bukan sekadar terkirim.** Aplikasi OSS memakai container scroll
  internal, jadi `fullPage: true` hanya menangkap setinggi viewport — hasilnya screenshot 1280×720
  yang memperlihatkan sisi atas form saja dan reviewer tidak bisa menilai field yang diuji. Ukuran
  yang dipakai: zoom 80% + viewport 1440×3000 (gambar ~1800×3750), lalu **cek potongan atas dan bawah
  sebelum upload**: judul halaman di atas, tombol `Simpan Draft`/`Selanjutnya` di bawah, teks masih
  terbaca. Zoom 60% ditolak user karena terlalu kecil. Konvensi lengkap (dan cara menyuntik zoom di
  spec maupun script lepas) ada di skill `playwright-oss-kkpr`, file `screenshot-convention.md`.
- **Klaim "isian hilang / ter-clear" wajib diuji sampai database sebelum jadi FAILED.** Pengosongan field saat ganti mode/opsi seringkali justru pengaman agar field mode non-aktif tidak ikut terkirim. Submit skenario itu lalu cek kolomnya: kalau kolom mode non-aktif NULL dan hanya mode aktif terisi, verdict-nya `PASSED` + catatan *by design* — bukan defect data loss. (Terbukti di SUBOSS-9094: mode unggah → `uraian_*` NULL, hanya `id_upload_diagram_alur_produksi` terisi.)
- **Grep repo spec dulu**: `grep -rli "<fitur>" tests/ docs/`. Nol hasil berarti alur itu belum
  pernah diotomasi → rencanakan eksplorasi manual dan katakan begitu; jangan mengklaim spec ada.
- **Precondition yang datanya tidak ada bukan FAIL.** Kalau tidak ada data yang memenuhi syarat AC,
  laporkan `Blocked` + data yang dibutuhkan, jangan menandai fitur gagal.
- **Satu baris = satu AC**, status hanya `PASSED` / `FAILED` / `OnTesting` / `Blocked`. Jangan
  menggabung beberapa AC dalam satu baris supaya verdict tetap bisa dibandingkan antar-run.
- **Langkah UI yang tereksekusi bukan PASSED.** Verdict mengikuti artefak akhir yang diminta AC
  (dokumen terbit, status berubah, PDF bisa diunduh). Kalau alur berhenti di tengah — mis. submit
  diterima 200 tapi status tetap `Draft` — laporkan tabel per langkah (langkah mana selesai, bukti
  id/endpoint-nya) + baris AC berstatus `Blocked`, bukan rangkuman "hampir selesai". Sebutkan titik
  macet dan apa yang dibutuhkan untuk melanjutkan; jangan menebak kriteria lulus sendiri.
- **AC berambang angka: hitung ambangnya lebih dulu, jangan mengisi form sambil menebak.** Turunkan
  rumusnya dari UI (mis. `> 30% × luas yang tampil di form`), lalu pastikan file/data uji memang
  melewati ambang itu sebelum submit. Tombol submit yang `disabled` adalah bukti gate bekerja —
  bukan bukti fitur gagal. Kalau file bawaan user tidak bisa melewati ambang, hasilnya `Blocked`
  dengan angka ambang vs angka file, jangan `FAILED`.
- **Data sampel yang disebut user tetap dicek precondition-nya di DB sebelum dipakai.** Record yang
  sudah pernah menjalani aksi yang sama (flag/status/baris log membuktikannya) membuat pengujian
  mengukur aturan pembatas, bukan alur normal — sebutkan temuan itu dan minta konfirmasi record mana
  yang dipakai, jangan langsung eksekusi.
- **Sample id di komentar BE bisa berasal dari environment lain.** Sebelum menilai "data tidak ada",
  query keberadaan `id_proyek` / `id_permohonan_izin` itu di DB staging tujuan; 0 baris berarti datanya
  dari env lain (atau sudah dihapus), bukan bug — cari data uji sendiri lewat query precondition.
- **UI baru bisa tinggal di host terpisah.** Kalau navigasi ke host baru selalu balik ke dashboard
  lama, bedakan redirect aplikasi dari blokir jaringan: `curl -I` + `fetch(...,{mode:'no-cors'})`
  yang 200/reachable berarti host-nya sehat dan sesinya yang belum ada — minta user login sekali di
  Chrome asli, jangan mengulang klik/hover.
- **cURL di tiket hampir selalu membawa JWT kedaluwarsa** — balasannya `401`, bukan status yang dilaporkan
  tiket, dan itu cukup untuk membuat diagnosis meleset. Login ulang di automation browser, ambil token dari
  `localStorage` (iterasi key yang nilainya diawali `eyJ`), simpan ke file scratch, lalu replay request
  **dari konteks halaman** (`fetch` lewat `browser_exec` js) supaya cookie + origin sama dengan aplikasi.
  Jangan mencetak token ke chat.
- **Saat endpoint membalas 404, kirim kontrol sebelum menyimpulkan.** Panggil endpoint yang sama dengan
  (a) id valid yang sehat dan (b) id palsu. Pesan error yang berbeda memisahkan "id/akun salah"
  (`Data proyek tidak ditemukan!`) dari "relasi data putus" (`Data <entitas> tidak ditemukan!`) — tanpa
  kontrol, keduanya sama-sama terlihat seperti bug endpoint.
- **`hermes vault add` hanya interaktif** (tanpa flag origin/username/password), jadi user yang
  menjalankan prompt-nya; agent tidak bisa menambah item sendiri dan tidak mengetik password. Urutan
  prompt-nya: kind → label → origin → username → **authenticator key (Enter untuk skip)** → password.
  Verifikasi lewat `browser_vault list` setelah user bilang selesai, dan pakai **identifier yang
  benar-benar terdaftar** — user bisa mengganti username dari yang tertulis di tiket (mis. dari email
  ke username `QA…`), jadi baca identifier hasil list, bukan asumsinya.
- **`browser_vault fill` mengisi identifier + password sekaligus** (`filled_fields: 2`) dan akan
  **menimpa** username yang sudah kamu ketik. Kalau butuh identifier berbeda dari isi vault: fill dari
  vault dulu, baru timpa field username, lalu submit.
- **`rm` + `add` ulang menghasilkan handle BARU**, dan entri lama bisa tetap ada di list dengan
  password salah. Pilih handle berdasarkan identifier/label yang cocok, bukan handle yang diingat.
- **Maksimal 2 percobaan login gagal** (`Kombinasi akun dan kata sandi tidak sesuai.`), lalu berhenti
  dan minta user membetulkan vault — staging bisa mengunci akun setelah percobaan berulang, dan
  menebak identifier/password bukan tugas QA.
- **Jangan menulis `@Nama Belakang` sendiri di komentar.** Connector mengubah `@…` menjadi node mention
  tapi sisa teksnya tetap tersisa, jadi penutup komentar bisa jadi "Geri Kurniawan Kurniawan". Pakai
  `@"Display Name"` persis, atau nama tanpa `@` bila mention bukan tujuan.
- **Echo `comment_text` di balikan ADD_COMMENT bisa tampak terpotong/rusak** untuk teks yang memuat
  kutip ganda ber-escape (mis. body JSON `{"status":404,…}`): itu artefak serialisasi balikan, bukan
  isi yang tersimpan. Sebelum melaporkan "terkirim", baca ulang lewat `LIST_ISSUE_COMMENTS`/`GET_COMMENT`
  dan pastikan string aslinya utuh.
- **Verifikasi komentar setelah posting**: `GET_COMMENT` lalu pastikan masih ada node `type: table` —
  markdown tabel bisa turun jadi paragraf tanpa error apa pun, dan itu baru ketahuan saat reviewer
  membuka tiket. Kalau ada yang perlu dibetulkan, `UPDATE_COMMENT` (comment_id sama) mempertahankan
  tabel ADF; baca ulang sekali lagi setelah update, jangan mengandalkan teks balikan tool.
- **Nama argumen connector Jira tidak seragam**: `GET_ISSUE`, `ADD_COMMENT`, `UPDATE_COMMENT`, dan
  `LIST_ISSUE_COMMENTS` memakai `issue_id_or_key`; `ADD_ATTACHMENT` memakai `issue_key`. Salah nama →
  `INVALID_ARGUMENTS ... missing {'issue_id_or_key'}` — betulkan nama argumennya, jangan ganti tool atau
  menyimpulkan connector-nya rusak.
