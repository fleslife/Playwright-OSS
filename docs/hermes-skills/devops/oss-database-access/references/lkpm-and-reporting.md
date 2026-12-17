# LKPM and reporting status (oss_rba_test)

Use when the question is "has this project reported LKPM?" / "sudah lapor atau belum" / "halaman belum lapor". Several tables look like LKPM; only one holds it.

## The LKPM report table

`l_lkpm.lkpm_t_laporan` — LKPM reports for OSS 1.0 **and** RBA.

- RBA rows: `is_rba = 1` **and** `id_proyek_oss = 'R-…'` (varchar). ~1.5 M such rows, every one carrying the project code.
- Legacy rows: `is_rba IS NULL` (~1.3 M), usually with `id_proyek` bigint set; some also carry `id_proyek_oss`.
- `id_proyek` (bigint) is the legacy surrogate and stays NULL on RBA rows — it is not a join key to `R-…`.

Columns: `id_laporan`, `id_proyek_oss`, `id_proyek_oss_old`, `id_ref_permohonan`, `id_ref_perubahan`, `id_investor`, `is_rba`, `periode_tahun`, `periode_semester`, `periode_bulan`, `periode_tahap` (`KONSTRUKSI`/`PRODUKSI`), `periode_tahap_mulai_*`/`selesai_*`, `status_laporan`, `id_status_laporan`, `tgl_laporan`, `tgl_disetujui`, `id_reviewer`, `flag_inline`, `jml_proyek_inline`.

`status_laporan` is free text and inconsistent in case/synonym; compare with `upper(trim(status_laporan))`: `DRAFT` → `SENT` → `NEED_UPDATED` (`NEED UPDATED`, `NEED_UPDATE`) → `APPROVED`, plus `PERLU PERBAIKAN`, `Terkirim`, `Disetujui Daerah`, `DELETED`.

## Detail chain

```text
l_lkpm.lkpm_t_laporan (id_laporan)
  └─ l_lkpm.lkpm_r_identifier (id_laporan → id_identifier)
       ├─ lkpm_r_investasi      ├─ lkpm_r_naker      ├─ lkpm_r_produksi
       ├─ lkpm_r_kewajiban*     └─ lkpm_r_penilaian   (all keyed id_identifier)
  └─ l_lkpm.lkpm_review (id_laporan)   -- review history
  └─ l_lkpm.lkpm_t_log  (id_laporan)   -- action log
```

`l_lkpm.lkpm_t_komersial` records the commercial start per project: `id_data_proyek` = `R-…`, `tanggal_mulai`, `tanggal_pengajuan`. That date is what puts a project in the `PRODUKSI` reporting stage.

## Tables that are NOT LKPM

| Table | What it really is |
|---|---|
| `oss_rba_pengawasan_laporan.t_laporan_perizinan` | Per-permit pengawasan reports (`LB-…`) for KBLI 80100/80110 and friends: numeric `status_laporan` (`00`,`01`,`03`,`12`,`21`,`31`,`99`), `jenis_laporan` `01/02/03`, `data_detail_laporan` like `{"keterangan":"Wilayah Hukum Polda …"}`. Zero rows here says nothing about LKPM |
| `oss_rba_pengawasan.t_lkpm_laporan_pertama_oss` | First-report flag table with a single row on staging; absence is not evidence |
| `oss_rba_pengawasan.t_bridging_lkpm` | Legacy→OSS bridge, 0 rows on staging |
| `oss_rba_pengawasan.merger_lkpm` | ~1.3 M merged/legacy mirror keyed `id_proyek_oss` — a copy, not the source |
| `oss_rba_master.m_kbli_lkpm`, `m_kbli_lkpm_normalisasi`, `m_status` | All empty (0 rows) on staging, so no KBLI-rule or status label can be read from the DB |

## Procedure

1. Read the project row first: `SELECT id_proyek, nama_proyek, kbli, jenis_proyek, status, status_proyek, flag_cabut, created FROM oss_rba_perizinan.t_nib_proyek WHERE id_proyek = 'R-…'`. `status_proyek = '02'` / `status = '07'` describe the stage; mention it before the table talk.
2. Canonical check:

```sql
SELECT id_laporan, periode_tahun, periode_semester, periode_bulan, periode_tahap,
       status_laporan, tgl_laporan, tgl_disetujui
FROM l_lkpm.lkpm_t_laporan
WHERE is_rba = 1 AND id_proyek_oss = 'R-…'
ORDER BY id_laporan DESC;
```

3. Prove the table is in use before calling an empty result "belum lapor": count rows by `upper(status_laporan)` for `is_rba = 1`, and list the same account's other projects that do have reports (`id_proyek_oss IN (SELECT id_proyek FROM oss_rba_perizinan.t_nib_proyek WHERE id_permohonan = 'P-…')`). Several rows per period are normal (per permit, per tahap, re-submission) — dedupe by `id_proyek_oss` when counting projects.
4. Name `oss_rba_test` in the answer and say which table you used.

## "Belum lapor" is computed, not stored

No flag column, and no view or function in the database contains LKPM logic (`pg_views.definition`, `pg_proc.prosrc` both empty for `lkpm`). The page state is derived: a project with an obligation for the active `periode_tahun` (+`periode_bulan`/`periode_semester`) and `periode_tahap`, with no report in `SENT`/`APPROVED` for that period.

To make a project code appear on the belum-lapor list:

- project active and owned by the NIB (`t_nib_proyek.flag_cabut = '00'`, not an inline/cabang project — `lkpm_proyek_inline`);
- reporting stage already started — construction date, or a commercial date in `l_lkpm.lkpm_t_komersial.tanggal_mulai` for `PRODUKSI`;
- no report for the running period: `DRAFT` does not close the obligation, but the page then shows it as a draft rather than belum lapor.

When all of that holds and the project still does not appear, the filter lives in the LKPM service, not the DB — ask for the page's cURL (`*lkpm*`) and compare its rows against `lkpm_t_laporan` instead of guessing the predicate.

## Traps

- **Do not filter `l_lkpm.lkpm_t_laporan` by `id_user`.** 2.8 M rows, no useful index: the scan runs ~30 s and returns nothing for a current account (`id_user` is OSS 1.0 era).
- **Do not join `l_lkpm.id_proyek` (bigint) to an `R-…` code.** Use `id_proyek_oss` + `is_rba = 1`.
- **`is_rba` is the partition between eras** — `GROUP BY is_rba` first, or legacy counts drown the RBA answer.
- **A report row is not "approved".** Report `status_laporan` and `tgl_disetujui` together; `DRAFT`/`SENT` are not accepted, and many `SENT` rows never get a `tgl_disetujui`.
