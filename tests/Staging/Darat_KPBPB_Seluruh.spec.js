import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 02122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_KPBPB_Seluruh";
// Lokasi KPBPB ada di Kota Batam, Kepulauan Riau (sama seperti KEK/KI).
const PROVINSI_LOKASI_TEST = "Kepulauan Riau";
const NAMA_USAHA_TEST = `AutomationTest KPBPB (Seluruh) ${tanggalDdmmyyyy()}`;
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

/**
 * Tutup popup informasi ("PENYESUAIAN KBLI", "RDTR Tidak Tersedia") bila ada.
 * Tanpa polling: cek sekali, klik, lalu tunggu tombolnya benar-benar hilang.
 * Mengembalikan true hanya jika memang ada dialog yang ditutup.
 */
async function tutupDialogSekali(page) {
  const tombol = page
    .locator(".v-overlay--active")
    .filter({ has: page.getByRole("button", { name: /^(Mengerti|Lanjutkan)$/ }) })
    .last()
    .getByRole("button", { name: /^(Mengerti|Lanjutkan)$/ })
    .last();

  if (!(await tombol.isVisible().catch(() => false))) return false;

  await tombol.click({ force: true }).catch(() => {});
  await expect(tombol)
    .toBeHidden({ timeout: 15000 })
    .catch(() => {});
  return true;
}

/**
 * Popup "PENYESUAIAN KBLI 2020 KE KBLI 2025" muncul Â±7 detik setelah KBLI
 * dipilih, jadi ditunggu eksplisit. Bila tidak muncul (tergantung data
 * master), lanjut tanpa menunggu lama.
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
 * Dialog "RDTR Tidak Tersedia" muncul tepat setelah "Tambah Bidang Usaha".
 * Sama seperti popup KBLI, ditunggu eksplisit agar scrim tidak menyergah klik
 * berikutnya.
 */
async function tungguDanTutupRdtr(page, timeout = 15000) {
  const dialog = page.getByText("RDTR Tidak Tersedia", { exact: false }).first();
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
 * Pilih opsi dropdown Vuetify. Klik pada combobox bersifat toggle, jadi
 * combobox hanya di-klik ketika daftar opsi memang belum terbuka.
 */
async function pilihOpsiDropdown(page, ambilCombobox, teksOpsi, timeout = 120000) {
  const batas = Date.now() + timeout;
  const opsi = page.locator(".v-overlay--active .v-list-item").filter({ hasText: teksOpsi }).first();
  const opsiSiap = () =>
    opsi
      .waitFor({ state: "visible", timeout: 5000 })
      .then(() => true)
      .catch(() => false);

  for (;;) {
    if (await tutupDialogSekali(page)) continue;

    if (!(await opsiSiap())) {
      if (Date.now() > batas) throw new Error(`Opsi dropdown "${teksOpsi}" tidak pernah muncul`);
      await ambilCombobox()
        .click({ timeout: 10000 })
        .catch(() => {});
      continue;
    }

    try {
      await opsi.click({ timeout: 8000 });
      return;
    } catch (error) {
      if (Date.now() > batas) throw error;
      await page.waitForTimeout(300);
    }
  }
}
/** Grup radio terdekat dari sebuah teks pertanyaan. */
function grupPertanyaan(page, teksPertanyaan) {
  return page.getByText(teksPertanyaan, { exact: false }).first().locator("xpath=ancestor::*[.//input[@type='radio']][1]");
}

/** Pertanyaan yang bisa muncul terlambat (mis. PSN) dijawab bila ada. */
async function jawabJikaMuncul(page, teksPertanyaan, jawaban, timeout = 20000) {
  const pertanyaan = page.getByText(teksPertanyaan, { exact: false }).first();
  const muncul = await pertanyaan
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
  if (!muncul) return false;

  const grup = grupPertanyaan(page, teksPertanyaan);
  await grup.getByText(jawaban, { exact: true }).first().click();
  await expect(grup.getByRole("radio", { name: jawaban, exact: true })).toBeChecked({ timeout: 60000 });
  return true;
}

test("Positive Case: KPBPB Batam (Seluruh)", async ({ page }) => {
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

  // Obvitnas dan PSN dijawab "Tidak". Pertanyaan PSN baru dirender setelah
  // data wilayah selesai dimuat, jadi dijawab lewat helper yang toleran.
  await expect(page.getByRole("radio", { name: "Tidak" }).first()).toBeVisible({ timeout: 60000 });
  await jawabJikaMuncul(page, "Objek Vital Nasional (Obvitnas)", "Tidak");
  await jawabJikaMuncul(page, "Proyek Strategis Nasional (PSN)", "Tidak");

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
  await pilihOpsiDropdown(page, () => jenisKegiatanInput, "Kegiatan Usaha Utama");

  const kbliInput = page.locator('div:has(> .v-input):has-text("Bidang Usaha") input').first();
  await expect(kbliInput).toBeVisible({ timeout: 60000 });
  await kbliInput.click();
  await kbliInput.pressSequentially(KBLI_TEST, { delay: 200 });
  const opsiKbliPertama = page.getByRole("option").filter({ hasText: KBLI_TEST }).first();
  await expect(opsiKbliPertama).toBeVisible({ timeout: 60000 });
  await opsiKbliPertama.click();

  // KBLI 56101 langsung terpetakan ke KBLI 2025, tanpa blok mapping manual.
  const teksKbli2025 = page.getByText(`${KBLI_TEST} - Aktivitas Penyediaan Makanan di Bangunan Tetap`, { exact: false }).first();
  await expect(teksKbli2025).toBeVisible({ timeout: 90000 });
  await tutupPenyesuaianKbli(page);

  // Ambil opsi dari overlay yang aktif; dropdown lama bisa tertinggal di DOM.
  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await expect(ruangLingkup).toBeEnabled({ timeout: 60000 });
  await pilihOpsiDropdown(page, () => ruangLingkup, RUANG_LINGKUP_TEST);

  const tombolTambahBidangUsaha = page.getByRole("button", { name: "Tambah Bidang Usaha" });
  await expect(tombolTambahBidangUsaha).toBeEnabled({ timeout: 60000 });
  await aksiTahanDialog(page, () => tombolTambahBidangUsaha.click({ timeout: 10000 }));

  // Dialog "RDTR Tidak Tersedia" menutupi form dan bisa muncul terlambat.
  await tungguDanTutupRdtr(page);

  const barisBidangUsaha = page.getByRole("row").filter({ hasText: KBLI_TEST }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 60000 });
  await expect(barisBidangUsaha).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await aksiTahanDialog(page, async () => {
    await namaUsaha.click({ timeout: 10000 });
    await namaUsaha.fill(NAMA_USAHA_TEST, { timeout: 10000 });
  });

  // Penguasaan lahan dijawab "Tidak" -> permohonan masuk jalur KKPR Penilaian.
  // Catatan: radio "Apakah Lokasi Usaha Berada di dalam KPBPB?" tidak dirender
  // pada lokasi "Seluruh", jadi tidak ada blok khusus KPBPB di sini.
  const grupLahan = grupPertanyaan(page, "Apakah Anda sudah menguasai lahan");
  const radioTidakLahan = grupLahan.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakLahan).toBeVisible({ timeout: 60000 });
  // Input native tertutup Vuetify -> klik label teksnya.
  await aksiTahanDialog(page, () => grupLahan.getByText("Tidak", { exact: true }).first().click({ timeout: 10000 }));
  await expect(radioTidakLahan).toBeChecked({ timeout: 60000 });

  // ===== Verifikasi Bidang Usaha =====
  await expect(page.getByText("Kegiatan Usaha Utama", { exact: true }).first()).toBeVisible({ timeout: 60000 });

  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== Form Rencana Teknis Bangunan =====
  const headingRencanaTeknis = page.getByRole("heading", { name: "Rencana Teknis Bangunan/Rencana Induk Kawasan", exact: true });
  await expect(headingRencanaTeknis).toBeVisible({ timeout: 180000 });
  const grupRencanaTeknis = headingRencanaTeknis.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
  await unggahDanLihatDokumen(page, grupRencanaTeknis.getByRole("button", { name: "Pilih Dokumen" }));
  await tungguUploadSelesai(page);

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
  // Lokasi yang seluruhnya berada di KPBPB tetap dinilai sebagai KKPR Penilaian.
  const barisDokumen = page.getByRole("row").filter({ hasText: "Persetujuan KKPR Penilaian (Utama)" }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 120000 });
  // Status di kolom tabel dipotong elipsis ("Menunggu verifikasi persyarata…").
  // Kapitalisasinya tidak konsisten antar-lokasi, jadi dicocokkan tanpa case.
  await expect(barisDokumen).toContainText(/Menunggu verifikasi persyarata/i, { timeout: 60000 });
  await expect(barisDokumen.getByRole("button", { name: "Menunggu Verifikasi" })).toBeVisible({ timeout: 60000 });
});
