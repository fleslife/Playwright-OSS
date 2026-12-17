# Permohonan izin, KKPR template, and hard-delete order

Merged from the `database-querying` skill of the home PC (`references/oss-rba-staging.md`,
2026-11-25). The deep schema map stays in `oss-data-model.md`; this file holds what that map
does not: the permit-application layer, the KKKPR-vs-PKKPR template root cause, the
`flag_perpanjangan` trigger semantics, which date a certificate prints, and the delete order
around `l_lkpm`.

## Which database (two names, not aliases)

- `oss_rba_test` — the reachable staging DB. Use it for staging questions.
- `oss_rba_user` — sibling DB on the same host. If it answers
  `no pg_hba.conf entry for host "<client ip>", user ..., database "oss_rba_user", SSL off`,
  it is simply not granted to this client: retry logic will not help. Report which DB the
  numbers came from instead of hunting a connection fix.

## The permit application row

`oss_rba_perizinan.t_permohonan_izin` holds one row per license application: `id_lic` names
the license (e.g. `056000000002` = PKKPR Darat), `id_proyek` links the project, `id_permohonan`
the NIB application, `id_daerah` the region.

- Decode a code from `oss_rba_master.m_status_respon_detail` filtered by `id_lic` +
  `status_respon`: `uraian_respon_pelaku_usaha` is what the applicant sees,
  `uraian_respon_verifikator` the internal wording. **Codes are license-specific** — `00` =
  "Menunggu Verifikasi Persyaratan" for PKKPR Darat, while `50`/`51`/`58` = disetujui / masih
  berlaku / terbit (`58` = "Terbit"). `oss_rba_master.m_izin_keterangan_status_respon` carries the longer
  per-license narrative for one code. Some codes used by live rows are simply absent from the
  master for that `id_lic` — `48` on PKKPR Darat has no row at all — so answer "code tanpa
  master" and show the chain instead of inventing a label or silently reusing `50`'s wording.
- `status_respon='00'` + `status_final='00'` + NULL `no_respon`/`tgl_respon`/`tgl_terbit` = no
  decision yet, even when `updated` is recent. A recent `updated` with an unchanged code means
  another column changed — diff against `hist_t_permohonan_izin` before describing a
  transition.
- **`t_permohonan_izin` has no `kbli` column.** When one request asks for kbli + `id_lic` +
  kawasan per izin, the classification comes from the project (`t_nib_proyek.kbli`), the
  licence from `id_lic`, and the zone fields from that project's `t_nib_proyek_lokasi` row
  (`kawasan`, `jenis_kawasan`, `flag_kawasan`, `flag_rdtr`) — `id_proyek_lokasi` on the permit
  row is frequently NULL, so join through `t_nib_proyek.id_proyek_lokasi`.
- **`id_kewenangan` is NULL on staging rows; the populated column is `kewenangan`** (1 char).
  Label it from `oss_rba_master.m_table`, grup `jns_kewenangan`: `00` Menteri/Kepala Badan,
  `01` Gubernur, `02` Bupati/Walikota, `03` KPBPB (Batam/Bintan/Karimun), `04` Administrator
  KEK. Do not confuse it with `jns_kewenangan_lingkungan` (Pusat/Provinsi/Kab-Kota/OSS).
- No row in `oss_rba_services.t_permohonan_izin_inbox` and none in `t_permohonan_izin_sla`
  means the application has not been picked up by a verifier yet — and, separately, that its SLA
  timer has not been created. Do not read the second as "SLA rule missing": the rule lives in
  `m_izin_sla` and the timer row is minted only when the status enters a timed stage. Report both
  facts ("belum diproses, dan timer SLA belum dibuat"), not just the first.
- `t_permohonan_izin_log_respon` exists only in the `oss_db` and `oss_rba_perizinan_log`
  schemas. Querying `oss_rba_perizinan.t_permohonan_izin_log_respon` returns an empty column
  list: that means the schema is wrong, not that the log is empty. In `…_log` it is the trail to
  read for "siapa yang mengubah status izin ini": `id_log` (`L-…`), `status_respon`, `tgl_respon`,
  free-text `keterangan`, and `id_profile` — join that to `oss_rba_auth.m_profile.username` to name
  the actor. See "Jejak audit satu izin" below.
- `oss_db.m_izin` has no `nama_izin` column (`nama_dokumen` is the label) and may hold no row
  for a given `id_lic`; the per-license wording in `m_izin_keterangan_status_respon` is the
  reliable name source.

## Why one KKPR document renders as KKKPR and another as PKKPR (confirmed root cause)

Several perpanjangan applications can share one location and one RDTR commitment — same
`L-…` row with `flag_rdtr='Y'`, same `t_izin_pkkpr` (`id_komitmen_pkkpr = RDTR-…`,
`tipe_rtr='RDTR'`, `jenis_kkpr='01'`, `flag_kkpr_baru='Y'`) — and still render different
PDFs. When the permit data is identical, the discriminator sits on the **application row**,
i.e. on how the application was created:

| Signal | Auto / konfirmasi path (renders KKKPR) | Webform perpanjangan path (renders PKKPR) |
|---|---|---|
| `t_permohonan_izin.flag_perpanjangan` | `N` | `P` or `Y` |
| `t_permohonan_izin.flag_webform` | `N` | `Y` |
| `t_izin_journey.total_duration` | `0` (generated instantly, no verification) | thousands of seconds |
| `t_izin_pkkpr` row on the project's own `id_proyek` | none (the KKPR row points at the original project) | none |

Verified on staging: three izin sharing the *same* `id_proyek_lokasi`/komitmen RDTR produced
PKKPR for the two created through the perpanjangan webform path and KKKPR for the one created
by the automatic RDTR path; flipping `flag_perpanjangan='N'` + `flag_webform='N'` made all
three render KKKPR without touching KKPR data.

Retest lever (confirmed A/B shape): set `flag_perpanjangan='N'` **and** `flag_webform='N'` on
the failing applications only, keep a known-good `N`/`N` application as the control, ask for a
hard refresh (Ctrl+Shift+R — the row changed, the browser cache may not have), and re-open the
Perpanjangan KKPR menu. If both still render PKKPR, the next candidates are: a `tgl_terbit_oss`
copied from an old permit, then a forced `status_respon` with no `status_final`/`no_respon`.

Worth reporting alongside: `tgl_terbit_oss` copied from an old permit (a 2026 application
carrying a 2024 date), `keterangan = 'DISETUJUI by Verifikator_…'` + a filled `tgl_respon` on
one row only, and a `status_respon` forced to a final code (`58`) while `status_final`,
`no_respon`, `tgl_terbit` stay `00`/NULL — a hand-forced terbit state is not the same input as
a real issuance, so it can itself change which template the service picks.

## `flag_perpanjangan` semantics (read from the DB triggers)

- `N` = permohonan baru (not a perpanjangan).
- `P` = perpanjangan submitted, not yet approved (transient).
- `Y` = perpanjangan approved — set automatically by trigger
  `t_permohonan_izin_before_response_updated`:
  `if new.status_respon='50' and old.flag_perpanjangan='P' then new.flag_perpanjangan='Y'`.
- The same trigger does `if old.flag_perpanjangan in ('P','Y') then new.tgl_terbit = old.tgl_terbit`,
  which is why perpanjangan rows carry the *original* permit date in `tgl_terbit`/`tgl_terbit_oss`
  (e.g. a 2023/2024 date on a 2026 record) — expected behaviour, not corruption.
- Trigger `t_permohonan_izin_log_perpanjangan` inserts `PR-…` into
  `oss_rba_perizinan_log.t_permohonan_izin_perpanjangan` on the `P -> Y` transition (707 rows
  on staging).

Read trigger sources with `pg_proc.prosrc` (`where prosrc ilike '%flag_x%'`) before guessing a
flag's meaning — this schema has no column comments at all.

## Which date the KKPR certificate prints

- `status_respon = '58'` (terbit) → the document uses **`tgl_terbit_oss`**.
- `status_respon = '50'` (disetujui) → the document uses **`tgl_terbit`**.

Coverage on staging (PKKPR Darat `056000000002`): at `58`, 219.696/221.583 rows have
`tgl_terbit_oss` (1.887 blank); at `50`, only 733/3.093 have `tgl_terbit` (2.360 blank). A
status flip 58 → 50 can therefore empty the date in the PDF while nothing else changed —
always check both columns for the record under test. `tgl_terbit` is filled by trigger from
`tgl_respon` when `status_respon in ('50','57','58')` and `tgl_respon is not null`.
Perpanjangan rows can carry an inherited date (`tgl_terbit_oss < created`), e.g. a 2024-02-10
OSS date on a 2026-11-11 record.

## "PD sudah terbit atau belum?" — classify with the permit row, not the project status

A `t_nib_proyek.status` band is a wizard step, so one band always mixes several issuance
states. When the user asks whether a status "terbagi dua: PD sudah terbit vs belum", confirm
the split from child rows and label the axis you counted:

| population | predicate | measured on 541 status-`04` projects of one year |
|---|---|---:|
| dokumen terbit | PKKPR permit exists and `tgl_terbit IS NOT NULL` | 27 |
| diajukan, belum terbit | PKKPR permit exists, `tgl_terbit IS NULL` | 48 |
| belum pernah mengajukan | no PKKPR permit at all | 466 |

PKKPR permit = `t_permohonan_izin` with `id_lic LIKE '056%'`. `t_nib_proyek` carries **no**
document number or issuance date, so "sudah terbit?" is never readable from the project row.

`t_nib_proyek.flag_tanpa_pd` is a **separate axis**, not a proxy for issuance: `N` = jalur
butuh PD, `Y` = jalur tanpa PD (507 vs 34 on the same 541). Quantify both and say they cross —
reporting "PD terbit vs belum" with the `flag_tanpa_pd` numbers (or vice versa) misstates the
account, and a `Y` project can still own an issued permit.

## Menu `Perpanjangan KKPR` (endpoint, gates, blast radius)

Endpoint FE: `POST /stg/v1/izin-read/nonpesorangan/dataTablePkkprPerpanjangan` with
`{"permohonan":{"id_permohonan":"P-…"},"filters":[],"order":{"column":"tgl_exp_pkkpr","dir":"asc"}}`.
It answers to a plain `curl` from `terminal` with the FE token, so `recordsTotal` + returned ids
is a usable oracle between one-field DB changes — bisect the filter instead of guessing it.

**`tgl_exp_pkkpr` = `coalesce(tgl_terbit, tgl_terbit_oss)` of the PKKPR permit + 3 years.**
`tgl_terbit` wins whenever it is filled: a permit with `tgl_terbit 2023-11-07` and
`tgl_terbit_oss 2026-11-06` showed exp `2026-11-07`; `2024-02-10` → `2027-02-10`.

Consequence for troubleshooting: when the user says "tgl_terbit_oss sudah saya ubah ke 2023-12-01
tapi tetap tidak muncul", read **`tgl_terbit`** before anything else — if it is filled, that OSS-date
edit was a no-op. Explain the precedence and point at the column that actually feeds the formula
instead of re-checking the status/flags.

Gates proven by one-field A/B on staging:

| gate | evidence |
|---|---|
| `t_nib_proyek.status = '07'` | an `08` project is absent; flipping `08 → 07` made it appear (total 4 → 5) |
| `t_izin_pkkpr.tgl_terbit_perpanjangan IS NULL` | clearing it (plus `nomor_izin_otomatis_perpanjangan`) made a record appear (5 → 7); granting a renewal removed one the next day |
| exp inside a ~90-day window | batch rows at exp `2026-11-05…11-28` and one at `+76 days` appeared; rows at exp `2029…` did not |

Not gates — do not blame them for a missing/extra row: `l.flag_rdtr` (`N` and `Y` both appear),
`status_respon` (`48` and `50` both appear), `t_izin_pkkpr.status` (`00`/`01`/`03` all appear),
`status_kkpr` (`0`/`99`), `t_izin_pkkpr.created` (backdating it changed nothing), and — user-confirmed —
**`t_permohonan_izin.flag_webform` is not a menu gate**: a permit that appears in the menu was `Y`,
and forcing it to `N` changed nothing. `flag_webform` is the *outcome of the KKPR scenario that ran*
(KKPR Penilaian → `N`, Penguasaan Lahan selain NonKondisi → `Y`, SKPBKI → `N`), so never edit it "to
make the menu work" — that corrupts the scenario instead of fixing the list.

### Menyiapkan satu izin agar muncul (verified recipe)

User's rule, reproduced end to end: a permit shows up when **project `status='07'`** *and*
**`tgl_terbit` (for `status_respon 50`) / `tgl_terbit_oss` (for `58`) is ≈3 years old** — set it to
`(current_date + 1 - interval '3 years')::date` so `exp = current_date + 1`, the edge of the window —
plus `status_final='01'` and `flag_perpanjangan='N'`.

```sql
-- status_respon 50 → ubah tgl_terbit; status_respon 58 → ubah tgl_terbit_oss
UPDATE oss_rba_perizinan.t_permohonan_izin
   SET tgl_terbit = (current_date + 1 - INTERVAL '3 years')::date, status_final = '01'
 WHERE id_permohonan_izin = 'I-…' AND status_respon = '50';
```

Read `tgl_terbit`/`status_final` **before** writing (the row moves under you) and keep the old value in
`WHERE` when repeating the batch. Verified A/B: same permit appears after this write on a `07` project
and stays hidden with `status='04'` even when the date is already 3 years back — the project status is
the blocking gate, the date only decides the window. Making an `04` project look menu-eligible therefore
requires editing `t_nib_proyek.status` too; offer it as a separate decision, never as part of the date fix.

### What the user's "ajukan perpanjangan" click writes

Measured right after the FE action (no perpanjangan row yet): `status_respon 50 → 48`,
`flag_perpanjangan N → P`, and **`flag_webform N → Y`** — all five permits in the account that sat at
`flag_perpanjangan='P'` were `Y`, none `N`. `t_permohonan_izin_log_respon` gains no row for the `48`,
and `oss_rba_perizinan_log.t_permohonan_izin_perpanjangan` stays empty until `P → Y` (the trigger fires
only on that transition), so "belum ada baris `PR-…`" is normal during `P`, not a missing record.
Because the service derives `flag_webform='Y'` from the perpanjangan path, forcing it back to `N` while
`flag_perpanjangan='P'` contradicts the scenario and can make the pending verification reject the row —
say that before doing it.

**A brand-new project can be blocked by a renewal that belongs to its location, not to it.**
`t_izin_pkkpr` is keyed by `id_proyek_lokasi`, so `tgl_terbit_perpanjangan` +
`nomor_izin_otomatis_perpanjangan` describe the *location*. A new project that reuses an `L-…`
whose PKKPR already had a renewal issued looks healthy on every other axis (`status_respon 58`,
project `07`, exp inside the window) and is still filtered out of the menu. When the user reports
"proyek baru tidak tampil padahal PB/PD terbit dan tanggal sudah saya ubah", pair the missing
project with one the menu *does* show and diff their KPPR rows instead of re-examining dates:

```sql
SELECT p.id_proyek, p.status, p.id_proyek_lokasi, k.id_komitmen_pkkpr, k.status,
       k.tgl_terbit_perpanjangan, k.nomor_izin_otomatis_perpanjangan
FROM oss_rba_perizinan.t_nib_proyek p
JOIN oss_rba_perizinan.t_izin_pkkpr k ON k.id_proyek_lokasi = p.id_proyek_lokasi
WHERE p.id_proyek = ANY(ARRAY['R-…missing','R-…visible']);
```

A row that is `status='00'` (Belum Diperpanjang) **and** carries a renewal date/number is an
inconsistent pair written by two different paths — report it as a data finding, and say that
clearing it re-opens the menu for every permit on that location, not only the project under test.

**Measure blast radius in permits, not projects.** One location can carry millions of projects
(an RDTR bulk-uploaded `L-…` reached ~2,6 M) while only a handful of PKKPR permits sit on it.
Before proposing a write on the shared record, count the permits and the ones near expiry:

```sql
SELECT count(*) AS izin,
       count(*) FILTER (WHERE (coalesce(tgl_terbit,tgl_terbit_oss)+INTERVAL '3 years')::date
                              <= current_date + 90) AS exp_dekat
FROM oss_rba_perizinan.t_permohonan_izin
WHERE id_proyek_lokasi = '<L-…>' AND id_lic = '056000000002';
```

Quote those two numbers ("19 izin, 6 di antaranya exp ≤ 90 hari") rather than the project count —
the project figure reads as catastrophic and is the wrong unit for a permit-level write.

**The `status_pkkpr_perpanjangan` label is `t_izin_pkkpr.status` rendered through
`oss_rba_master.m_table` grup `status_pkkpr_perpanjangan`**: `00` Belum Diperpanjang,
`01` Menunggu Verifikasi, `02` Disetujui, `03` Ditolak, `04` Perlu Perbaikan. That is why a whole
list can read "Menunggu Verifikasi" while the permit's `flag_perpanjangan` is `N` — the label
tracks the PKKPR row, not the permit.

**Blast radius: the label lives on a shared `t_izin_pkkpr` row, one per location.** 13 permits
collapsed to 6 PKKPR records whose locations were used by 2 / 6 / 7 / 15 / 21 / **109** projects,
so writing `status='00'` to change 13 rows would have relabelled 160 projects. `t_nib_proyek.id_komitmen_lokasi`
is NULL on those projects, so there is no per-project key to target; isolating one permit would
require cloning the `L-…` row and its PKKPR (≈52 writes across 3 tables, duplicated geometry,
undefined pick order once a location holds several PKKPR rows — 5 333 locations already do).
Do not offer that as if it were cheap.

Low-blast levers, in preference order:

1. **Per-permit `t_permohonan_izin.tgl_terbit`** — the exp formula prefers it, so setting it to a
   recent date pushes one permit (and only its project) out of the window, without touching the
   shared PKKPR. `tgl_terbit_oss` can stay as the OSS issuance display; warn that `tgl_terbit`
   also shows in the permit detail. Verified end-to-end on 13 permits: writing `tgl_terbit =
   current_date` moved every exp to `+3 years` and the menu-eligible count fell 15 → 2; no
   `t_izin_pkkpr` row and no sibling project changed. Guard each statement with the old date
   (`AND tgl_terbit = DATE '<lama>'`) so the batch is idempotent and the revert is the same
   statement with the old value, and export the old dates first — this write is not archived by
   any trigger.

   Prove the lever with one count before and after, using the same predicate the list uses:

   ```sql
   SELECT count(DISTINCT p.id_proyek)
   FROM oss_rba_perizinan.t_permohonan_izin i
   JOIN oss_rba_perizinan.t_nib_proyek p ON p.id_proyek = i.id_proyek
   JOIN oss_rba_perizinan.t_nib_proyek_lokasi l ON l.id_proyek_lokasi = p.id_proyek_lokasi
   LEFT JOIN oss_rba_perizinan.t_izin_pkkpr k ON k.id_proyek_lokasi = l.id_proyek_lokasi
   WHERE i.id_permohonan = 'P-…' AND i.id_lic = '056000000002'
     AND p.status = '07' AND k.tgl_terbit_perpanjangan IS NULL
     AND (coalesce(i.tgl_terbit, i.tgl_terbit_oss) + INTERVAL '3 years')::date
         <= current_date + 90;
   ```
2. `tgl_terbit_perpanjangan` on the PKKPR — removes rows reliably but relabels every project on
   that location; only with the user's explicit OK on the count.

To demo a status change with zero collateral, pick a location used by **exactly one project**
(`(SELECT count(*) FROM t_nib_proyek x WHERE x.id_proyek_lokasi = k.id_proyek_lokasi) = 1`) **and**
project `status='07'`; otherwise the record is either shared or not menu-eligible at all (records
with exclusive locations often belong to `status='04'` projects and never reach the menu).

Practical notes: a per-permit date write makes the row inconsistent with the shared PKKPR's
`tgl_terbit_perpanjangan` (terbit OSS 2023 on a 2026 renewal) — flag that side effect; and after
any change ask for a hard refresh (Ctrl+Shift+R) before judging the menu.

## Sweeping one id across candidate tables

To find every child of one entity: `information_schema.columns where column_name =
'id_permohonan_izin'` (≈105 tables), then per table
`select id_permohonan_izin, count(*) … where id_permohonan_izin in (…) group by 1`, skipping
`*_log`/`*_temp` unless history matters. Children that exist for *every* izin and are worth
diffing: `t_permohonan_izin_kontrol`, `t_permohonan_izin_jangka_waktu`,
`t_izin_otomatis_kontrol` (each carries `nomor_izin_otomatis`), `oss_rba_common.t_izin_journey`
(status + `total_duration`), `oss_rba_services.log_ds` (`id_doc_oss`) and
`t_permohonan_izin_postbox_ds`.

Check `data_type` before building the `IN` list: `id_proyek` is `bigint` in
`l_lkpm.lkpm_t_laporan`, `json` in `oss_rba_pengawasan_laporan.t_laporan_perizinan_kkprl`,
`ARRAY` in `t_laporan_lokasi_laut_detail`, and
`oss_rba_pengawasan_rutin.t_pengawasan_temp_shortlist_2023_07-des*` needs quoted identifiers.
Those raise `22P02`/`42601` instead of returning 0 — re-run them deliberately rather than
counting a swallowed error as "no rows".

## Hard-delete order around `t_nib_proyek`

The FK graph is only partial: 7 tables cascade
(`t_nib_proyek_{kemitraan,lingkungan,lokasi,lokasi_laut,pernyataan_mandiri,produk,syarat}`),
but the important children have **no** FK and must be deleted by hand, in this order, inside
one transaction:

1. `t_permohonan_izin_syarat` (cascades from `t_permohonan_izin`, or delete explicitly by `id_permohonan_izin`)
2. `t_permohonan_izin` — `where id_proyek in (…)` (the bulk: ~87 rows for 96 projects)
3. `t_izin_pkkpr` — `where id_proyek in (…)`
4. `t_nib_kbli` — `where id_proyek in (…)` (~94 rows; `id_proyek` is nullable here, ~6k pre-existing orphans are normal)
5. `t_nib_proyek_lokasi_pernyataan_mandiri`, `t_nib_proyek_lokasi_posisi`
6. `t_nib_proyek` last (its cascades fire)

**Blocker:** `l_lkpm.lkpm_t_kemitraan.id_proyek` is `NO ACTION` — a non-empty match blocks the
delete; check it first. Enumerate children with
`pg_constraint where confrelid='oss_rba_perizinan.t_nib_proyek'::regclass` and `confdeltype`
(`'c'` cascade / `'a'` no action), and find non-FK children via
`information_schema.columns where column_name='id_proyek'` + a count per table. A table whose
enumeration errored or timed out is **not** evidence of zero — re-run just those tables with a
longer `statement_timeout` before reporting that nothing was left behind.

Leave `oss_rba_perizinan_log.*` (and `hist_*`) alone — audit history, not children.
`l_lkpm.lkpm_t_laporan.id_proyek` is a bigint LKPM id, unrelated to `R-…` project ids.

The soft-delete path, the shared-`L-…` rule and the per-child traps are in `SKILL.md` →
"Hapus proyek"; this list only adds the FK/cascade view and the `lkpm_t_kemitraan` blocker.

## Performance notes

- `information_schema` metadata queries: sub-second. Row counts on `t_nib_proyek`: 1–30 s
  each — set `statement_timeout` ≈150 s and driver `timeout` 300–600 s, and keep one
  connection for the whole script.
- `list_user_all` is a view; a bare `username ilike '%foo%'` scan can time out where
  `username = 'foo'` returns instantly — filter exactly when the username is known.

## SLA timer dan "FIKPOS"

**"FIKPOS" bukan konfigurasi.** Tidak ada tabel maupun kolom bernama `fikpos` di seluruh catalog
(`information_schema.columns` → 0 baris). Itu penamaan menu FE untuk tiga tampilan antrean izin
DPMPTSP: `m_menu` `0929` *DALAM PROSES VERIFIKASI (SLA FIKPOS)* (`/datapermohonandpty/verifikasi-fikpos`),
`0930` *…MENUNGGU PERSETUJUAN (SLA FIKPOS)*, `0931` *PENERBITAN IZIN OTOMATIS (SLA FIKPOS)* — semuanya
anak `parent_id='09'`. Jadi "timer FIKPOS" = timer SLA biasa; jawab dengan master + tabel runtime di
bawah, jangan mencari tabel `fikpos`.

Dua tabel yang benar-benar menyimpan timer:

| tabel | peran | kolom kunci |
|---|---|---|
| `oss_rba_master.m_izin_sla` | aturan: durasi per izin × status × kewenangan | `id_lic`, `status_respon`, `prev_state`, `next_status`, `sla`, `sla_satuan`, `jenis_status`, `kewenangan`, `is_sla_pnbp` |
| `oss_rba_perizinan.t_permohonan_izin_sla` | timer berjalan per izin | `id_izin_sla` (`SLA-…`), `tanggal_terbit`, `tanggal_berakhir`, `tanggal_berakhir_aktual`, `tgl_pause_sla`, `status`, `flag_proses`, `flag_aktif` |
| `oss_rba_master.m_izin_sla_verifikasi_lanjutan` | SLA tahap verifikasi lanjutan | — |

- `sla` itu angka, `sla_satuan` kode: **`01` = Hari** (`02` Minggu … `06` Tahun) dari
  `oss_rba_master.m_table` grup `satuan_waktu`. Selalu terjemahkan satuannya; `sla=7, sla_satuan='01'`
  adalah 7 hari, bukan 7 bulan.
- `next_status` adalah status yang dituju saat SLA habis — itu jalur *terbit fiktif positif*:
  Sertifikat Standar (`id_lic='019000000003'`) ber-`next_status='57'` untuk `status_respon` `00`,
  `45`, dan `48` di ketiga `kewenangan` (`00`/`01`/`02`), semuanya `sla=7` hari.
- Rantai status yang terlihat di data KPBPB: `00` menunggu verifikasi → `45` persyaratan
  diverifikasi → `48` tahap penerbitan (`Proses ke Tahap Penerbitan oleh Kepala DPMPTSP` /
  *Menunggu Persetujuan dan Penandatanganan Dokumen HPK*) → `50`/*`58`* terbit. Aktornya berpindah
  role: `49` verifikator → `12` penyetuju → `20`/`10` penerbitan; sebut perpindahan itu saat
  menjelaskan "kenapa statusnya 48 tapi belum terbit".
- Timer runtime hanya ada setelah izin masuk tahap ber-`status_respon` itu. Izin yang baru dibuat
  bisa 0 baris di `t_permohonan_izin_sla` meski master menyatakan 7 hari — itu keadaan data, bukan
  konfigurasi hilang.
- **Interval scheduler/worker yang mengeksekusi auto-issue tidak tersimpan di DB.** Kalau user
  bertanya "timernya jalan tiap berapa menit", jawab bahwa master hanya menyimpan durasi dan
  tabel runtime hanya menyimpan `tanggal_berakhir`; jadwal job ada di sisi aplikasi. Jangan
  mengarang angka.

```sql
-- aturan SLA untuk satu jenis izin
SELECT status_respon, prev_state, next_status, sla, sla_satuan, jenis_status, kewenangan
FROM oss_rba_master.m_izin_sla
WHERE id_lic = '019000000003' AND deleted IS NULL
ORDER BY status_respon, kewenangan;

-- timer berjalan sebuah izin
SELECT id_izin_sla, status_respon, status, flag_proses, flag_aktif,
       tanggal_terbit, tanggal_berakhir, tanggal_berakhir_aktual, tgl_pause_sla
FROM oss_rba_perizinan.t_permohonan_izin_sla
WHERE id_permohonan_izin = 'I-…';
```

## Jejak audit satu izin

Pertanyaan "log/history untuk `I-…`" **tidak** dijawab oleh `hist_t_permohonan_izin`: tabel itu
sering 0 baris untuk izin yang baru mengalir (hanya terisi kalau barisnya pernah dihapus/diarsipkan),
begitu pula `t_permohonan_izin_sla`. Yang berisi jejak keputusan adalah
`oss_rba_perizinan_log.t_permohonan_izin_log_respon`:

```sql
SELECT l.id_log, l.status_respon, l.status_final, l.tgl_respon,
       l.keterangan, l.id_profile, p.username, p.jabatan, l.created
FROM oss_rba_perizinan_log.t_permohonan_izin_log_respon l
LEFT JOIN oss_rba_auth.m_profile p ON p.id_profile = l.id_profile
WHERE l.id_permohonan_izin = 'I-…'
ORDER BY l.created;
```

Cara membacanya:

- `keterangan` membawa aksi dan aktornya dalam bahasa bebas: `DISETUJUI by Penyetuju_KPBPB_Batam`,
  `Berkas Administrasi … Dinyatakan Lengkap dan Benar`. Cocokkan `id_profile` ke `m_profile` untuk
  mendapat `username`/`jabatan` — jangan menyimpulkan aktor dari teks keterangan saja.
- **`(Hit by Postman)` + `id_profile` NULL = transisi lewat panggilan API langsung, bukan UI.**
  Sebut penanda itu apa adanya saat mereview alur uji: status bisa "melompat" melewati verifikator
  tanpa jejak akun role `49`.
- Beda peran dengan `izin_col_logs` (lihat SKILL.md §11): `izin_col_logs` menyimpan **nilai lama →
  baru per kolom** (`oldval`/`newval`), sedangkan `log_respon` menyimpan **keputusan + aktor +
  keterangan**. Untuk "status sebelumnya berapa" pakai `izin_col_logs`; untuk "siapa yang
  menyetujui dan lewat apa" pakai `log_respon`. Sertakan keduanya saat menyusun kronologi.
- Sebutkan juga keadaan sekarang (`t_permohonan_izin.status_respon`, `status_final`, `tgl_terbit`)
  supaya pembaca melihat posisi terakhir, bukan hanya riwayat.
