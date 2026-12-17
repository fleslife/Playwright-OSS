/**
 * KKPR Darat - scenario Mikro (Usaha Mikro, KBLI 56101, lokasi Automation_Darat_Mikro).
 *
 * Alur: step 1 Data Lokasi Usaha (tanpa pertanyaan UUCK) -> step 2 Kegiatan Usaha Utama
 * + KBLI 56101 + ruang lingkup "Rumah / Warung Makan" + Nama Usaha (tanpa pertanyaan
 * Penguasaan Lahan) -> step 3 Pernyataan Mandiri (checkbox + dokumen PDF Surat
 * Pernyataan) -> Proses -> Detail Perizinan dengan dokumen berstatus "Terbit Otomatis"
 * dan aksi "Unduh".
 *
 * Perbedaan utama dari scenario lain: step 3 hanya berisi checkbox pernyataan dan
 * pratinjau dokumen PDF "SURAT PERNYATAAN KEGIATAN USAHA MIKRO TERKAIT TATA RUANG".
 * Tombol "Kembali" pada pratinjau harus diuji (kembali ke form), lalu "Proses" dibuka
 * ulang dan dilanjutkan dari pratinjau yang sama.
 */
import { test, expect } from "@playwright/test";
import { login } from "../helpers/login.js";
import { inflateSync } from "node:zlib";

/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 03122026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_LOKASI_TEST = "Automation_Darat_Mikro";
const PROVINSI_LOKASI_TEST = "DKI Jakarta";
const NAMA_USAHA_TEST = `AutomationTest Mikro ${tanggalDdmmyyyy()}`;
const KBLI_TEST = "56101";
const RUANG_LINGKUP_TEST = /Rumah\s*\/\s*Warung\s*Makan/;
const JUDUL_SURAT_PERNYATAAN = /SURAT\s+PERNYATAAN\s+KEGIATAN\s+USAHA\s+MIKRO\s+TERKAIT\s+TATA\s+RUANG/i;

/**
 * Popup informasi "PENYESUAIAN KBLI 2020 KE KBLI 2025" muncul setelah KBLI 2020
 * dipilih dan menutupi form, sehingga harus ditutup sebelum langkah berikutnya.
 */
async function tutupPopupPenyesuaianKbli(page, timeout = 20000) {
  const popup = page.getByText("PENYESUAIAN KBLI 2020 KE KBLI 2025", { exact: false }).first();
  const muncul = await popup
    .waitFor({ state: "visible", timeout })
    .then(() => true)
    .catch(() => false);
  if (muncul) {
    await page.getByRole("button", { name: "Mengerti" }).last().click();
    await expect(popup).toHaveCount(0, { timeout: 60000 });
  }
}

/**
 * Rentang byte body stream. Isi stream PDF bersifat biner dan sering memuat teks
 * seperti "9 0 obj" sehingga pencarian objek harus melewati rentang ini.
 */
function rentangStreamTerlarang(sumber) {
  const rentang = [];
  const pola = /(?:^|[^d])stream(?:\r\n|\n|\r)?/g;
  let match;

  while ((match = pola.exec(sumber))) {
    const akhir = sumber.indexOf("endstream", match.index + match[0].length);
    if (akhir < 0) break;
    rentang.push([match.index, akhir]);
    pola.lastIndex = akhir;
  }

  return rentang;
}

/** Cari badan objek `nomor 0 obj ... endobj` di luar body stream. */
function cariObjek(sumber, nomor, terlarang) {
  const pola = new RegExp(`(?:^|[\\n\\r])${nomor}\\s+0\\s+obj`, "g");
  let match;

  while ((match = pola.exec(sumber))) {
    if (terlarang.some(([awal, akhir]) => match.index >= awal && match.index <= akhir)) continue;
    const awal = match.index + match[0].length;
    const akhir = sumber.indexOf("endobj", awal);
    return { awal, akhir: akhir < 0 ? sumber.length : akhir };
  }

  return null;
}

/** Ambil isi stream milik sebuah objek, di-inflate bila memakai FlateDecode. */
function ambilStream(buffer, sumber, objek) {
  const indeks = sumber.indexOf("stream", objek.awal);
  if (indeks < 0 || indeks > objek.akhir) return null;

  let mulai = indeks + "stream".length;
  if (sumber[mulai] === "\r") mulai += 1;
  if (sumber[mulai] === "\n") mulai += 1;

  const akhir = sumber.indexOf("endstream", mulai);
  if (akhir < 0) return null;

  const mentah = buffer.subarray(mulai, akhir);
  try {
    return inflateSync(mentah).toString("latin1");
  } catch {
    return mentah.toString("latin1");
  }
}

/** Parse CMap ToUnicode (bfrange array maupun bfrange rentang) menjadi peta CID -> karakter. */
function parseCMap(teks) {
  const peta = new Map();
  const keKarakter = (hex) => String.fromCharCode(parseInt(hex, 16));

  for (const m of teks.matchAll(/<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*\[([\s\S]*?)\]/g)) {
    const mulai = parseInt(m[1], 16);
    const daftar = [...m[3].matchAll(/<([0-9A-Fa-f]+)>/g)];
    daftar.forEach(([, hex], geser) => peta.set(mulai + geser, keKarakter(hex)));
  }
  for (const m of teks.matchAll(/<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>/g)) {
    const mulai = parseInt(m[1], 16);
    const selesai = parseInt(m[2], 16);
    const tujuan = parseInt(m[3], 16);
    for (let kode = mulai; kode <= selesai && !peta.has(kode); kode += 1) {
      peta.set(kode, String.fromCharCode(tujuan + (kode - mulai)));
    }
  }

  return peta;
}

/**
 * Ambil teks dari stream konten PDF (setelah dekompresi FlateDecode). Dokumen dari
 * server memakai font Type0/Identity-H sehingga glyph ditulis sebagai CID hex
 * `<0001> Tj` dan harus diterjemahkan lewat CMap /ToUnicode tiap font.
 */
function ekstrakTeksPdf(buffer) {
  const sumber = buffer.toString("latin1");
  const terlarang = rentangStreamTerlarang(sumber);

  const petaFont = new Map();
  for (const m of sumber.matchAll(/\/(F\d+)\s+(\d+)\s+0\s+R/g)) {
    if (terlarang.some(([awal, akhir]) => m.index >= awal && m.index <= akhir)) continue;
    const objekFont = cariObjek(sumber, Number(m[2]), terlarang);
    if (!objekFont) continue;

    const rujukan = sumber.slice(objekFont.awal, objekFont.akhir).match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
    if (!rujukan) continue;

    const objekCMap = cariObjek(sumber, Number(rujukan[1]), terlarang);
    if (!objekCMap) continue;

    petaFont.set(m[1], parseCMap(ambilStream(buffer, sumber, objekCMap) ?? ""));
  }

  const potongan = [];
  for (const m of sumber.matchAll(/\/Contents\s*(\[[^\]]*\]|\d+\s+0\s+R)/g)) {
    if (terlarang.some(([awal, akhir]) => m.index >= awal && m.index <= akhir)) continue;

    for (const ref of m[1].matchAll(/(\d+)\s+0\s+R/g)) {
      const objekIsi = cariObjek(sumber, Number(ref[1]), terlarang);
      const isi = objekIsi && ambilStream(buffer, sumber, objekIsi);
      if (!isi) continue;

      let peta = new Map();
      const dekode = (hex) => {
        let hasil = "";
        for (let i = 0; i + 4 <= hex.length; i += 4) {
          hasil += peta.get(parseInt(hex.slice(i, i + 4), 16)) ?? "";
        }
        return hasil;
      };

      for (const token of isi.matchAll(/\/(F\d+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]+)>\s*Tj|\[([^\]]*)\]\s*TJ/g)) {
        if (token[1]) {
          peta = petaFont.get(token[1]) ?? new Map();
          continue;
        }
        if (token[2]) {
          potongan.push(dekode(token[2]));
          continue;
        }
        for (const bagian of token[3].matchAll(/<([0-9A-Fa-f]+)>/g)) potongan.push(dekode(bagian[1]));
      }
    }
  }

  return potongan.join("").replace(/\s+/g, " ").trim();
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

/** Validasi wording judul dokumen Surat Pernyataan pada pratinjau PDF. */
async function validasiJudulSuratPernyataan(page) {
  const teksPratinjau = await ambilTeksPratinjauPdf(page);
  expect(teksPratinjau, "Judul dokumen Surat Pernyataan tidak ditemukan pada PDF").toMatch(JUDUL_SURAT_PERNYATAAN);
}

test("Positive Case: Mikro", async ({ page }) => {
  // Proses permohonan dan pembukaan pratinjau PDF berjalan lama di staging.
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
  await expect(page.getByText("Detail Lahan", { exact: false }).first()).toBeVisible({ timeout: 60000 });

  // Step 1 scenario Mikro tidak menanyakan perizinan berusaha yang berlaku efektif (UUCK).
  await expect(page.getByText("Berlaku Efektif", { exact: false })).toHaveCount(0);

  // Obvitnas dan PSN dijawab "Tidak".
  const radioTidakList = page.getByRole("radio", { name: "Tidak" });
  await expect(radioTidakList.first()).toBeVisible({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(0).click();
  await expect(radioTidakList.nth(0)).toBeChecked({ timeout: 60000 });

  await page.getByText("Tidak", { exact: true }).nth(1).click();
  await expect(radioTidakList.nth(1)).toBeChecked({ timeout: 60000 });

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

  // Popup penyesuaian KBLI menutupi form, wajib ditutup sebelum memilih ruang lingkup.
  await tutupPopupPenyesuaianKbli(page);

  await expect(page.getByText(`${KBLI_TEST} - Aktivitas Penyediaan Makanan di Bangunan Tetap`, { exact: false }).first())
    .toBeVisible({ timeout: 90000 });

  const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
  await expect(ruangLingkup).toBeVisible({ timeout: 60000 });
  await expect(ruangLingkup).toBeEnabled({ timeout: 90000 });
  await ruangLingkup.click();
  // Ambil opsi dari overlay yang aktif; dropdown lama bisa tertinggal di DOM.
  const opsiRuangLingkup = page.locator(".v-overlay--active .v-list-item").filter({ hasText: RUANG_LINGKUP_TEST }).first();
  await expect(opsiRuangLingkup).toBeVisible({ timeout: 60000 });
  await opsiRuangLingkup.click({ timeout: 30000 });

  // Notifikasi hijau ketentuan bidang usaha penanaman modal.
  await expect(page.getByText("Ketentuan Bidang Usaha Penanaman Modal Memenuhi Persyaratan", { exact: false }).first())
    .toBeVisible({ timeout: 60000 });

  await page.getByRole("button", { name: "Tambah Bidang Usaha" }).click();

  const barisBidangUsaha = page.getByRole("row").filter({ hasText: KBLI_TEST }).first();
  await expect(barisBidangUsaha).toBeVisible({ timeout: 120000 });
  await expect(barisBidangUsaha).toContainText(/Rumah\s*\/\s*Warung\s*Makan/, { timeout: 60000 });

  const namaUsaha = page.getByRole("textbox", { name: /Contoh\s*:\s*Restoran|Masukan nama usaha/i }).first();
  await expect(namaUsaha).toBeVisible({ timeout: 60000 });
  await namaUsaha.fill(NAMA_USAHA_TEST);
  await expect(namaUsaha).toHaveValue(NAMA_USAHA_TEST, { timeout: 60000 });

  // Step 2 scenario Mikro tidak menanyakan penguasaan lahan.
  await expect(page.getByText("Apakah Anda sudah menguasai lahan", { exact: false })).toHaveCount(0);

  await expect(tombolSelanjutnya).toBeEnabled({ timeout: 60000 });
  await tombolSelanjutnya.click();

  // ===== [3] Pernyataan Mandiri =====
  const judulPernyataan = page.getByText("PERNYATAAN KEGIATAN USAHA MIKRO TERKAIT TATA RUANG", { exact: false }).first();
  await expect(judulPernyataan).toBeVisible({ timeout: 120000 });
  await expect(page.getByRole("heading", { name: "Kesediaan Memenuhi Standar Usaha", exact: true }).first())
    .toBeVisible({ timeout: 60000 });

  // Satu checkbox pernyataan; tanpa dicentang tombol Proses tidak bisa lanjut.
  const teksPernyataan = page
    .getByText("Saya menyatakan pemberian ini dibuat dengan sebenar-benarnya", { exact: false })
    .first();
  await expect(teksPernyataan).toBeVisible({ timeout: 60000 });
  const checkboxPernyataan = page.getByRole("checkbox").first();
  await checkboxPernyataan.scrollIntoViewIfNeeded();
  await checkboxPernyataan.check({ force: true, timeout: 30000 });
  await expect(checkboxPernyataan).toBeChecked({ timeout: 60000 });

  const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();

  // ===== Scenario-1: dokumen tampil, uji tombol "Kembali" =====
  await validasiJudulSuratPernyataan(page);

  const tombolKembali = page.getByRole("button", { name: "Kembali" }).last();
  await expect(tombolKembali).toBeVisible({ timeout: 120000 });
  await tombolKembali.click({ timeout: 60000 });
  await expect(page.locator('iframe[title="pdf preview"]')).toHaveCount(0, { timeout: 60000 });
  // Kembali ke form Pernyataan Mandiri, bukan ke step sebelumnya.
  await expect(judulPernyataan).toBeVisible({ timeout: 60000 });

  // ===== Scenario-2: buka dokumen lagi lalu lanjut "Proses" dari pratinjau =====
  await expect(tombolProses).toBeEnabled({ timeout: 60000 });
  await tombolProses.click();
  await validasiJudulSuratPernyataan(page);

  const tombolProsesPratinjau = page.getByRole("button", { name: "Proses", exact: true }).last();
  await expect(tombolProsesPratinjau).toBeVisible({ timeout: 120000 });
  await tombolProsesPratinjau.click();

  // ===== Detail Perizinan =====
  await page.waitForURL(/detail-kegiatan/i, { timeout: 180000 });
  await expect(page.getByText("Detail Perizinan", { exact: true }).first()).toBeVisible({ timeout: 120000 });

  const tabPersyaratanDasar = page.getByRole("tab", { name: "Persyaratan Dasar", exact: true });
  await expect(tabPersyaratanDasar).toBeVisible({ timeout: 60000 });
  await expect(tabPersyaratanDasar).toHaveAttribute("aria-selected", "true", { timeout: 60000 });

  // ===== Verifikasi dokumen terbit =====
  // Nama lokasi tampil pada baris header tabel, sedangkan baris dokumen hanya memuat
  // nama dokumen + status, jadi lokasi diverifikasi terpisah.
  await expect(page.getByText(NAMA_LOKASI_TEST, { exact: false }).first()).toBeVisible({ timeout: 120000 });

  const barisDokumen = page
    .getByRole("row")
    .filter({ hasText: "Pernyataan Mandiri Skala Mikro" })
    .filter({ hasText: "Terbit Otomatis" })
    .first();
  await expect(barisDokumen).toBeVisible({ timeout: 180000 });

  // ===== Unduh dokumen lalu kembali =====
  const tombolUnduh = barisDokumen.getByRole("button", { name: "Unduh" });
  await expect(tombolUnduh).toBeVisible({ timeout: 60000 });
  await tombolUnduh.click();

  await validasiJudulSuratPernyataan(page);
  await page.screenshot({ path: "test-results/screenshot-mikro-dokumen-terbit.png", fullPage: true });

  const tombolKembaliPratinjau = page.getByRole("button", { name: "Kembali" }).last();
  await expect(tombolKembaliPratinjau).toBeVisible({ timeout: 120000 });
  await tombolKembaliPratinjau.click({ timeout: 60000 });
  await expect(page.locator('iframe[title="pdf preview"]')).toHaveCount(0, { timeout: 60000 });
  await expect(barisDokumen).toBeVisible({ timeout: 60000 });
});