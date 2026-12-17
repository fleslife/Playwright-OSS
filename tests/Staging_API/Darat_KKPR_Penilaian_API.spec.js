/**
 * Darat_KKPR_Penilaian — versi API-only (tanpa browser).
 *
 * Alur mengikuti spec UI `tests/Staging/Darat_KKPR_Penilaian.spec.js`; payload diambil dari
 * capture traffic run UI (`--trace on`) sehingga field yang dikirim sama dengan aplikasi:
 *   1.  POST /stg/v1/sso/new/users/login                        -> access_token
 *   1b. POST /stg/v1/izin-read/main/getDetailPermohonan         -> id_akta + nib (tanpa hardcode)
 *   2.  GET  /stg/v2/izin/lokasi/getListLokasi?alamat=...       -> id_proyek_lokasi (Non-RDTR)
 *   3.  POST /stg/v2/izin/proyek/prosesProyek      (status 01)  -> id_proyek
 *   4.  POST /stg/v1/izin/main/getListKBLI                      -> KBLI 56101 (sektor 040)
 *   5.  POST /stg/v1/izin/main/getListRuangLingkup              -> ruang lingkup "Restoran"
 *   6.  POST /stg/v1/izin/main/getBidangUsaha                   -> id_bidang_usaha
 *   7.  POST /stg/v2/izin/proyek/prosesBidangUsaha              -> id_nib_kbli
 *   8.  POST /stg/v2/izin/proyek/prosesProyek      (status 02)  -> kegiatan usaha (Non-RDTR)
 *   9.  POST /stg/v1/file/upload (multipart)                    -> id_upload rencana teknis
 *  10.  POST /stg/v1/izin/nonpesorangan/submitPernyataanMandiri -> pernyataan mandiri 7 poin
 *  11.  POST /stg/v2/izin/proyek/prosesProyek      (status 03)  -> izin terbentuk (status 00)
 *  12.  GET  /stg/v2/izin/permohonan/detailPerizinan            -> assert "Menunggu Verifikasi Persyaratan"
 *  13.  POST /stg/v1/kl/rba/receiveLicenseKKPR                  -> TERBIT: status 50 "Disetujui"
 *  14.  GET  /stg/v2/izin/permohonan/detailPerizinan (polling)  -> assert status 50
 *
 * Ciri scenario Penilaian (beda dari RDTR & KEK):
 * - `flag_rdtr:"N"`, `flag_kawasan:"N"`, `flag_izin_lokasi:"N"` (lokasi di luar RDTR/kawasan).
 * - **Pernyataan mandiri 7 poin wajib** dikirim sebelum status 03 (padanan modal
 *   "Dengan ini menyatakan dengan sebenar-benarnya..." di UI).
 * - `prosesProyek` status 02 menjawab `status:"02"` (hanya RDTR yang menjawab `"04"`).
 * - Spec ini berakhir di **izin terbit (status 50)**. Cetak PDF TIDAK diassert: pada
 *   status 50 endpoint cetak masih `500 "proses tangan digital"` (dokumen belum TTE),
 *   sehingga verifikasi isi dokumen tetap tugas spec UI.
 *
 * ENV yang dipakai (isi di .env, jangan commit):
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
const NAMA_LOKASI_TEST = "Automation_Darat_NonRDTR";
const NAMA_USAHA_TEST = `AutomationTestAPI KKPR Penilaian ${tanggalDdmmyyyy()}_${jamHhmm()}`;
const KBLI_TEST = "56101v2025";
const KBLI_2020_TEST = "56101";
const RUANG_LINGKUP_TEST = "Restoran";
const NAMA_DOKUMEN_IZIN = "Persetujuan KKPR Penilaian";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";
// 7 poin pernyataan mandiri (modal "Dengan ini menyatakan dengan sebenar-benarnya...").
const DATA_PERNYATAAN = ["01", "02", "03", "04", "05", "06", "07"];

/**
 * `data_teknis` untuk callback penerbitan (receiveLicenseKKPR).
 * Nilai default diambil dari baris `oss_rba_perizinan.t_izin_pkkpr` milik lokasi
 * `Automation_Darat_NonRDTR` (kolom NULL memakai default template). Spec API tidak
 * membaca DB, jadi nilai ini ditulis sebagai konstanta — ganti bila lokasi uji berubah.
 */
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

/** Waktu sekarang format `YYYY-MM-DD HH:mm:ss` zona Asia/Jakarta (untuk `tgl_status`). */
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

/** Upload dokumen multipart (padanan tombol "Pilih Dokumen" di UI). */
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

/** Kumpulkan objek izin (punya `nama_permohonan`) dari struktur dataIzin yang bersarang. */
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

test.describe("Darat_KKPR_Penilaian - API only", () => {
  test("Positive Case: KKPR Penilaian via API sampai izin terbit (status 50)", async ({}, testInfo) => {
    test.setTimeout(120_000);

    const { api, headers } = await loginApi();
    try {
      // 1b. profil permohonan: id_akta + nib dipakai lintas langkah (jangan hardcode)
      const detailPermohonan = await panggil(api, headers, "post", "/stg/v1/izin-read/main/getDetailPermohonan", {
        data: {},
      });
      const idAkta = String(cariNilai(detailPermohonan, "id_akta") ?? "");
      const nib = String(cariNilai(detailPermohonan, "nib") ?? "").trim();
      expect(idAkta, "id_akta tidak ditemukan di getDetailPermohonan").toBeTruthy();
      expect(nib, "nib tidak ditemukan di getDetailPermohonan").toBeTruthy();

      // 2. lokasi uji (Non-RDTR)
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
      expect(idLokasi, "id_proyek_lokasi kosong").toBeTruthy();
      expect(idPermohonan, "id_permohonan kosong").toBeTruthy();
      expect(luasM2, `luas_tanah lokasi tidak valid: ${lokasi.luas_tanah}`).toBeGreaterThan(0);
      console.log(`[api-penilaian] lokasi=${idLokasi} permohonan=${idPermohonan} luas=${luasM2} m2`);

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
      console.log(`[api-penilaian] id_proyek=${idProyek}`);

      // 4. KBLI 56101
      const daftarKbli = await panggil(api, headers, "post", "/stg/v1/izin/main/getListKBLI", {
        data: {
          main: {
            jenis_nib: "01",
            id_akta: idAkta,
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
      const sektor = kbli?.sektor ?? "040";
      console.log(`[api-penilaian] KBLI ${KBLI_2020_TEST} judul=${kbli?.judul} sektor=${sektor}`);

      // 5. ruang lingkup "Restoran"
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
      const rl = (daftarRl?.data || []).find(
        (x) => String(x.uraian || "").toLowerCase() === RUANG_LINGKUP_TEST.toLowerCase()
      );
      expect(rl, `ruang lingkup "${RUANG_LINGKUP_TEST}" tidak ditemukan; opsi: ${(daftarRl?.data || []).map((x) => x.uraian).join(", ")}`).toBeTruthy();
      const idRuangLingkup = rl.id_ruang_lingkup;
      console.log(`[api-penilaian] id_ruang_lingkup=${idRuangLingkup} (${rl.uraian})`);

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
      console.log(`[api-penilaian] id_nib_kbli=${idNibKbli}`);

      // 8. kegiatan usaha (status 02) — Non-RDTR: tanpa rdtrPolygon, kawasan N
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
          flag_izin_lokasi: "N",
          id_proyek_utama: "",
          flag_rekomendasi_gubernur: "N",
          id_upload_hutan: null,
          id_upload_pbph: null,
          id_nib_kbli: idNibKbli,
          dataFixPD: { step: 0 },
          id_upload_izin_ksa_kpa: null,
          posisi_lokasi: "01",
          id_upload_izin_laut: null,
          flag_izin_tanpa_kkpr: "N",
          catatan_kelengkapan_persyaratan: "",
          flag_objek_vital: "N",
          flag_psn: "N",
          id_upload_kontrak_kerjasama: null,
          flag_kawasan: "N",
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
      // Non-RDTR: status 02 mengembalikan "02" (hanya RDTR yang "04").
      expect(String(kegiatan?.data?.status), `status kegiatan usaha tak terduga: ${kegiatan?.data?.status}`).toBe("02");

      // 9. upload rencana teknis
      const idUploadRencanaTeknis = await uploadDokumen(
        api,
        headers,
        idPermohonan,
        "rencanaTeknis",
        "SampleDocument.pdf"
      );
      console.log(`[api-penilaian] id_upload_rencana_teknis=${idUploadRencanaTeknis}`);

      // 10. pernyataan mandiri 7 poin (padanan modal Pernyataan di UI)
      const pernyataan = await panggil(
        api,
        headers,
        "post",
        "/stg/v1/izin/nonpesorangan/submitPernyataanMandiri",
        {
          data: {
            dataPernyataan: {
              id_proyek: idProyek,
              id_permohonan: idPermohonan,
              id_proyek_lokasi: idLokasi,
              jenis_kegiatan: "01",
              data_pernyataan: DATA_PERNYATAAN,
            },
          },
        }
      );
      expect(String(pernyataan?.status)).toBe("200");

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
          satuan_luas_tanah: lokasi.satuan_luas_tanah || DATA_TEKNIS_DEFAULT.satuan_luas_tanah,
        },
      });
      expect(String(bangunan?.data?.status)).toBe("04");

      // 12. status dokumen = "Menunggu Verifikasi Persyaratan" (AC spec UI)
      const detail = await panggil(
        api,
        headers,
        "get",
        `/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`
      );
      const izin = kumpulkanIzin(detail?.data?.dataIzin).find((x) => x.nama_permohonan === NAMA_DOKUMEN_IZIN);
      expect(izin, `dokumen "${NAMA_DOKUMEN_IZIN}" tidak muncul di detail perizinan`).toBeTruthy();
      expect(izin.id_permohonan_izin, "id_permohonan_izin kosong").toBeTruthy();
      expect(izin.status?.code, `status izin: ${JSON.stringify(izin.status)}`).toBe("00");
      expect(String(izin.status?.description || "").toLowerCase()).toContain("menunggu verifikasi persyarat");

      // 13. terbitkan PKKPR Darat: callback K/L receiveLicenseKKPR -> status_respon 50
      //     (endpoint ini hanya butuh user_key, tanpa Bearer token / cookie sesi;
      //      nib + id_akta sudah diambil di langkah 1b)
      const tglStatus = waktuWib();
      const bodyTerbit = {
        IZINFINALKKPR: {
          nib,
          oss_id: idPermohonan,
          id_proyek: idProyek,
          id_proyek_lokasi: idLokasi,
          id_izin: izin.id_permohonan_izin,
          kd_izin: "056000000002",
          kd_status: "50",
          detail_kd_status: "0",
          tgl_status: tglStatus,
          nip_status: "",
          nama_status: "",
          keterangan: "DISETUJUI by AI",
          data_teknis: {
            ...DATA_TEKNIS_DEFAULT,
            luas: Number(lokasi.luas_tanah) || 0,
            satuan_luas_tanah: lokasi.satuan_luas_tanah || DATA_TEKNIS_DEFAULT.satuan_luas_tanah,
          },
        },
      };

      const respTerbit = await api.post("/stg/v1/kl/rba/receiveLicenseKKPR", {
        // endpoint K/L: cukup user_key, jangan kirim Bearer sesi pelaku usaha
        headers: { user_key: OSS_USER_KEY, "content-type": "application/json" },
        data: bodyTerbit,
      });
      const hasTerbit = await respTerbit.text();
      let jsonTerbit;
      try {
        jsonTerbit = JSON.parse(hasTerbit);
      } catch {
        jsonTerbit = { raw: hasTerbit };
      }
      expect(respTerbit.status(), `receiveLicenseKKPR -> ${respTerbit.status()}: ${hasTerbit.slice(0, 300)}`).toBeLessThan(300);
      expect(
        String(jsonTerbit?.responreceiveLicenseKKPR?.kode),
        `respons tidak sukses: ${hasTerbit.slice(0, 300)}`
      ).toBe("200");
      const nomorIzin = jsonTerbit?.responreceiveLicenseKKPR?.nomor_izin ?? null;
      console.log(`[api-penilaian] receiveLicenseKKPR sukses, nomor_izin=${nomorIzin} (tgl_status=${tglStatus})`);

      // verifikasi terbit: status izin harus berubah ke 50 (polling — backend menulis ~2 dtk
      // setelah POST, satu GET langsung berisiko masih membaca "00")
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
              (x) => x.nama_permohonan === NAMA_DOKUMEN_IZIN
            );
            return String(izinTerbit?.status?.code ?? "");
          },
          { timeout: 30_000, intervals: [1_000, 2_000, 3_000] }
        )
        .toBe("50");
      expect(izinTerbit, `dokumen "${NAMA_DOKUMEN_IZIN}" hilang setelah penerbitan`).toBeTruthy();

      const ringkasan = {
        nama_proyek: NAMA_USAHA_TEST,
        id_proyek: idProyek,
        id_proyek_lokasi: idLokasi,
        id_permohonan: idPermohonan,
        kbli: KBLI_TEST,
        sektor,
        id_nib_kbli: idNibKbli,
        id_ruang_lingkup: idRuangLingkup,
        ruang_lingkup: rl.uraian,
        id_upload_rencana_teknis: idUploadRencanaTeknis,
        pernyataan: pernyataan?.keterangan,
        id_permohonan_izin: izin.id_permohonan_izin,
        status_izin: izin.status,
        nomor_izin_dari_respons: nomorIzin,
        status_izin_setelah_terbit: izinTerbit.status,
        tgl_status_dikirim: tglStatus,
        base_url: API_BASE_URL,
      };
      console.log("[api-penilaian] hasil:", JSON.stringify(ringkasan));
      await testInfo.attach("hasil-kkpr-penilaian-api.json", {
        body: JSON.stringify(ringkasan, null, 2),
        contentType: "application/json",
      });
    } finally {
      await api.dispose();
    }
  });
});
