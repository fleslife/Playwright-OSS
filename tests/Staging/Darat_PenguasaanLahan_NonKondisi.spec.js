import { test, expect, request } from "@playwright/test";
import { login } from "../helpers/login.js";
import { inflateSync } from "node:zlib";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 24112026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_NonRDTR";
const NAMA_USAHA_TEST = `AutomationTest PenguasaanLahan (NonKondisi) ${tanggalDdmmyyyy()}`;
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";

const OSS_USER_KEY = process.env.OSS_USER_KEY;
const API_BASE_URL = process.env.API_BASE_URL ?? "https://api-stg.oss.go.id";
const NAMA_DOKUMEN_IZIN = "Persetujuan KKPR Penilaian";

/** `data_teknis` callback penerbitan — default dari `t_izin_pkkpr` lokasi Automation_Darat_NonRDTR. */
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

/** Kumpulkan objek izin (punya `nama_permohonan`) dari `dataIzin` yang bersarang. */
function kumpulkanIzin(node, hasil = []) {
  if (!node || typeof node !== "object") return hasil;
  if (Array.isArray(node)) {
    for (const isi of node) kumpulkanIzin(isi, hasil);
    return hasil;
  }
  if (node.nama_permohonan) hasil.push(node);
  for (const nilai of Object.values(node)) kumpulkanIzin(nilai, hasil);
  return hasil;
}

/** Waktu WIB `YYYY-MM-DD HH:mm:ss` untuk `tgl_status`. */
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

// Tanggal awal bulan (01) dan tanggal akhir bulan (28-31) pada date picker.
const XPATH_TANGGAL_AWAL = "(//div[substring(@data-v-date, string-length(@data-v-date) - string-length('-01') + 1) = '-01'])[1]";
const XPATH_TANGGAL_AKHIR =
  "(//div[substring(@data-v-date, string-length(@data-v-date) - string-length('-28') + 1) = '-28' or substring(@data-v-date, string-length(@data-v-date) - string-length('-29') + 1) = '-29' or substring(@data-v-date, string-length(@data-v-date) - string-length('-30') + 1) = '-30' or substring(@data-v-date, string-length(@data-v-date) - string-length('-31') + 1) = '-31'])[1]";

/** Isi pasangan tanggal (terbit/perjanjian lalu habis masa berlaku) pada date picker. */
async function isiRentangTanggal(page, indexAwal, indexAkhir) {
  await page.locator(`(//input[@name='date'])[${indexAwal}]`).click();
  await page.locator(XPATH_TANGGAL_AWAL).click();
  await page.locator(`(//input[@name='date'])[${indexAkhir}]`).click();
  await page.locator(XPATH_TANGGAL_AKHIR).click();
}

/** Unggah dokumen, buka pratinjau, lalu kembali ke form. */
async function unggahDanLihatDokumen(page) {
  await page.getByLabel("Pilih Dokumen").setInputFiles(FILE_DOKUMEN);
  await page.getByRole("button", { name: "Lihat Dokumen" }).click();
  await page.getByRole("button", { name: "Kembali" }).click({ timeout: 120000 });
}

/**
 * Pilih lokasi usaha pada autocomplete.
 *
 * Daftar opsi bisa tetap menampilkan hasil lama (Jawa Timur/Kalimantan, dsb.) walau
 * input sudah terisi, karena `pressSequentially` selesai sebelum respons server
 * kembali. Jadi pemilihan diulang: kosongkan -> ketik ulang -> tunggu opsi yang benar.
 */
async function pilihLokasiUsaha(page) {
  const lokasiUsaha = page.getByRole("combobox", { name: "Pilih lokasi usaha" });
  await expect(lokasiUsaha).toBeVisible({ timeout: 60000 });

  const opsiLokasi = page.getByText(`Darat - ${NAMA_LOKASI_TEST}, Jawa Barat`, { exact: false }).first();
  for (let percobaan = 0; percobaan < 3; percobaan += 1) {
    await lokasiUsaha.click();
    await lokasiUsaha.fill("");
    // Ketik lambat agar autocomplete sempat memuat hasil dari server
    await lokasiUsaha.pressSequentially(NAMA_LOKASI_TEST, { delay: 100 });
    const muncul = await opsiLokasi
      .waitFor({ state: "visible", timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    if (muncul) {
      await opsiLokasi.click();
      return;
    }
  }
  throw new Error(`opsi lokasi "Darat - ${NAMA_LOKASI_TEST}, Jawa Barat" tidak muncul setelah 3 percobaan`);
}

/**
 * Menunggu widget upload selesai. Tombol Proses bisa diklik sebelum file selesai
 * diunggah; server lalu menolak validasi tanpa pesan error di UI sehingga modal
 * Pernyataan tidak pernah muncul dan halaman tampak "hang" di step yang sama.
 */
async function tungguUploadSelesai(scope) {
  await expect(scope.locator(".v-progress-linear--active")).toHaveCount(0, { timeout: 120000 });
  await expect(scope.locator(".v-input--error")).toHaveCount(0, { timeout: 60000 });
}

/**
 * Ambil teks dari semua stream PDF (setelah dekompresi FlateDecode) dan gabungkan
 * konten teks yang digambar operator Tj/TJ. Dipakai karena pratinjau memakai
 * <iframe> plugin PDF Chromium yang tidak punya DOM teks.
 */
function ekstrakTeksPdf(buffer) {
  const sumber = buffer.toString("latin1");
  const potongan = [];
  const polaStream = /stream\r?\n?/g;
  let match;

  while ((match = polaStream.exec(sumber))) {
    const mulai = match.index + match[0].length;
    const akhir = sumber.indexOf("endstream", mulai);
    if (akhir < 0) break;

    const mentah = buffer.subarray(mulai, akhir);
    let isi;
    try {
      isi = inflateSync(mentah).toString("latin1");
    } catch {
      isi = mentah.toString("latin1");
    }
    polaStream.lastIndex = akhir;

    for (const teks of isi.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")/g)) {
      potongan.push(teks[1]);
    }
    for (const larik of isi.matchAll(/\[([^\]]*)\]\s*TJ/g)) {
      for (const bagian of larik[1].matchAll(/\(((?:[^()\\]|\\.)*)\)/g)) {
        potongan.push(bagian[1]);
      }
    }
  }

  return potongan.join(" ").replace(/\\([()\\])/g, "$1");
}

/**
 * Ambil byte PDF yang sedang dipratinjau di <iframe title="pdf preview">.
 * Pratinjau memakai `blob:` URL, jadi byte dibaca dari dalam halaman.
 */
async function ambilPdfPratinjau(page) {
  const iframe = page.locator('iframe[title="pdf preview"]');
  await expect(iframe).toBeVisible({ timeout: 120000 });

  const base64 = await page.evaluate(async () => {
    const frame = document.querySelector('iframe[title="pdf preview"]');
    if (!frame) return null;
    const res = await fetch(frame.src);
    const bytes = new Uint8Array(await res.arrayBuffer());
    let binary = "";
    const ukuran = 0x8000;
    for (let i = 0; i < bytes.length; i += ukuran) {
      binary += String.fromCharCode(...bytes.subarray(i, i + ukuran));
    }
    return btoa(binary);
  });

  expect(base64, "PDF pratinjau tidak dapat dibaca").toBeTruthy();
  return Buffer.from(base64, "base64");
}

/**
 * Buka detail perizinan lalu reload agar tabel dokumen terisi.
 *
 * `goto` langsung ke `detail-kegiatan` selalu dilempar ke dashboard karena sesi
 * beranda belum terbentuk, jadi bila belum di halaman itu navigasi lewat menu.
 * Reload wajib: tanpa reload tabel dokumen masih kosong.
 */
async function bukaDetailPerizinan(page, namaUsaha) {
  if (!/detail-kegiatan/i.test(page.url())) {
    const menuPerizinan = page.getByText(" Perizinan Berusaha ", { exact: true });
    await expect(menuPerizinan).toBeVisible({ timeout: 60000 });
    await menuPerizinan.click();
    await page.getByText("Kelola Usaha").click();
    await page.getByText("Kegiatan Usaha", { exact: true }).first().click();

    const barisUsaha = page.getByRole("row").filter({ hasText: namaUsaha }).first();
    await expect(barisUsaha).toBeVisible({ timeout: 120000 });
    await barisUsaha.getByRole("button", { name: /Detail Perizinan/i }).click();
    await page.waitForURL(/detail-kegiatan/i, { timeout: 120000 });
  }

  await page.reload();
  await expect(page.getByText("Detail Perizinan", { exact: true }).first()).toBeVisible({ timeout: 120000 });
}

test("Positive Case: PenguasaanLahan (Non-Kondisi", async ({ page }) => {
  // Timeout total test dinaikkan karena blok verifikasi UI (buka menu + reload +
  // pratinjau PDF) menambah waktu di atas alur form yang sudah panjang.
  test.setTimeout(420_000);

  await login(page, { environment: "staging", zoomOut: true });

  // ===== Navigasi ke halaman Tambah Kegiatan Usaha =====
  const menuPerizinan = page.getByText(" Perizinan Berusaha ", { exact: true });
  await expect(menuPerizinan).toBeVisible({ timeout: 60000 });
  await menuPerizinan.click();
  await page.getByText("Kelola Usaha").click();

  const menuKegiatanUsaha = page.getByText("Kegiatan Usaha", { exact: true }).first();
  await expect(menuKegiatanUsaha).toBeVisible({ timeout: 60000 });
  await menuKegiatanUsaha.click();
  await page.getByRole("button", { name: "Tambah Kegiatan Usaha" }).click();

  // ===== Form Data Lokasi Usaha =====
  await pilihLokasiUsaha(page);

  // Jawab "Tidak" untuk Obvitnas, PSN, dan perizinan lama.
  const radioTidakList = page.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakList.first()).toBeVisible({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(0).click();
  await expect(radioTidakList.nth(0)).toBeChecked({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(1).click();
  await expect(radioTidakList.nth(1)).toBeChecked({ timeout: 60000 });

  const radioPerizinanLama = page.locator('//input[@type="radio" and @value="01"]');
  await radioPerizinanLama.scrollIntoViewIfNeeded();
  await radioPerizinanLama.click();
  await expect(radioPerizinanLama).toBeChecked({ timeout: 60000 });

  const tombolSelanjutnya = page.getByRole("button", { name: "Selanjutnya" });
  // Validasi form ke server bisa lambat (async); beri toleransi lebih besar.
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== Form Kegiatan Usaha Utama =====
  const jenisKegiatanInput = page.locator('div:has(> .v-input):has-text("Jenis Kegiatan Usaha") input');
  await expect(jenisKegiatanInput).toBeVisible({ timeout: 60000 });
  await jenisKegiatanInput.click();
  await page.getByText("Kegiatan Usaha Utama", { exact: true }).last().click();

  const kbliInput = page.locator('div:has(> .v-input):has-text("Bidang Usaha") input');
  await expect(kbliInput).toBeVisible({ timeout: 60000 });
  await kbliInput.click();
  await kbliInput.pressSequentially("56101", { delay: 200 });
  const opsiKbliPertama = page.getByText("56101", { exact: false }).first();
  await expect(opsiKbliPertama).toBeVisible({ timeout: 60000 });
  await opsiKbliPertama.click();
  await page.getByRole("button", { name: "Mengerti" }).last().click();

  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await ruangLingkup.click();
  await page.getByText("Restoran", { exact: true }).first().click();
  await page.getByRole("button", { name: "Tambah Bidang Usaha" }).click();

  // Verifikasi positif: popup muncul dengan peringatan "RDTR Tidak Tersedia"
  // (dikarenakan lokasi usaha test tidak memiliki dokumen RDTR)
  await expect(page.getByText("RDTR Tidak Tersedia", { exact: false })).toBeVisible({ timeout: 60000 });

  await page.getByRole("button", { name: "Mengerti" }).last().click();

  const namaUsaha = page.getByRole("textbox", { name: "Contoh : Restoran" });
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await namaUsaha.click();
  await namaUsaha.fill(NAMA_USAHA_TEST);

  const grupLahan = page.locator("div", { hasText: "Apakah Anda sudah menguasai lahan" }).last();
  const radioYaLahan = grupLahan.getByRole("radio", { name: "Ya" });
  await expect(radioYaLahan).toBeVisible({ timeout: 60000 });
  await radioYaLahan.click();

  // ===== Penguasaan Lahan: Milik Sendiri =====
  await page.getByRole("radio", { name: "Milik Sendiri" }).check();
  await expect(page.getByText("Nama Penerbit Dokumen")).toBeVisible({ timeout: 60000 });
  await page.getByRole("textbox", { name: "Nama Penerbit Dokumen" }).fill(NAMA_USAHA_TEST);
  await expect(page.getByText("Nomor Dokumen", { exact: false }).first()).toBeVisible({ timeout: 60000 });
  await page.getByRole("textbox", { name: "Nomor Dokumen" }).fill(NAMA_USAHA_TEST);
  await expect(page.getByText("Tanggal Terbit Dokumen")).toBeVisible({ timeout: 60000 });
  await isiRentangTanggal(page, 1, 2);
  await unggahDanLihatDokumen(page);
  await page.locator("(//input[@placeholder='Luas Lahan'])[1]").fill("1.234,56");
  await page.getByRole("radio", { name: "Telah dikuasai Pelaku Usaha Lain dan dialihkan ke Pelaku Usaha Baru dengan jenis kegiatan usaha yang sama." }).check();
  await expect(page.getByText("Kondisi Tertentu Pasal 27 ayat 2.c.")).toBeVisible({ timeout: 60000 });
  await page.getByRole("combobox", { name: "Pilih jenis dokumen" }).click();
  await page.getByText("Akta jual beli, dokumen", { exact: false }).first().click();
  await page.getByRole("textbox", { name: "Contoh:" }).fill(NAMA_USAHA_TEST);
  await page.locator("(//input[@placeholder='Luas Lahan'])[2]").fill("1.234,56");
  await page.getByRole("textbox", { name: "Masukkan nama sesuai data" }).fill(NAMA_USAHA_TEST);
  await isiRentangTanggal(page, 3, 4);
  await unggahDanLihatDokumen(page);

  // ===== Penguasaan Lahan: Sewa =====
  await page.getByRole("radio", { name: "Sewa" }).check();
  await expect(page.getByText("Nama Pemilik lahan")).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("Nomor Perjanjian")).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("Tanggal Perjanjian")).toBeVisible({ timeout: 60000 });
  await page.getByRole("radio", { name: "Telah dikuasai Pelaku Usaha Lain dan disewakan/pinjam pakai dengan jenis kegiatan usaha yang sama." }).check();
  await expect(page.getByText("Kondisi Tertentu Pasal 27 ayat 2.d.")).toBeVisible({ timeout: 60000 });
  await page.locator("(//input[@role='combobox' and @inline='true'])[2]").click();
  await page.getByRole("option", { name: "Dokumen perjanjian sewa", exact: false }).first().click();

  // ===== Penguasaan Lahan: Non Kondisi =====
  await page.getByRole("radio", { name: "Tidak termasuk kondisi di atas" }).check();
  await expect(page.getByText("Permohonan Anda termasuk Penilaian KKPR", { exact: false })).toBeVisible({ timeout: 60000 });

  // ===== Verifikasi Positif =====
  await expect(page.getByText("Kegiatan Usaha Utama", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("56101 - Aktivitas Penyediaan Makanan di Bangunan Tetap").first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("Restoran").first()).toBeVisible({ timeout: 60000 });

  const tombolSelanjutnyaForm = page.getByRole("button", { name: "Selanjutnya" });
  await expect(tombolSelanjutnyaForm).toBeVisible({ timeout: 60000 });
  await expect(tombolSelanjutnyaForm).toBeEnabled({ timeout: 60000 });
  await page.getByRole("button", { name: "Selanjutnya" }).click();

  // ===== Form Rencana Teknis Bangunan =====
  const bagianRencanaTeknis = page.locator("div", { hasText: "Rencana Teknis Bangunan/Rencana Induk Kawasan" }).last();
  await expect(bagianRencanaTeknis).toBeVisible({ timeout: 60000 });
  await bagianRencanaTeknis.locator('input[type="file"]').setInputFiles(FILE_DOKUMEN);

  const grupBangunanBaru = page.locator("div", { hasText: "Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini ?" }).last();
  const radioYaBangunanBaru = grupBangunanBaru.getByRole("radio", { name: "Ya" });
  await radioYaBangunanBaru.check({ force: true });
  await expect(radioYaBangunanBaru).toBeChecked({ timeout: 60000 });

  const grupStatusBangunan = page.locator("div", { hasText: "Status Bangunan" }).last();
  const radioMilikSendiri = grupStatusBangunan.getByRole("radio", { name: /Milik\s*Sendiri/i });
  await radioMilikSendiri.check({ force: true });
  await expect(radioMilikSendiri).toBeChecked({ timeout: 60000 });

  await page.locator("//input[@placeholder='Rencana Jumlah Bangunan']").fill("1");
  await page.locator("//input[@placeholder='Rencana Jumlah Lantai Bangunan']").fill("2");
  await page.locator("//input[@placeholder='Rencana Luas Lantai Bangunan']").fill("100");

  // Proses tidak akan berjalan jika upload Rencana Teknis belum selesai.
  await tungguUploadSelesai(page);

  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Pernyataan 7 Points =====
  await page.getByRole("checkbox", { name: "Bidang tanah tidak dalam" }).check();
  await page.getByRole("checkbox", { name: "Bahwa apabila di kemudian" }).check();
  await page.getByRole("checkbox", { name: "Bahwa apabila dokumen" }).check();
  await page.getByRole("checkbox", { name: "Bahwa mengenai kebenaran" }).check();
  await page.getByRole("checkbox", { name: "Sebidang tanah sudah dikuasai" }).check();
  await page.getByRole("checkbox", { name: "Bidang tanah tersebut telah tercatat dalam daftar inventaris aset pemohon" }).check();
  await page.getByRole("checkbox", { name: "Bidang tanah tersebut telah dilakukan pembangunan dan/atau kegiatan." }).check();

  // id_proyek diambil dari respons prosesProyek (status 03), bukan dari URL: setelah
  // submit aplikasi me-redirect ke domain lain sehingga URL tidak lagi memuat R-…
  const tungguProsesProyek = page.waitForResponse(
    (r) => r.url().includes("/prosesProyek") && r.request().method() === "POST",
    { timeout: 180000 }
  );
  await page.getByTestId("modal-proses").getByRole("button", { name: "Proses" }).click();
  const respProses = await tungguProsesProyek;
  const idProyek = String((await respProses.json().catch(() => ({})))?.data?.id_proyek ?? "");
  expect(idProyek, "id_proyek tidak dikembalikan oleh prosesProyek").toBeTruthy();

  // ===== Verifikasi Positif: Permohonan berhasil dibuat =====
  await expect(page.getByText("Persetujuan KKPR Penilaian (")).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("Menunggu Verifikasi Persyarata…")).toBeVisible({ timeout: 60000 });

  // ===== Terbitkan PKKPR Darat lewat callback K/L (status_respon 50) =====
  // Endpoint K/L hanya butuh user_key; Bearer sesi dipakai untuk membaca id izin & lokasi.
  expect(OSS_USER_KEY, "OSS_USER_KEY belum diisi di .env").toBeTruthy();

  // Token dibaca lewat login API (bukan localStorage): setelah submit, app me-redirect ke
  // domain lain (ujicoba-stg), sehingga localStorage.user_token tidak tersedia di origin itu.
  const apiLogin = await request.newContext({ baseURL: API_BASE_URL, extraHTTPHeaders: { user_key: OSS_USER_KEY } });
  let tokenSesi;
  try {
    const respLogin = await apiLogin.post("/stg/v1/sso/new/users/login", {
      headers: { authorization: process.env.STAGING_CLIENT_BASIC, "content-type": "application/json" },
      data: {
        username: process.env.STAGING_LOGIN_USERNAME,
        password: process.env.STAGING_LOGIN_PASSWORD,
        pelapor: false,
        remember_me: false,
      },
    });
    expect(respLogin.status(), "login API untuk verifikasi gagal").toBe(200);
    tokenSesi = (await respLogin.json())?.data?.access_token;
  } finally {
    await apiLogin.dispose();
  }
  expect(tokenSesi, "access_token tidak diperoleh dari login API").toBeTruthy();

  const apiSesi = page.context().request;
  const hSesi = { authorization: `Bearer ${tokenSesi}`, user_key: OSS_USER_KEY };

  // id izin + id_proyek_lokasi + id_permohonan
  const respDetail = await apiSesi.get(`${API_BASE_URL}/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`, { headers: hSesi });
  expect(respDetail.status(), "gagal membaca detailPerizinan").toBe(200);
  const izin = kumpulkanIzin((await respDetail.json())?.data?.dataIzin).find(
    (x) => x.nama_permohonan === NAMA_DOKUMEN_IZIN
  );
  expect(izin?.id_permohonan_izin, `dokumen "${NAMA_DOKUMEN_IZIN}" tidak ditemukan`).toBeTruthy();

  // id_proyek_lokasi + id_permohonan + luas diambil dari data lokasi (paling andal)
  const respLokasi = await apiSesi.get(
    `${API_BASE_URL}/stg/v2/izin/lokasi/getListLokasi?page=1&limit=10&alamat=${encodeURIComponent(NAMA_LOKASI_TEST)}`,
    { headers: hSesi }
  );
  expect(respLokasi.status(), "gagal membaca getListLokasi").toBe(200);
  const lokasi = ((await respLokasi.json())?.data?.data || []).find(
    (x) => (x.alamat_usaha || "").trim() === NAMA_LOKASI_TEST
  );
  expect(lokasi, `lokasi "${NAMA_LOKASI_TEST}" tidak ditemukan`).toBeTruthy();
  const idProyekLokasi = String(lokasi.id_proyek_lokasi ?? "");
  const idPermohonan = String(lokasi.id_permohonan ?? "");
  const luasTanah = Number(lokasi.luas_tanah ?? 0);
  expect(idProyekLokasi, "id_proyek_lokasi tidak ditemukan").toBeTruthy();
  expect(idPermohonan, "id_permohonan tidak ditemukan").toBeTruthy();
  expect(luasTanah, `luas_tanah lokasi tidak valid: ${lokasi.luas_tanah}`).toBeGreaterThan(0);

  // NIB pemilik data
  const respPermohonan = await apiSesi.post(`${API_BASE_URL}/stg/v1/izin-read/main/getDetailPermohonan`, { headers: hSesi, data: {} });
  expect(respPermohonan.status(), "gagal membaca getDetailPermohonan").toBe(200);
  const nib = String(cariNilai(await respPermohonan.json(), "nib") ?? "").trim();
  expect(nib, "NIB tidak ditemukan").toBeTruthy();

  // Idempotensi: izin yang sudah 50 tidak dikirim ulang (aturan: sudah terbit).
  const statusAwal = String(izin?.status?.code ?? "");
  if (statusAwal === "50") {
    console.log(`[penguasaanlahan-nonkondisi] izin ${izin.id_permohonan_izin} sudah berstatus 50, POST dilewati`);
  } else {
    const tglStatus = waktuWib();
    const respTerbit = await apiSesi.post(`${API_BASE_URL}/stg/v1/kl/rba/receiveLicenseKKPR`, {
      // endpoint K/L: cukup user_key, tanpa Bearer/cookie sesi pelaku usaha
      headers: { user_key: OSS_USER_KEY, "content-type": "application/json" },
      data: {
        IZINFINALKKPR: {
          nib,
          oss_id: idPermohonan,
          id_proyek: idProyek,
          id_proyek_lokasi: idProyekLokasi,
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
            satuan_luas_tanah: lokasi.satuan_luas_tanah || DATA_TEKNIS_DEFAULT.satuan_luas_tanah,
            luas: luasTanah,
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
    console.log(`[penguasaanlahan-nonkondisi] terbit via API: nomor_izin=${jsonTerbit?.responreceiveLicenseKKPR?.nomor_izin} tgl_status=${tglStatus}`);
  }

  // ===== Verifikasi status izin menjadi 50 (Disetujui) =====
  // Baris log respon terbentuk ~2 detik setelah POST, jadi status dibaca dengan polling.
  let izinSetelah;
  await expect
    .poll(
      async () => {
        const respCek = await apiSesi.get(
          `${API_BASE_URL}/stg/v2/izin/permohonan/detailPerizinan?id_proyek=${idProyek}`,
          { headers: hSesi }
        );
        if (respCek.status() !== 200) return `http-${respCek.status()}`;
        izinSetelah = kumpulkanIzin((await respCek.json())?.data?.dataIzin).find(
          (x) => x.nama_permohonan === NAMA_DOKUMEN_IZIN
        );
        return String(izinSetelah?.status?.code ?? "");
      },
      { message: "status izin tidak berubah menjadi 50 (Disetujui)", timeout: 30000, intervals: [1000, 2000, 3000] }
    )
    .toBe("50");
  console.log(
    `[penguasaanlahan-nonkondisi] izin ${izin.id_permohonan_izin} terbit: status=${izinSetelah?.status?.code} (${izinSetelah?.status?.description})`
  );

  // ===== Verifikasi di UI: refresh, status Disetujui, Unduh, isi dokumen, Kembali =====
  await bukaDetailPerizinan(page, NAMA_USAHA_TEST);

  const barisDokumen = page.getByRole("row").filter({ hasText: NAMA_DOKUMEN_IZIN }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 120000 });
  await expect(barisDokumen).toContainText("Disetujui", { timeout: 60000 });

  const tombolUnduh = barisDokumen.getByRole("button", { name: "Unduh" });
  await expect(tombolUnduh).toBeVisible({ timeout: 60000 });
  await tombolUnduh.click();

  // Pratinjau memakai blob: URL; byte-nya dibaca dari dalam halaman.
  const pdf = await ambilPdfPratinjau(page);
  // Body 61 byte bertipe application/pdf adalah JSON error storage, bukan dokumen.
  expect(pdf.subarray(0, 4).toString("latin1"), `pratinjau bukan PDF (${pdf.length} byte): ${pdf.toString("utf8").slice(0, 200)}`).toBe("%PDF");
  const teksPratinjau = ekstrakTeksPdf(pdf);
  expect(teksPratinjau).toMatch(/Persetujuan Kesesuaian Kegiatan Pemanfaatan Ruang/i);
  await page.screenshot({ path: "test-results/screenshot-penguasaanlahan-nonkondisi-dokumen-terbit.png", fullPage: true });

  const tombolKembaliPratinjau = page.getByRole("button", { name: "Kembali" }).last();
  await expect(tombolKembaliPratinjau).toBeVisible({ timeout: 120000 });
  await tombolKembaliPratinjau.click({ timeout: 60000 });
  await expect(page.locator('iframe[title="pdf preview"]')).toHaveCount(0, { timeout: 60000 });
  await expect(barisDokumen).toBeVisible({ timeout: 60000 });
});
