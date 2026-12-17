/**
 * Darat_KPBPB_Sebagian — versi API-only (tanpa browser).
 *
 * Direplikasi dari capture traffic UI `tests/Staging/Darat_KPBPB_Sebagian.spec.js` (`--trace on`).
 * Urutan panggilan mengikuti trace: proses 02 -> submitPernyataanMandiri -> id_upload_rencana_teknis -> proses 03
 *
 * Dokumen diharapkan: Persetujuan KKPR Penilaian (code 00)
 * Step akhir: callback K/L `receiveLicenseKKPR` -> status_respon 50 (Disetujui),
 *             diverifikasi via polling `detailPerizinan` (spec API tidak menyentuh DB).
 *
 * ENV: STAGING_LOGIN_USERNAME, STAGING_LOGIN_PASSWORD, STAGING_CLIENT_BASIC, OSS_USER_KEY,
 *      API_BASE_URL (opsional).
 */
import { test, expect, request } from "@playwright/test";
import fs from "node:fs";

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

const NAMA_LOKASI_TEST = "Automation_Darat_KPBPB_Sebagian";
const NAMA_PROYEK = `AutomationTestAPI KPBPB Sebagian ${tanggalDdmmyyyy()}_${jamHhmm()}`;
const KBLI_TEST = "56101v2025";
const KBLI_2020_TEST = "56101";
const RUANG_LINGKUP_TEST = "33778";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";
const DOKUMEN_DIHARAPKAN = [
  {
    "nama": "Persetujuan KKPR Penilaian",
    "kode": "00"
  }
];
const LANGKAH_LANJUTAN = [
  {
    "jenis": "proses",
    "status": "02",
    "payload": {
      "allowPendukung2017": false,
      "id_proyek": "__ID_PROYEK__",
      "id_proyek_lokasi": "__ID_LOKASI__",
      "jenis_proyek": "01",
      "id_permohonan": "__ID_PERMOHONAN__",
      "is_draft": "N",
      "status": "02",
      "nama_proyek": "__NAMA_PROYEK__",
      "kbli": "56101v2025",
      "sektor": "040",
      "flag_rdtr": "N",
      "flag_izin_lokasi": "N",
      "id_proyek_utama": "",
      "flag_rekomendasi_gubernur": "N",
      "id_upload_hutan": null,
      "id_upload_pbph": null,
      "id_nib_kbli": "__ID_NIB_KBLI__",
      "dataFixPD": {
        "step": 0
      },
      "id_upload_izin_ksa_kpa": null,
      "posisi_lokasi": "01",
      "id_upload_izin_laut": null,
      "flag_izin_tanpa_kkpr": "N",
      "catatan_kelengkapan_persyaratan": "",
      "flag_objek_vital": "N",
      "flag_psn": "N",
      "id_upload_kontrak_kerjasama": null,
      "flag_kawasan": "Y",
      "jenis_kawasan": "03",
      "is_kpbp": true,
      "id_psn": null,
      "id_upload_objek_vital": null,
      "id_upload_rekomendasi_psn": null,
      "id_permohonan_izin": "",
      "status_proyek": "01",
      "flag_kolektif": "N",
      "flag_bpi_danantara": "00",
      "message": "Sukses menyimpan data Proyek",
      "flag_daratan": "N",
      "flag_perairan": "N",
      "keterangan_pre_proyek": null
    }
  },
  {
    "jenis": "lain",
    "path": "/stg/v1/izin/nonpesorangan/submitPernyataanMandiri",
    "payload": {
      "dataPernyataan": {
        "id_proyek": "__ID_PROYEK__",
        "id_permohonan": "__ID_PERMOHONAN__",
        "id_proyek_lokasi": "__ID_LOKASI__",
        "jenis_kegiatan": "01",
        "data_pernyataan": [
          "01",
          "02",
          "03",
          "04",
          "05",
          "06",
          "07"
        ]
      }
    }
  },
  {
    "jenis": "upload",
    "field": "id_upload_rencana_teknis",
    "subkey": "rencanaTeknis"
  },
  {
    "jenis": "proses",
    "status": "03",
    "payload": {
      "id_proyek": "__ID_PROYEK__",
      "id_proyek_lokasi": "__ID_LOKASI__",
      "id_permohonan": "__ID_PERMOHONAN__",
      "is_draft": "N",
      "status": "03",
      "flag_akan_membangun": "Y",
      "status_bangunan": "01",
      "jumlah_bangunan": "1",
      "jumlah_lantai_bangunan": "2",
      "luas_lantai_bangunan": "100",
      "id_upload_rencana_teknis": "__UPLOAD:id_upload_rencana_teknis__",
      "id_upload_kordinat": null,
      "luas_tanah": "__LUAS_CM2__",
      "satuan_luas_tanah": "01"
    }
  }
];

async function loginApi() {
  expect(OSS_USER_KEY, "OSS_USER_KEY belum diisi di .env").toBeTruthy();
  expect(CLIENT_BASIC, "STAGING_CLIENT_BASIC belum diisi di .env").toBeTruthy();
  expect(process.env.STAGING_LOGIN_USERNAME, "STAGING_LOGIN_USERNAME belum diisi di .env").toBeTruthy();
  expect(process.env.STAGING_LOGIN_PASSWORD, "STAGING_LOGIN_PASSWORD belum diisi di .env").toBeTruthy();
  const api = await request.newContext({ baseURL: API_BASE_URL, extraHTTPHeaders: { user_key: OSS_USER_KEY }, timeout: 120_000 });
  const resp = await api.post("/stg/v1/sso/new/users/login", {
    headers: { authorization: CLIENT_BASIC, "content-type": "application/json" },
    data: { username: process.env.STAGING_LOGIN_USERNAME, password: process.env.STAGING_LOGIN_PASSWORD, pelapor: false, remember_me: false },
  });
  const body = await resp.json();
  expect(resp.status(), `login gagal: ${JSON.stringify(body).slice(0, 200)}`).toBe(200);
  const token = body?.data?.access_token;
  expect(token, "access_token tidak ada di respons login").toBeTruthy();
  return { api, headers: { authorization: `Bearer ${token}`, user_key: OSS_USER_KEY } };
}

async function panggil(api, headers, method, path, opts = {}) {
  const resp = await api[method](path, { headers, ...opts });
  const teks = await resp.text();
  let body;
  try { body = JSON.parse(teks); } catch { body = teks; }
  expect(resp.status(), `${method.toUpperCase()} ${path.split("?")[0]} -> ${resp.status()}: ${teks.slice(0, 300)}`).toBeLessThan(300);
  return body;
}

async function uploadDokumen(api, headers, idPermohonan, strSubkey) {
  const resp = await api.post("/stg/v1/file/upload", {
    headers,
    multipart: {
      main_modul: "PERIZINAN", strKey: idPermohonan, strSubkey,
      file: { name: "SampleDocument.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(FILE_DOKUMEN) },
    },
  });
  expect(resp.status(), `upload ${strSubkey} gagal`).toBe(200);
  const body = await resp.json();
  const id = body?.data_upload?.id_upload;
  expect(id, `id_upload kosong (${strSubkey})`).toBeTruthy();
  return id;
}

/** Cari nilai pertama untuk `kunci` di struktur objek bersarang. */
function cariNilai(node, kunci) {
  if (!node || typeof node !== "object") return undefined;
  if (!Array.isArray(node) && node[kunci] !== undefined) return node[kunci];
  for (const nilai of Object.values(node)) {
    const hasil = cariNilai(nilai, kunci);
    if (hasil !== undefined) return hasil;
  }
  return undefined;
}

/** Waktu WIB `YYYY-MM-DD HH:mm:ss` untuk `tgl_status` callback penerbitan. */
function waktuWib() {
  const bagian = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const ambil = (jenis) => bagian.find((p) => p.type === jenis)?.value ?? "00";
  return `${ambil("year")}-${ambil("month")}-${ambil("day")} ${ambil("hour")}:${ambil("minute")}:${ambil("second")}`;
}

/** `data_teknis` callback penerbitan — default dari `t_izin_pkkpr` (tidak ada yang wajib diubah). */
const DATA_TEKNIS_DEFAULT = {
  koordinat: "peta/P-201912310521370403276L-202311101452358963320-1.geojson",
  satuan_luas_tanah: "01",
  jenis_peruntukan: "industri",
  koefisien_dasar_bangunan: 0,
  koefisien_dasar_bangunan_list: [],
  koefisien_lantai_bangunan: 0,
  koefisien_lantai_bangunan_list: [],
  indikasi_program_pemanfaatan_ruang: "testing kkpr update",
  persyaratan_pelaksanaan_kegiatan: "Diizinkan-Terbatas-Bersyarat",
  garis_sempadan_bangunan: 12,
  jarak_bebas_bangunan: 2,
  koefesien_dasar_hijau_minimum: 2.9,
  koefesien_tapak_basement_maksimum: 5,
  jaringan_utilitas_kota: "1",
  persetujuan: "50",
  url_keterangan_peta: "test",
  url_peta: "",
  no_pertek: "",
  no_perda: "",
  mempertimbangkan_list: null,
  ketentuan_baru_list: null,
};

function kumpulkanIzin(node, hasil = []) {
  if (!node || typeof node !== "object") return hasil;
  if (Array.isArray(node)) { for (const x of node) kumpulkanIzin(x, hasil); return hasil; }
  if (node.nama_permohonan) hasil.push(node);
  for (const v of Object.values(node)) kumpulkanIzin(v, hasil);
  return hasil;
}

test.describe("Darat_KPBPB_Sebagian - API only", () => {
  test("Positive Case: Darat_KPBPB_Sebagian via API", async ({}, testInfo) => {
    test.setTimeout(300_000);
    const { api, headers } = await loginApi();
    try {
      const daftarLokasi = await panggil(api, headers, "get",
        `/stg/v2/izin/lokasi/getListLokasi?page=1&limit=10&alamat=${encodeURIComponent(NAMA_LOKASI_TEST)}`);
      const lokasi = (daftarLokasi?.data?.data || []).find((x) => (x.alamat_usaha || "").trim() === NAMA_LOKASI_TEST);
      expect(lokasi, `lokasi "${NAMA_LOKASI_TEST}" tidak ditemukan`).toBeTruthy();
      const idLokasi = lokasi.id_proyek_lokasi;
      const idPermohonan = lokasi.id_permohonan;
      const luasM2 = Number(lokasi.luas_tanah) || 0;
      console.log(`[api] lokasi=${idLokasi} permohonan=${idPermohonan} luas=${luasM2} m2`);

      const awal = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", {
        data: { id_proyek: "", id_proyek_lokasi: idLokasi, id_permohonan: idPermohonan, id_nib_kbli: "", status: "01",
          flag_objek_vital: "N", flag_psn: "N", flag_izin_tanpa_kkpr: "N", status_proyek: "01", is_draft: "N", flag_berita_acara: "N" },
      });
      const idProyek = awal?.data?.id_proyek;
      expect(idProyek, "id_proyek tidak dikembalikan").toBeTruthy();
      console.log(`[api] id_proyek=${idProyek}`);

      const daftarKbli = await panggil(api, headers, "post", "/stg/v1/izin/main/getListKBLI", {
        data: { main: { jenis_nib: "01", id_akta: "399692", id_permohonan: idPermohonan, cari: "", jenis_kegiatan_usaha: "01",
          jenis_proyek: "01", id_nib_kbli: "", id_proyek: idProyek, flag_satu_lini: null, id_proyek_lokasi: idLokasi,
          kbli_2020: KBLI_2020_TEST, flag_mapping_kbli: "Y" } },
      });
      expect((daftarKbli?.data || []).some((k) => String(k.kode) === KBLI_2020_TEST), `KBLI ${KBLI_2020_TEST} tidak ada`).toBeTruthy();

      const daftarRl = await panggil(api, headers, "post", "/stg/v1/izin/main/getListRuangLingkup", {
        data: { main: { jenis_nib: "01", kbli: KBLI_TEST, flag_tahapan: "N", id_nib_kbli: null, jenis_proyek: "01", id_proyek_lokasi: idLokasi } },
      });
      const rl = (daftarRl?.data || []).find((x) => String(x.id_ruang_lingkup) === RUANG_LINGKUP_TEST)
        || (daftarRl?.data || []).find((x) => String(x.uraian || "").toLowerCase() === String(RUANG_LINGKUP_TEST).toLowerCase())
        || (daftarRl?.data || [])[0];
      expect(rl, "ruang lingkup kosong").toBeTruthy();
      const idRuangLingkup = rl.id_ruang_lingkup;

      const daftarBu = await panggil(api, headers, "post", "/stg/v1/izin/main/getBidangUsaha", {
        data: { main: { jenis_nib: "01", kbli: KBLI_TEST, id_ruang_lingkup: idRuangLingkup } },
      });
      const idBidangUsaha = daftarBu?.data?.[0]?.id_bidang_usaha ?? 0;

      const bidang = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesBidangUsaha", {
        data: { id_nib_kbli: "", id_permohonan: idPermohonan, id_proyek: idProyek, id_proyek_lokasi: idLokasi, kbli: KBLI_TEST,
          id_bidang_usaha: String(idBidangUsaha), id_ruang_lingkup: String(idRuangLingkup), jenis_kegiatan_usaha: "01",
          flag_mikro_rendah: "N", npwp_perusahaan: "", no_izin: "", tgl_izin: "" },
      });
      const idNibKbli = bidang?.data?.id_nib_kbli;
      expect(idNibKbli, "id_nib_kbli kosong").toBeTruthy();
      console.log(`[api] id_nib_kbli=${idNibKbli}`);

      // ==== langkah lanjutan direplikasi dari trace (urutan asli) ====
      const uploadIds = {};
      const gantiId = (obj) => {
        const s = JSON.stringify(obj)
          .replaceAll("__ID_PROYEK__", idProyek)
          .replaceAll("__ID_LOKASI__", idLokasi)
          .replaceAll("__ID_PERMOHONAN__", idPermohonan)
          .replaceAll("__ID_NIB_KBLI__", idNibKbli)
          .replaceAll("__NAMA_PROYEK__", NAMA_PROYEK)
          .replaceAll("__LUAS_CM2__", String(Math.round(luasM2 * 10_000)));
        return JSON.parse(s);
      };

      for (const langkah of LANGKAH_LANJUTAN) {
        if (langkah.jenis === "upload") {
          uploadIds[langkah.field] = await uploadDokumen(api, headers, idPermohonan, langkah.subkey);
          console.log(`[api] upload ${langkah.field} -> ${uploadIds[langkah.field]}`);
        } else if (langkah.jenis === "proses") {
          const data = gantiId(langkah.payload);
          for (const [field, token] of Object.entries(langkah.uploadRef || {})) {
            if (uploadIds[field]) data[token === true ? field : token] = uploadIds[field];
          }
          for (const [field, nilai] of Object.entries(data)) {
            if (typeof nilai === "string" && nilai.startsWith("__UPLOAD:")) {
              const kunci = nilai.slice("__UPLOAD:".length);
              data[field] = uploadIds[kunci];
            }
          }
          const res = await panggil(api, headers, "post", "/stg/v2/izin/proyek/prosesProyek", { data });
          const st = String(res?.data?.status ?? "");
          expect(["02", "03", "04"], `status tak terduga: ${st}`).toContain(st);
          console.log(`[api] prosesProyek status ${langkah.status} -> ${st}`);
        } else {
          const data = gantiId(langkah.payload ?? {});
          for (const [field, nilai] of Object.entries(data)) {
            if (typeof nilai === "string" && nilai.startsWith("__UPLOAD:")) data[field] = uploadIds[nilai.slice("__UPLOAD:".length)];
          }
          delete data.__drop;
          const res = await panggil(api, headers, "post", langkah.path, { data });
          console.log(`[api] ${langkah.path} -> ok`, JSON.stringify(res).slice(0, 120));
        }
      }

      const detail = await panggil(api, headers, "get", `/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`);
      const semua = kumpulkanIzin(detail?.data?.dataIzin);
      for (const harap of DOKUMEN_DIHARAPKAN) {
        const izin = semua.find((x) => String(x.nama_permohonan || "").toLowerCase().includes(String(harap.nama).toLowerCase()));
        expect(izin, `dokumen "${harap.nama}" tidak muncul di detail perizinan`).toBeTruthy();
        if (harap.kode) expect(String(izin.status?.code), `status izin ${harap.nama}: ${JSON.stringify(izin.status)}`).toBe(harap.kode);
      }

      // ==== STEP TERBIT KKPR: callback K/L receiveLicenseKKPR -> status_respon 50 ====
      // Endpoint K/L hanya butuh user_key (tanpa Bearer/cookie sesi).
      const detailPermohonan = await panggil(api, headers, "post", "/stg/v1/izin-read/main/getDetailPermohonan", {
        data: {},
      });
      const nib = String(cariNilai(detailPermohonan, "nib") ?? "").trim();
      expect(nib, "NIB tidak ditemukan di getDetailPermohonan").toBeTruthy();

      const izinTerbitCalon = semua.find((x) =>
        String(x.nama_permohonan || "").toLowerCase().includes("persetujuan kkpr")
      );
      expect(izinTerbitCalon?.id_permohonan_izin, "id_permohonan_izin tidak ditemukan").toBeTruthy();

      const tglStatus = waktuWib();
      const respTerbit = await api.post("/stg/v1/kl/rba/receiveLicenseKKPR", {
        headers: { user_key: OSS_USER_KEY, "content-type": "application/json" },
        data: {
          IZINFINALKKPR: {
            nib,
            oss_id: idPermohonan,
            id_proyek: idProyek,
            id_proyek_lokasi: idLokasi,
            id_izin: izinTerbitCalon.id_permohonan_izin,
            kd_izin: "056000000002",
            kd_status: "50",
            detail_kd_status: "0",
            tgl_status: tglStatus,
            nip_status: "",
            nama_status: "",
            keterangan: "DISETUJUI by AI",
            data_teknis: {
              ...DATA_TEKNIS_DEFAULT,
              luas: luasM2,
            },
          },
        },
      });
      const teksTerbit = await respTerbit.text();
      expect(respTerbit.status(), `receiveLicenseKKPR -> ${respTerbit.status()}: ${teksTerbit.slice(0, 300)}`).toBeLessThan(300);
      const jsonTerbit = (() => {
        try {
          return JSON.parse(teksTerbit);
        } catch {
          return {};
        }
      })();
      expect(String(jsonTerbit?.responreceiveLicenseKKPR?.kode), `respons tidak sukses: ${teksTerbit.slice(0, 300)}`).toBe("200");
      const nomorIzin = jsonTerbit?.responreceiveLicenseKKPR?.nomor_izin ?? null;
      console.log(`[api] receiveLicenseKKPR sukses, nomor_izin=${nomorIzin} (tgl_status=${tglStatus})`);

      // verifikasi terbit: status izin harus 50 (polling; backend menulis ~2 dtk setelah POST)
      let izinTerbit;
      await expect
        .poll(
          async () => {
            const detailTerbit = await panggil(
              api,
              headers,
              "get",
              `/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`
            );
            izinTerbit = kumpulkanIzin(detailTerbit?.data?.dataIzin).find(
              (x) => x.id_permohonan_izin === izinTerbitCalon.id_permohonan_izin
            );
            return String(izinTerbit?.status?.code ?? "");
          },
          { timeout: 30_000, intervals: [1_000, 2_000, 3_000] }
        )
        .toBe("50");
      console.log(`[api] izin ${izinTerbitCalon.id_permohonan_izin} TERBIT: ${JSON.stringify(izinTerbit?.status)}`);

      const ringkasan = {
        nama_proyek: NAMA_PROYEK, id_proyek: idProyek, id_proyek_lokasi: idLokasi, id_permohonan: idPermohonan,
        kbli: KBLI_TEST, id_nib_kbli: idNibKbli, ruang_lingkup: rl.uraian, upload: uploadIds,
        izin: semua.map((x) => ({ nama: x.nama_permohonan, status: x.status })),
        id_permohonan_izin: izinTerbitCalon.id_permohonan_izin,
        nomor_izin_dari_respons: nomorIzin,
        status_izin_setelah_terbit: izinTerbit?.status,
        tgl_status_dikirim: tglStatus,
        base_url: API_BASE_URL,
      };
      console.log("[api] hasil:", JSON.stringify(ringkasan));
      await testInfo.attach("hasil-darat-kpbpb-sebagian.json", { body: JSON.stringify(ringkasan, null, 2), contentType: "application/json" });
    } finally {
      await api.dispose();
    }
  });
});
