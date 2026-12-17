import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";

/**
 * PB (Perizinan Berusaha) untuk proyek skenario KEK — dari wizard Data Usaha
 * sampai **NIB terbit**.
 *
 * Prasyarat (di luar spec ini):
 * - Proyek sudah dibuat dan **PD/KKPR sudah terbit** (baris PKKPR pada tab
 *   "Persyaratan Dasar" berstatus terbit). Tanpa PD terbit, tombol "Lanjut"
 *   pada tab "Perizinan Berusaha" tidak membuka wizard.
 * - Proyek diambil dari env `PB_ID_PROYEK` (wajib) atau `PB_NAMA_USAHA`
 *   (dicari pada daftar Kegiatan Usaha).
 *
 * Alur yang direkam dari run manual (10–11 Des 2026, KBLI 10723):
 *   1. Data Usaha      -> investasi 2.000.000.000, TK 1/1, Modal Sendiri, ekspor Tidak, 1 produk
 *   2. Validasi Risiko -> pilih Parameter (kewenangan) lalu Selanjutnya
 *   3. Perizinan Lingkungan -> Pernyataan Kesanggupan RKL-RPL Rinci + checkbox -> Proses
 *   4. Pemenuhan Persyaratan -> semua syarat disetujui -> Proses -> "Ya, Lanjut"
 *   5. Pernyataan Mandiri -> checkbox -> **Selanjutnya** -> popup PDF (lambat, ±30-60 dtk)
 *      -> tombol **Terbitkan** -> submitPernyataanMandiri + generateNIB
 *   6. Verifikasi: Nomor Induk Berusaha = Terbit
 */

const ID_PROYEK = process.env.PB_ID_PROYEK ?? "";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";

// Nilai Data Usaha yang dipakai pada run manual (total 2.000.000.000).
const NILAI = {
  jangkaWaktu: "12/2027",
  tanah: "1500000000",
  investasiLain: "300000000",
  modalKerja: "200000000",
  penjualanTahunan: "100000000",
  tkiLaki: "1",
  tkiPerempuan: "1",
  produk: "Sirup encer berperisa",
  kapasitas: "100",
  satuan: "Ton",
};

/** Popup PDF pada langkah Pernyataan Mandiri muncul lambat (pernah > 45 detik). */
const TIMEOUT_POPUP_PDF = 150_000;

/** Ambil input nominal berdasarkan label barisnya (id input berubah tiap render). */
function inputDariLabel(page, label) {
  const teks = label.replace(/'/g, "&apos;");
  return page
    .locator(
      `xpath=(//*[self::label or self::span or self::div][normalize-space(text())='${teks}']/following::input[@type="text"])[1]`,
    )
    .first();
}

/** Isi field lalu pastikan nilainya benar-benar masuk (Vuetify memformat ribuan). */
async function isiField(page, input, nilai) {
  await expect(input).toBeVisible({ timeout: 60_000 });
  await input.scrollIntoViewIfNeeded();
  await input.click();
  await input.fill("");
  await input.fill(nilai);
  const digit = nilai.replace(/\D/g, "");
  await expect
    .poll(async () => (await input.inputValue()).replace(/\D/g, ""), { timeout: 30_000 })
    .toBe(digit);
}

/**
 * Isi input teks berdasarkan label yang tampil di barisnya.
 * Dipakai untuk label yang teksnya dipecah ke beberapa elemen (contains di XPath gagal),
 * jadi pencarian dilakukan lewat DOM: naik dari input sampai ketemu ancestor berisi label.
 */
async function isiFieldByLabel(page, teks, nilai) {
  const handle = await page.evaluateHandle((label) => {
    const inputs = [...document.querySelectorAll('input[type="text"]')].filter(
      (i) => i.offsetWidth > 0,
    );
    let terbaik = null;
    let panjangTerbaik = Infinity;
    for (const input of inputs) {
      let el = input.parentElement;
      let depth = 0;
      while (el && depth < 10) {
        const isi = el.innerText || "";
        if (isi.includes(label)) {
          // Ancestor terkecil = baris milik label itu sendiri, bukan kontainer gabungan.
          if (isi.length < panjangTerbaik) {
            panjangTerbaik = isi.length;
            terbaik = input;
          }
          break;
        }
        el = el.parentElement;
        depth += 1;
      }
    }
    return terbaik;
  }, teks);

  const input = handle.asElement();
  if (!input) throw new Error(`Input untuk label "${teks}" tidak ditemukan`);
  await input.scrollIntoViewIfNeeded();
  await input.click();
  await input.fill("");
  await input.fill(nilai);
  const digit = nilai.replace(/\D/g, "");
  await expect
    .poll(async () => (await input.inputValue()).replace(/\D/g, ""), { timeout: 30_000 })
    .toBe(digit);
}

/** Pilih satu opsi dari combobox Vuetify berdasarkan teks opsi. */
async function pilihOpsi(page, combobox, teksOpsi) {
  await expect(combobox).toBeVisible({ timeout: 60_000 });
  await combobox.click();
  const opsi = page
    .locator(".v-overlay--active [role='option'], .v-overlay--active .v-list-item")
    .filter({ hasText: teksOpsi })
    .first();
  await expect(opsi).toBeVisible({ timeout: 30_000 });
  await opsi.click();
}

/** Hapus semua baris Produk/Jasa (ikon tempat sampah di kolom Aksi). */
async function hapusSemuaProduk(page) {
  for (let i = 0; i < 10; i += 1) {
    const baris = page.getByRole("row").filter({ hasText: "Ton" });
    if ((await baris.count()) === 0) return;
    const tombol = baris.last().getByRole("button");
    const jumlah = await tombol.count();
    if (jumlah === 0) return;
    await tombol.nth(jumlah - 1).click({ force: true });
    await page.waitForTimeout(1200);
    const konfirmasi = page.getByRole("button", { name: /^(Ya|Hapus|OK)$/ }).last();
    if (await konfirmasi.isVisible().catch(() => false)) await konfirmasi.click();
    await page.waitForTimeout(800);
  }
}

/** Dialog "Peringatan" (mis. kewajiban tenaga kerja disabilitas) punya tombol Lanjut sendiri. */
async function tutupPeringatan(page) {
  const dialog = page.locator(".v-dialog:visible").last();
  if (!(await dialog.isVisible().catch(() => false))) return false;
  const tombol = dialog.getByRole("button", { name: /^Lanjut$/ }).first();
  if (!(await tombol.isVisible().catch(() => false))) return false;
  await tombol.click();
  await page.waitForTimeout(2000);
  return true;
}

/**
 * Klik tombol aksi di bagian bawah form.
 * Label tombol sering berakhiran panah ("Selanjutnya >"), jadi pencocokan memakai
 * regex dan elemen terakhir (tombol aksi bawah, bukan tombol stepper).
 */
async function klikTombol(page, nama, timeout = 60_000) {
  const pola = typeof nama === "string" ? new RegExp(`^${nama}$`) : nama;
  const tombol = page.getByRole("button", { name: pola }).last();
  await expect(tombol).toBeVisible({ timeout });
  await expect(tombol).toBeEnabled({ timeout });
  await tombol.click();
}

/** Dialog konfirmasi "Yakin ..." -> "Ya, Lanjut". */
async function konfirmasiJikaMuncul(page) {
  const tombol = page.getByRole("button", { name: "Ya, Lanjut" }).first();
  const muncul = await tombol
    .waitFor({ state: "visible", timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (muncul) await tombol.click();
  return muncul;
}

/**
 * Centang satu checkbox berdasarkan teks labelnya.
 * `check()` gagal pada input Vuetify (transparan, handler di wrapper), jadi
 * kontrol diklik lewat DOM: klik label, fallback ke elemen input-nya.
 */
async function centangLabel(page, teks) {
  const kontrol = page
    .locator('.v-selection-control:has(label)')
    .filter({ hasText: teks })
    .last();
  const input = kontrol.locator('input[type="checkbox"]').first();

  if (await input.isChecked().catch(() => false)) return;

  await kontrol.click({ force: true });
  if (!(await input.isChecked().catch(() => false))) {
    await page.getByText(teks, { exact: true }).last().click({ force: true });
  }
  if (!(await input.isChecked().catch(() => false))) {
    await input.evaluate((el) => el.click());
  }
  await expect(input).toBeChecked({ timeout: 30_000 });
}

/** Pilih radio dengan cara yang sama seperti checkbox. */
async function pilihRadio(page, teks) {
  const kontrol = page
    .locator('.v-selection-control:has(label)')
    .filter({ hasText: teks })
    .last();
  const input = kontrol.locator('input[type="radio"]').first();

  if (await input.isChecked().catch(() => false)) return;
  await kontrol.click({ force: true });
  if (!(await input.isChecked().catch(() => false))) {
    await input.evaluate((el) => el.click());
  }
  await expect(input).toBeChecked({ timeout: 30_000 });
}

/** Centang semua checkbox yang sedang tampil (pernyataan/persyaratan). */
async function centangSemua(page) {
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('input[type="checkbox"]')]
      .filter((e) => e.offsetWidth > 0)
      .map((e) => e.id),
  );
  for (const id of ids) {
    const input = page.locator(`#${id}`);
    if (await input.isChecked().catch(() => false)) continue;
    const kontrol = input.locator('xpath=ancestor::div[contains(@class,"v-selection-control")][1]');
    if (await kontrol.count()) await kontrol.first().click({ force: true });
    if (!(await input.isChecked().catch(() => false))) {
      await input.evaluate((el) => el.click());
    }
    await expect(input).toBeChecked({ timeout: 30_000 });
  }
  return ids.length;
}

async function bukaWizardPb(page) {
  // beranda-stg punya sesi sendiri: harus dibuka lewat menu dari perizinan-stg,
  // kalau di-goto langsung akan dipantulkan ke ui-login.
  const menuPerizinan = page.getByText(" Perizinan Berusaha ", { exact: true });
  await expect(menuPerizinan).toBeVisible({ timeout: 60_000 });
  await menuPerizinan.click();
  await page.getByText("Kelola Usaha").click();

  const menuKegiatanUsaha = page.getByText("Kegiatan Usaha", { exact: true }).first();
  await expect(menuKegiatanUsaha).toBeVisible({ timeout: 60_000 });
  await menuKegiatanUsaha.click();
  await page.waitForURL(/beranda-stg\.oss\.go\.id/, { timeout: 120_000 });

  // URL beranda muncul lebih dulu daripada sesinya; kalau langsung di-goto,
  // aplikasi memantulkan ke ui-login. Beranda menandai sesi lewat localStorage.isLoggedIn.
  await page.waitForFunction(() => Boolean(localStorage.getItem("isLoggedIn")), null, {
    timeout: 120_000,
  });

  await page.goto(`https://beranda-stg.oss.go.id/detail-kegiatan?id_proyek=${ID_PROYEK}`, {
    waitUntil: "domcontentloaded",
  });

  const tabPb = page.locator('[data-testid*="tab-label"]', { hasText: "Perizinan Berusaha" }).first();
  await expect(tabPb).toBeVisible({ timeout: 120_000 });
  await tabPb.click();

  await klikTombolAman(page, "Lanjut");
  // Wizard selalu dimuat ulang penuh lewat route /data-kegiatan-usaha.
  await page.waitForURL(/data-kegiatan-usaha/, { timeout: 120_000 });
}

/**
 * Tombol "Lanjut" pada tab Perizinan Berusaha hanya aktif kalau PD/KKPR sudah terbit.
 * Kalau masih disabled, spec berhenti dengan pesan yang jelas (bukan timeout 2 menit).
 */
async function klikTombolAman(page, nama) {
  const tombol = page.getByRole("button", { name: nama, exact: true }).first();
  await expect(tombol).toBeVisible({ timeout: 120_000 });
  if (await tombol.isDisabled()) {
    throw new Error(
      `Tombol "${nama}" masih disabled pada proyek ${ID_PROYEK}. ` +
        "Prasyarat PB belum terpenuhi: PD/KKPR harus terbit dulu (status_respon 58).",
    );
  }
  await tombol.click();
}

/** Kenali langkah wizard yang sedang aktif dari teks halaman. */
async function deteksiLangkah(page) {
  return page.evaluate(() => {
    const t = document.body.innerText || "";
    if (/Nomor Induk Berusaha/.test(t) && /Terbit/.test(t)) return "selesai";
    if (/Pernyataan Mandiri Kesediaan Memenuhi Standar Usaha/.test(t)) return "mandiri";
    if (/Pernyataan Kesanggupan Pemenuhan RKL-RPL Rinci/.test(t)) return "lingkungan";
    if (/Data Investasi/.test(t)) return "dataUsaha";
    if (/Tingkat Risiko/.test(t)) return "risiko";
    if (/Wajib dibaca dan disetujui/.test(t)) return "persyaratan";
    return "lain";
  });
}

async function daftarError(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll(".v-input--error, .v-messages__message")]
      .map((e) => (e.innerText || "").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 8),
  );
}

/** Langkah 1. Data Usaha — investasi, pembiayaan, ekspor, tenaga kerja, produk. */
async function isiDataUsaha(page) {
  // Jangka waktu: month picker, bukan input bebas. Bulan berjalan ditolak, pakai Des tahun depan.
  const jangkaWaktu = page.locator('input[placeholder="MM/YYYY"]').first();
  await expect(jangkaWaktu).toBeVisible({ timeout: 60_000 });
  if (!/\d{2}\/\d{4}/.test(await jangkaWaktu.inputValue())) {
    await jangkaWaktu.click();
    const picker = page.locator(".v-overlay--active").last();
    await expect(picker).toBeVisible({ timeout: 30_000 });
    await picker.locator("button").filter({ hasText: /^\d{4}$/ }).first().click();
    await picker.locator("button").filter({ hasText: /^2027$/ }).first().click();
    await page.keyboard.press("Escape");
    await expect(jangkaWaktu).toHaveValue(/12\/2027/, { timeout: 30_000 });
  }

  await isiField(page, inputDariLabel(page, "Pembelian dan Pematangan Tanah"), NILAI.tanah);
  await isiField(page, inputDariLabel(page, "Investasi Lain-lain"), NILAI.investasiLain);
  await isiField(page, inputDariLabel(page, "Modal Kerja 3 Bulan"), NILAI.modalKerja);
  // Wajib > 0, kalau kosong muncul "Tidak boleh 0" dan Selanjutnya menolak.
  await isiFieldByLabel(page, "Hasil Penjualan Tahunan", NILAI.penjualanTahunan);

  await expect(page.getByText("Rp2.000.000.000", { exact: false }).first()).toBeVisible({ timeout: 30_000 });

  // Sumber pembiayaan wajib minimal satu (kalau kosong muncul "Wajib diisi" 4x).
  await centangLabel(page, "Modal Sendiri");
  await pilihRadio(page, "Tidak");

  await isiField(page, inputDariLabel(page, "Tenaga Kerja Indonesia (Laki-laki)"), NILAI.tkiLaki);
  await isiField(page, inputDariLabel(page, "Tenaga Kerja Indonesia (Perempuan)"), NILAI.tkiPerempuan);

  await pastikanSatuProduk(page);
  await tutupPeringatan(page);

  const err = await daftarError(page);
  if (err.length) console.log("[pb] error sebelum Selanjutnya:", JSON.stringify(err));

  await klikTombol(page, /^Selanjutnya/);
  await page.waitForTimeout(5000);
}

/** Produk/Jasa: bersihkan baris lama (kapasitas 0 memblokir validasi), lalu tambah satu. */
async function pastikanSatuProduk(page) {
  await hapusSemuaProduk(page);

  await klikTombol(page, "Tambah Produk/Jasa");
  const dialog = page.locator(".v-dialog:visible").last();
  await expect(dialog).toBeVisible({ timeout: 30_000 });

  const comboboxProduk = dialog.getByRole("combobox").first();
  await comboboxProduk.click();
  await comboboxProduk.pressSequentially(NILAI.produk, { delay: 80 });
  const opsiProduk = page
    .locator(".v-overlay--active [role='option'], .v-overlay--active .v-list-item")
    .filter({ hasText: NILAI.produk })
    .first();
  await expect(opsiProduk).toBeVisible({ timeout: 60_000 });
  await opsiProduk.click();

  const inputKapasitas = dialog.locator('input[placeholder="0"]').first();
  await inputKapasitas.fill(NILAI.kapasitas);
  await expect
    .poll(async () => (await inputKapasitas.inputValue()).replace(/\D/g, ""), { timeout: 30_000 })
    .toBe(NILAI.kapasitas);

  const comboboxSatuan = dialog.getByPlaceholder("Satuan").first();
  await comboboxSatuan.click();
  const opsiSatuan = page
    .locator(".v-overlay--active [role='option'], .v-overlay--active .v-list-item")
    .filter({ hasText: new RegExp(`^${NILAI.satuan}$`) })
    .first();
  await expect(opsiSatuan).toBeVisible({ timeout: 30_000 });
  await opsiSatuan.click();

  await klikTombol(page, "Simpan");
  await expect(dialog).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("row").filter({ hasText: NILAI.produk }).first()).toContainText(
    NILAI.kapasitas,
    { timeout: 30_000 },
  );
}

/** Langkah 2. Validasi Risiko — pilih Parameter kewenangan lalu Selanjutnya. */
async function isiValidasiRisiko(page) {
  const comboboxParameter = page.getByRole("combobox").last();
  // Teks opsi di UI: "Lokasi industrinya berada pada Kabupaten/ Kota bersangkutan".
  await pilihOpsi(page, comboboxParameter, /Kabupaten\s*\/\s*Kota/);
  await klikTombol(page, /^Selanjutnya/);
  await page.waitForTimeout(6000);
}

/** Langkah 3. Perizinan Lingkungan — Pernyataan RKL-RPL Rinci (risiko Menengah Tinggi). */
async function prosesLingkungan(page) {
  await centangSemua(page);
  await klikTombol(page, /^Proses$/);
  await konfirmasiJikaMuncul(page);
  await page.waitForTimeout(8000);
}

/** Langkah 5. Pemenuhan Persyaratan — semua syarat/kewajiban disetujui. */
async function prosesPersyaratan(page) {
  await centangSemua(page);
  await klikTombol(page, /^Proses$/);
  await konfirmasiJikaMuncul(page);
  await page.waitForTimeout(8000);
}

/** Langkah 4. Pernyataan Mandiri — Selanjutnya membuka popup PDF lambat, lalu Terbitkan. */
async function prosesMandiri(page) {
  await centangSemua(page);
  await klikTombol(page, /^Selanjutnya/);

  const popup = page.locator(".v-dialog:visible").last();
  await expect(popup).toBeVisible({ timeout: TIMEOUT_POPUP_PDF });

  const tombolTerbitkan = popup.getByRole("button", { name: "Terbitkan" }).first();
  await expect(tombolTerbitkan).toBeEnabled({ timeout: TIMEOUT_POPUP_PDF });
  await tombolTerbitkan.click();
  await page.waitForTimeout(15000);
}

test("Positive Case: PB KEK sampai NIB terbit", async ({ page }) => {
  test.setTimeout(1_500_000);
  expect(ID_PROYEK, "PB_ID_PROYEK belum diisi (contoh: R-2026...)").not.toBe("");

  await login(page, { environment: "staging", zoomOut: 0.8 }); // screenshot: zoom 80%
  await bukaWizardPb(page);

  // Wizard bisa dibuka di langkah mana pun (data tersimpan per langkah), jadi
  // langkah dikenali dari isi halaman lalu diproses berurutan sampai NIB terbit.
  for (let putaran = 0; putaran < 14; putaran += 1) {
    const langkah = await deteksiLangkah(page);
    console.log(`[pb] putaran ${putaran + 1}: langkah = ${langkah}`);

    if (langkah === "selesai") break;
    if (langkah === "dataUsaha") await isiDataUsaha(page);
    else if (langkah === "risiko") await isiValidasiRisiko(page);
    else if (langkah === "lingkungan") await prosesLingkungan(page);
    else if (langkah === "persyaratan") await prosesPersyaratan(page);
    else if (langkah === "mandiri") await prosesMandiri(page);
    else {
      // Setelah satu langkah diproses, OSS kembali ke tab Perizinan Berusaha dan
      // menyisakan tombol "Lanjut" untuk melanjutkan sisa langkah.
      const lanjut = page.getByRole("button", { name: "Lanjut", exact: true }).first();
      if (await lanjut.isVisible().catch(() => false)) {
        await lanjut.click();
        await page.waitForTimeout(8000);
      } else {
        await page.waitForTimeout(5000);
      }
    }
  }

  // ===== Verifikasi: NIB terbit =====
  await page.goto(`https://beranda-stg.oss.go.id/detail-kegiatan?id_proyek=${ID_PROYEK}`, {
    waitUntil: "domcontentloaded",
  });
  const tabPb = page.locator('[data-testid*="tab-label"]', { hasText: "Perizinan Berusaha" }).first();
  await expect(tabPb).toBeVisible({ timeout: 120_000 });
  await tabPb.click();

  const barisNib = page.getByRole("row").filter({ hasText: "Nomor Induk Berusaha" }).first();
  await expect(barisNib).toBeVisible({ timeout: 180_000 });
  await expect(barisNib).toContainText("Terbit", { timeout: 180_000 });
});
