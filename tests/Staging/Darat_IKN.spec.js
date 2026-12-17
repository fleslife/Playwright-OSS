import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 24112026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_IKN";
const NAMA_USAHA_TEST = `AutomationTest IKN ${tanggalDdmmyyyy()}`;
const KBLI_TEST = "56101";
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

  await page.getByRole("button", { name: "Lihat Dokumen" }).click();
  await page.getByRole("button", { name: "Kembali" }).click({ timeout: 120000 });
  // Panel pratinjau bukan v-overlay, jadi ditunggu lewat tombol Kembali yang hilang.
  await expect(page.getByRole("button", { name: "Kembali" })).toBeHidden({ timeout: 60000 });
}

/**
 * Dialog peringatan RDTR tidak selalu muncul, jadi hanya dipantau dalam jendela waktu pendek.
 * Ada dua varian: "Area di luar batas Delineasi RDTR" (Mengerti) dan penawaran izin non-KKPR (Lanjutkan).
 */
async function tutupDialogJikaMuncul(page, timeout = 10000) {
  const batasAkhir = Date.now() + timeout;
  for (;;) {
    const teksDialog = await page.evaluate(() =>
      [...document.querySelectorAll("[role=dialog]")].map((d) => d.innerText.replace(/\s+/g, " ")).join(" | ")
    );
    if (teksDialog) {
      const labelTombol = /Tidak Memerlukan Izin KKPR/.test(teksDialog) ? "Lanjutkan" : "Mengerti";
      await page.getByRole("button", { name: labelTombol }).last().click({ timeout: 30000 });
      await page.waitForTimeout(1500);
      continue;
    }
    if (Date.now() > batasAkhir) return;
    await page.waitForTimeout(400);
  }
}

test("Positive Case: IKN", async ({ page }) => {
  // Validasi RDTR dan prosesProyek butuh waktu lama.
  test.setTimeout(600_000);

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
  // Autocomplete memanggil server, delay diperlukan agar hasil tidak kosong.
  await lokasiUsaha.pressSequentially(NAMA_LOKASI_TEST, { delay: 100 });
  // Lokasi IKN ada di Kalimantan Timur, bukan Jawa Barat seperti skenario darat lainnya.
  const opsiLokasiPertama = page.getByText(`Darat - ${NAMA_LOKASI_TEST}, Kalimantan Timur`, { exact: false }).first();
  await expect(opsiLokasiPertama).toBeVisible({ timeout: 60000 });
  await opsiLokasiPertama.click();

  // Jawab "Tidak" untuk Obvitnas, PSN, dan perizinan lama.
  const radioTidakList = page.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakList.first()).toBeVisible({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(0).click();
  await expect(radioTidakList.nth(0)).toBeChecked({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(1).click();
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
  // Daftar jenis kegiatan dimuat dari server dan bisa kosong ("No data available") saat pertama dibuka.
  const opsiKegiatanUtama = page.locator(".v-overlay--active .v-list-item").filter({ hasText: "Kegiatan Usaha Utama" }).first();
  let jenisKegiatanTerpilih = false;
  for (let percobaan = 0; percobaan < 15 && !jenisKegiatanTerpilih; percobaan += 1) {
    await jenisKegiatanInput.click();
    const opsiSiap = await opsiKegiatanUtama
      .waitFor({ state: "visible", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (opsiSiap) {
      await opsiKegiatanUtama.click();
      jenisKegiatanTerpilih = true;
      break;
    }
    await page.keyboard.press("Escape");
  }
  expect(jenisKegiatanTerpilih, "opsi jenis kegiatan usaha tidak muncul").toBe(true);

  const kbliInput = page.locator('div:has(> .v-input):has-text("Bidang Usaha") input').first();
  await expect(kbliInput).toBeVisible({ timeout: 60000 });
  await kbliInput.click();
  await kbliInput.pressSequentially(KBLI_TEST, { delay: 200 });
  const opsiKbli = page.getByRole("option").filter({ hasText: `${KBLI_TEST} - Restoran` }).first();
  await expect(opsiKbli).toBeVisible({ timeout: 60000 });
  await opsiKbli.click();

  // KBLI 56101 tidak punya pemilihan KBLI 2020/2025 terpisah seperti MBR; nilainya langsung terisi.
  const kbliTerpilih = `${KBLI_TEST} - Aktivitas Penyediaan Makanan di Bangunan Tetap`;
  await expect(page.getByText(kbliTerpilih, { exact: false }).first()).toBeVisible({ timeout: 60000 });

  // Popup "PENYESUAIAN KBLI 2020 KE KBLI 2025" bisa muncul terlambat dan menutupi dropdown berikutnya.
  const popupPenyesuaianKbli = page.getByText("PENYESUAIAN KBLI 2020 KE KBLI 2025", { exact: false });
  const popupMuncul = await popupPenyesuaianKbli
    .waitFor({ state: "visible", timeout: 60000 })
    .then(() => true)
    .catch(() => false);
  if (popupMuncul) {
    await page.getByRole("button", { name: "Mengerti" }).last().click();
    await expect(popupPenyesuaianKbli).toHaveCount(0, { timeout: 60000 });
  }

  // Ambil opsi dari overlay yang aktif; dropdown lama bisa tertinggal di DOM.
  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await expect(ruangLingkup).toBeEnabled({ timeout: 60000 });
  await ruangLingkup.click();

  const opsiRestoran = page.locator(".v-overlay--active .v-list-item").filter({ hasText: "Restoran" }).first();
  let ruangLingkupTerpilih = false;
  for (let percobaan = 0; percobaan < 8 && !ruangLingkupTerpilih; percobaan += 1) {
    await page.waitForTimeout(2000);
    if (await opsiRestoran.count()) {
      await opsiRestoran.click({ timeout: 30000 });
      ruangLingkupTerpilih = true;
      break;
    }
    await ruangLingkup.click({ force: true });
  }
  expect(ruangLingkupTerpilih, "opsi ruang lingkup Restoran tidak muncul").toBe(true);

  await page.getByRole("button", { name: "Tambah Bidang Usaha" }).click();

  // Validasi RDTR memakan puluhan detik; baris daftar bidang usaha jadi penanda selesai.
  const barisBidangUsaha = page.getByRole("row").filter({ hasText: "Aktivitas Penyediaan Makanan di Bangunan Tetap" }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 180000 });

  // Blok khusus IKN.
  const alertIkn = page.getByText("Wilayah yang dipilih terletak di IKN", { exact: false }).first();
  await expect(alertIkn).toBeVisible({ timeout: 180000 });
  const labelDokumenIkn = page.getByText("Dokumen pendukung berada di lokasi wilayah IKN", { exact: true }).first();
  await expect(labelDokumenIkn).toBeVisible({ timeout: 60000 });
  await tutupDialogJikaMuncul(page, 10000);

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await namaUsaha.click();
  await namaUsaha.fill(NAMA_USAHA_TEST);

  // Upload memakai tombol "Pilih Dokumen" yang membuka file chooser, bukan <input type="file">.
  const grupDokumenIkn = labelDokumenIkn.locator("xpath=ancestor::*[.//input[@name='oss-upload']][1]");
  await unggahDanLihatDokumen(page, grupDokumenIkn.getByRole("button", { name: "Pilih Dokumen" }));
  await tungguUploadSelesai(page);

  // ===== VERIFIKASI POSITIF =====
  await expect(page.getByText("Kegiatan Usaha Utama", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(kbliTerpilih, { exact: false }).first()).toBeVisible({ timeout: 60000 });
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== Form Rencana Teknis Bangunan =====
  // prosesProyek bisa berjalan ~35 detik tanpa dialog, hanya spinner.
  const headingRencanaTeknis = page.getByRole("heading", { name: "Rencana Teknis Bangunan/Rencana Induk Kawasan", exact: true });
  await expect(headingRencanaTeknis).toBeVisible({ timeout: 180000 });
  await tutupDialogJikaMuncul(page, 5000);

  const grupRencanaTeknis = headingRencanaTeknis.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
  await unggahDanLihatDokumen(page, grupRencanaTeknis.getByRole("button", { name: "Pilih Dokumen" }));
  await tungguUploadSelesai(page);

  // Skenario IKN tidak membutuhkan bangunan baru, jadi jawabannya "Tidak".
  const grupBangunanBaru = page.locator("div", { hasText: "Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini ?" }).last();
  const radioTidakBangunanBaru = grupBangunanBaru.getByRole("radio", { name: "Tidak" });
  await radioTidakBangunanBaru.check({ force: true });
  await expect(radioTidakBangunanBaru).toBeChecked({ timeout: 60000 });

  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Verifikasi Dokumen Terbit =====
  const barisDokumen = page.getByRole("row").filter({ hasText: "Persetujuan KKPR Kondisi Tertentu (Utama)" }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 120000 });
  // Status di kolom tabel dipotong elipsis ("Menunggu verifikasi persyarataâ€¦")
  await expect(barisDokumen).toContainText("Menunggu verifikasi persyarata", { timeout: 60000 });
  await expect(barisDokumen.getByRole("button", { name: "Menunggu Verifikasi" })).toBeVisible({ timeout: 60000 });
});
