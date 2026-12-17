/**
 * KKPR Darat - scenario RDTR (lokasi berada di dalam delineasi RDTR).
 *
 * Alur: step 1 Data Lokasi Usaha (Automation_Darat_RDTR, DKI Jakarta) -> step 2
 * Kegiatan Usaha Utama + KBLI 56101 + ruang lingkup Restoran + Nama Usaha ->
 * step 3 Data Bangunan -> Proses -> Detail Perizinan dengan dokumen
 * "Konfirmasi KKPR (Utama)" berstatus Terbit.
 *
 * Berbeda dari scenario NonRDTR: tidak ada dialog "RDTR Tidak Tersedia" dan hasilnya
 * langsung Terbit (Konfirmasi KKPR), bukan "Menunggu Verifikasi".
 */
import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";
import { inflateSync } from "node:zlib";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 02122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_RDTR";
// Lokasi Automation_Darat_RDTR berada di Kota Adm. Jakarta Selatan.
const PROVINSI_LOKASI_TEST = "DKI Jakarta";
const NAMA_USAHA_TEST = `AutomationTest RDTR ${tanggalDdmmyyyy()}`;
const KBLI_TEST = "56101";
const RUANG_LINGKUP_TEST = "Restoran";
const FILE_RENCANA_TEKNIS = "./tests/UploadFile/SampleDoc_RTB_RIK.pdf";

/** Jika di-click saat upload belum selesai, server menolak validasi tanpa pesan error di UI. */
async function tungguUploadSelesai(scope) {
  await expect(scope.locator(".v-progress-linear--active")).toHaveCount(0, { timeout: 120000 });
  await expect(scope.locator(".v-input--error")).toHaveCount(0, { timeout: 60000 });
}

/** Unggah lewat tombol "Pilih Dokumen", buka pratinjau, lalu kembali ke form. */
async function unggahDanLihatDokumen(page, tombolPilihDokumen) {
  const namaFile = FILE_RENCANA_TEKNIS.split("/").pop();
  const fileChooser = page.waitForEvent("filechooser", { timeout: 30000 });
  await tombolPilihDokumen.click();
  await (await fileChooser).setFiles(FILE_RENCANA_TEKNIS);
  await expect(page.getByText(namaFile, { exact: false }).first()).toBeVisible({ timeout: 120000 });

  await page.getByRole("button", { name: "Lihat Dokumen" }).last().click();
  const tombolKembali = page.getByRole("button", { name: "Kembali" }).last();
  await tombolKembali.click({ timeout: 120000 });
  // Panel pratinjau bukan v-overlay, jadi ditunggu lewat tombol Kembali yang hilang.
  await expect(tombolKembali).toHaveCount(0, { timeout: 60000 });
}

/** Tutup popup informasi ("Mengerti"/"Lanjutkan"/"OK") bila sedang terbuka. */
async function tutupDialogSekali(page) {
  const tombol = page
    .locator(".v-overlay--active")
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

/**
 * Popup "PENYESUAIAN KBLI 2020 KE KBLI 2025" muncul beberapa detik setelah KBLI
 * dipilih, jadi ditunggu eksplisit. Bila tidak muncul, lanjut tanpa menunggu lama.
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

/** Parse angka rupiah/luas Indonesia: "2.235,68" -> 2235.68 */
function parseAngkaDesimal(teks) {
  return Number(teks.trim().replace(/\./g, "").replace(",", "."));
}

/** Ambil "Luas lahan dimohon/disetujui: <angka> MÂ²" dari sebuah teks. */
function ambilLuasLahan(teks, label) {
  const pola = new RegExp(`${label}\\s*:?\\s*([\\d.]+(?:,\\d+)?)`, "i");
  const hasil = teks.match(pola);
  return hasil ? parseAngkaDesimal(hasil[1]) : NaN;
}

/**
 * Khusus skenario RDTR: setelah "Tambah Bidang Usaha" muncul dialog sukses
 * "RDTR Diizinkan" (tombol "OK") yang menutupi seluruh form sampai ditutup, dan
 * tidak ada di skenario NonRDTR.
 *
 * Validasi: popup wajib memuat Luas lahan dimohon & Luas lahan disetujui, serta
 * luas disetujui tidak boleh melebihi luas dimohon.
 */
async function tutupRdtrDiizinkanDanValidasiLuas(page, timeout = 180000) {
  const dialog = page.getByText("RDTR Diizinkan", { exact: false }).first();
  await expect(dialog).toBeVisible({ timeout });

  const overlay = page.locator(".v-overlay--active").last();
  const teksPopup = (await overlay.innerText()).replace(/\s+/g, " ");

  const luasDimohon = ambilLuasLahan(teksPopup, "Luas lahan dimohon");
  const luasDisetujui = ambilLuasLahan(teksPopup, "Luas lahan disetujui");

  expect(Number.isNaN(luasDimohon), `Luas lahan dimohon tidak terbaca pada popup: "${teksPopup}"`).toBe(false);
  expect(Number.isNaN(luasDisetujui), `Luas lahan disetujui tidak terbaca pada popup: "${teksPopup}"`).toBe(false);
  expect(luasDimohon).toBeGreaterThan(0);
  expect(luasDisetujui, `Luas disetujui tidak boleh > luas dimohon (${luasDisetujui} > ${luasDimohon})`).toBeLessThanOrEqual(luasDimohon);

  await overlay.getByRole("button", { name: "OK", exact: true }).last().click({ force: true });
  await expect(dialog).toBeHidden({ timeout: 60000 });
  return { luasDimohon, luasDisetujui };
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

/** Ambil isi dokumen PDF yang sedang dipratinjau di <iframe title="pdf preview">. */
async function ambilTeksPratinjauPdf(page) {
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
  return ekstrakTeksPdf(Buffer.from(base64, "base64"));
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

test("Positive Case: RDTR", async ({ page }) => {
  // Validasi RDTR dan proses permohonan bisa berjalan lama.
  test.setTimeout(420_000);

  await login(page, { environment: "staging", zoomOut: true });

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

  // Ringkasan lokasi di panel kiri ikut membuktikan skenario terpilih benar.
  await expect(page.getByText(`Darat - ${NAMA_LOKASI_TEST}`, { exact: false }).first()).toBeVisible({ timeout: 60000 });

  // Obvitnas dan PSN dijawab "Tidak"; pertanyaan PSN baru dirender setelah data wilayah selesai dimuat.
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

  // ===== [2] Jenis Kegiatan & Bidang Usaha =====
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
  await expect(tombolTambahBidangUsaha).toBeEnabled({ timeout: 120000 });
  await aksiTahanDialog(page, () => tombolTambahBidangUsaha.click({ timeout: 10000 }));

  // Lokasi RDTR memunculkan dialog sukses "RDTR Diizinkan" (tombol OK) yang menutupi
  // form sampai ditutup. Validasi RDTR berjalan di server, jadi dialog ditunggu eksplisit.
  await tutupRdtrDiizinkanDanValidasiLuas(page);

  const barisBidangUsaha = page.getByRole("row").filter({ hasText: KBLI_TEST }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 60000 });
  await expect(barisBidangUsaha).toContainText(RUANG_LINGKUP_TEST, { timeout: 60000 });

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran/ }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await aksiTahanDialog(page, async () => {
    await namaUsaha.click({ timeout: 10000 });
    await namaUsaha.fill(NAMA_USAHA_TEST, { timeout: 10000 });
  });
  await expect(namaUsaha).toHaveValue(NAMA_USAHA_TEST, { timeout: 60000 });

  // Jalur RDTR tidak menanyakan penguasaan lahan (tidak ada blok Penguasaan Lahan).

  // Step 2 -> 3 memicu proses proyek di server: spinner aktif dan tombol tertutup
  // overlay, sehingga click() di-retry berkali-kali dan terasa loading lama.
  await tungguUploadSelesai(page);
  await expect(tombolSelanjutnya).toBeVisible({ timeout: 60000 });
  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 180000 });
  await tombolSelanjutnya.click({ timeout: 120000 });

  // ===== [3] Data Bangunan =====
  // RDTR selalu meminta Rencana Teknis; blok ini wajib diisi sebelum "Proses".
  const headingRencanaTeknis = page.getByRole("heading", { name: "Rencana Teknis Bangunan/Rencana Induk Kawasan", exact: true });
  await expect(headingRencanaTeknis).toBeVisible({ timeout: 180000 });
  const grupRencanaTeknis = headingRencanaTeknis.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
  await unggahDanLihatDokumen(page, grupRencanaTeknis.getByRole("button", { name: "Pilih Dokumen" }));
  await tungguUploadSelesai(page);

  // Membutuhkan bangunan baru -> Status Bangunan + rencana jumlah/lantai/luas wajib diisi.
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
  await expect(tombolProses).toBeVisible({ timeout: 60000 });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // RDTR langsung Terbit: tidak ada modal Pernyataan 7 poin, jadi tidak ditangani.

  // ===== Detail Perizinan =====
  await page.waitForURL(/detail-kegiatan/i, { timeout: 180000 });
  await expect(page.getByText("Detail Perizinan", { exact: true }).first()).toBeVisible({ timeout: 120000 });

  const tabPersyaratanDasar = page.getByRole("tab", { name: "Persyaratan Dasar", exact: true });
  await expect(tabPersyaratanDasar).toBeVisible({ timeout: 60000 });
  await expect(tabPersyaratanDasar).toHaveAttribute("aria-selected", "true", { timeout: 60000 });

  // ===== Verifikasi Dokumen Terbit =====
  // Skenario RDTR menghasilkan Konfirmasi KKPR yang langsung Terbit (bukan antre verifikasi).
  const barisDokumen = page.getByRole("row").filter({ hasText: "Konfirmasi KKPR (Utama)" }).first();
  await expect(barisDokumen).toBeVisible({ timeout: 180000 });
  await expect(barisDokumen).toContainText("Terbit", { timeout: 60000 });
  await expect(barisDokumen.getByText(/I-\d{10,}/).first()).toBeVisible({ timeout: 60000 });

  // Unduh membuka pratinjau dokumen Konfirmasi KKPR.
  const tombolUnduh = barisDokumen.getByRole("button", { name: "Unduh" });
  await expect(tombolUnduh).toBeVisible({ timeout: 60000 });
  await tombolUnduh.click();

  // ===== Validasi Isi Dokumen Konfirmasi KKPR =====
  const teksPratinjau = await ambilTeksPratinjauPdf(page);
  expect(teksPratinjau).toMatch(/Konfirmasi Kesesuaian Kegiatan Pemanfaatan Ruang/i);
  await page.waitForTimeout(3000);

  const tombolKembaliPratinjau = page.getByRole("button", { name: "Kembali" }).last();
  await expect(tombolKembaliPratinjau).toBeVisible({ timeout: 120000 });
  await page.screenshot({ path: "test-results/screenshot-rdtr-konfirmasi-kkpr.png", fullPage: true });
  await tombolKembaliPratinjau.click({ timeout: 60000 });
  await expect(tombolKembaliPratinjau).toHaveCount(0, { timeout: 60000 });
});




