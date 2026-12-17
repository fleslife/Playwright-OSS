# Hermes Skills — OSS (salinan)

Salinan skill milik **Hermes Agent** yang relevan dengan OSS, disalin dari
`%LOCALAPPDATA%\hermes\skills` ke repo ini supaya knowledge-nya ikut terversioning
bersama spec Playwright.

- **Sumber:** `C:\Users\flesp\AppData\Local\hermes\skills`
- **Tanggal salin:** 2026-12-15
- **Cakupan:** hanya skill yang menyebut OSS/KKPR/PKKPR/SINAS/LKPM (14 dari 84 skill).
  Skill non-OSS (apple, creative, productivity umum, dll.) tidak disalin.
- **Integritas:** 59 file, hash SHA-256 diverifikasi identik dengan sumber.

Struktur kategori (`devops/`, `software-development/`) dipertahankan apa adanya.
Setiap skill berisi `SKILL.md` (frontmatter YAML + isi) plus `references/`,
`templates/`, `scripts/`, atau `assets/` bila ada.

---

## Daftar skill

### devops

| Skill | Ver | File | Isi |
| --- | --- | --- | --- |
| [oss-database-access](devops/oss-database-access/SKILL.md) | 1.8.1 | 18 | OSS Postgres via DBX. Staging **wajib** `oss_rba_test`. Model data, KBLI, LKPM, PSE/BULN, file storage, workflow step engine. |
| [oss-terbitkan-kkpr](devops/oss-terbitkan-kkpr/SKILL.md) | 1.0.0 | 2 | Terbitkan KKPR Darat via `POST /stg/v1/kl/rba/receiveLicenseKKPR` + verifikasi DB. |
| [oss-workflow-step-timer](devops/oss-workflow-step-timer/SKILL.md) | 1.0.0 | 1 | SLA/FIKPOS timer, jalur `50` vs `58`, arti `status_respon` 43/45/48/99. |
| [oss-sinas-integration](devops/oss-sinas-integration/SKILL.md) | 1.0.0 | 3 | Integrasi SINAS/OSS perizinan industri, KBLI kewenangan pusat. |
| [oss-tanpa-kkpr-pasal43](devops/oss-tanpa-kkpr-pasal43/SKILL.md) | 1.0.0 | 2 | Alur Tanpa KKPR Pasal 43 (reuse KKPR). |
| [oss-add-kbli-manual](devops/oss-add-kbli-manual/SKILL.md) | 1.0.0 | 1 | Menambah KBLI v2025 ke akun OSS lewat DB. |
| [oss-actor-lookup](devops/oss-actor-lookup/SKILL.md) | 1.0.0 | 1 | Resolusi akun, verifikator, instansi, kewenangan. |
| [oss-rdtr-scenario-submit](devops/oss-rdtr-scenario-submit/SKILL.md) | 1.0.0 | 3 | Replay submit skenario RDTR sampai PD/PB terbit. |
| [oss-rdtr-pd-pb-e2e](devops/oss-rdtr-pd-pb-e2e/SKILL.md) | 1.1.0 | 2 | E2E alur PD/PB (RDTR, KEK). |
| [oss-fe-role-button-logic](devops/oss-fe-role-button-logic/SKILL.md) | 1.0.0 | 2 | Tombol `pemrosesan-stg` berbeda per role; decode token OSS. |
| [oss-satu-lini](devops/oss-satu-lini/SKILL.md) | 1.0.0 | 1 | Triase 404 Satu Lini + aturan dropdown UU. |
| [oss-pse-integration](devops/oss-pse-integration/SKILL.md) | 1.0.0 | 1 | Integrasi PSE/TDPSE & SIUPMSE. |

### software-development

| Skill | Ver | File | Isi |
| --- | --- | --- | --- |
| [playwright-oss-kkpr](software-development/playwright-oss-kkpr/SKILL.md) | 1.10.0 | 19 | Menulis/memperbaiki spec Playwright untuk alur KKPR OSS. Referensi: MBR, Migas, SKPBKI, PKKPR scenarios, cetak PKKPR, beranda/perpanjangan, repo map, live browser verification. |
| [jira-backlog-qa](software-development/jira-backlog-qa/SKILL.md) | 1.3.0 | 3 | QA satu item backlog Jira end-to-end di browser. |

---

## Catatan penting

### `user_key` OSS ikut tersalin

Beberapa skill memuat konstanta `user_key` FE OSS (`f9c53f…6dcc`) secara literal —
nilainya sudah publik di bundle SPA, tapi tetap perlu Anda sadari:

- [oss-terbitkan-kkpr/SKILL.md](devops/oss-terbitkan-kkpr/SKILL.md)
- [oss-database-access/references/file-download-and-storage.md](devops/oss-database-access/references/file-download-and-storage.md)
- [playwright-oss-kkpr/references/cetak-pkkpr-verification.md](software-development/playwright-oss-kkpr/references/cetak-pkkpr-verification.md)

Tidak ada password, token JWT, atau kredensial akun yang tersalin — skill-skill ini
memang dirancang untuk tidak menyimpannya (memakai `browser_vault` / `.env`).

### Skill ini memakai tool Hermes, bukan tool VS Code

Isi skill menyebut tool milik Hermes (`browser_exec`, `browser_vault`, `terminal`,
`GET_ISSUE`, `hermes vault`). Di repo ini padanannya berbeda:

| Hermes | Padanan di repo ini |
| --- | --- |
| `terminal` | tool `powershell` |
| `browser_exec` | Playwright MCP / `npx playwright test --headed` |
| `browser_vault` | `.env` (`STAGING_LOGIN_USERNAME`, `STAGING_LOGIN_PASSWORD`) |
| DBX MCP | DBX MCP (sama) — connection `OSS Staging` = `8981dad1-c89b-4a0d-8ca2-5d7fe76f56ba` |

### Skill lokal repo ini

Dokumen di `docs/` (root) tetap jadi acuan utama untuk spec di repo ini:
`SKILL_PKKPR_Scenarios.md`, `SKILL_MBR_KKPR_Automation.md`,
`SKILL_MIGAS_KKPR_Automation.md`, `SKILL_SKPBKI_KKPR_Automation.md`,
`SKILL_Beranda_UI_Perpanjangan.md`, `SKILL_Live_Browser_Verification.md`.
Folder ini adalah **sumber tambahan** (terutama untuk sisi DB/API yang tidak
tercakup dokumen lokal).
