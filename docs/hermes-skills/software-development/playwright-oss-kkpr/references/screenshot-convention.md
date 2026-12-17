# Konvensi screenshot bukti QA OSS

- **Zoom browser 90% + viewport 1440×3600.** 80% masih oke tapi reviewer minta 90% agar teks lebih besar; 60% terlalu kecil.
- Aplikasi OSS memakai container scroll internal, jadi `fullPage: true` saja **tidak** menangkap seluruh form — tinggi dokumen = tinggi viewport. Naikkan `viewport` supaya form utuh masuk satu frame (90% → 1440×3600, hasil PNG 1600×4000).
- Di spec Playwright: `await login(page, { environment: "staging", zoomOut: 0.9 })`. Helper `tests/helpers/login.js` menerima `zoomOut: true` (=80%) atau angka skala.
- Di script lepas: `browser.newContext({ viewport: { width: 1440, height: 3600 } })` + `addInitScript` CSS `html { zoom: 0.9 !important; }`.
- Jangan pakai `page.setViewportSize` untuk "zoom" — itu mengubah layout responsif, bukan skala halaman.
- Verifikasi hasil sebelum upload: baca screenshot (top + bottom crop), pastikan judul paling atas sampai tombol Simpan Draft/Selanjutnya terlihat dan teks terbaca.
- Upload lampiran + update komentar Jira bisa lewat REST API v3 kalau konektor tidak tersedia: `POST /rest/api/3/issue/{key}/attachments` (header `X-Atlassian-Token: no-check`) dan `PUT /rest/api/3/issue/{key}/comment/{id}` dengan body ADF.
