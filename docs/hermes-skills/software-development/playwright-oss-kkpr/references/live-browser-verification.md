# Menjalankan UI OSS di browser (verifikasi / demo)

Resep konkret untuk membuka alur OSS (staging) di browser, mengambil bukti, dan menjawab
pertanyaan "apakah browsernya muncul di desktop?". Dipakai bersama `SKILL.md`.

## 1. Pilih mode

| Kebutuhan | Alat | Jendela di desktop |
| --- | --- | --- |
| Inspeksi DOM, ambil teks/atribut, screenshot per langkah, reproduksi bug | `browser_exec` (Browser-agent) | tidak (headless) |
| User harus melihat browser bekerja, atau ikut login/intervensi | chrome-devtools MCP | ya (Chrome terpasang milik user) |
| Eksekusi spec repo apa adanya | Playwright CLI `--headed` | ya (Chromium Playwright) |

Jangan menebak modenya — buktikan:

```python
# browser_exec
print(cdp('Browser.getVersion'))   # product Chrome/..., userAgent ... HeadlessChrome/...
```

```bash
# chrome-devtools MCP aktif -> Chrome headful benar-benar ada window-nya
powershell -NoProfile -Command "Get-Process chrome | Where-Object {$_.MainWindowTitle} | Select-Object Id,MainWindowTitle | Format-Table -AutoSize"
```

Window title `Login - OSS Berbasis Risiko - Google Chrome` = bukti headful yang bisa dikutip ke user.

## 2. browser_exec (headless)

```python
new_tab("https://ui-login.oss.go.id/login")
wait_for_load()
import time; time.sleep(3)          # SPA OSS: innerText masih kosong tepat setelah load
print(page_info(), js("location.href"))
# viewport desktop, kalau default kecil (mis. 762x428) screenshot terpotong
try: cdp('Emulation.setDeviceMetricsOverride', width=1440, height=900, deviceScaleFactor=1, mobile=False)
except Exception as e: print("resize fail:", e)
print(capture_screenshot())
```

- `ui-login.oss.go.id` **redirect** ke `ui-login-stg.oss.go.id` di staging — assert pakai URL akhir.
- Screenshot tersimpan di direktori tmp harness; **copy dulu** ke path stabil, baru kirim sebagai
  `MEDIA:<path>` (tmp bisa dibersihkan):
  `cp "<shot.png>" "$HOME/AppData/Local/hermes/cache/scratch/qa-shots/<nama>.png"`
- Kalau sebuah host menjawab `ERR_NETWORK_ACCESS_DENIED` di harness padahal `curl` dari terminal
  mendapat 200, itu kebijakan jaringan harness untuk host tersebut — pindahkan host itu ke
  chrome-devtools (Chrome asli) atau cukup andalkan `curl` untuk verifikasi HTTP.

## 3. chrome-devtools MCP (headful, terlihat user)

```python
tool_call([{ "name": "mcp__chrome_devtools__new_page",
             "arguments": { "url": "https://ui-login-stg.oss.go.id/login", "timeout": 60000 } }])
```

- Default navigation timeout 10 dtk → SPA OSS gagal `Navigation timeout of 10000 ms exceeded`
  walau halaman akhirnya terbuka. Selalu kirim `timeout: 60000` (atau `navigate_page` dengan
  `timeout` sama).
- Kalau `new_page` timeout, cek `list_pages`: halaman biasanya tetap ada (`about:blank`) → lanjutkan
  dengan `navigate_page(pageId, type="url", timeout=60000)`.
- `take_screenshot(filePath=...)` **ditolak** bila path di luar workspace root MCP
  (`Access denied: ... not within any of the configured workspace roots`). Panggil tanpa `filePath`:
  responsnya sudah berisi `MEDIA:C:\Users\<user>\AppData\Local\hermes\cache\images\img_*.jpg` →
  teruskan baris itu ke user.
- Setelah selesai demo, tutup tab lewat `close_page` supaya jendela Chrome user tidak menggantung.

## 4. Playwright `--headed` (spec repo)

```powershell
node ".\node_modules\@playwright\test\cli.js" test tests/Staging/Darat_MBR.spec.js --project=chromium --headed --reporter=line
```

Prasyarat di mesin: clone repo `fleslife/Playwright-OSS` + `npm install` (Node ≥ 22 ada), `.env`
berisi kredensial dari `.env.example`, dan browser Playwright terpasang. Tanpa `--headed` spec
berjalan headless dan tidak ada jendela.

## 5. Login & kredensial

- Jangan pernah mengetik password ke form login; minta user login sendiri di jendela headful,
  atau pakai `storageState.json` hasil `playwright codegen --save-storage=state.json`, lalu
  `test.use({ storageState })` / `browser.new_context({ storageState })`.
- Untuk QA OSS, bukti yang diminta user biasanya: screenshot + teks/DOM nyata + status HTTP, bukan
  narasi "sudah saya coba".
