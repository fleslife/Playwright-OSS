/**
 * Template spec Playwright API-only (tanpa browser).
 *
 * Salin ke tests/<folder>/<Scenario>_API.spec.js lalu ganti:
 *   - payload tiap langkah sesuai scenario (lihat references/api-response-validation.md §5)
 *   - assertion akhir (status/field yang membuktikan alur berhasil)
 *
 * Kenapa tanpa browser: test tidak meminta fixture `page`, jadi Playwright tidak meluncurkan
 * browser walau dijalankan dengan `--project=chromium`.
 *
 * ENV yang dibutuhkan di .env (gitignored):
 *   STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD, STAGING_CLIENT_BASIC, OSS_USER_KEY
 *   API_BASE_URL (opsional, default staging)
 */
import { test, expect, request } from "@playwright/test";
import fs from "node:fs";

const API_BASE_URL = process.env.API_BASE_URL ?? "https://api-stg.oss.go.id";
const OSS_USER_KEY = process.env.OSS_USER_KEY;
const CLIENT_BASIC = process.env.STAGING_CLIENT_BASIC;

/** Awalan unik per run: dua run sehari dengan nama sama menyulitkan validasi di UI. */
function akhiranUnik() {
  const n = new Date();
  const p = (x) => String(x).padStart(2, "0");
  return `${p(n.getDate())}${p(n.getMonth() + 1)}${n.getFullYear()} ${p(n.getHours())}${p(n.getMinutes())}`;
}

async function loginApi() {
  expect(OSS_USER_KEY, "OSS_USER_KEY belum diisi di .env").toBeTruthy();
  expect(CLIENT_BASIC, "STAGING_CLIENT_BASIC belum diisi di .env").toBeTruthy();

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
  expect(body?.data?.access_token, "access_token tidak ada").toBeTruthy();

  return { api, headers: { authorization: `Bearer ${body.data.access_token}`, user_key: OSS_USER_KEY } };
}

/** Request + assert 2xx; pesan gagal memuat potongan body. */
async function panggil(api, headers, method, path, opts = {}) {
  const resp = await api[method](path, { headers, ...opts });
  const teks = await resp.text();
  let body;
  try {
    body = JSON.parse(teks);
  } catch {
    body = teks;
  }
  expect(resp.status(), `${method.toUpperCase()} ${path} -> ${resp.status()}: ${teks.slice(0, 300)}`).toBeLessThan(300);
  return body;
}

/** Endpoint list berpaginasi & data terbaru di halaman terakhir — jangan hanya baca halaman 1. */
async function cariLokasi(api, headers, namaLokasi) {
  const halaman1 = await panggil(api, headers, "get", "/stg/v2/izin/lokasi/getListLokasi?page=1&limit=200");
  const totalPage = halaman1?.data?.meta?.totalPage ?? 1;
  const cariDi = (arr) => (arr || []).find((x) => (x.alamat_usaha || "").includes(namaLokasi));

  let ketemu = cariDi(halaman1?.data?.data);
  for (let page = totalPage; page >= 1 && !ketemu; page--) {
    const h = await panggil(api, headers, "get", `/stg/v2/izin/lokasi/getListLokasi?page=${page}&limit=200`);
    ketemu = cariDi(h?.data?.data);
  }
  expect(ketemu, `lokasi "${namaLokasi}" tidak ditemukan dalam ${totalPage} halaman`).toBeTruthy();
  return ketemu;
}

test.describe("<Scenario> - API only", () => {
  test("Positive Case: alur penuh via API", async ({}, testInfo) => {
    test.setTimeout(300_000);
    const { api, headers } = await loginApi();
    try {
      const lokasi = await cariLokasi(api, headers, "Automation_Darat_RDTR");
      const idLokasi = lokasi.id_proyek_lokasi;
      const idPermohonan = lokasi.id_permohonan;

      // 1) buat proyek (status 01) -> id_proyek
      const awal = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: { id_proyek: "", id_proyek_lokasi: idLokasi, id_permohonan: idPermohonan, status: "01", status_proyek: "01", is_draft: "N" },
      });
      const idProyek = awal?.data?.id_proyek;
      expect(idProyek).toBeTruthy();

      // 2) ... langkah tengah sesuai scenario (KBLI -> ruang lingkup -> bidang usaha -> status 02) ...

      // 3) upload multipart: field wajib main_modul / strKey / strSubkey + file
      const up = await api.post("/stg/v1/file/upload", {
        headers,
        multipart: {
          main_modul: "PERIZINAN",
          strKey: idPermohonan,
          strSubkey: "rencanaTeknis",
          file: { name: "SampleDoc_RTB_RIK.pdf", mimeType: "application/pdf", buffer: fs.readFileSync("./tests/UploadFile/SampleDoc_RTB_RIK.pdf") },
        },
      });
      expect(up.status()).toBe(200);
      const idUpload = (await up.json())?.data_upload?.id_upload;
      expect(idUpload).toBeTruthy();

      // 4) status 03 (luas_tanah dalam cm2) -> izin terbit
      const akhir = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: { id_proyek: idProyek, id_proyek_lokasi: idLokasi, id_permohonan: idPermohonan, is_draft: "N", status: "03", id_upload_rencana_teknis: idUpload, luas_tanah: String(Math.round((Number(lokasi.luas_tanah) || 0) * 10_000)), satuan_luas_tanah: "01" },
      });
      expect(String(akhir?.data?.status)).toBe("04");

      // 5) dokumen cetak: 200 saja tidak cukup — cek magic %PDF dan ukuran
      const cetak = await api.get(`/stg/v1/cetak-ci/nib/pkkpr/cetak/${idProyek}`, { headers: { ...headers, accept: "application/pdf" } });
      const pdf = await cetak.body();
      expect(cetak.status()).toBe(200);
      expect(pdf.subarray(0, 4).toString(), `bukan PDF: ${pdf.subarray(0, 120).toString()}`).toBe("%PDF");
      expect(pdf.length).toBeGreaterThan(100_000);

      const ringkasan = { id_proyek: idProyek, id_proyek_lokasi: idLokasi, id_upload: idUpload, ukuran_pdf: pdf.length };
      await testInfo.attach("hasil-api.json", { body: JSON.stringify(ringkasan, null, 2), contentType: "application/json" });
    } finally {
      await api.dispose();
    }
  });
});
