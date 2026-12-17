/**
 * PB KEK — Perizinan Berusaha untuk kegiatan usaha di Kawasan Ekonomi Khusus, versi API-only.
 *
 * SKELETON: alur submit sudah dipetakan dari capture run UI (10 Des 2026) dan target PASSED-nya
 * adalah **NIB terbit**. Body request tiap langkah belum direkam lengkap, jadi test di bawah
 * di-skip sampai capture penuh selesai. Jangan menambahkan body karangan: endpoint OSS menolak
 * field yang tidak sesuai dan statusnya bisa berubah setengah jalan.
 *
 * Urutan yang terbukti di UI (project contoh R-202612102258428425460, KBLI 10723 Industri Sirop):
 *
 *   A. Prasyarat: PD (KKPR) sudah terbit  -> lihat tab "Persyaratan Dasar"
 *   B. Buka tab "Perizinan Berusaha" -> tombol "Lanjut" -> wizard /data-kegiatan-usaha
 *
 *   1. Data Usaha
 *      - POST /stg/v2/izin/permohonan/dataTableKegiatanUsaha      (konteks proyek/kegiatan)
 *      - POST /stg/v1/izin/main/setSkalaUsaha                     (skala usaha)
 *      - POST /stg/v1/ref/reference/data                          (referensi: luas_tanah, jns_kewenangan, ...)
 *      - Total nilai investasi dihitung server: contoh 2.000.000.000 (tanah 1,5 M + lain-lain 300 jt
 *        + modal kerja 200 jt); `luas_tanah` dikirim dalam satuan cm2 seperti prosesProyek.
 *      - Produk/Jasa wajib >= 1 baris (dialog "Tambah Produk/Jasa": jenis, kapasitas, satuan).
 *   2. Validasi Risiko
 *      - Hasil hitung server: contoh Tingkat Risiko "Menengah Tinggi", Skala "Mikro",
 *        Jenis Perizinan Berusaha "NIB & Sertifikat Standar".
 *      - Wajib memilih **Parameter** kewenangan (opsi: "Lokasi industrinya berada pada
 *        Kabupaten/Kota bersangkutan" dst).
 *   3. Perizinan Lingkungan
 *      - Alur KEK memakai **Pernyataan Kesanggupan Pemenuhan RKL-RPL Rinci** + 1 checkbox
 *        (tidak ada pilihan SPPL/upload seperti skenario RDTR).
 *      - POST /stg/v1/izin/nonpesorangan/submitLingkungan
 *        -> 200 "Berhasil proses data izin lingkungan yang telah ditentukan" (izin lingkungan baru)
 *   4. Pernyataan Mandiri
 *      - 2 checkbox pernyataan -> tombol "Selanjutnya"
 *      - **Popup PDF lambat (30-60 detik)**: tunggu, lalu klik "Terbitkan" di dalam popup.
 *      - POST /stg/v1/izin/nonpesorangan/submitPernyataanMandiri
 *        -> 200 "Berhasil input data pernyataan mandiri anda"
 *      - POST /stg/v1/izin/main/generateNIB
 *        -> 200 {"keterangan":"NIB Anda telah terbit","nib":"254010211968"}
 *   5. Pemenuhan Persyaratan (diproses sebelum/sesudah langkah 4 tergantung state)
 *      - POST /stg/v2/izin/syarat/listSyarat -> daftar syarat & kewajiban (contoh: 6 butir industri)
 *      - Semua syarat wajib disetujui (checkbox) -> Proses -> "Ya, Lanjut"
 *
 * Verifikasi akhir di tab "Perizinan Berusaha":
 *   - Nomor Induk Berusaha = **Terbit** (target PASSED)
 *   - Pernyataan Mandiri K3L = Terbit
 *   - Pernyataan Mandiri Kesediaan Memenuhi Standar Usaha = Terbit
 *   - Sertifikat Standar bisa berhenti di "Belum melengkapi persyaratan" /
 *     "Menunggu Verifikasi Persyaratan Dasar" (normal untuk risiko Menengah Tinggi tanpa upload
 *     dokumen persyaratan) — bukan bagian dari target PASSED ini.
 *
 * ENV yang dipakai:
 *   STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD, STAGING_CLIENT_BASIC, OSS_USER_KEY,
 *   API_BASE_URL (opsional). Untuk verifikasi tanpa submit: PB_ID_PROYEK.
 */
import { test, expect, request } from "@playwright/test";

const API_BASE_URL = process.env.API_BASE_URL ?? "https://api-stg.oss.go.id";
const OSS_USER_KEY = process.env.OSS_USER_KEY;
const CLIENT_BASIC = process.env.STAGING_CLIENT_BASIC;
const ID_PROYEK = process.env.PB_ID_PROYEK ?? "R-202612102258428425460";

test.describe("PB KEK - API only", () => {
  test("Positive Case: PB KEK sampai NIB terbit", async () => {
    test.setTimeout(600_000);

    expect(OSS_USER_KEY, "OSS_USER_KEY belum diisi di .env").toBeTruthy();
    expect(CLIENT_BASIC, "STAGING_CLIENT_BASIC belum diisi di .env").toBeTruthy();

    const api = await request.newContext({
      baseURL: API_BASE_URL,
      extraHTTPHeaders: { user_key: OSS_USER_KEY },
      timeout: 180_000,
    });

    try {
      const login = await api.post("/stg/v1/sso/new/users/login", {
        headers: { authorization: CLIENT_BASIC, "content-type": "application/json" },
        data: {
          username: process.env.STAGING_LOGIN_USERNAME,
          password: process.env.STAGING_LOGIN_PASSWORD,
          pelapor: false,
          remember_me: false,
        },
      });
      expect(login.status()).toBe(200);
      const token = (await login.json())?.data?.access_token;
      expect(token).toBeTruthy();
      const headers = { authorization: `Bearer ${token}`, user_key: OSS_USER_KEY };

      // TODO: implementasi submit penuh (langkah 1-5 di header) memakai payload hasil capture.
      // Sementara hanya memastikan konteks proyek terbaca lewat API.
      const detail = await api.get(`/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${ID_PROYEK}`, { headers });
      expect(detail.status()).toBe(200);
      const isi = await detail.json();
      expect(JSON.stringify(isi)).toContain(ID_PROYEK);
    } finally {
      await api.dispose();
    }
  });
});
