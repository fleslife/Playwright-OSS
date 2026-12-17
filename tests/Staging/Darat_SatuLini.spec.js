/**
 * KKPR Darat - scenario Satu Lini Produksi/Jasa.
 *
 * Alur: step 1 Data Lokasi Usaha (sama seperti NonRDTR) -> step 2 Jenis Kegiatan &
 * Bidang Usaha dengan `Jenis Kegiatan Usaha` = `Satu Lini Produksi/Jasa`
 * (Kegiatan Usaha Utama KBLI 15201 + Bidang Usaha KBLI 46413).
 *
 * Pembeda utama dari KKPR Penilaian biasa:
 * - dropdown `Jenis Kegiatan Usaha` diisi `Satu Lini Produksi/Jasa`, bukan
 *   `Kegiatan Usaha Utama`;
 * - ada upload `Flowchart Produksi` di langkah 2;
 * - tombol akhir langkah 2 bernama `Proses`;
 * - hasil akhir: `Persetujuan KKPR Penilaian` (belum lengkap) + `Pengecualian
 *   Berlokasi di Kawasan Industri` (Terbit).
 */
import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 03122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_NonRDTR";
const NAMA_USAHA_TEST = `AutomationTest SatuLini ${tanggalDdmmyyyy()}`;
const JENIS_UTAMA = "Kegiatan Usaha Utama";
const JENIS_SATU_LINI = "Satu Lini Produksi/Jasa";
const KBLI_KEGIATAN_UTAMA = "15201";
const KBLI_BIDANG_USAHA = "46413";
const RUANG_LINGKUP_TEST = "Seluruh";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";

/** Jika di-click saat upload belum selesai, server menolak validasi tanpa pesan error di UI. */
async function tungguUploadSelesai(scope) {
  await expect(scope.locator(".v-progress-linear--active")).toHaveCount(0, { timeout: 120000 });
  await expect(scope.locator(".v-input--error")).toHaveCount(0, { timeout: 60000 });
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

/** Pilih opsi pada dropdown Vuetify berdasarkan teks labelnya. */
async function pilihDropdown(page, input, teksOpsi, timeout = 60000) {
  await expect(input).toBeVisible({ timeout });
  await expect(input).toBeEnabled({ timeout: 120000 });
  await input.click();
  const opsi = page
    .locator(".v-overlay--active .v-list-item")
    .filter({ hasText: teksOpsi })
    .first();
  await expect(opsi).toBeVisible({ timeout: 180000 });
  await opsi.click();
}

/** Wrapper field (label + `.v-input`) yang memuat teks label tertentu. */
function wrapperField(page, label) {
  return page.locator(`div:has(> .v-input):has-text("${label}")`).first();
}

/** Pilih opsi paling atas pada dropdown (dipakai untuk Kegiatan Usaha Utama). */
async function pilihOpsiPertama(page, input) {
  await expect(input).toBeVisible({ timeout: 60000 });
  await expect(input).toBeEnabled({ timeout: 180000 });
  await input.click();
  const opsiPertama = page.locator(".v-overlay--active .v-list-item").first();
  await expect(opsiPertama).toBeVisible({ timeout: 180000 });
  await opsiPertama.click();
}

/** Isi field Bidang Usaha (autocomplete KBLI) pada container-nya. */
async function isiBidangUsaha(page, container, kbli) {
  const input = container.locator("input").first();
  await input.click();
  await input.fill("");
  await input.pressSequentially(kbli, { delay: 200 });
  const opsi = page
    .locator('.v-overlay--active .v-list-item, .v-overlay--active [role="option"]')
    .filter({ hasText: kbli })
    .first();
  await expect(opsi).toBeVisible({ timeout: 60000 });
  await opsi.click();
  await expect(container).toContainText(kbli, { timeout: 60000 });
}

/** Pratinjau dokumen: panel pratinjau bukan v-overlay, jadi ditunggu lewat tombol Kembali yang hilang. */
async function lihatDokumenDanKembali(page) {
  await page.getByRole("button", { name: "Lihat Dokumen" }).last().click();
  const tombolKembali = page.getByRole("button", { name: "Kembali" }).last();
  await expect(tombolKembali).toBeVisible({ timeout: 120000 });
  await tombolKembali.click({ timeout: 120000 });
  await expect(tombolKembali).toHaveCount(0, { timeout: 60000 });
}

/** Upload bisa memakai input file langsung atau tombol "Pilih Dokumen" (file chooser). */
async function unggahDokumen(page, grupDokumen) {
  const inputFile = grupDokumen.locator('input[type="file"]').first();
  if ((await inputFile.count()) > 0) {
    await inputFile.setInputFiles(FILE_DOKUMEN);
  } else {
    const fileChooser = page.waitForEvent("filechooser", { timeout: 30000 });
    await grupDokumen.getByRole("button", { name: "Pilih Dokumen" }).click();
    await (await fileChooser).setFiles(FILE_DOKUMEN);
  }
  await expect(page.getByText("SampleDocument.pdf", { exact: false }).first()).toBeVisible({ timeout: 60000 });
  await tungguUploadSelesai(page);
}

test("Positive Case: Satu Lini Produksi/Jasa", async ({ page }) => {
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
  const opsiLokasiPertama = page.getByText(`Darat - ${NAMA_LOKASI_TEST}, Jawa Barat`, { exact: false }).first();
  await expect(opsiLokasiPertama).toBeVisible({ timeout: 60000 });
  await opsiLokasiPertama.click();

  // Kartu ringkasan lokasi harus terisi (alamat, matra, luas lahan).
  await expect(page.getByText("Alamat", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("Darat", { exact: true }).first()).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(/Luas Lahan:\s*[\d.,]+\s*M/).first()).toBeVisible({ timeout: 60000 });

  // Obvitnas, PSN, dan perizinan lama dijawab "Tidak".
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

  // ===== Form Jenis Kegiatan & Bidang Usaha =====
  await expect(page.getByRole("heading", { name: "Bidang Usaha", exact: true })).toBeVisible({ timeout: 120000 });

  // Label field berada di luar `.v-input`, jadi field dicari lewat wrapper yang memuat keduanya.
  const jenisKegiatanField = wrapperField(page, "Jenis Kegiatan Usaha");
  const bidangUsahaContainer = wrapperField(page, "Bidang Usaha");
  const tombolTambahBidangUsaha = page.getByRole("button", { name: "Tambah Bidang Usaha" });

  // --- Jenis Kegiatan Usaha: Satu Lini Produksi/Jasa (bukan Kegiatan Usaha Utama) ---
  await pilihDropdown(page, jenisKegiatanField.locator("input").first(), JENIS_SATU_LINI);
  // Vuetify menaruh label pilihan di elemen terpisah, input-nya tetap kosong -> cek teks field.
  await expect(jenisKegiatanField).toContainText(JENIS_SATU_LINI, { timeout: 60000 });

  // Kegiatan Usaha Utama: ambil opsi paling atas (KBLI 15201); datanya dari server dan sangat lambat.
  const kegiatanUtamaField = wrapperField(page, "Kegiatan Usaha Utama");
  await pilihOpsiPertama(page, kegiatanUtamaField.locator("input").first());
  await expect(kegiatanUtamaField).toContainText("Industri Alas Kaki", { timeout: 60000 });

  await tutupPopupJikaMuncul(page, "PENYESUAIAN KBLI 2020 KE KBLI 2025", 5000);
  await isiBidangUsaha(page, bidangUsahaContainer, KBLI_BIDANG_USAHA);

  // Upload Flowchart Produksi hanya ada di scenario ini.
  const labelFlowchart = page.getByText("Upload Flowchart Produksi", { exact: true }).first();
  await expect(labelFlowchart).toBeVisible({ timeout: 60000 });
  const grupFlowchart = labelFlowchart.locator(
    "xpath=ancestor::div[.//input[@type='file'] or .//button[normalize-space()='Pilih Dokumen']][1]"
  );
  await unggahDokumen(page, grupFlowchart);
  // Verifikasi dokumen benar-benar bisa dipratinjau sebelum lanjut.
  await lihatDokumenDanKembali(page);

  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await pilihDropdown(page, ruangLingkup, new RegExp(`^${RUANG_LINGKUP_TEST}$`));

  await expect(
    page.getByText("Ketentuan Bidang Usaha Penanaman Modal Memenuhi Persyaratan", { exact: false }).first()
  ).toBeVisible({ timeout: 60000 });

  // Satu kali tambah -> tabel berisi dua baris (Utama + Satu Lini).
  await tombolTambahBidangUsaha.click();
  await tutupPopupJikaMuncul(page, "RDTR Tidak Tersedia");

  // ===== Verifikasi dua bidang usaha dengan jenis berbeda =====
  const barisKegiatanUtama = page
    .getByRole("row")
    .filter({ hasText: JENIS_UTAMA })
    .filter({ hasText: KBLI_KEGIATAN_UTAMA })
    .first();
  await expect(barisKegiatanUtama).toBeVisible({ timeout: 60000 });
  await expect(barisKegiatanUtama).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  const barisSatuLini = page
    .getByRole("row")
    .filter({ hasText: JENIS_SATU_LINI })
    .filter({ hasText: KBLI_BIDANG_USAHA })
    .first();
  await expect(barisSatuLini).toBeVisible({ timeout: 60000 });
  await expect(barisSatuLini).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  // ===== Nama Usaha =====
  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await namaUsaha.click();
  await namaUsaha.fill(NAMA_USAHA_TEST);
  await expect(namaUsaha).toHaveValue(NAMA_USAHA_TEST, { timeout: 60000 });

  // Tombol akhir langkah 2 pada scenario ini bernama "Proses" (bukan "Selanjutnya").
  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeVisible({ timeout: 60000 });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Verifikasi dua dokumen di Detail Perizinan =====
  // Dokumen pertama sempat berstatus "Belum melengkapi persyaratan" lalu cepat berpindah
  // ke antrean verifikasi (kolom status terpotong elipsis "Menunggu Verifikasi Persyarata…").
  const dokumenYangDiharapkan = [
    {
      nama: "Persetujuan KKPR Penilaian (Utama)",
      status: "Menunggu Verifikasi Persyarata",
    },
    {
      nama: "Pengecualian Berlokasi di Kawasan Industri (Utama)",
      status: "Terbit",
      aksi: "Unduh",
    },
  ];

  for (const { nama, status, aksi } of dokumenYangDiharapkan) {
    const barisDokumen = page.getByRole("row").filter({ hasText: nama }).first();
    await expect(barisDokumen).toBeVisible({ timeout: 120000 });
    await expect(barisDokumen).toContainText(status, { timeout: 60000 });
    if (aksi) {
      await expect(barisDokumen.getByRole("button", { name: aksi })).toBeVisible({ timeout: 60000 });
    }
  }
});
