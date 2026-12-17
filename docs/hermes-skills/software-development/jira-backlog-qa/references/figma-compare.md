# Bandingkan implementasi dengan Figma sebelum menilai defect

## Kapan dipakai
Tiket menyebut "Figma Link" dan ada field/label/perilaku yang **tidak ditemukan di UI**, atau
label di UI berbeda dari deskripsi tiket. Tanpa desain, mudah salah menuduh FE.

## Langkah
1. **Ambil URL desainnya dari ADF, bukan dari teks hasil flatten.** Flatten hanya menghasilkan teks;
   URL Figma hilang. Cari di JSON mentah:
   - node `inlineCard`/`blockCard`/`embedCard` → `attrs.url`
   - mark `link` pada text node → `attrs.url`
   Pola cepat: `re.findall(r'https?://[^\s"\'<>\\)]+', json_mentah)` lalu filter `figma`.
2. **Pecah URL** `https://www.figma.com/design/<fileKey>/<nama>?node-id=<a-b>` → `fileKey`, `nodeId`
   (`a-b` boleh dipakai apa adanya).
3. **Tool MCP Figma (prefix `mcp__figma__`)**:
   - `get_metadata(fileKey, nodeId)` → XML daftar layer. Node root canvas bisa puluhan ribu px;
     screenshot node root tidak terbaca. Cari frame section-nya dulu: grep nama layer yang dicari
     (mis. judul section) lalu ambil id frame induknya. Metadata >200 KB normal → spillover, parse file lokal.
   - `get_screenshot(fileKey, nodeId, maxDimension: 1200-1600)` → URL PNG berumur pendek; unduh dengan
     `curl -fL -o x.png <url>` lalu baca lewat `vision_analyze`. Jangan minta `enableBase64Response`
     selama ada shell/HTTP.
   - `get_design_context(fileKey, nodeId)` → JSX + teks label persis; ini sumber teks label/placeholder
     kalau screenshot kurang jelas. Output-nya besar, jadi pakai kalau butuh verifikasi teks, bukan tiap frame.
4. **Figma menyimpan tiap state sebagai frame terpisah** (mis. mode "Teks Terstruktur" vs "Unggah
   Flowchart" vs mode disabled). Kalau satu frame tidak memuat field yang dicari, cek frame varian lain
   sebelum menyimpulkan — bisa jadi field itu hanya tampil di state lain.

## Aturan verdict
- **Field tiket hilang di UI + tidak ada di Figma → `Blocked` / need clarification ke BA-desainer, bukan
  `FAILED` defect FE.** Implementasi yang setia pada desain bukan kesalahan implementasi; selisihnya ada
  di requirement. Sebutkan juga bukti pendukung (mis. kolom DB yang dibuat BE untuk field itu tapi selalu
  NULL) supaya BA bisa memutuskan: buang dari scope atau tambah ke desain.
- **Field tiket hilang di UI tapi ada di Figma → baru `FAILED`**, dan lampirkan screenshot desain vs UI.
- **Label/urutan beda dari tiket tapi sama dengan Figma → bukan defect**, cukup catat sebagai catatan
  (kecuali user minta bandingkan dengan kalimat tiket, bukan desain).
- Perilaku yang tidak diatur desain (mis. ganti mode mengosongkan isian) **bukan otomatis `FAILED`**: uji
  dulu sampai database. Kalau submit menghasilkan kolom mode non-aktif NULL dan hanya mode aktif terisi,
  itu pengaman data → `PASSED` + catatan *by design*. Aturan lengkap ada di SKILL.md.

## Saat desain berubah antar-iterasi (re-check sebelum retest)

Desainer sering merevisi file yang sama tanpa mengganti URL. Sebelum retest, bandingkan metadata
dengan capture terakhir — jangan langsung screenshot id frame lama.

1. `get_metadata(fileKey, nodeId)` ulang, cari frame section yang sama (mis. layer berjudul
   "Isian Skala Menengah/Besar"), catat `id` dan `height` tiap varian.
2. Diff hasilnya: frame baru, frame **hilang**, dan perubahan tinggi = desain berubah. Frame acuan lama
   bisa dihapus, jadi id lama tidak bisa dipakai untuk screenshot.
3. Screenshot frame terbaru, unduh, lalu baca lewat `vision_analyze`. Catat field yang **ditambah**,
   **dipecah** (satu field tiket jadi dua field desain), dan **urutan berubah**.
4. Cek typo label/placeholder di desain dan laporkan terpisah — jangan disalin diam-diam ke AC baru.
5. Perbarui tabel TEST RESULT: field baru → `On Testing`, pecah baris gabungan jadi satu baris per
   field, dan catat implikasi skema BE (textarea butuh kolom teks; upload butuh kolom id upload).
