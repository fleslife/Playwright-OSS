/**
 * KKPR Darat - scenario KEK (lokasi di dalam Kawasan Ekonomi Khusus), versi API-only.
 *
 * Alur mengikuti `Darat_KEK.spec.js`; payload diambil dari capture traffic run UI
 * (`--trace on`) sehingga field yang dikirim sama dengan yang dikirim aplikasi:
 *   1. POST /stg/v1/sso/new/users/login                      -> access_token
 *   2. GET  /stg/v2/izin/lokasi/getListLokasi?alamat=...     -> id_proyek_lokasi (KEK)
 *   3. POST /stg/v2/izin/proyek/prosesProyek     (status 01) -> id_proyek
 *   4. POST /stg/v1/izin/main/getListKBLI                    -> validasi KBLI 10723 (Industri Sirop)
 *   5. POST /stg/v1/izin/main/getListRuangLingkup            -> id_ruang_lingkup "Seluruh"
 *   6. POST /stg/v1/izin/main/getBidangUsaha                 -> id_bidang_usaha
 *   7. POST /stg/v2/izin/proyek/prosesBidangUsaha            -> id_nib_kbli
 *   8. POST /stg/v1/file/upload (multipart)                  -> id_upload_kawasan (surat keterangan Administrator KEK)
 *   9. POST /stg/v2/izin/proyek/prosesProyek     (status 02) -> kegiatan usaha + data kawasan
 *  10. POST /stg/v1/file/upload (multipart)                  -> id_upload_rencana_teknis
 *  11. POST /stg/v2/izin/proyek/prosesProyek     (status 03) -> izin terbentuk
 *  12. GET  /stg/v2/izin/permohonan/detailPerizinan          -> status dokumen
 *
 * Perbedaan penting vs scenario RDTR:
 * - KEK mengunggah DUA dokumen (kawasan di step 2, rencana teknis di step 3).
 * - Tidak ada `rdtrPolygon`; sebagai gantinya `flag_kawasan` + `jenis_kawasan` dari lokasi.
 * - `prosesProyek` status 02 mengembalikan status "02" (bukan "04") — normal.
 * - Izin berhenti di `status.code = "00"` / "Menunggu verifikasi kondisi tertentu"
 *   (sesuai assert spec UI: baris "Persetujuan KKPR Kondisi Tertentu"). Karena belum
 *   terbit, endpoint cetak TIDAK diassert menghasilkan PDF.
 *
 * ENV yang dibutuhkan (isi di .env, jangan commit):
 *   STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD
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
const NAMA_LOKASI_TEST = "Automation_Darat_KEK";
const NAMA_USAHA_TEST = `AutomationTestAPI KEK ${tanggalDdmmyyyy()}_${jamHhmm()}`;
const KBLI_TEST = "10723v2025";
const KBLI_2020_TEST = "10723";
const RUANG_LINGKUP_TEST = "Seluruh";
const NAMA_DOKUMEN_IZIN = "Persetujuan KKPR Kondisi Tertentu";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";

/** Login API dan kembalikan context + header berisi Bearer token. */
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

/** Pemanggil endpoint + assert 2xx, mengembalikan body JSON. */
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

/** Upload dokumen multipart. `strSubkey` mengikuti pemakaian aplikasi. */
async function uploadDokumen(api, headers, idPermohonan, strSubkey, namaFile) {
  const resp = await api.post("/stg/v1/file/upload", {
    headers,
    multipart: {
      main_modul: "PERIZINAN",
      strKey: idPermohonan,
      strSubkey,
      file: {
        name: namaFile,
        mimeType: "application/pdf",
        buffer: fs.readFileSync(FILE_DOKUMEN),
      },
    },
  });
  expect(resp.status(), `upload ${strSubkey} gagal`).toBe(200);
  const body = await resp.json();
  const idUpload = body?.data_upload?.id_upload;
  expect(idUpload, `id_upload kosong untuk ${strSubkey}`).toBeTruthy();
  return idUpload;
}

/** Kumpulkan semua objek izin (punya `nama_permohonan`) dari struktur dataIzin yang bersarang. */
function kumpulkanIzin(node, hasil = []) {
  if (!node || typeof node !== "object") return hasil;
  if (Array.isArray(node)) {
    for (const x of node) kumpulkanIzin(x, hasil);
    return hasil;
  }
  if (node.nama_permohonan) hasil.push(node);
  for (const v of Object.values(node)) kumpulkanIzin(v, hasil);
  return hasil;
}

test.describe("KKPR Darat KEK - API only", () => {
  test("Positive Case: buat proyek KEK via API sampai dokumen menunggu verifikasi", async ({}, testInfo) => {
    test.setTimeout(300_000);

    const { api, headers } = await loginApi();
    try {
      // 2. lokasi uji — endpoint mendukung filter alamat
      const daftarLokasi = await panggil(
        api,
        headers,
        "get",
        `/stg/v2/izin/lokasi/getListLokasi?page=1&limit=10&alamat=${encodeURIComponent(NAMA_LOKASI_TEST)}`
      );
      const lokasi = (daftarLokasi?.data?.data || []).find((x) => (x.alamat_usaha || "").trim() === NAMA_LOKASI_TEST);
      expect(lokasi, `lokasi "${NAMA_LOKASI_TEST}" tidak ditemukan`).toBeTruthy();

      const idLokasi = lokasi.id_proyek_lokasi;
      const idPermohonan = lokasi.id_permohonan;
      const luasM2 = Number(lokasi.luas_tanah) || 0;
      const flagKawasan = lokasi?.flag_kawasan ?? "Y";
      const jenisKawasan = lokasi?._m_kawasan?.jenis_kawasan ?? null;
      const namaKawasan = lokasi?._m_kawasan?.nama_kawasan ?? null;
      expect(idLokasi, "id_proyek_lokasi kosong").toBeTruthy();
      expect(idPermohonan, "id_permohonan kosong").toBeTruthy();
      console.log(
        `[api-kek] lokasi=${idLokasi} permohonan=${idPermohonan} luas=${luasM2} m2 kawasan=${namaKawasan} (${jenisKawasan})`
      );

      // 3. proyek status 01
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
      console.log(`[api-kek] id_proyek=${idProyek}`);

      // 4. KBLI 10723 tersedia (sektor mengikuti master)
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
            kbli_2020: KBLI_2020_TEST,
            flag_mapping_kbli: "Y",
          },
        },
      });
      const kbli = (daftarKbli?.data || []).find((k) => String(k.kode) === KBLI_2020_TEST);
      expect(kbli, `KBLI ${KBLI_2020_TEST} tidak ada di daftar KBLI`).toBeTruthy();
      const sektor = kbli?.sektor ?? null;
      console.log(`[api-kek] KBLI ${KBLI_2020_TEST} judul=${kbli?.judul} sektor=${sektor}`);

      // 5. ruang lingkup "Seluruh"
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
      const rl =
        (daftarRl?.data || []).find(
          (x) => String(x.uraian || "").toLowerCase() === RUANG_LINGKUP_TEST.toLowerCase()
        ) || (daftarRl?.data || [])[0];
      expect(rl, "ruang lingkup kosong").toBeTruthy();
      const idRuangLingkup = rl.id_ruang_lingkup;

      // 6. bidang usaha
      const daftarBu = await panggil(api, headers, "post", "/stg/v1/izin/main/getBidangUsaha", {
        data: { main: { jenis_nib: "01", kbli: KBLI_TEST, id_ruang_lingkup: idRuangLingkup } },
      });
      const idBidangUsaha = daftarBu?.data?.[0]?.id_bidang_usaha ?? 0;

      // 7. simpan bidang usaha -> id_nib_kbli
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
      expect(idNibKbli, "id_nib_kbli kosong").toBeTruthy();
      console.log(`[api-kek] id_nib_kbli=${idNibKbli}`);

      // 8. upload surat keterangan Administrator KEK (step 2 di spec UI)
      const idUploadKawasan = await uploadDokumen(api, headers, idPermohonan, "kawasan", "SampleDocument.pdf");
      console.log(`[api-kek] id_upload_kawasan=${idUploadKawasan}`);

      // 9. kegiatan usaha + data kawasan (status 02)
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
          sektor,
          flag_rdtr: "N",
          id_proyek_utama: "",
          flag_rekomendasi_gubernur: "N",
          id_upload_hutan: null,
          id_upload_pbph: null,
          id_nib_kbli: idNibKbli,
          id_upload_kawasan: idUploadKawasan,
          dataFixPD: { step: 0 },
          id_upload_izin_ksa_kpa: null,
          posisi_lokasi: "01",
          id_upload_izin_laut: null,
          flag_izin_tanpa_kkpr: "N",
          catatan_kelengkapan_persyaratan: "",
          flag_objek_vital: "N",
          flag_psn: "N",
          id_upload_kontrak_kerjasama: null,
          flag_kawasan: flagKawasan,
          jenis_kawasan: jenisKawasan,
          id_psn: null,
          id_upload_objek_vital: null,
          id_upload_rekomendasi_psn: null,
          id_permohonan_izin: "",
          status_proyek: "01",
          flag_kolektif: "N",
          flag_bpi_danantara: "00",
          flag_daratan: "N",
          flag_perairan: "N",
          keterangan_pre_proyek: null,
        },
      });
      // KEK: status 02 mengembalikan "02" (RDTR mengembalikan "04") — keduanya sah.
      expect(["02", "04"], `status kegiatan usaha tak terduga: ${kegiatan?.data?.status}`).toContain(
        String(kegiatan?.data?.status)
      );

      // 10. upload rencana teknis (step 3 di spec UI)
      const idUploadRencanaTeknis = await uploadDokumen(
        api,
        headers,
        idPermohonan,
        "rencanaTeknis",
        "SampleDocument.pdf"
      );
      console.log(`[api-kek] id_upload_rencana_teknis=${idUploadRencanaTeknis}`);

      // 11. data bangunan (status 03) -> izin terbentuk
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
          id_upload_rencana_teknis: idUploadRencanaTeknis,
          id_upload_kordinat: null,
          luas_tanah: String(Math.round(luasM2 * 10_000)), // cm2
          satuan_luas_tanah: "01",
        },
      });
      expect(String(bangunan?.data?.status)).toBe("04");

      // 12. status dokumen = "Menunggu verifikasi kondisi tertentu" (AC spec UI)
      const detail = await panggil(
        api,
        headers,
        "get",
        `/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`
      );
      const semuaIzin = kumpulkanIzin(detail?.data?.dataIzin);
      const izin = semuaIzin.find((x) => x.nama_permohonan === NAMA_DOKUMEN_IZIN);
      expect(izin, `dokumen "${NAMA_DOKUMEN_IZIN}" tidak muncul di detail perizinan`).toBeTruthy();
      expect(izin.id_permohonan_izin, "id_permohonan_izin kosong").toBeTruthy();
      expect(izin.status?.code, `status izin: ${JSON.stringify(izin.status)}`).toBe("00");
      expect(String(izin.status?.description || "").toLowerCase()).toContain("menunggu verifikasi kondisi");

      const ringkasan = {
        nama_proyek: NAMA_USAHA_TEST,
        id_proyek: idProyek,
        id_proyek_lokasi: idLokasi,
        id_permohonan: idPermohonan,
        nama_kawasan: namaKawasan,
        jenis_kawasan: jenisKawasan,
        kbli: KBLI_TEST,
        id_nib_kbli: idNibKbli,
        id_ruang_lingkup: idRuangLingkup,
        id_upload_kawasan: idUploadKawasan,
        id_upload_rencana_teknis: idUploadRencanaTeknis,
        id_permohonan_izin: izin.id_permohonan_izin,
        status_izin: izin.status,
        base_url: API_BASE_URL,
      };
      console.log("[api-kek] hasil:", JSON.stringify(ringkasan));
      await testInfo.attach("hasil-kek-api.json", {
        body: JSON.stringify(ringkasan, null, 2),
        contentType: "application/json",
      });
    } finally {
      await api.dispose();
    }
  });
});
