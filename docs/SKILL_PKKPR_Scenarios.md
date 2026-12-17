# Skill: PKKPR / KKPR Automation Scenarios (OSS Darat)

Dokumen ini merangkum scenario otomasi PKKPR/KKPR yang **sudah terbukti lolos**
di repo ini, beserta pola locator dan jebakan yang sudah terverifikasi.

Prasyarat & cara menjalankan Playwright ada di `docs/SKILL_MBR_KKPR_Automation.md`
bagian 1 (perintah `node .\node_modules\@playwright\test\cli.js ...`, bukan `npx`).

---

## 1. Status scenario

| Spec | Environment | KBLI | Status |
| --- | --- | --- | --- |
| `tests/Staging/Darat_KKPR_Penilaian.spec.js` | staging | `56101` | Lolos (terbit via API + verifikasi UI) |
| `tests/Staging/Darat_MBR.spec.js` | staging | `68111v2025` | Lolos |
| `tests/Staging/Darat_Migas.spec.js` | staging | `06100` | Lolos |
| `tests/Staging/Darat_SKPBKI.spec.js` | staging | `15201` | Lolos |
| `tests/Staging/Darat_WIUP_05101.spec.js` | staging | `05101` | Lolos |
| `tests/Staging/Darat_WIUP_06202.spec.js` | staging | `06202` | Lolos |
| `tests/Staging/Darat_PenguasaanLahan_MilikSendiri.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_PenguasaanLahan_NonKondisi.spec.js` | staging | `56101` | Lolos (terbit via API + verifikasi UI) |
| `tests/Staging/Darat_UUCK.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_KEK.spec.js` | staging | `10723` | Lolos |
| `tests/Staging/Darat_IKN.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_KI.spec.js` | staging | `10723` | Lolos |
| `tests/Staging/Darat_KPBPB_Sebagian.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_KPBPB_Seluruh.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_RDTR.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_Kolektif.spec.js` | staging | `56101` | Lolos |
| `tests/Staging/Darat_SatuLini.spec.js` | staging | `15201` + `46413` | Lolos |
| `tests/Staging/Darat_Mikro.spec.js` | staging | `56101` | Lolos |
| `tests/Production/Darat_KKPR_Penilaian.spec.js` | production | `56101` | Lolos |
| `tests/Production/Darat_PenguasaanLahan.spec.js` | production | `56101` | Lolos |

### Belum diimplementasikan (file 0 byte)

`Darat_WIUP_WIUPK`. Jangan diasumsikan sudah berjalan.

### Varian Mikro (KBLI 56101)

`tests/Staging/Darat_Mikro.spec.js` — sudah diverifikasi runtime (chromium, staging).
Perbedaan dari KKPR Penilaian biasa:

1. **Step 1 tanpa pertanyaan UUCK** — cukup pilih lokasi, lalu isi dua pertanyaan
   `Tidak` (Obvitnas, PSN). Jangan meng-assert adanya blok `Berlaku Efektif` > 0.
2. **Step 2 tanpa pertanyaan Penguasaan Lahan** — KBLI `56101` dengan ruang lingkup
   `Rumah / Warung Makan`, lalu langsung isi `Nama Usaha`.
3. **Popup `PENYESUAIAN KBLI 2020 KE KBLI 2025` tetap muncul** (terverifikasi lewat
   screenshot), tapi baru ter-render *setelah* dropdown KBLI ditutup. Bila popup tidak
   ditutup, scrim-nya memblokir dropdown `Ruang Lingkup Kegiatan` dan klik gagal dengan
   error "intercepts pointer events". Jangan hapus penanganan popup ini meskipun popup
   tampak "tidak muncul" pada run cepat.
4. **Step 3 hanya checkbox + pratinjau dokumen.** Judul heading `Pernyataan Mandiri`
   bernama `Kesediaan Memenuhi Standar Usaha` (**typo "Kesediaan" adalah teks asli UI**,
   bukan `Kesiaediaan`). Hanya ada **satu** checkbox dengan label
   `Saya menyatakan pemberian ini dibuat dengan sebenar-benarnya...` dan tombol
   `Proses` (disabled sampai checkbox dicentang). Tidak ada modal Pernyataan 7 poin.
5. **Tombol `Proses` membuka pratinjau PDF** `SURAT PERNYATAAN KEGIATAN USAHA MIKRO
   TERKAIT TATA RUANG` di `iframe[title="pdf preview"]` dengan tombol `Kembali` dan
   `Proses`. Dua skenario diuji berurutan: (a) `Kembali` → form step 3 muncul lagi,
   (b) `Proses` dari pratinjau → lanjut ke Detail Perizinan.
6. **Detail Perizinan**: dokumen `Pernyataan Mandiri Skala Mikro (Utama)` berstatus
   `Terbit Otomatis` dengan aksi `Unduh`. Baris dokumen **tidak** memuat nama lokasi —
   nama lokasi tampil pada baris header tabel, jadi filter baris berdasarkan
   `Pernyataan Mandiri Skala Mikro` + `Terbit Otomatis`, dan verifikasi lokasi terpisah.
   Setelah `Unduh` → validasi judul PDF → `Kembali` → baris dokumen kembali terlihat.

#### Ekstraksi teks PDF pratinjau (Identity-H / Type0)

Dokumen dari server OSS memakai font `Type0` dengan `/Encoding /Identity-H`, sehingga
isi stream konten **tidak** memakai literal `(...) Tj` melainkan CID hex `<0001> Tj`
dengan pergantian font `/F7 12 Tf`. Helper `ekstrakTeksPdf` di `Darat_Mikro.spec.js`
menangani ini dengan langkah:

1. `rentangStreamTerlarang()` — kumpulkan rentang body `stream ... endstream`. Wajib,
   karena byte biner di dalam stream sering memuat teks seperti `9 0 obj` sehingga
   `indexOf` naif akan salah menemukan objek.
2. `cariObjek()` — temukan `N 0 obj ... endobj` di luar rentang terlarang.
3. `parseCMap()` — parse `/ToUnicode` (CMap tidak dikompresi) baik bentuk array
   `bfrange` `<0001> <0010> [<0053> <0055> ...]` maupun bentuk rentang
   `<0000> <0000> <0000>` menjadi peta CID → karakter.
4. Telusuri stream `/Contents`, lacak `/Fn ... Tf`, lalu dekode setiap `<hex> Tj`
   per 4 digit hex (satu string hex bisa memuat beberapa CID).

Jangan memakai parser berbasis `(...) Tj` untuk dokumen OSS — hasilnya kosong.

### Varian Satu Lini Produksi/Jasa (KBLI 15201 + 46413)

`tests/Staging/Darat_SatuLini.spec.js` — sudah diverifikasi runtime (chromium, staging).
Perbedaan dari KKPR Penilaian biasa:

1. **`Jenis Kegiatan Usaha` diisi `Satu Lini Produksi/Jasa`** (bukan
   `Kegiatan Usaha Utama`). Setelah `Tambah Bidang Usaha` diklik satu kali, tabel
   `Daftar Bidang Usaha` berisi dua baris: `Kegiatan Usaha Utama` (KBLI `15201`) dan
   `Satu Lini Produksi/Jasa` (KBLI `46413`), keduanya `Ruang Lingkup = Seluruh`.
2. **Dropdown `Kegiatan Usaha Utama` sangat lambat** (data dari server) — beri timeout
   hingga 180 detik dan pilih **opsi paling atas** (`15201 - Industri Alas Kaki untuk
   Keperluan Sehari-hari`), jangan difilter berdasarkan teks KBLI.
3. **Ada upload `Flowchart Produksi`** yang hanya muncul di scenario ini; setelah upload,
   lakukan pratinjau `Lihat Dokumen` → `Kembali` (panel pratinjau bukan `v-overlay`, jadi
   ditunggu lewat tombol `Kembali` yang hilang).
4. **Tombol akhir langkah 2 adalah `Proses`**, bukan `Selanjutnya`.
5. **Tidak ada modal "Pernyataan 7 poin"** — jangan tambahkan loop checkbox pernyataan.
6. Hasil di Detail Perizinan: dua dokumen —
   `Persetujuan KKPR Penilaian (Utama)` berstatus `Menunggu Verifikasi Persyarata…`
   (terpotong elipsis; status awal `Belum melengkapi persyaratan` cepat berpindah), dan
   `Pengecualian Berlokasi di Kawasan Industri (Utama)` status `Terbit` dengan aksi `Unduh`.

### Varian Kolektif (KBLI 56101, lokasi `Automation_Darat_Kolektif`)

`tests/Staging/Darat_Kolektif.spec.js` — lolos ±55 detik. Perbedaan dari skenario
NonRDTR:

1. **Lokasi ada di `DKI Jakarta`** → locator
   `Darat - Automation_Darat_Kolektif, DKI Jakarta`.
2. **Step 1 tidak punya radio apa pun.** Tidak ada pertanyaan Obvitnas, PSN, maupun
   perizinan lama; cukup pilih lokasi lalu `Selanjutnya`.
3. **Form hanya 3 langkah, dan langkah 3 adalah `Kelengkapan Persyaratan`** (bukan
   Rencana Teknis Bangunan). Isinya: dropdown `Pilihan Jenis Dokumen`
   (`Bukti Kepemilikan Outlet`), upload pada baris
   `Dokumen Kepemilikan Gedung/Lokasi`, `Catatan`
   (`textbox "Tambahkan catatan jika diperlukan"`), dan satu checkbox pernyataan
   `Dengan ini saya menyatakan bahwa data dan informasi yang saya isi adalah benar…`.
   Tombol akhirnya `Proses`.
4. **Tidak ada pertanyaan penguasaan lahan** di langkah 2 — jangan tambahkan.
5. Hasil di Detail Perizinan: alert
   **`Kegiatan Usaha Tidak Memerlukan Persyaratan Dasar`** (izin tata ruang KKPR
   tidak diperlukan) dan baris `Tanpa KKPR (Utama)` berstatus
   `Proses ke Tahap Penerbitan`.
6. Dropdown `Pilihan Jenis Dokumen` bisa **sudah** terisi default; `inputValue()`
   gagal karena Vuetify merender `div role=combobox` (input aslinya
   `input[role='combobox']`). Cek visibilitas teks opsi sebelum memilih.
7. **Tidak ada modal Pernyataan 7 poin** setelah `Proses`; alur langsung pindah ke
   Detail Perizinan. Jangan salin blok modal dari spec KKPR Penilaian.

### Varian RDTR (KBLI 56101, lokasi `Automation_Darat_RDTR`)

`tests/Staging/Darat_RDTR.spec.js` — lolos ±1,9 menit. Perbedaan dari skenario
NonRDTR:

1. **Provinsi lokasi = `DKI Jakarta`** (bukan `Jawa Barat` / `Kalimantan Timur`).
2. **`Tambah Bidang Usaha` memunculkan dialog sukses `RDTR Diizinkan`** dengan
   tombol **`OK`** — bukan `RDTR Tidak Tersedia` + `Mengerti`. Dialog ini memuat
   teks `Luas lahan dimohon` dan `Luas lahan disetujui`, menutupi seluruh form
   sampai ditutup, dan muncul setelah validasi RDTR server selesai (timeout 180 dtk).
3. **Hasil di Detail Perizinan adalah `Konfirmasi KKPR (Utama)` berstatus `Terbit`**
   (bukan baris antre verifikasi), dengan tombol `Unduh` yang membuka pratinjau
   dokumen `KONFIRMASI KESESUAIAN KEGIATAN PEMANFAATAN RUANG`.
4. Tidak ada pertanyaan penguasaan lahan; blok Rencana Teknis dan modal Pernyataan
   7 poin hanya diunggah/centang bila tampil (`isVisible` guard).
5. Helper popup `tutupDialogSekali` harus menerima `^OK$` juga — kalau tidak,
   klik `Nama Usaha` diblokir `.header-popup-modal` / `.v-overlay__scrim`.
6. `tutupRdtrDiizinkanDanValidasiLuas()` mem-parse `innerText` overlay dengan
   regex `Luas lahan dimohon|disetujui\s*:?\s*([\d.]+(?:,\d+)?)`, mengubah format
   Indonesia (`2.235,68` → `2235.68`), lalu `expect(disetujui).toBeLessThanOrEqual(dimohon)`.
7. Pratinjau `Unduh` berupa `<iframe title="pdf preview" src="blob:…">` (viewer PDF
   bawaan Chromium: tanpa DOM teks dan tanpa `<canvas>`). Frasa
   `KONFIRMASI KESESUAIAN KEGIATAN PEMANFAATAN RUANG` diverifikasi dengan
   `ambilTeksPratinjauPdf()`: `fetch(iframe.src)` → `arrayBuffer` → base64 →
   `zlib.inflateSync` tiap `stream…endstream` → ambil `(...) Tj` dan `[...] TJ`.
   Jangan pakai `matchAll` pada seluruh dump PDF (stack overflow); pakai
   `indexOf` per stream.

---

## 2. Kerangka (skeleton) yang dipakai semua scenario

Urutan blok yang sama di semua spec staging:

```
login(page, { environment: "staging", zoomOut: true })
  → menu "Perizinan Berusaha" → "Kelola Usaha" → "Kegiatan Usaha" → "Tambah Kegiatan Usaha"
  → [A] Data Lokasi Usaha
  → [B] Kegiatan Usaha Utama (Jenis Kegiatan + Bidang Usaha/KBLI + Ruang Lingkup)
  → [C] Penguasaan Lahan            (kecuali MBR & WIUP)
  → [D] Rencana Teknis Bangunan
  → [E] Pernyataan / Proses
  → [F] Verifikasi hasil di tabel permohonan
```

Semua spec memakai:

```js
const NAMA_LOKASI_TEST = "Automation_Darat_NonRDTR";
const FILE_DOKUMEN = "./tests/UploadFile/SampleDocument.pdf";
test.setTimeout(300_000);
```

`NAMA_USAHA_TEST` sengaja dibedakan per spec agar mudah dilacak di tabel permohonan, dan
selalu diberi akhiran tanggal run (dipisah spasi, `ddMMyyyy`) supaya unik per eksekusi:

```js
/** Akhiran nama usaha memakai tanggal run dengan format ddMMyyyy, contoh: 24112026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NAMA_USAHA_TEST = `AutomationTest MBR ${tanggalDdmmyyyy()}`;
```

---

## 3. Blok [A] Data Lokasi Usaha

```js
const lokasiUsaha = page.getByRole("combobox", { name: "Pilih lokasi usaha" });
await lokasiUsaha.click();
// delay 50ms: cukup agar autocomplete sempat memanggil server tanpa memperlambat run
await lokasiUsaha.pressSequentially(NAMA_LOKASI_TEST, { delay: 50 });
await page.getByText(`Darat - ${NAMA_LOKASI_TEST}, Jawa Barat`, { exact: false }).first().click();

// Tiga pertanyaan radio "Tidak"
const radioTidakList = page.getByRole("radio", { name: "Tidak" });
await page.getByText("Tidak", { exact: true }).nth(0).click();
await expect(radioTidakList.nth(0)).toBeChecked();
await page.getByText("Tidak", { exact: true }).nth(1).click();
await expect(radioTidakList.nth(1)).toBeChecked();

// Radio ketiga memakai value, bukan label
const radioPerizinanLama = page.locator('//input[@type="radio" and @value="01"]');
await radioPerizinanLama.scrollIntoViewIfNeeded();
await radioPerizinanLama.click();
```

**Varian UUCK**: pertanyaan "Apakah sudah memiliki perizinan berusaha yang
Berlaku Efektif sebelum implementasi UU No. 11 Tahun 2020 tentang Cipta Kerja?"
dijawab **Ya** (`value="02"`, bukan `01`). Locator grup via xpath ancestor:

```js
const grupUuck = page
  .getByText("Apakah sudah memiliki perizinan berusaha yang Berlaku Efektif", { exact: false })
  .first()
  .locator("xpath=ancestor::*[.//input[@type='radio']][1]");
await grupUuck.getByText("Ya", { exact: true }).first().click();
await expect(grupUuck.getByRole("radio", { name: "Ya", exact: true })).toBeChecked();
```

Konsekuensi: form step 2 menampilkan blok "Perizinan Berusaha yang Berlaku
Efektif Sebelum Implementasi UU No. 11 Tahun 2020" berisi Penerbit Izin,
Nomor Izin, Tanggal Terbit, dan upload Dokumen izin — lihat bagian 4.3.

Catatan: radio `Tidak` harus diklik lewat `getByText(...).nth(n)` karena input
native-nya tertutup Vuetify; `toBeChecked` tetap bisa dipakai untuk verifikasi.

---

## 4. Blok [B] Kegiatan Usaha Utama & KBLI

```js
const jenisKegiatanInput = page.locator('div:has(> .v-input):has-text("Jenis Kegiatan Usaha") input');
await jenisKegiatanInput.click();
await page.getByText("Kegiatan Usaha Utama", { exact: true }).last().click();

const kbliInput = page.locator('div:has(> .v-input):has-text("Bidang Usaha") input');
await kbliInput.click();
await kbliInput.pressSequentially("56101", { delay: 200 });
await page.getByText("56101", { exact: false }).first().click();
await page.getByRole("button", { name: "Mengerti" }).last().click();   // popup penyesuaian KBLI

const ruangLingkup = page.getByRole("combobox", { name: "Pilih ruang lingkup kegiatan" });
await ruangLingkup.click();
await page.getByText("Restoran", { exact: true }).first().click();

await page.getByRole("button", { name: "Tambah Bidang Usaha" }).click();
await expect(page.getByText("RDTR Tidak Tersedia", { exact: false })).toBeVisible();
await page.getByRole("button", { name: "Mengerti" }).last().click();   // popup RDTR
```

Popup **"PENYESUAIAN KBLI 2020 KE KBLI 2025"** (muncul setelah Bidang Usaha
dipilih) harus ditutup dengan `Mengerti` **sebelum** menyentuh field berikutnya.
Untuk MBR ada dua field KBLI — lihat `docs/SKILL_MBR_KKPR_Automation.md`.

### 4.1 Blok khusus WIUP/WIUPK (KBLI 05xxx)

Berlaku untuk `Darat_WIUP_05101.spec.js` — varian yang **radio-nya masih bisa
diubah**. Blok ini berada di langkah 2, setelah field `Nama Usaha`, dan hanya
muncul bila KBLI kelompok pertambangan dipilih. Untuk KBLI `06202` lihat 4.2.
Durasi normal `05101`: ±55–58 detik per run chromium (setelah helper popup
dipisah; sebelumnya ±82 detik).

```js
const pertanyaanWiup = page.getByText("Apakah Sudah Memiliki WIUP/WIUPK/WIP?", { exact: false }).first();
// Teks pertanyaan di luar wrapper radio -> naik ke ancestor terdekat yang punya radio.
const grupWiup = pertanyaanWiup.locator("xpath=ancestor::*[.//input[@type='radio']][1]");
const radioSudahWiup = grupWiup.getByRole("radio", { name: "Sudah", exact: true });
// Klik label teksnya; check({ force: true }) gagal ("did not change its state").
await grupWiup.getByText("Sudah", { exact: true }).first().click();
await expect(radioSudahWiup).toBeChecked({ timeout: 60000 });

// Pilihan ini baru ada di DOM setelah "Sudah" dipilih.
const radioLuarOss = page.getByRole("radio", { name: "Terbit di luar sistem OSS", exact: true });
await expect(radioLuarOss).toBeVisible({ timeout: 60000 });
await page.getByText("Terbit di luar sistem OSS", { exact: true }).first().click();
await expect(radioLuarOss).toBeChecked({ timeout: 60000 });

await page.getByRole("textbox", { name: /Nomor WIUP\/WIUPK\/WIP/ }).first().fill(NOMOR_WIUP_TEST);

// Upload memakai tombol "Pilih Dokumen" (file chooser), bukan input file.
const labelDokumenWiup = page.getByText("Unggah Dokumen WIUP/WIUPK/WIP", { exact: false }).first();
const grupDokumenWiup = labelDokumenWiup.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
const fileChooserWiup = page.waitForEvent("filechooser", { timeout: 30000 });
await grupDokumenWiup.getByRole("button", { name: "Pilih Dokumen" }).click();
await (await fileChooserWiup).setFiles(FILE_DOKUMEN);
await expect(page.getByText("SampleDocument.pdf", { exact: false }).first()).toBeVisible({ timeout: 60000 });
await tungguUploadSelesai(page);
await lihatDokumenDanKembali(page);
```

Nomor WIUP dibangkitkan dari tanggal run supaya unik per eksekusi:

```js
/** Nomor WIUP memakai tanggal run dengan format ddMMyyyy numerik, contoh: 24112026. */
function tanggalDdmmyyyy() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}${mm}${now.getFullYear()}`;
}

const NOMOR_WIUP_TEST = tanggalDdmmyyyy();
```

`padStart(2, "0")` menjaga hari/bulan tetap 2 digit dan `getFullYear()` selalu
4 digit, sehingga hasilnya murni numerik tanpa pemisah.

### 4.2 Varian WIUP 06202: "Belum" terkunci

`Darat_WIUP_06202.spec.js` (Pertambangan Panas Bumi, ruang lingkup
`Tahap Eksplorasi`) memakai blok yang sama, tetapi kedua radio **tidak bisa
diubah**: `Belum` sudah terpilih dan kedua opsi `disabled`. Tidak ada field
`Nomor WIUP/WIUPK/WIP` maupun upload `Unggah Dokumen WIUP/WIUPK/WIP`, jadi
jangan salin bagian itu dari `05101`.

```js
const grupWiup = page
  .getByText("Apakah Sudah Memiliki WIUP/WIUPK/WIP?", { exact: false })
  .first()
  .locator("xpath=ancestor::*[.//input[@type='radio']][1]");
const radioBelumWiup = grupWiup.getByRole("radio", { name: "Belum", exact: true });

await expect(radioBelumWiup).toBeChecked({ timeout: 60000 });
await expect(radioBelumWiup).toBeDisabled({ timeout: 60000 });
await expect(grupWiup.getByRole("radio", { name: "Sudah", exact: true })).toBeDisabled({ timeout: 60000 });
```

Jangan memakai `check()`/`click()` di sini — state-nya sudah final, cukup
assert `toBeChecked` + `toBeDisabled`. Karena tidak ada upload dokumen WIUP,
helper `lihatDokumenDanKembali` di spec ini **tidak dipakai** dan sudah dihapus.

Ruang lingkup `Tahap Eksplorasi` dipilih eksplisit (bukan opsi pertama):
`page.locator(".v-overlay--active .v-list-item").filter({ hasText: "Tahap Eksplorasi" })`.
Langkah 3 dan dialog akhir sama dengan 05101 — lihat "Varian WIUP: step 3 hanya
upload Rencana Teknis" dan "Varian WIUP: konfirmasi ESDM di akhir langkah 2".
Durasi normal: ±50 detik per run chromium (setelah helper popup dipisah).

---

### 4.3 Varian UUCK: blok Perizinan efektif sebelum UU Cipta Kerja

UUCK adalah varian paling pendek: **hanya 2 langkah**. Yang tidak ada di spec ini:

- blok Penguasaan Lahan (bagian 5) — tidak ada pertanyaan lahan;
- blok Rencana Teknis Bangunan (bagian 6) — tidak ada upload kedua;
- modal Pernyataan 7 poin (bagian 7.1) — `Proses` langsung ke dialog konfirmasi.

Urutan lengkap `Darat_UUCK.spec.js` (referensi cepat):

```
login -> Perizinan Berusaha -> Kelola Usaha -> Kegiatan Usaha -> Tambah Kegiatan Usaha
[1] Data Lokasi Usaha: pilih lokasi, Obvitnas/PSN "Tidak", pertanyaan UUCK "Ya"  -> Selanjutnya
[2] Kegiatan Usaha Utama -> KBLI 56101 -> popup penyesuaian KBLI (Mengerti)
    -> ruang lingkup Restoran -> Tambah Bidang Usaha -> popup RDTR (Mengerti)
    -> Nama Usaha -> blok Perizinan efektif (Penerbit, Nomor, Tanggal 1, upload + pratinjau)
    -> Proses -> dialog "Yakin Melanjutkan Permohonan Ini?" (Mengerti)
[3] Detail Perizinan: tab Persyaratan Dasar, tabel Tata Ruang & Lingkungan kosong
```

Blok Perizinan efektif muncul otomatis setelah Nama Usaha diisi (tidak perlu radio
pemicu tambahan). Isinya: Penerbit Izin, Nomor Izin, Tanggal Terbit, upload
Dokumen izin.

```js
await expect(
  page.getByText("Perizinan Berusaha yang Berlaku Efektif Sebelum Implementasi UU No. 11 Tahun 2020", { exact: false }).first()
).toBeVisible({ timeout: 60000 });

// Placeholder yang sama muncul 2x (label + input) -> wajib .first()
await page.locator("input[placeholder='Masukan Penerbit Izizn']").first().fill(NAMA_USAHA_TEST);
await page.locator("input[placeholder='Masukan Nomor Izin']").first().fill(NAMA_USAHA_TEST);

// Tanggal Terbit = tanggal 1 bulan berjalan
const tanggalTerbit = page.locator("input[name='date']").first();
await tanggalTerbit.click();
await page.locator(XPATH_TANGGAL_01).click();
await expect(tanggalTerbit).toHaveValue(/^01\/\d{2}\/\d{4}$/);

const grupDokumen = page
  .getByText("Dokumen izin", { exact: true })
  .first()
  .locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
const fileChooser = page.waitForEvent("filechooser");
await grupDokumen.getByRole("button", { name: "Pilih Dokumen" }).click();
await (await fileChooser).setFiles(FILE_DOKUMEN);
```

`XPATH_TANGGAL_01` sama dengan date picker Penguasaan Lahan:

```js
const XPATH_TANGGAL_01 =
  "(//div[substring(@data-v-date, string-length(@data-v-date) - string-length('-01') + 1) = '-01'])[1]";
```

Perhatikan typo asli aplikasi: placeholder-nya `Masukan Penerbit Izizn`
(bukan "Izin") — jangan diperbaiki.

Setelah upload sukses, **wajib** pratinjau dokumen dulu (lihat 5.2) sebelum
`Proses` — helper `lihatDokumenDanKembali(page)`:

```js
await expect(page.getByText("SampleDocument.pdf", { exact: false }).first()).toBeVisible();
await tungguUploadSelesai(page);
await lihatDokumenDanKembali(page);
```

Popup `RDTR Tidak Tersedia` bisa muncul **lagi** setelah panel pratinjau ditutup,
jadi panggil `tutupPopupJikaMuncul` sekali lagi dengan budget pendek (5000 ms)
tepat sebelum `Proses`.

Tombol akhir bernama **`Proses`** (bukan `Selanjutnya`) dan memunculkan dialog
**"Yakin Melanjutkan Permohonan Ini?"** dengan teks "dikirim ke Verifikator" +
tombol `Kembali` / `Mengerti`. Berbeda dari WIUP yang memakai "Yakin Memproses
Permohonan Ini?" + tombol `Kembali` / `Mengerti` di dalam konteks ESDM.

### 4.4 Helper popup dengan budget pendek

`tutupPopupJikaMuncul` sengaja **tidak** memakai `expect(...).toBeVisible()`
sebagai penentu: bila popup memang tidak muncul, assertion akan menghabiskan
timeout penuh. Pola yang dipakai (waitFor + catch) langsung lanjut:

```js
async function tutupPopupJikaMuncul(page, teksPopup, timeout = 10000) {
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
```

Default `10000` ms: popup di alur UUCK tampil maksimal ±4 detik setelah aksi
pemicunya, jadi 10 detik memberi ±2,5x headroom sekaligus menghemat ±10 detik per
call site yang popup-nya tidak muncul. Jangan turunkan di bawah 8000 — kalau
staging sedang lambat, popup bisa terlewat dan error muncul di langkah
berikutnya (dropdown ruang lingkup gagal dibuka), bukan di helper ini.

### 4.5 Varian KEK: Kondisi Tertentu Pasal 27 + surat Administrator KEK

`Darat_KEK.spec.js` memakai kerangka yang sama dengan Migas (Kondisi Tertentu
Pasal 27), tetapi beda KBLI, lokasi, dan dokumen unggahannya:

| Aspek | Nilai |
| --- | --- |
| Lokasi | `Automation_Darat_KEK` — **Kepulauan Riau** (Kota Batam), bukan Jawa Barat |
| KBLI | `10723` → KBLI 2025 `10723 - Industri Sirop` |
| Ruang lingkup | `Seluruh` |
| Dokumen upload langkah 2 | `Surat keterangan/rekomendasi atau perjanjian/kontrak kerja sama …` |
| Dokumen hasil | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi kondisi` |

Tidak ada radio/checkbox pemicu: blok kondisi tertentu muncul otomatis setelah
`Nama Usaha` diisi.

```js
await expect(
  page.getByText("Anda termasuk Kondisi Tertentu Pasal 27 - Lokasi kegiatan terletak di", { exact: false }).first()
).toBeVisible({ timeout: 60000 });

const labelDokumenKek = page
  .getByText("Surat keterangan/rekomendasi atau perjanjian/kontrak kerja sama", { exact: false })
  .first();
const grupDokumenKek = labelDokumenKek.locator("xpath=ancestor::*[.//button[normalize-space()='Pilih Dokumen']][1]");
await unggahDanLihatDokumen(page, grupDokumenKek.getByRole("button", { name: "Pilih Dokumen" }));
await tungguUploadSelesai(page);
```

Dua konstanta dipisah supaya mengganti KBLI tidak menyisakan deskripsi lama:

```js
const KBLI_TEST = "10723";
// Deskripsi KBLI 2025 yang tampil di field Bidang Usaha setelah KBLI dipilih.
const KBLI_DESKRIPSI_TEST = "Industri Sirop";
```

Saat KBLI diganti, `KBLI_DESKRIPSI_TEST` **wajib** ikut diganti — assert
`page.getByText(`${KBLI_TEST} - ${KBLI_DESKRIPSI_TEST}`)` akan gagal
(`element(s) not found`) jika deskripsi tidak cocok dengan pemetaan KBLI 2025.

Provinsi juga dipisah ke `PROVINSI_LOKASI_TEST` karena teks opsi autocomplete
`Darat - <lokasi>, <provinsi>` berbeda per skenario. Durasi normal: ±53 detik
per run chromium.

### 4.6 Varian KI: Kondisi Tertentu Pasal 27 (lokasi Kawasan Industri)

`Darat_KI.spec.js` hampir identik dengan KEK; **hanya lokasi dan KBLI** yang
membedakan proses bisnisnya.

| Aspek | Nilai |
| --- | --- |
| Lokasi | `Automation_Darat_KI` — Kepulauan Riau (Kota Batam) |
| KBLI | `10723` — Industri Sirop, **tanpa** popup `PENYESUAIAN KBLI` |
| Ruang lingkup | `Seluruh` |
| Dokumen upload langkah 2 | `Surat keterangan/rekomendasi atau perjanjian/kontrak kerja sama …` (teks sama seperti KEK) |
| Dokumen hasil | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi kondisi` |

Blok kondisi tertentu tetap muncul otomatis setelah `Nama Usaha` diisi, jadi
tidak ada radio/checkbox pemicu. `tutupPopupJikaMuncul` untuk mapping KBLI tetap
dipanggil dengan timeout 60 detik karena popup bisa datang terlambat.
Durasi ±50 detik per run chromium.

### 4.7 Varian KPBPB: radio "Apakah Lokasi Usaha Berada di dalam KPBPB?"

`Darat_KPBPB_Sebagian.spec.js` memakai kerangka PKKPR penilaian biasa (ada blok
Penguasaan Lahan dan modal Pernyataan 7 poin). Pembeda utamanya: setelah
`Nama Usaha` diisi muncul radio baru yang **hanya ada pada lokasi KPBPB**.

| Aspek | Nilai |
| --- | --- |
| Lokasi | `Automation_Darat_KPBPB_Sebagian` — Kepulauan Riau (Kota Batam) |
| KBLI | `56101`, ruang lingkup `Restoran` (sama seperti KEK) |
| Radio khusus | `Apakah Lokasi Usaha Berada di dalam KPBPB?` → **Ya** |
| Tanpa upload dokumen khusus di langkah 2 | — |
| Dokumen hasil | `Persetujuan KKPR Penilaian (Utama)` + `Menunggu Verifikasi Persyarata…` (Kapitalisasi beda antar-lokasi — lihat §4.8) |

```js
const pertanyaanKpbpb = page.getByText("Apakah Lokasi Usaha Berada di dalam KPBPB?", { exact: false }).first();
await expect(pertanyaanKpbpb).toBeVisible({ timeout: 60000 });
const grupKpbpb = pertanyaanKpbpb.locator("xpath=ancestor::*[.//input[@type='radio']][1]");
const radioYaKpbpb = grupKpbpb.getByRole("radio", { name: "Ya", exact: true });
await grupKpbpb.getByText("Ya", { exact: true }).first().click();
await expect(radioYaKpbpb).toBeChecked({ timeout: 60000 });
```

Radio ini muncul tepat **di atas** pertanyaan `Apakah Anda sudah menguasai lahan`,
sehingga dua grup radio berurutan dan tidak boleh dipilih dengan index global
`getByText("Ya").nth(n)` — pakai scoping ancestor seperti di atas. Pertanyaan
lahan tetap dijawab `Tidak` (jalur Penilaian). Status hasil memakai teks
`Menunggu Verifikasi Persyarata…` (dipotong ellipsis), bukan
`Menunggu verifikasi kondisi` milik KEK/KI. Durasi ±2 menit per run chromium.

### 4.8 Varian KPBPB Seluruh: **tanpa** radio KPBPB

`Darat_KPBPB_Seluruh.spec.js` memakai kerangka yang sama persis, tetapi
**radio `Apakah Lokasi Usaha Berada di dalam KPBPB?` tidak pernah dirender**.
Ini sudah diverifikasi empiris: polling 90 detik setelah `Nama Usaha` diisi dan
setelah memilih lahan `Ya` (beserta sub-pertanyaan Milik Sendiri / Sewa /
Pinjam Pakai dan Pasal 27) tidak pernah memunculkan radio tersebut. Hashtag
`KPBPB` yang terlihat di `document.body.innerText` hanya berasal dari teks
alamat lokasi `Automation_Darat_KPBPB_Seluruh`.

| Aspek | Nilai |
| --- | --- |
| Lokasi | `Automation_Darat_KPBPB_Seluruh` — Kepulauan Riau |
| KBLI | `56101`, ruang lingkup `Restoran` |
| Pertanyaan PSN | **ada** → dijawab `Tidak` |
| Radio KPBPB | **tidak ada** |
| Radio Penguasaan Lahan | ada → dijawab `Tidak` |
| Dokumen hasil | `Persetujuan KKPR Penilaian (Utama)` + `Menunggu verifikasi persyarata…` |

Karena itu spec **tidak** memakai helper jawab-KPBPB sama sekali — tidak ada
`jawabKpbpbJikaMuncul`, karena menunggu radio yang tidak ada hanya membuang
waktu tunggu (20 detik) tanpa pernah menjawab apa pun. Blok KPBPB cukup
dihilangkan; setelah `Nama Usaha` diisi langsung berlanjut ke Penguasaan Lahan.

**Koreksi penting (2 Des 2026):** klaim lama bahwa step 1 skenario Seluruh
berisi "4 radio" dan **tanpa** pertanyaan PSN adalah **salah**. Step 1 hanya
berisi **3 pertanyaan radio**, dan PSN termasuk di antaranya — sesuai tangkapan
layar:

1. `Apakah lokasi usaha berada di wilayah Objek Vital Nasional (Obvitnas)?`
2. `Apakah lokasi usaha berada di wilayah Proyek Strategis Nasional (PSN)?`
3. `Apakah sudah memiliki perizinan berusaha yang Berlaku Efektif sebelum
   implementasi Undang-Undang Nomor 11 Tahun 2020 tentang Cipta Kerja?`

Pertanyaan PSN memang **baru dirender setelah data wilayah selesai dimuat**,
jadi ia tidak muncul pada probe yang hanya memeriksa sesaat setelah lokasi
dipilih. Karena itu `jawabJikaMuncul(page, "Proyek Strategis Nasional (PSN)",
"Tidak")` di spec **wajib dipertahankan** — bukan jaring aman yang bisa
dihapus. Pelajaran umumnya: jangan menyimpulkan "tidak ada" dari satu kali cek;
field yang bergantung pada muatan async harus di-poll atau ditunggu eksplisit.

**Kapitalisasi status tidak konsisten (4 Des 2026).** Lokasi `Seluruh`
menghasilkan `Menunggu verifikasi persyarata…` dengan **v kecil**, sedangkan
`Sebagian` menghasilkan `Menunggu Verifikasi Persyarata…` dengan **V besar**.
Karena `toContainText` bersifat case-sensitive, asersi yang ditulis persis
seperti teks Sebagian akan gagal di Seluruh dengan pesan yang menyesatkan
(terlihat seperti status belum berubah padahal hanya beda huruf). Pakai regex
case-insensitive:

```js
await expect(barisDokumen).toContainText(/Menunggu verifikasi persyarata/i, { timeout: 60000 });
```

### 4.9 Popup terlambat: penyebab utama flaky di varian KPBPB

Dua dialog bisa muncul **jauh setelah** aksi pemicunya dan scrim-nya
(`.v-overlay__scrim`, `.header-popup-modal`) memblokir seluruh pointer event:

1. `PENYESUAIAN KBLI 2020 KE KBLI 2025` (tombol `Mengerti`) — terukur muncul
   **±6,8 detik setelah** `teksKbli2025` terlihat. Selama terbuka, dropdown
   ruang lingkup menghasilkan **0 item** di `.v-overlay--active`.
2. `RDTR Tidak Tersedia` (tombol `Mengerti`) — muncul **±3,1 detik setelah**
   `Tambah Bidang Usaha`, menutupi input Nama Usaha.

**Pelajaran kunci:** cek-sekali (`isVisible()`) selalu meleset karena dialog
datang belakangan. Yang benar adalah `waitFor({state:"visible"})` eksplisit
dengan timeout, lalu klik. Sebelumnya pola cek-sekali + polling 500 ms membuat
dropdown ruang lingkup berputar sampai timeout skrim (~25 detik).

Helper final di spec:

- `tutupPenyesuaianKbli(page, timeout = 20000)` — `waitFor` teks dialog, klik
  `Mengerti` di `.v-overlay--active`, lalu `toBeHidden`.
- `tungguDanTutupRdtr(page, timeout = 15000)` — pola sama untuk `RDTR Tidak
  Tersedia`.
- `tutupDialogSekali(page)` — cek sekali tanpa polling, untuk sisa dialog lain.
- `aksiTahanDialog(page, aksi)` — bungkus satu aksi (klik/isi) dengan penutupan
  dialog; menggantikan `klikTahanDialog`.
- `pilihOpsiDropdown(page, ambilCombobox, teksOpsi)` — **jangan** memakai
  retry-klik biasa untuk combobox Vuetify: klik pada combobox bersifat *toggle*,
  jadi retry akan menutup kembali dropdown yang sudah terbuka. Helper ini
  memakai `opsi.waitFor({state:"visible", timeout:5000})` dan hanya meng-klik
  combobox ketika opsi belum terlihat.

Catatan: cari tombol dialog di dalam `.v-overlay--active` (bukan `page`
global) karena tombol dari overlay lama tertinggal di DOM dan tidak bisa
diklik.

**Anggaran waktu terukur** (`Darat_KPBPB_Seluruh.spec.js`, setelah perbaikan):
popup KBLI 6,8 s + dropdown ruang lingkup 5,3 s + popup RDTR 3,1 s; `Nama Usaha`
hanya ±35 ms. Total run ±2,6 menit dengan `test.setTimeout(300_000)`. Sisa
waktu hampir seluruhnya latensi backend, bukan helper kita — menaikkan timeout
test ke `420_000` tidak lagi diperlukan.


---

## 5. Blok [C] Penguasaan Lahan (khas PKKPR Tanpa Penilaian)

Hanya ada di 3 spec PenguasaanLahan. MBR **tidak** punya pertanyaan ini.

### 5.1 Helper tanggal

```js
const XPATH_TANGGAL_AWAL = "(//div[substring(@data-v-date, string-length(@data-v-date) - string-length('-01') + 1) = '-01'])[1]";
const XPATH_TANGGAL_AKHIR =
  "(//div[substring(@data-v-date, string-length(@data-v-date) - string-length('-28') + 1) = '-28' or ... '-31' ...])[1]";

async function isiRentangTanggal(page, indexAwal, indexAkhir) {
  await page.locator(`(//input[@name='date'])[${indexAwal}]`).click();
  await page.locator(XPATH_TANGGAL_AWAL).click();
  await page.locator(`(//input[@name='date'])[${indexAkhir}]`).click();
  await page.locator(XPATH_TANGGAL_AKHIR).click();
}
```

Date picker Vuetify tidak memakai `type="date"`; sel tiap hari punya atribut
`data-v-date` (mis. `2026-03-01`). Karena itu pemilihan tanggal memakai
substring match pada akhiran `-01` dan `-28..-31`, bukan `getByRole("gridcell")`.
Index `(//input[@name='date'])[n]` membedakan field tanggal ke-1, ke-2, dst.
(`isiRentangTanggal(page, 1, 2)` untuk dokumen utama, `(3, 4)` untuk dokumen alih.)

### 5.2 Helper unggah + pratinjau

```js
async function unggahDanLihatDokumen(page) {
  await page.getByLabel("Pilih Dokumen").setInputFiles(FILE_DOKUMEN);
  await page.getByRole("button", { name: "Lihat Dokumen" }).click();
  await page.getByRole("button", { name: "Kembali" }).click({ timeout: 120000 });
}
```

`Kembali` butuh timeout besar karena viewer PDF memuat file dari server.
Di blok Penguasaan Lahan, `setInputFiles` bisa langsung ke label "Pilih Dokumen";
di MBR harus lewat `waitForEvent("filechooser")`:

```js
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
```

**Selalu lakukan `Lihat Dokumen` → `Kembali` setelah upload**, walau test hanya
butuh file terunggah. Panel pratinjau menutupi form sehingga klik berikutnya
(radio, checkbox) akan mengenai panel, bukan field — gejalanya
`locator.check: Clicking the checkbox did not change its state` padahal elemen
terlihat ter-resolve. Menunggu `.v-overlay--active` hilang **tidak** cukup:
panel pratinjau bukan Vuetify overlay, jadi tunggu tombol `Kembali` benar-benar
hidden.

### 5.3 Tiga cabang status lahan

| Cabang | Locator | Assertion pembeda |
| --- | --- | --- |
| Milik Sendiri | `getByRole("radio", { name: "Milik Sendiri" }).check()` | muncul field `Nama Penerbit Dokumen` |
| Sewa | `getByRole("radio", { name: "Sewa" }).check()` | muncul `Nama Pemilik lahan`, `Nomor Perjanjian` |
| Non-Kondisi | `getByRole("radio", { name: "Tidak termasuk kondisi di atas" }).check()` | teks `Permohonan Anda termasuk Penilaian KKPR` |

Cabang Milik Sendiri & Sewa masing-masing punya pertanyaan lanjutan
"Telah dikuasai Pelaku Usaha Lain ..." yang memunculkan Pasal 27:

```js
// alihkan (jual beli) → 2.c.
await page.getByRole("radio", { name: "Telah dikuasai Pelaku Usaha Lain dan dialihkan ke Pelaku Usaha Baru dengan jenis kegiatan usaha yang sama." }).check();
await expect(page.getByText("Kondisi Tertentu Pasal 27 ayat 2.c.")).toBeVisible();

// disewakan/pinjam pakai → 2.d.
await page.getByRole("radio", { name: "Telah dikuasai Pelaku Usaha Lain dan disewakan/pinjam pakai dengan jenis kegiatan usaha yang sama." }).check();
await expect(page.getByText("Kondisi Tertentu Pasal 27 ayat 2.d.")).toBeVisible();
```

`NonKondisi.spec.js` menguji **ketiga cabang berurutan** dalam satu test,
sedangkan `MilikSendiri.spec.js` hanya cabang pertama.

Beberapa field bernama sama dibedakan lewat index placeholder:

```js
await page.locator("(//input[@placeholder='Luas Lahan'])[1]").fill("1.234,56");
await page.locator("(//input[@placeholder='Luas Lahan'])[2]").fill("1.234,56");
```

Dropdown jenis dokumen pada cabang Sewa memakai combobox tanpa label:

```js
await page.locator("(//input[@role='combobox' and @inline='true'])[2]").click();
await page.getByRole("option", { name: "Dokumen perjanjian sewa", exact: false }).first().click();
```

---

## 6. Blok [D] Rencana Teknis Bangunan

```js
const bagianRencanaTeknis = page.locator("div", { hasText: "Rencana Teknis Bangunan/Rencana Induk Kawasan" }).last();
await expect(bagianRencanaTeknis).toBeVisible({ timeout: 60000 });
await bagianRencanaTeknis.locator('input[type="file"]').setInputFiles(FILE_DOKUMEN);

const grupBangunanBaru = page.locator("div", { hasText: "Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini ?" }).last();
const radioYaBangunanBaru = grupBangunanBaru.getByRole("radio", { name: "Ya" });
await radioYaBangunanBaru.check({ force: true });

const grupStatusBangunan = page.locator("div", { hasText: "Status Bangunan" }).last();
await grupStatusBangunan.getByRole("radio", { name: /Milik\s*Sendiri/i }).check({ force: true });

await page.locator("//input[@placeholder='Rencana Jumlah Bangunan']").fill("1");
await page.locator("//input[@placeholder='Rencana Jumlah Lantai Bangunan']").fill("2");
await page.locator("//input[@placeholder='Rencana Luas Lantai Bangunan']").fill("100");
```

Di spec PenguasaanLahan upload memakai `input[type="file"]` langsung; di MBR
tombol "Pilih Dokumen" yang membuka file chooser. Keduanya valid — pilih
berdasarkan apa yang benar-benar ada di DOM saat spec dijalankan.

### Varian WIUP: step 3 hanya upload Rencana Teknis

`Darat_WIUP_05101.spec.js` memakai varian paling ringkas: radio
"Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini ?" **sudah terpilih
"Tidak" secara default**, sehingga tidak ada `Status Bangunan` maupun field
`Rencana Jumlah Bangunan`. Cukup upload Rencana Teknis lalu `Proses`:

```js
await expect(page.getByText("Data Bangunan", { exact: true }).first()).toBeVisible({ timeout: 120000 });
await page.locator('input[type="file"]').last().setInputFiles(FILE_DOKUMEN);
await expect(page.getByText("SampleDocument.pdf", { exact: false }).first()).toBeVisible({ timeout: 60000 });
await tungguUploadSelesai(page);

const tombolProses = page.getByRole("button", { name: "Proses", exact: true });
await expect(tombolProses).toBeEnabled({ timeout: 60000 });
await tombolProses.first().click();
```

Step ini muncul **setelah** dialog `Yakin Memproses Permohonan Ini?`, bukan
setelah `Selanjutnya` di langkah 2. `Proses` tidak melakukan apa pun (tanpa
dialog, tanpa error) bila Rencana Teknis belum terunggah.

### Varian WIUP: konfirmasi ESDM di akhir langkah 2

`Selanjutnya` pada langkah 2 memunculkan dialog yang berbeda dari spec lain:

```js
const dialogKonfirmasi = page.getByRole("dialog").filter({ hasText: "Yakin Memproses Permohonan Ini?" }).last();
await expect(dialogKonfirmasi).toContainText("Kementerian ESDM", { timeout: 60000 });
await dialogKonfirmasi.getByRole("button", { name: "Mengerti" }).click();
```

Setelah `Mengerti`, aplikasi berpindah ke step 3 Data Bangunan — tidak langsung
menampilkan tabel hasil.

### Dua popup berurutan (khusus KBLI yang dikecualikan dari KKPR)

Untuk KBLI yang dikecualikan dari KKPR (mis. `05101`), `Tambah Bidang Usaha`
memicu **dua** dialog: `RDTR Tidak Tersedia` (`Mengerti`) ±4 detik kemudian
disusul `Kegiatan Usaha Tidak Memerlukan Izin KKPR` (`Lanjutkan`). Untuk `06202`
biasanya hanya dialog pertama yang muncul, sehingga helper harus tetap lulus
ketika rangkaian popup berakhir lebih cepat. Karena dialog berikutnya bisa
langsung menggantikan yang baru ditutup,
`expect(getByRole("dialog")).toHaveCount(0)` **tidak reliabel**.

**Jangan** memakai loop dengan satu `timeout` panjang untuk semua iterasi. Di
`06202` hanya satu dialog yang muncul, sehingga iterasi kedua membuang penuh
`timeout` (30 detik) sebelum menyerah — ini penyebab run 06202 sebelumnya 82 detik.
Pisahkan jendela tunggu dialog pertama dan dialog lanjutan:

```js
/** Teks semua dialog yang terbuka, digabung; null bila tidak ada. */
async function teksDialog(page) {
  const dialogs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="dialog"]')).map((el) =>
      (el.innerText || "").replace(/\s+/g, " ")
    )
  );
  return dialogs.length ? dialogs.join(" ") : null;
}

/** Polling sampai dialog muncul; null bila tidak ada dalam batas waktu. */
async function tungguDialog(page, timeout) {
  const selesai = Date.now() + timeout;
  for (;;) {
    const teks = await teksDialog(page);
    if (teks || Date.now() >= selesai) return teks;
    await page.waitForTimeout(300);
  }
}

async function tutupPopupBidangUsaha(page, timeoutPertama = 30000, timeoutLanjutan = 3000, batas = 3) {
  let teks = await tungguDialog(page, timeoutPertama);

  for (let i = 0; i < batas && teks; i += 1) {
    const tombol = /Tidak Memerlukan Izin KKPR/.test(teks) ? "Lanjutkan" : "Mengerti";
    await page.getByRole("button", { name: tombol }).last().click();

    // Tunggu dialog tertutup atau digantikan dialog lain sebelum membaca ulang.
    const selesai = Date.now() + 30000;
    while ((await teksDialog(page)) === teks && Date.now() < selesai) {
      await page.waitForTimeout(300);
    }
    teks = await tungguDialog(page, timeoutLanjutan);
  }
}
```

Angka `timeoutLanjutan` berasal dari pengukuran trace: dialog lanjutan selalu
muncul <1 detik (05101: ±0,1 detik; 06202: <1 detik) setelah dialog sebelumnya
ditutup, jadi 3 detik sudah 3× lipat. Hasil: 05101 ±82 dtk → ±55–58 dtk, 06202
±82 dtk → ±49 dtk (wall time). Kalau di kemudian hari ada run yang melewatkan
dialog lanjutan, naikkan `timeoutLanjutan` ke 5000–8000 — jangan kembalikan
satu `timeout` panjang untuk semua iterasi.

Membiarkan salah satu dialog terbuka membuat klik berikutnya tidak berpengaruh
dan test menggantung sampai timeout.

### Wajib: tunggu upload selesai sebelum `Proses`

```js
async function tungguUploadSelesai(scope) {
  await expect(scope.locator(".v-progress-linear--active")).toHaveCount(0, { timeout: 120000 });
  await expect(scope.locator(".v-input--error")).toHaveCount(0, { timeout: 60000 });
}
```

**Ini penyebab kegagalan paling sering dan paling sulit dilacak.** Klik
`Selanjutnya`/`Proses` saat file masih diunggah membuat server menolak validasi
**tanpa pesan error**: tidak ada toast, tidak ada error console, tidak ada HTTP
4xx. Step hanya tidak maju, lalu locator berikutnya menggantung sampai timeout
test (300s) — terlihat seperti "load lama". Kehadiran nama file di form
**bukan** bukti upload sukses (`<input name="oss-upload">` tetap menyimpan
`value="C:\fakepath\..."` walau gagal).

---

## 6A. Varian IKN (KBLI 56101, lokasi `Automation_Darat_IKN`)

`tests/Staging/Darat_IKN.spec.js` — lolos ±2,2 menit. Perbedaan dari skenario
darat lain:

1. **Lokasi ada di Kalimantan Timur**, bukan Jawa Barat. Locator wajib
   `Darat - Automation_Darat_IKN, Kalimantan Timur` (spec lain memakai
   `, Jawa Barat`).
2. **Tidak ada pilihan KBLI 2020/2025 terpisah.** Setelah memilih
   `56101 - Restoran`, field KBLI 2025 langsung terisi
   `56101 - Aktivitas Penyediaan Makanan di Bangunan Tetap`. Popup
   `PENYESUAIAN KBLI 2020 KE KBLI 2025` tetap bisa muncul **terlambat** (sampai
   ±60 detik); kalau tidak ditutup, dropdown ruang lingkup berisi 0 opsi.
3. **Dropdown `Jenis Kegiatan Usaha` bisa kosong** (`No data available`) saat
   pertama dibuka karena daftar diambil dari server. Spec memakai retry
   (buka → tunggu opsi `.v-overlay--active` → `Escape`) sampai 15 percobaan.
4. **`Tambah Bidang Usaha` memicu validasi RDTR puluhan detik** (teks inline
   `Dalam Proses Validasi RDTR. Mohon Menunggu.`). Penanda selesai yang andal:
   baris `Aktivitas Penyediaan Makanan di Bangunan Tetap` muncul di tabel
   `Daftar Bidang Usaha` (timeout 180 detik). Jangan andalkan hitungan teks
   inline.
5. **Blok khusus IKN** muncul di bawah daftar bidang usaha:
   alert `Wilayah yang dipilih terletak di IKN` + label
   `Dokumen pendukung berada di lokasi wilayah IKN` dengan tombol
   `Pilih Dokumen` (`input[name='oss-upload']`, accept `.pdf`). Upload di sini
   **wajib**, kalau tidak `Selanjutnya` tidak maju.
6. Dialog validasi berupa `Area di luar batas Delineasi RDTR` + `Mengerti`
   (bukan `RDTR Tidak Tersedia`).
7. **`Selanjutnya` di langkah 2 memanggil `prosesProyek` ±35 detik** tanpa
   dialog apa pun, hanya spinner + alert IKN. Assert step 3 lewat heading
   `Rencana Teknis Bangunan/Rencana Induk Kawasan` dengan timeout 180 detik;
   jangan pakai gap-expect pendek.
8. **Step 3 cukup radio default `Tidak`** untuk
   `Apakah Membutuhkan Bangunan Baru Pada Kegiatan Usaha ini ?` (tidak ada
   `Status Bangunan` / field Rencana Jumlah Bangunan), sama seperti varian WIUP.
   Upload Rencana Teknis lewat `Pilih Dokumen`, `tungguUploadSelesai`, lalu
   `Proses`.
9. Hasil: satu baris `Persetujuan KKPR Kondisi Tertentu (Utama)` dengan status
   `Menunggu verifikasi persyarata…` dan tombol aksi `Menunggu Verifikasi`
   (bukan `Menunggu verifikasi kondisi` seperti MBR/Migas).

Total durasi lebih panjang dari spec lain: `test.setTimeout(600_000)`.

---

## 7. Blok [E] Pernyataan & Proses

Ada dua varian UI yang sudah terverifikasi:

**7.1 Modal "Pernyataan 7 Points"** (KKPR Penilaian & PenguasaanLahan Non-Kondisi)

```js
const modalPernyataan = page.getByRole("dialog")
  .filter({ hasText: "Dengan ini menyatakan dengan sebenar-benarnya dan bertanggung jawab sepenuhnya bahwa:" })
  .last();
await expect(modalPernyataan).toBeVisible({ timeout: 60000 });

const kotakPernyataan = modalPernyataan.getByRole("checkbox");
await expect(kotakPernyataan).toHaveCount(7);
for (let i = 0; i < 7; i += 1) {
  await kotakPernyataan.nth(i).check({ force: true });
}

await page.getByTestId("modal-proses").getByRole("button", { name: "Proses" }).click();
```

`NonKondisi.spec.js` memilih 7 checkbox itu satu per satu dengan nama spesifik
(`"Bidang tanah tidak dalam"`, `"Bahwa apabila di kemudian"`, dst.) — lebih tahan
terhadap perubahan urutan, tapi lebih rapuh terhadap perubahan teks.

**7.2 Tanpa modal** (MBR) — cukup satu checkbox lalu tombol `Proses` di halaman.

**7.3 UUCK** — tidak ada modal Pernyataan 7 poin (form hanya 2 langkah). `Proses`
langsung memunculkan dialog konfirmasi "Yakin Melanjutkan Permohonan Ini?"
lalu redirect ke halaman `detail-kegiatan`.

---

## 8. Blok [F] Verifikasi hasil

Teks kolom status terpotong ellipsis di tabel, jadi **jangan** assert teks penuh:

| Scenario | Assertion |
| --- | --- |
| KKPR Penilaian | `Persetujuan KKPR Penilaian (` + `Menunggu Verifikasi Persyarata…` → lalu terbit via API: baris `Disetujui` + `Unduh` + teks PDF |
| MBR | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi kondisi` |
| Migas | `Persetujuan KKPR Kondisi Tertentu` + `Menunggu verifikasi kondisi` |
| KEK | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi kondisi` |
| KI | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi kondisi` |
| KPBPB Sebagian | `Persetujuan KKPR Penilaian (Utama)` + `Menunggu Verifikasi Persyarata…` |
| KPBPB Seluruh | `Persetujuan KKPR Penilaian (Utama)` + `Menunggu verifikasi persyarata…` |
| PenguasaanLahan Milik Sendiri | `Persetujuan KKPR Kondisi` + `Menunggu verifikasi kondisi` |
| PenguasaanLahan Non-Kondisi | `Persetujuan KKPR Penilaian (` + `Menunggu Verifikasi Persyarata…` → lalu terbit via API: baris `Disetujui` + `Unduh` + teks PDF |
| SKPBKI | dua dokumen: `Persetujuan KKPR Penilaian (Utama)` + `Belum melengkapi persyaratan`, dan `Pengecualian Berlokasi di Kawasan Industri (Utama)` + `Menunggu Verifikasi K/L` |
| WIUP 05101 | `Tanpa KKPR (Utama)` + `Terbit Otomatis` (satu baris, keduanya difilter sekaligus) |
| WIUP 06202 | `Tanpa KKPR (Utama)` + `Terbit Otomatis` (sama seperti 05101) |
| UUCK | tidak ada dokumen: `Detail Perizinan` tampil, tab `Persyaratan Dasar` ber-`aria-selected=true`, lalu per bagian (`Tata Ruang`, `Lingkungan`) heading terlihat + tabel `Status Pengiriman` hanya berisi `Data tidak ditemukan` dengan jumlah `row` = 2 (header + empty state) |
| IKN | `Persetujuan KKPR Kondisi Tertentu (Utama)` + `Menunggu verifikasi persyarata…` (bukan `kondisi`) |
| Kolektif | alert `Kegiatan Usaha Tidak Memerlukan Persyaratan Dasar` + `Tanpa KKPR (Utama)` + `Proses ke Tahap Penerbitan` |

Gunakan `toContainText` dengan prefiks stabil, atau sertakan karakter `…`
apa adanya bila memakai `getByText`.

---

## 8A. Blok [G] Penerbitan izin via API + verifikasi UI

Berlaku **hanya** untuk scenario yang butuh verifikasi pihak luar / aplikasi Gistaru /
integrasi K/L — yaitu **KKPR Penilaian** dan **PenguasaanLahan Non-Kondisi**. Scenario
lain (RDTR, Mikro, KEK, KI, MBR, Migas, SKPBKI, WIUP, UUCK, Kolektif, SatuLini) terbit
sendiri lewat alur web dan **tidak** memakai blok ini.

Alur: form web sampai `Menunggu Verifikasi Persyarata…` → terbitkan lewat
`receiveLicenseKKPR` → refresh UI → verifikasi status + `Unduh` + isi PDF + `Kembali`.

### 8A.1 Endpoint penerbitan

```text
POST https://api-stg.oss.go.id/stg/v1/kl/rba/receiveLicenseKKPR
headers: user_key: <OSS_USER_KEY>   +   Content-Type: application/json
```

- **Cukup `user_key`** — tanpa `authorization: Bearer`, tanpa cookie sesi pelaku usaha.
- `kd_izin` `056000000002` (PKKPR Darat), `kd_status` `50`, `detail_kd_status` `0`,
  `persetujuan` `50`.
- Sukses: `{"responreceiveLicenseKKPR":{"kode":200,"keterangan":"Sukses","nomor_izin":"…"}}`.
- `nomor_izin` **tidak** tersimpan di `t_permohonan_izin.nomor` (kolom itu berisi nama
  proyek) — laporkan sebagai nilai dari respons saja.
- `nama_status`/`nip_status` kosong → backend menyimpan `ttd_nama='-'`.
- `keterangan: "DISETUJUI by AI"` hanya konvensi testing, bukan nilai produk.

### 8A.2 `data_teknis` tetap hardcode

AutomationTest sering dijalankan dengan **VPN mati**, sehingga DBX/database tidak bisa
diakses. Karena itu `data_teknis` **tidak** dibaca dari `t_izin_pkkpr` melainkan ditulis
sebagai konstanta `DATA_TEKNIS_DEFAULT` (nilai baris `t_izin_pkkpr` lokasi
`Automation_Darat_NonRDTR`). Yang diambil dinamis hanya `luas` (dari
`getListLokasi.luas_tanah`) dan `satuan_luas_tanah` (dari lokasi, fallback ke default).

### 8A.3 Urutan langkah di spec

1. **`id_proyek` dari respons `prosesProyek`**, bukan dari URL — setelah submit aplikasi
   me-redirect ke domain lain sehingga URL tidak lagi memuat `R-…`:
   ```js
   const tungguProsesProyek = page.waitForResponse(
     (r) => r.url().includes("/prosesProyek") && r.request().method() === "POST",
     { timeout: 180000 }
   );
   await tombolProsesModal.click();
   const idProyek = String((await (await tungguProsesProyek).json())?.data?.id_proyek ?? "");
   ```
2. **Login API** untuk Bearer token (bukan `localStorage.user_token`, yang tidak ada di
   origin `ujicoba-stg`). Bungkus `apiLogin.dispose()` dengan `try/finally`.
3. `detailPerizinan` → `id_permohonan_izin`; `getListLokasi` → `id_proyek_lokasi`,
   `id_permohonan`, `luas_tanah`; `getDetailPermohonan` → `nib` (rekursif + `trim()`).
4. **Idempotensi**: bila `izin.status.code` sudah `50`, POST dilewati.
5. POST `receiveLicenseKKPR`.
6. **Verifikasi status dengan `expect.poll`** — baris log respon terbentuk ~2 detik
   setelah POST, jadi `GET detailPerizinan` sekali langsung setelah POST bisa masih `00`:
   ```js
   await expect.poll(async () => { /* GET detailPerizinan */ return kode; },
     { timeout: 30000, intervals: [1000, 2000, 3000] }).toBe("50");
   ```
   `status.code = "50"` berlabel **`Disetujui`**.

### 8A.4 Verifikasi UI (refresh → status → Unduh → PDF → Kembali)

- **`goto` langsung ke `detail-kegiatan` selalu dilempar ke dashboard** karena sesi
  beranda belum terbentuk. Navigasi harus lewat menu:
  `Perizinan Berusaha` → `Kelola Usaha` → `Kegiatan Usaha` → baris usaha →
  `Detail Perizinan`.
- **Tabel dokumen kosong sebelum reload.** Setelah mendarat di `detail-kegiatan`, tabel
  hanya berisi header; `page.reload()` baru mengisi baris dokumen. Ini yang membuat
  langkah "refresh browser" wajib, bukan opsional.
- Baris dokumen difilter di level **row**, bukan `getByText` global:
  `page.getByRole("row").filter({ hasText: "Persetujuan KKPR Penilaian" })`, lalu
  `toContainText("Disetujui")` dan tombol `Unduh` di dalam baris itu.
- **Pratinjau memakai `blob:` URL**, bukan URL endpoint. Byte PDF dibaca dari dalam
  halaman (`fetch(iframe.src)` → base64 → `Buffer`), lalu teks diekstrak dengan
  `inflateSync` + regex `Tj`/`TJ` (helper `ekstrakTeksPdf`).
- **Wording yang diassert**: `/Persetujuan Kesesuaian Kegiatan Pemanfaatan Ruang/i`
  (di PDF tampil KAPITAL; pencocokan case-insensitive).
- **Jebakan body 61 byte**: endpoint cetak bisa menjawab `200 application/pdf` berisi
  `{"status":404,"keterangan":"File tidak ditemukan di storage"}`. Selalu cek magic
  `%PDF` sebelum menyimpulkan sukses — spec ini `expect(magic).toBe("%PDF")` sehingga
  kegagalan storage muncul sebagai kegagalan yang jelas, bukan PDF "kosong".
- Tutup pratinjau dengan `Kembali` lalu pastikan `iframe[title="pdf preview"]` hilang.

### 8A.5 Timeout

`test.setTimeout(420_000)` — blok verifikasi UI (buka menu + reload + pratinjau PDF)
menambah waktu di atas alur form yang sudah panjang.

---

## 9. Jebakan umum (ringkas)

1. `npx` rusak di repo ini → pakai `node .\node_modules\@playwright\test\cli.js`.
2. Tidak ada `actionTimeout` di `playwright.config.js`; locator gagal akan
   retry sampai timeout test → selalu set timeout eksplisit per `expect`.
3. Elemen radio/checkbox Vuetify tersembunyi → `check({ force: true })` /
   `click({ force: true })`.
4. `page.locator("div").filter({ hasText }).last()` sangat lambat (scan seluruh
   subtree, tanpa short-circuit). Ganti dengan `div:has(> .v-input):has-text(...)`
   atau anchor teks + `xpath=ancestor::*[...][1]`.
5. `getByRole("option")` bisa mengambil opsi dari dropdown yang sudah tertutup →
   batasi ke `.v-overlay--active .v-list-item`.
6. Teks di dalam atribut `value` tidak terlihat oleh `getByText` → `toHaveValue()`.
7. Setelah upload sukses tombol "Pilih Dokumen" hilang, jadi locator yang
   di-scope oleh ancestor tombol itu berhenti match → assert nama file di level
   `page`.
8. Pilihan radio yang bergantung pada jawaban lain (mis. "Terbit di luar sistem
   OSS" setelah `Sudah`) belum ada di DOM saat halaman dimuat → pasang locator
   setelah jawaban pemicunya diklik.
9. `check({ force: true })` pada radio Vuetify bisa gagal dengan
   `Clicking the checkbox did not change its state` walau elemen ter-resolve;
   klik label teksnya lalu verifikasi dengan `toBeChecked()`.
10. Tab pada halaman `detail-kegiatan` ber-role **`tab`**, bukan `button`
    (`getByRole("button", { name: "Persyaratan Dasar" })` tidak match sama sekali).
11. Pertanyaan UUCK memakai `value="02"` untuk **Ya**; `value="01"` adalah
    jawaban "Tidak" milik pertanyaan lain. Jangan copy-paste dari SKPBKI.
12. State tanggal yang sudah terisi jangan diverifikasi dengan
    `not.toHaveValue("")` (lolos walau nilainya salah). Pakai pola
    `toHaveValue(/^01\/\d{2}\/\d{4}$/)`.
13. Autocomplete "Pilih lokasi usaha" bisa tetap menampilkan daftar lama
    (Jawa Timur/Kalimantan, dsb.) walau input sudah terisi hasil ketikan —
    `pressSequentially` selesai sebelum response server kembali. Bungkus
    pemilihan lokasi dalam retry: `fill("")` → ketik ulang → tunggu opsi
    `Darat - <nama>, <provinsi>` (timeout pendek, mis. 20s) → klik.
14. `Proses` bisa sudah `enabled` padahal unggahan Rencana Teknis belum selesai;
    tunggu `.v-progress-linear--active` hilang lalu klik. Setelah itu assert
    hasil di level **row tabel** (`getByRole("row").filter({ hasText })`),
    bukan `getByText` global, karena judul dokumen juga muncul di tempat lain.