/**
 * KKPR Darat - scenario RDTR, versi API-only (tanpa browser).
 *
 * Alur yang direplikasi dari spec UI (`Darat_RDTR.spec.js`), diambil dari capture
 * traffic run UI:
 *   1. POST /stg/v1/sso/new/users/login                      -> access_token
 *   2. GET  /stg/v2/izin/lokasi/getListLokasi                -> id_proyek_lokasi
 *   3. POST /stg/v2/izin/proyek/prosesProyek    (status 01)  -> id_proyek
 *   4. POST /stg/v1/izin/main/getListKBLI                    -> validasi KBLI 56101
 *   5. POST /stg/v1/izin/main/getListRuangLingkup            -> id_ruang_lingkup (Restoran)
 *   6. POST /stg/v1/izin/main/getBidangUsaha                 -> id_bidang_usaha
 *   7. POST /stg/v2/izin/proyek/prosesBidangUsaha            -> id_nib_kbli + rdtrPolygon (dihitung server)
 *   8. POST /stg/v2/izin/proyek/prosesProyek    (status 02)  -> proyek + kegiatan usaha
 *   9. POST /stg/v1/file/upload (multipart)                  -> id_upload rencana teknis
 *  10. POST /stg/v2/izin/proyek/prosesProyek    (status 03)  -> izin terbit
 *  11. GET  /stg/v1/cetak-ci/nib/pkkpr/cetak/<id_proyek>     -> PDF Konfirmasi KKPR
 *
 * Catatan penting:
 * - Login API butuh header `Authorization: Basic <client ui-login>` (kredensial klien FE,
 *   bukan akun user) selain `user_key`. Tanpa itu: 400 "Required authorization key!".
 * - `rdtrPolygon` TIDAK boleh dikarang: wajib memakai nilai balikan `prosesBidangUsaha`.
 * - Status proyek berjenjang 01 -> 02 -> 03; `luas_tanah` dikirim dalam cm2.
 * - Test ini membuat data baru di Staging (tanpa UI). Staging tidak perlu cleanup.
 *
 * ENV yang dibutuhkan (isi di .env, jangan commit):
 *   STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD  (sudah ada)
 *   STAGING_CLIENT_BASIC  -> "Basic ...." milik app ui-login
 *   OSS_USER_KEY          -> user_key OSS
 *   API_BASE_URL          -> opsional, default https://api-stg.oss.go.id
 */
import { test, expect, request } from "@playwright/test";
import fs from "node:fs";

/** Akhiran nama usaha memakai tanggal (dan jam) run supaya unik per eksekusi. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

function jamHhmm() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
}

const API_BASE_URL = process.env.API_BASE_URL ?? "https://api-stg.oss.go.id";
const OSS_USER_KEY = process.env.OSS_USER_KEY;
const CLIENT_BASIC = process.env.STAGING_CLIENT_BASIC;
const NAMA_LOKASI_TEST = "Automation_Darat_RDTR";
const NAMA_USAHA_TEST = `AutomationTestAPI RDTR ${tanggalDdmmyyyy()}_${jamHhmm()}`;
const KBLI_TEST = "56101v2025";
const SEKTOR_TEST = "040";
const FILE_RENCANA_TEKNIS = "./tests/UploadFile/SampleDoc_RTB_RIK.pdf";

/** Login API dan kembalikan context + header yang sudah berisi Bearer token. */
async function loginApi() {
  expect(OSS_USER_KEY, "OSS_USER_KEY belum diisi di .env").toBeTruthy();
  expect(CLIENT_BASIC, "STAGING_CLIENT_BASIC belum diisi di .env").toBeTruthy();
  expect(process.env.STAGING_LOGIN_USERNAME, "STAGING_LOGIN_USERNAME belum diisi di .env").toBeTruthy();
  expect(process.env.STAGING_LOGIN_PASSWORD, "STAGING_LOGIN_PASSWORD belum diisi di .env").toBeTruthy();

  const api = await request.newContext({
    baseURL: API_BASE_URL,
    extraHTTPHeaders: { user_key: OSS_USER_KEY },
    timeout: 120_000,
  });

  const resp = await api.post("/stg/v1/sso/new/users/login", {
    headers: { authorization: CLIENT_BASIC, "content-type": "application/json" },
    data: {
      username: process.env.STAGING_LOGIN_USERNAME,
      password: process.env.STAGING_LOGIN_PASSWORD,
      pelapor: false,
      remember_me: false,
    },
  });
  const body = await resp.json();
  expect(resp.status(), `login gagal: ${JSON.stringify(body).slice(0, 200)}`).toBe(200);
  const token = body?.data?.access_token;
  expect(token, "access_token tidak ada di respons login").toBeTruthy();

  return { api, headers: { authorization: `Bearer ${token}`, user_key: OSS_USER_KEY } };
}

/** Pemanggil endpoint + assert status 2xx, mengembalikan body JSON. */
async function panggil(api, headers, method, path, opts = {}) {
  const resp = await api[method](path, { headers, ...opts });
  const teks = await resp.text();
  let body;
  try {
    body = JSON.parse(teks);
  } catch {
    body = teks;
  }
  const label = `${method.toUpperCase()} ${path.split("?")[0]}`;
  expect(resp.status(), `${label} -> ${resp.status()}: ${teks.slice(0, 300)}`).toBeLessThan(300);
  return body;
}

/** Cari lokasi uji. Endpoint berpaginasi & data terbaru ada di halaman terakhir. */
async function cariLokasi(api, headers) {
  const pertama = await panggil(api, headers, "get", "/stg/v2/izin/lokasi/getListLokasi?page=1&limit=200");
  const totalPage = pertama?.data?.meta?.totalPage ?? 1;
  const cariDi = (arr) => (arr || []).find((x) => (x.alamat_usaha || "").includes(NAMA_LOKASI_TEST));

  let ketemu = cariDi(pertama?.data?.data);
  for (let page = totalPage; page >= 1 && !ketemu; page--) {
    const halaman = await panggil(api, headers, "get", `/stg/v2/izin/lokasi/getListLokasi?page=${page}&limit=200`);
    ketemu = cariDi(halaman?.data?.data);
  }
  expect(ketemu, `lokasi "${NAMA_LOKASI_TEST}" tidak ditemukan di ${totalPage} halaman`).toBeTruthy();
  return ketemu;
}

test.describe("KKPR Darat RDTR - API only", () => {
  test("Positive Case: buat proyek RDTR via API sampai izin terbit", async ({}, testInfo) => {
    test.setTimeout(300_000);

    const { api, headers } = await loginApi();
    try {
      // 2. lokasi uji
      const lokasi = await cariLokasi(api, headers);
      const idLokasi = lokasi.id_proyek_lokasi;
      const idPermohonan = lokasi.id_permohonan;
      const luasM2 = Number(lokasi.luas_tanah) || 0;
      expect(idLokasi, "id_proyek_lokasi kosong").toBeTruthy();
      expect(idPermohonan, "id_permohonan kosong").toBeTruthy();
      console.log(`[api-rdtr] lokasi=${idLokasi} permohonan=${idPermohonan} luas=${luasM2} m2`);

      // 3. buat proyek (status 01)
      const awal = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: {
          id_proyek: "",
          id_proyek_lokasi: idLokasi,
          id_permohonan: idPermohonan,
          id_nib_kbli: "",
          status: "01",
          flag_objek_vital: "N",
          flag_psn: "N",
          flag_izin_tanpa_kkpr: "N",
          status_proyek: "01",
          is_draft: "N",
          flag_berita_acara: "N",
        },
      });
      const idProyek = awal?.data?.id_proyek;
      expect(idProyek, "id_proyek tidak dikembalikan").toBeTruthy();
      console.log(`[api-rdtr] id_proyek=${idProyek}`);

      // 4. KBLI 56101 tersedia untuk lokasi ini
      const daftarKbli = await panggil(api, headers, "post", "/stg/v1/izin/main/getListKBLI", {
        data: {
          main: {
            jenis_nib: "01",
            id_akta: "399692",
            id_permohonan: idPermohonan,
            cari: "",
            jenis_kegiatan_usaha: "01",
            jenis_proyek: "01",
            id_nib_kbli: "",
            id_proyek: idProyek,
            flag_satu_lini: null,
            id_proyek_lokasi: idLokasi,
            kbli_2020: "56101",
            flag_mapping_kbli: "Y",
          },
        },
      });
      expect(
        (daftarKbli?.data || []).some((k) => String(k.kode).startsWith("56101")),
        "KBLI 56101 tidak muncul di daftar KBLI"
      ).toBeTruthy();

      // 5. ruang lingkup (Restoran)
      const daftarRl = await panggil(api, headers, "post", "/stg/v1/izin/main/getListRuangLingkup", {
        data: {
          main: {
            jenis_nib: "01",
            kbli: KBLI_TEST,
            flag_tahapan: "N",
            id_nib_kbli: null,
            jenis_proyek: "01",
            id_proyek_lokasi: idLokasi,
          },
        },
      });
      const rl = (daftarRl?.data || []).find((x) => /restoran/i.test(x.uraian || "")) || (daftarRl?.data || [])[0];
      expect(rl, "ruang lingkup kosong").toBeTruthy();
      const idRuangLingkup = rl.id_ruang_lingkup;

      // 6. bidang usaha
      const daftarBu = await panggil(api, headers, "post", "/stg/v1/izin/main/getBidangUsaha", {
        data: { main: { jenis_nib: "01", kbli: KBLI_TEST, id_ruang_lingkup: idRuangLingkup } },
      });
      const idBidangUsaha = daftarBu?.data?.[0]?.id_bidang_usaha ?? 0;

      // 7. simpan bidang usaha -> id_nib_kbli + rdtrPolygon (hasil hitung server)
      const bidang = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesBidangUsaha", {
        data: {
          id_nib_kbli: "",
          id_permohonan: idPermohonan,
          id_proyek: idProyek,
          id_proyek_lokasi: idLokasi,
          kbli: KBLI_TEST,
          id_bidang_usaha: String(idBidangUsaha),
          id_ruang_lingkup: String(idRuangLingkup),
          jenis_kegiatan_usaha: "01",
          flag_mikro_rendah: "N",
          npwp_perusahaan: "",
          no_izin: "",
          tgl_izin: "",
        },
      });
      const idNibKbli = bidang?.data?.id_nib_kbli;
      const rdtrPolygon = bidang?.data?.rdtrPolygon;
      expect(idNibKbli, "id_nib_kbli kosong").toBeTruthy();
      expect(rdtrPolygon, "rdtrPolygon tidak dikembalikan server (validasi RDTR gagal?)").toBeTruthy();

      // 8. simpan kegiatan usaha (status 02) — rdtrPolygon wajib dari langkah 7
      const kegiatan = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: {
          allowPendukung2017: false,
          id_proyek: idProyek,
          id_proyek_lokasi: idLokasi,
          jenis_proyek: "01",
          id_permohonan: idPermohonan,
          is_draft: "N",
          status: "02",
          nama_proyek: NAMA_USAHA_TEST,
          kbli: KBLI_TEST,
          sektor: SEKTOR_TEST,
          flag_rdtr: "Y",
          rdtrPolygon,
        },
      });
      expect(String(kegiatan?.data?.status)).toBe("04");

      // 9. upload rencana teknis (multipart, field: main_modul/strKey/strSubkey/file)
      const respUpload = await api.post("/stg/v1/file/upload", {
        headers,
        multipart: {
          main_modul: "PERIZINAN",
          strKey: idPermohonan,
          strSubkey: "rencanaTeknis",
          file: {
            name: "SampleDoc_RTB_RIK.pdf",
            mimeType: "application/pdf",
            buffer: fs.readFileSync(FILE_RENCANA_TEKNIS),
          },
        },
      });
      expect(respUpload.status(), "upload rencana teknis gagal").toBe(200);
      const upload = await respUpload.json();
      const idUpload = upload?.data_upload?.id_upload;
      expect(idUpload, "id_upload kosong").toBeTruthy();

      // 10. simpan data bangunan (status 03) -> izin terbit
      const bangunan = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: {
          id_proyek: idProyek,
          id_proyek_lokasi: idLokasi,
          id_permohonan: idPermohonan,
          is_draft: "N",
          status: "03",
          flag_akan_membangun: "Y",
          status_bangunan: "01",
          jumlah_bangunan: "1",
          jumlah_lantai_bangunan: "2",
          luas_lantai_bangunan: "100",
          id_upload_rencana_teknis: idUpload,
          id_upload_kordinat: null,
          luas_tanah: String(Math.round(luasM2 * 10_000)), // cm2
          satuan_luas_tanah: "01",
        },
      });
      expect(String(bangunan?.data?.status)).toBe("04");

      // 11. dokumen cetak harus benar-benar PDF (bukan 200 berisi JSON error)
      const cetak = await api.get(`/stg/v1/cetak-ci/nib/pkkpr/cetak/${idProyek}`, {
        headers: { ...headers, accept: "application/pdf" },
      });
      const pdf = await cetak.body();
      expect(cetak.status()).toBe(200);
      expect(cetak.headers()["content-type"]).toContain("application/pdf");
      expect(pdf.subarray(0, 4).toString(), `bukan PDF: ${pdf.subarray(0, 120).toString()}`).toBe("%PDF");
      expect(pdf.length).toBeGreaterThan(100_000);

      const ringkasan = {
        nama_proyek: NAMA_USAHA_TEST,
        id_proyek: idProyek,
        id_proyek_lokasi: idLokasi,
        id_permohonan: idPermohonan,
        id_nib_kbli: idNibKbli,
        id_ruang_lingkup: idRuangLingkup,
        id_upload: idUpload,
        ukuran_pdf: pdf.length,
        base_url: API_BASE_URL,
      };
      console.log("[api-rdtr] hasil:", JSON.stringify(ringkasan));
      await testInfo.attach("hasil-rdtr-api.json", {
        body: JSON.stringify(ringkasan, null, 2),
        contentType: "application/json",
      });
    } finally {
      await api.dispose();
    }
  });
});
