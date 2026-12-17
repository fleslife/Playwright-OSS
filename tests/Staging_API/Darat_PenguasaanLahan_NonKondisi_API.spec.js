/**
 * Darat_PenguasaanLahan_NonKondisi — versi API-only (SKELETON, belum diimplementasikan).
 *
 * Referensi pola yang sudah lolos: tests/Staging/Darat_RDTR_API.spec.js
 * (login Basic client + user_key, getListLokasi berpaginasi, prosesProyek 01 -> 02 -> 03,
 *  upload multipart main_modul/strKey/strSubkey/file, assert PDF "%PDF").
 *
 * Cara mengisi:
 *   1. Jalankan spec UI pasangannya dengan trace:
 *        node node_modules/@playwright/test/cli.js test tests/Staging/Darat_PenguasaanLahan_NonKondisi.spec.js --project=chromium --workers=1 --trace on
 *      lalu ekstrak endpoint + payload dari trace.zip (lihat catatan di Darat_RDTR_API.spec.js).
 *   2. Salin kerangka helper (loginApi / panggil / cariLokasi) dari spec RDTR API.
 *   3. Susun langkah sesuai alur scenario ini, lalu hapus test.skip() di bawah.
 *
 * ENV yang dipakai (isi di .env, jangan commit):
 *   STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD
 *   STAGING_CLIENT_BASIC (atau PRODUCTION_CLIENT_BASIC), OSS_USER_KEY / PRODUCTION_USER_KEY,
 *   API_BASE_URL (opsional)
 *
 * CATATAN: skeleton ini sengaja di-skip supaya suite tetap hijau sebelum diisi.
 */
import { test, expect, request } from "@playwright/test";

test.describe("Darat_PenguasaanLahan_NonKondisi - API only", () => {
  test.skip("Positive Case: PenguasaanLahan NonKondisi via API (belum diimplementasikan)", async () => {
    // TODO: implementasi mengikuti tests/Staging/Darat_RDTR_API.spec.js
    //   1. login API -> access_token
    //   2. ambil id_proyek_lokasi (+ id_permohonan) dari getListLokasi
    //   3. prosesProyek status "01" -> id_proyek
    //   4. getListKBLI -> getListRuangLingkup -> getBidangUsaha
    //   5. prosesBidangUsaha -> id_nib_kbli (+ rdtrPolygon bila scenario RDTR)
    //   6. prosesProyek status "02" -> kegiatan usaha
    //   7. upload berkas persyaratan (multipart) -> id_upload
    //   8. prosesProyek status "03" -> izin terbit
    //   9. assert status_respon izin + cetak dokumen "%PDF"
    expect(true).toBeTruthy();
  });
});
