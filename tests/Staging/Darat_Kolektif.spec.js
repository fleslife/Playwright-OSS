import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 03122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_Kolektif";
const PROVINSI_LOKASI_TEST = "DKI Jakarta";
const NAMA_USAHA_TEST = `AutomationTest Kolektif ${tanggalDdmmyyyy()}`;
const KBLI_TEST = "56101";
const RUANG_LINGKUP_TEST = "Restoran";
const JENIS_DOKUMEN_TEST = "Bukti Kepemilikan Outlet";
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

/** Tutup popup informasi sekali bila ada; true bila memang ada dialog yang ditutup. */
async function tutupDialogSekali(page) {
  const tombol = page
    .locator(".v-overlay--active")
    .filter({ has: page.getByRole("button", { name: /^(Mengerti|Lanjutkan|OK)$/ }) })
    .last()
    .getByRole("button", { name: /^(Mengerti|Lanjutkan|OK)$/ })
    .last();

  if (!(await tombol.isVisible().catch(() => false))) return false;

  await tombol.click({ force: true }).catch(() => {});
  await expect(tombol)
    .toBeHidden({ timeout: 15000 })
    .catch(() => {});
  return true;
}

/** Klik elemen apa pun sambil menutup popup yang menyergah. */
async function aksiTahanDialog(page, aksi, timeout = 120000) {
  const batas = Date.now() + timeout;
  for (;;) {
    if (await tutupDialogSekali(page)) continue;
    try {
      await aksi();
      return;
    } catch (error) {
      if (Date.now() > batas) throw error;
      await page.waitForTimeout(300);
    }
  }
}

/**
 * Popup "PENYESUAIAN KBLI 2020 KE KBLI 2025" muncul setelah Bidang Usaha dipilih.
 * Tanpa polling: cek sekali, klik, lalu tunggu teksnya hilang.
 */
async function tutupPenyesuaianKbli(page, timeout = 20000) {
  const dialog = page.getByText("PENYESUAIAN KBLI 2020 KE KBLI 2025", { exact: false }).first();
  const muncul = await dialog
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
  if (!muncul) return false;

  await page.locator(".v-overlay--active").getByRole("button", { name: "Mengerti" }).last().click({ force: true });
  await expect(dialog)
    .toBeHidden({ timeout: 30000 })
    .catch(() => {});
  return true;
}

/**
 * "Tambah Bidang Usaha" memicu dialog validasi RDTR, dan untuk KBLI yang
 * dikecualikan dari KKPR bisa disusul dialog "Tidak Memerlukan Izin KKPR".
 * Dialog lanjutan selalu muncul cepat, jadi jendela tunggunya pendek.
 */
async function tutupPopupBidangUsaha(page, timeoutPertama = 45000, timeoutLanjutan = 5000, batas = 3) {
  const dialogAktif = () =>
    page
      .locator(".v-overlay--active")
      .filter({ has: page.getByRole("button", { name: /^(Mengerti|Lanjutkan|OK)$/ }) })
      .last();

  for (let i = 0; i < batas; i += 1) {
    const timeout = i === 0 ? timeoutPertama : timeoutLanjutan;
    const dialog = dialogAktif();
    const muncul = await dialog
      .waitFor({ state: "visible", timeout })
      .then(() => true)
      .catch(() => false);
    if (!muncul) return;

    await dialog
      .getByRole("button", { name: /^(Mengerti|Lanjutkan|OK)$/ })
      .last()
      .click({ force: true });
    await expect(dialog)
      .toBeHidden({ timeout: 30000 })
      .catch(() => {});
  }
}

/** Pilih opsi dropdown dari overlay yang aktif. */
async function pilihOpsiDropdown(page, ambilCombobox, teksOpsi, timeout = 60000) {
  const batas = Date.now() + timeout;
  const opsi = page.locator(".v-overlay--active .v-list-item").filter({ hasText: teksOpsi }).first();

  for (;;) {
    if (await opsi.isVisible().catch(() => false)) break;
    if (Date.now() > batas) throw new Error(`Opsi dropdown "${teksOpsi}" tidak pernah muncul`);
    await ambilCombobox()
      .click({ timeout: 10000 })
      .catch(() => {});
    await page.waitForTimeout(300);
  }

  await opsi.click({ timeout: 10000 });
}

test("Positive Case: Kolektif", async ({ page }) => {
  test.setTimeout(300_000);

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

  // ===== [1] Data Lokasi Usaha =====
  const lokasiUsaha = page.getByRole("combobox", { name: "Pilih lokasi usaha" });
  await expect(lokasiUsaha).toBeVisible({ timeout: 60000 });
  await lokasiUsaha.click();
  // Autocomplete memanggil server; mengetik terlalu cepat membuat hasil kosong.
  await lokasiUsaha.pressSequentially(NAMA_LOKASI_TEST, { delay: 100 });
  const opsiLokasiPertama = page.getByText(`Darat - ${NAMA_LOKASI_TEST}, ${PROVINSI_LOKASI_TEST}`, { exact: false }).first();
  await expect(opsiLokasiPertama).toBeVisible({ timeout: 60000 });
  await opsiLokasiPertama.click();

  // Khas lokasi kolektif: step 1 tidak menampilkan pertanyaan radio apa pun.
  await expect(page.getByText("Objek Vital Nasional (Obvitnas)", { exact: false })).toHaveCount(0);
  await expect(page.getByText("Detail Lahan", { exact: false }).first()).toBeVisible({ timeout: 60000 });

  const tombolSelanjutnya = page.getByRole("button", { name: "Selanjutnya" });
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== [2] Jenis Kegiatan & Bidang Usaha =====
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
  await tutupPenyesuaianKbli(page);

  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await expect(ruangLingkup).toBeEnabled({ timeout: 60000 });
  await pilihOpsiDropdown(page, () => ruangLingkup, RUANG_LINGKUP_TEST);

  const tombolTambahBidangUsaha = page.getByRole("button", { name: "Tambah Bidang Usaha" });
  await expect(tombolTambahBidangUsaha).toBeEnabled({ timeout: 60000 });
  await aksiTahanDialog(page, () => tombolTambahBidangUsaha.click({ timeout: 10000 }));
  await tutupPopupBidangUsaha(page);

  const barisBidangUsaha = page.getByRole("row").filter({ hasText: KBLI_TEST }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 120000 });
  await expect(barisBidangUsaha).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await aksiTahanDialog(page, async () => {
    await namaUsaha.click({ timeout: 10000 });
    await namaUsaha.fill(NAMA_USAHA_TEST, { timeout: 10000 });
  });
  await expect(namaUsaha).toHaveValue(NAMA_USAHA_TEST, { timeout: 60000 });

  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== [3] Kelengkapan Persyaratan =====
  await expect(page.getByText("Kelengkapan Persyaratan", { exact: true }).first()).toBeVisible({ timeout: 120000 });

  const jenisDokumenTerpilih = page.getByText(JENIS_DOKUMEN_TEST, { exact: false }).first();
  // Nilai default bisa sudah sesuai, jadi opsi hanya dipilih bila belum terisi.
  if (!(await jenisDokumenTerpilih.isVisible().catch(() => false))) {
    const comboboxJenisDokumen = page.locator("input[role='combobox']").first();
    await expect(comboboxJenisDokumen).toBeVisible({ timeout: 60000 });
    await pilihOpsiDropdown(page, () => comboboxJenisDokumen, JENIS_DOKUMEN_TEST);
  }
  await expect(jenisDokumenTerpilih).toBeVisible({ timeout: 60000 });

  const tombolPilihDokumen = page.getByRole("button", { name: /Pilih Dokumen|Unggah/i }).first();
  await expect(tombolPilihDokumen).toBeVisible({ timeout: 60000 });
  await unggahDanLihatDokumen(page, tombolPilihDokumen);

  const catatan = page.getByRole("textbox", { name: "Tambahkan catatan jika diperlukan" }).first();
  await expect(catatan).toBeVisible({ timeout: 60000 });
  await catatan.click();
  await catatan.fill(NAMA_USAHA_TEST);

  const pernyataan = page.getByText("Dengan ini saya menyatakan bahwa data dan informasi yang saya", { exact: false }).first();
  await expect(pernyataan).toBeVisible({ timeout: 60000 });
  const checkboxPernyataan = pernyataan.locator("xpath=ancestor::*[.//input[@type='checkbox']][1]").locator("input[type='checkbox']").first();
  await checkboxPernyataan.check({ force: true });
  await expect(checkboxPernyataan).toBeChecked({ timeout: 60000 });

  await tungguUploadSelesai(page);

  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Verifikasi Detail Perizinan =====
  await page.waitForURL(/detail-kegiatan/i, { timeout: 180000 });
  await expect(page.getByText("Detail Perizinan", { exact: true }).first()).toBeVisible({ timeout: 120000 });

  const tabPersyaratanDasar = page.getByRole("tab", { name: "Persyaratan Dasar", exact: true });
  await expect(tabPersyaratanDasar).toBeVisible({ timeout: 60000 });
  await expect(tabPersyaratanDasar).toHaveAttribute("aria-selected", "true", { timeout: 60000 });

  // Wording khas lokasi kolektif: persyaratan dasar tata ruang tidak diminta.
  await expect(page.getByText("Kegiatan Usaha Tidak Memerlukan Persyaratan Dasar", { exact: false }).first()).toBeVisible({ timeout: 60000 });

  const barisDokumen = page.getByRole("row").filter({ hasText: "Tanpa KKPR (Utama)" }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 120000 });
  await expect(barisDokumen).toContainText("Proses ke Tahap Penerbitan", { timeout: 60000 });
});
