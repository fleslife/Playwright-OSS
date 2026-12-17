# Field provenance: payload-only fields

For "kolom ini ada di mana?" / "nilai Y-N-nya tersimpan di mana?" questions about a field the API returns but the schema does not obviously hold.

## Order of checks

1. **Column catalog.** `information_schema.columns` for the exact name, then for fragments (`%dapat%`, `%diteruskan%`, `%lanjut%`, `%forward%`, `%kirim%`). Views are in the catalog too, so this covers them. Sub-second, always do it first.
2. **DB-side derivation.** `pg_views.definition` and `pg_proc.prosrc` `ILIKE '%token%'` — catches a computed view column or a stored-procedure rule. Also sub-second.
3. **Echoed payloads.** Probe the small module tables where a request/response body gets persisted, one table per statement:
   - `oss_rba_services.t_permohonan_izin_postbox.keterangan`, `..._postbox_ds.keterangan`
   - `oss_rba_services.log_send_masterlist.payload`, `log_send_nib_ok/err.response`, `log_send_file_ds.response`
   - `oss_rba_pengawasan_log.t_request_body_json.json_body`
4. **Per-licence switches.** `oss_rba_master.m_izin.status_pengajuan_proyek` (JSON arrays such as `["Y"]`, `["Y","N"]`) and `oss_rba_master.m_izin_sla_verifikasi_lanjutan` (`id_lic` → `id_lic_lanjutan`, `status_respon_lanjutan`) are the config-shaped places a Y/N could live.
5. **Derived — then prove it.** If 1–4 all miss, the backend computes it per request. Never stop at "derived": replay the frontend call. Keep the pasted cURL's headers (`user_key`, `Authorization: Bearer …`, `Origin`/`Referer`), send the same JSON body with `perPage` raised to 100, save the response, and cross-tab the flag column against candidate DB columns for the returned ids. One persisted column that splits the rows exactly is the proof; two values of the flag alone are not.

## Is the label even in the frontend bundle?

When the user quotes a UI label ("Nama Dokumen tampil sebagai …") and the master tables have no such
row, prove *where* the string comes from instead of mapping it onto the nearest plausible column:

1. Master text: `m_izin.nama_dokumen`, `m_table.uraian`, `m_status_respon_detail.uraian_respon_pelaku_usaha`.
2. Static frontend text: `curl -s https://beranda-stg.oss.go.id/` → the HTML names the Nuxt entry
   (`src="/_nuxt/<ENTRY>.js"`). Fetch it, extract chunk names with
   `grep -o '[A-Za-z0-9_]\{8\}\.js' entry.js | sort -u` (~140 on staging), download each into a
   scratch dir, then `grep -rl "<literal>" .` for the phrase.
3. If the literal is absent from the bundle and from the masters, the label is **assembled by the
   API** — say exactly that, and ask for the screen's list cURL so the response field carrying it
   can be identified. Do not silently substitute a column that merely looks related
   (`jenis_kkpr`, `kondisi_pernyataan_lokasi`, `persetujuan`).

Known answer for "Persetujuan KKPR Kondisi Tertentu (Utama)": not in `m_izin`, `m_table`,
`m_status_respon_detail`, `m_izin_keterangan_status_respon`, and not in the `beranda-stg` bundle —
API-assembled. `oss_rba_mapping.{m,x,b}_izin` has `nama_dokumen` but that schema is
`permission denied` for the QA role, so it cannot be checked from here.

## Verified case: `flag_dapat_diteruskan`

- Not a column in `oss_rba_test` — and not in production `oss_rba` either.
- No view and no function mentions it.
- Zero occurrences of the literal in the postbox `keterangan` columns, `log_send_masterlist.payload`, or `t_request_body_json.json_body`.
- Conclusion: computed in the Java backend.

### Resolved: what actually drives it

Replayed `POST /stg/v1/izin-rptka-asing/hpk/dataTableHpk` (27 rows) and joined each returned `id_permohonan_izin` back to `oss_rba_perizinan.t_permohonan_izin`:

- Payload `status_hpk` **is** `t_permohonan_izin.status_respon` of the HPK permit (`jenis_perizinan = '06'`, `id_lic = '026000000117'`).
- `flag_dapat_diteruskan` = `N` **only** when `status_respon = '50'`; `Y` for `40`, `49`, `99` (the 7 `N` rows were exactly the 7 `'50'` rows).
- `alasan_tidak_dapat_diteruskan` is populated only on `N`: `"Permohonan HPK pada status ini tidak dapat diteruskan"`.
- `jenis_rptka` does not gate it — `Y` appears for 01, 02, 03 and 04. The earlier guess that postbox `status_kirim`/`flag_kirim` feeds this flag was wrong for HPK.
- Only 40/49/50/99 appear in the sample; state that the rule is proven for those four and not extrapolate to 45/31.

Traps that make the correlation query lie:

- `t_nib_permohonan_hpk.status_permohonan_hpk` is NULL on every staging row; the real status lives on the permit row.
- One project can hold many HPK permits, while the payload returns a single `id_permohonan_izin` per HPK. Joining on `id_proyek` alone multiplies rows and can show both `Y` and `N` for one project — reproduce exactly by filtering the payload's `id_permohonan_izin`.

## API notes for `api-stg.oss.go.id`

- A bare `curl` gets 403; send `user_key`, `Authorization: Bearer …`, and `Origin`/`Referer` from the frontend host.
- The endpoint shape is `/stg/v1/izin/nonpesorangan/<aksi>`; query params carry the ids.
- List screens use `dataTable*` endpoints: `POST /stg/v1/<modul>/dataTable<X>` with `{page, perPage, columns:[{data}], order:{column,dir}, filters:[{field,value}], search:{value}}`. `perPage:100` returns a whole account's module in one call; `search.value` accepts the project code without its `R-` prefix (`202406071405598767868`). Keep the response file, then correlate its ids against the DB — the flags are only in that payload.
- No OpenAPI/Swagger endpoint is exposed (`/v3/api-docs`, `/swagger-ui/index.html` 404/403) — do not spend time there.
- The `hapusProyek` contract and its soft-delete semantics are in SKILL.md.

## Probe traps

- `ILIKE '%…%'` over a multi-million-row log table times out at 60 s. Check `count(*)` / `max(date_created)` first: `oss_rba_services.t_logs` is the bulk API log and its recent rows may be far behind the current deployment, so it rarely answers a today-shaped question.
- `to_jsonb(<table>)::text ILIKE '%…%'` over whole tables also times out — restrict to a single table, or to a list of primary keys.
- A single wide query is worse than three narrow ones here; `information_schema` and `pg_catalog` lookups are always cheaper than brute-force text scans.

## Document provenance: did a file come from an integration partner (SIINAS/K/L)?

Order of checks, cheapest first:

1. **`oss_rba_perizinan.t_permohonan_izin_syarat.id_upload`** — for `tipe_syarat='01'` this column sometimes holds **an external URL**, not an OSS upload id (`https://www.kemenperin.go.id/vsku-staging/persyaratan/?t=<token>` for SIINAS). That is the complete answer: the partner keeps the PDF, OSS stores only a tokenized link, and there is no local fallback once the token expires. Report it as "tautan, bukan berkas".
2. **`oss_rba_services.t_upload_file`** — registry of files OSS really holds. Keyed by `id_upload` (`U-…`) with `nama_modul` (`webform`, `perizinan`, `shp`, `pengawasan`), `nama_file_asli`, `path` (`webform/P-…/R-…/Dokumen_…pdf`), `str_key` (= `id_permohonan`), `str_subkey` (= `id_proyek` or `I-…`). There is **no** `id_proyek` column: filter on `str_subkey`/`path`. `t_permohonan_izin.file_lampiran` stores such a `U-…` id, not a filename.
3. **Incoming payloads** — `oss_rba_services.t_permohonan_izin_inbox.file_respon`/`file_pemutakhiran`, and `oss_rba_perizinan.t_permohonan_izin.file_respon`/`file_lampiran`/`file_peta` + `flag_base64`. All empty/0-length with `flag_base64='N'` means no document arrived through the API.
4. **Direction of the integration** — `oss_rba_services.t_permohonan_izin_postbox` (`status_kirim`, `keterangan` `{"status":"1","keterangan":"Berhasil menyimpan data"}`, `tgl_terkirim`) and `log_send_file_ds` (`params.receiveFileDS`, `file_izin` URL) are **OSS → partner**, not partner → OSS. `oss_rba_services.t_logs` (`uri`, `params`, `response_body`, `date_created`) is the bulk HTTP log; confirm it has rows for the object before drawing conclusions from a 0-row result.

Wording matters: "tidak ada PDF dari partner" = **tidak ada baris registry/tautan** yang menunjuk berkas partner. Byte-nya tidak pernah ada di DB (hanya path/metadata; isi berada di object storage), jadi jangan menyatakan "file tidak ada di sistem" — yang benar adalah "tidak ada jejak berkas masuk ke OSS".

Also check before concluding: `t_permohonan_izin_syarat` can hold 9 rows per izin where only 4 carry a document — count `id_upload` kosong vs terisi so the ratio is part of the answer, and name who uploaded each OSS-side file (profile of `t_upload_file.id_profile`; a PTSP unit account means an instansi user uploaded it through the webform, not the partner).
