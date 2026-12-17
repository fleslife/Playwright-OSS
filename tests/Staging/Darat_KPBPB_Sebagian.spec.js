import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 02122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_KPBPB_Sebagian";
// Lokasi KPBPB ada di Kota Batam, Kepulauan Riau (sama seperti KEK/KI).
const PROVINSI_LOKASI_TEST = "Kepulauan Riau";
const NAMA_USAHA_TEST = `AutomationTest KPBPB (Sebagian) ${tanggalDdmmyyyy()}`;
const KBLI_TEST = "56101";
const RUANG_LINGKUP_TEST = "Restoran";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";

/** Jika di-click saat upload belum selesai, server menolak validasi tanpa pesan error di UI. */
async function tungguUploadSelesai(scope) {
  await expect(scope.locator(".v-progress-linear--active")).toHaveCount(0, { timeout: 120000 });
  await expect(scope.locator(".v-input--error")).toHaveCount(0, { timeout: 60000 });
}

/** Unggah lewat tombol "Pilih Dokumen", buka pratinjau, lalu kembali ke form. */
async function unggahDanLihatDokumen(page, tombolPilihDokumen) {
  const fileChooser = page.waitForEvent("filechooser", { timeout: 30000 });
  await tombolPilihDokumen.click();
  const chooser = await fileChooser;
  await chooser.setFiles(FILE_DOKUMEN);
  await expect(page.getByText("SampleDocument.pdf", { exact: false }).first()).toBeVisible({ timeout: 60000 });

  await page.getByRole("button", { name: "Lihat Dokumen" }).last().click();
  const tombolKembali = page.getByRole("button", { name: "Kembali" }).last();
  await tombolKembali.click({ timeout: 120000 });
  // Panel pratinjau bukan v-overlay, jadi ditunggu lewat tombol Kembali yang hilang.
  await expect(tombolKembali).toHaveCount(0, { timeout: 60000 });
}

/** Popup informasi (penyesuaian KBLI / RDTR) tidak selalu muncul, tergantung data master. */
async function tutupPopupJikaMuncul(page, teksPopup, timeout = 20000) {
  const popup = page.getByText(teksPopup, { exact: false }).first();
  const muncul = await popup
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
  if (muncul) {
    await page.getByRole("button", { name: "Mengerti" }).last().click();
    await expect(popup).toHaveCount(0, { timeout: 60000 });
  }
}

test("Positive Case: KPBPB Batam (Sebagian)", async ({ page }) => {
  test.setTimeout(300_000);

  await login(page, { environment: "staging", zoomOut: true });

  const menuPerizinan = page.getByText(" Perizinan Berusaha ", { exact: true });
  await expect(menuPerizinan).toBeVisible({ timeout: 60000 });
  await menuPerizinan.click();
  await page.getByText("Kelola Usaha").click();

  const menuKegiatanUsaha = page.getByText("Kegiatan Usaha", { exact: true }).first();
  await expect(menuKegiatanUsaha).toBeVisible({ timeout: 60000 });
  await menuKegiatanUsaha.click();
  await page.getByRole("button", { name: "Tambah Kegiatan Usaha" }).click();

  // ===== Form Data Lokasi Usaha =====
  const lokasiUsaha = page.getByRole("combobox", { name: "Pilih lokasi usaha" });
  await expect(lokasiUsaha).toBeVisible({ timeout: 60000 });
  await lokasiUsaha.click();
  // Autocomplete memanggil server; mengetik terlalu cepat membuat hasil kosong.
  await lokasiUsaha.pressSequentially(NAMA_LOKASI_TEST, { delay: 100 });
  const opsiLokasiPertama = page.getByText(`Darat - ${NAMA_LOKASI_TEST}, ${PROVINSI_LOKASI_TEST}`, { exact: false }).first();
  await expect(opsiLokasiPertama).toBeVisible({ timeout: 60000 });
  await opsiLokasiPertama.click();

  // Obvitnas, PSN, dan perizinan lama dijawab "Tidak".
  const radioTidakList = page.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakList.first()).toBeVisible({ timeout: 60000 });

  // Input native tertutup Vuetify -> check({ force: true }) pada radio-nya,
  // bukan klik teks "Tidak" (teks itu juga muncul di bagian lain form).
  await radioTidakList.nth(0).check({ force: true });
  await expect(radioTidakList.nth(0)).toBeChecked({ timeout: 60000 });

  await radioTidakList.nth(1).check({ force: true });
  await expect(radioTidakList.nth(1)).toBeChecked({ timeout: 60000 });

  const radioPerizinanLama = page.locator('//input[@type="radio" and @value="01"]');
  await radioPerizinanLama.scrollIntoViewIfNeeded();
  await radioPerizinanLama.click({ force: true });
  await expect(radioPerizinanLama).toBeChecked({ timeout: 60000 });

  const tombolSelanjutnya = page.getByRole("button", { name: "Selanjutnya" });
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== Form Kegiatan Usaha Utama =====
  const jenisKegiatanInput = page.locator('div:has(> .v-input):has-text("Jenis Kegiatan Usaha") input');
  await expect(jenisKegiatanInput).toBeVisible({ timeout: 60000 });
  await jenisKegiatanInput.click();
  await page.getByText("Kegiatan Usaha Utama", { exact: true }).last().click();

  const kbliInput = page.locator('div:has(> .v-input):has-text("Bidang Usaha") input').first();
  await expect(kbliInput).toBeVisible({ timeout: 60000 });
  await kbliInput.click();
  await kbliInput.pressSequentially(KBLI_TEST, { delay: 200 });
  const opsiKbliPertama = page.getByRole("option").filter({ hasText: KBLI_TEST }).first();
  await expect(opsiKbliPertama).toBeVisible({ timeout: 60000 });
  await opsiKbliPertama.click();

  // KBLI 56101 langsung terpetakan ke KBLI 2025, tanpa blok mapping manual.
  await tutupPopupJikaMuncul(page, "PENYESUAIAN KBLI 2020 KE KBLI 2025");
  await expect(page.getByText(`${KBLI_TEST} - Aktivitas Penyediaan Makanan di Bangunan Tetap`, { exact: false }).first()).toBeVisible({ timeout: 60000 });

  // Ambil opsi dari overlay yang aktif; dropdown lama bisa tertinggal di DOM.
  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await expect(ruangLingkup).toBeEnabled({ timeout: 60000 });
  await ruangLingkup.click();
  const opsiRuangLingkup = page.locator(".v-overlay--active .v-list-item").filter({ hasText: RUANG_LINGKUP_TEST }).first();
  await expect(opsiRuangLingkup).toBeVisible({ timeout: 60000 });
  await opsiRuangLingkup.click();
  await page.getByRole("button", { name: "Tambah Bidang Usaha" }).click();

  await tutupPopupJikaMuncul(page, "RDTR Tidak Tersedia");

  const barisBidangUsaha = page.getByRole("row").filter({ hasText: KBLI_TEST }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 60000 });
  await expect(barisBidangUsaha).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await namaUsaha.click();
  await namaUsaha.fill(NAMA_USAHA_TEST);

  // ===== Objek khusus KPBPB: radio "Apakah Lokasi Usaha Berada di dalam KPBPB?" =====
  const pertanyaanKpbpb = page.getByText("Apakah Lokasi Usaha Berada di dalam KPBPB?", { exact: false }).first();
  await expect(pertanyaanKpbpb).toBeVisible({ timeout: 60000 });
  // Teks pertanyaan di luar wrapper radio -> naik ke ancestor terdekat yang punya radio.
  const grupKpbpb = pertanyaanKpbpb.locator("xpath=ancestor::*[.//input[@type='radio']][1]");
  const radioYaKpbpb = grupKpbpb.getByRole("radio", { name: "Ya", exact: true });
  // Input native tertutup Vuetify -> klik label teksnya.
  await radioYaKpbpb.check({ force: true });
  await expect(radioYaKpbpb).toBeChecked({ timeout: 60000 });

  // Penguasaan lahan dijawab "Tidak" -> permohonan masuk jalur KKPR Penilaian.
  const grupLahan = page.getByText("Apakah Anda sudah menguasai lahan", { exact: false }).first().locator("xpath=ancestor::*[.//input[@type='radio']][1]");
  const radioTidakLahan = grupLahan.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakLahan).toBeVisible({ timeout: 60000 });
  // Input native tertutup Vuetify -> check() tidak mengubah state; klik label teksnya.
  await grupLahan.scrollIntoViewIfNeeded();
  await grupLahan.getByText("Tidak", { exact: true }).first().click();
  await expect(radioTidakLahan).toBeChecked({ timeout: 60000 });

  // ===== Verifikasi Bidang Usaha =====
  await expect(page.getByText("Kegiatan Usaha Utama", { exact: true }).first()).toBeVisible({ timeout: 60000 });

  await expect(tombolSelanjutnya).toBeVisible({ timeout: 60000 });
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== Form Rencana Teknis Bangunan =====
  const headingRencanaTeknis = page.getByRole("heading", { name: "Rencana Teknis Bangunan/Rencana Induk Kawasan", exact: true });
  await expect(headingRencanaTeknis).toBeVisible({ timeout: 120000 });
  const grupRencanaTeknis = headingRencanaTeknis.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
  await unggahDanLihatDokumen(page, grupRencanaTeknis.getByRole("button", { name: "Pilih Dokumen" }));
  await tungguUploadSelesai(page);

  // Teks pertanyaan bisa berada di luar wrapper radio -> naik ke ancestor terdekat yang punya radio.
  const grupBangunanBaru = page.getByText("Apakah Membutuhkan Bangunan Baru", { exact: false }).first().locator("xpath=ancestor::*[.//input[@type='radio']][1]");
  const radioYaBangunanBaru = grupBangunanBaru.getByRole("radio", { name: "Ya", exact: true });
  await radioYaBangunanBaru.check({ force: true });
  await expect(radioYaBangunanBaru).toBeChecked({ timeout: 60000 });

  const grupStatusBangunan = page.getByText("Status Bangunan", { exact: true }).first().locator("xpath=ancestor::*[.//input[@type='radio']][1]");
  const radioMilikSendiri = grupStatusBangunan.getByRole("radio", { name: /Milik\s*Sendiri/i });
  await radioMilikSendiri.check({ force: true });
  await expect(radioMilikSendiri).toBeChecked({ timeout: 60000 });

  await page.locator("//input[@placeholder='Rencana Jumlah Bangunan']").fill("1");
  await page.locator("//input[@placeholder='Rencana Jumlah Lantai Bangunan']").fill("2");
  await page.locator("//input[@placeholder='Rencana Luas Lantai Bangunan']").fill("100");

  await tungguUploadSelesai(page);

  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Pernyataan 7 Points =====
  const modalPernyataan = page.getByRole("dialog").filter({ hasText: "Dengan ini menyatakan dengan sebenar-benarnya dan bertanggung jawab sepenuhnya bahwa:" }).last();
  await expect(modalPernyataan).toBeVisible({ timeout: 60000 });

  const kotakPernyataan = modalPernyataan.getByRole("checkbox");
  await expect(kotakPernyataan).toHaveCount(7, { timeout: 60000 });
  for (let index = 0; index < 7; index += 1) {
    await kotakPernyataan.nth(index).check({ force: true });
    await expect(kotakPernyataan.nth(index)).toBeChecked({ timeout: 60000 });
  }
  await modalPernyataan.getByRole("button", { name: "Proses", exact: true }).last().click();

  // ===== Verifikasi Dokumen Terbit =====
  // KPBPB yang hanya "sebagian" di dalam kawasan tetap dinilai sebagai KKPR Penilaian.
  const barisDokumen = page.getByRole("row").filter({ hasText: "Persetujuan KKPR Penilaian (Utama)" }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 120000 });
  // Status di kolom tabel dipotong elipsis ("Menunggu Verifikasi Persyarata...")
  await expect(barisDokumen).toContainText("Menunggu Verifikasi Persyarata", { timeout: 60000 });
  await expect(barisDokumen.getByRole("button", { name: "Menunggu Verifikasi" })).toBeVisible({ timeout: 60000 });
});
