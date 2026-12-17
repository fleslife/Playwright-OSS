-- =====================================================================
-- TEMPLATE: pulihkan baris t_nib_proyek_lokasi dari arsip
-- Dipakai setelah CASCADE tak diinginkan (mis. hapus proyek massal yang
-- ternyata berbagi lokasi dengan proyek lain). Ganti :id_permohonan.
-- Jalankan di DBeaver/Navicat: INSERT ... SELECT DIBLOKIR DBX MCP.
-- ---------------------------------------------------------------------
-- Aturan yang sudah terbukti:
--   * JANGAN sertakan id_history — kolom itu hanya ada di tabel arsip.
--   * id_proyek diisi NULL (pemilik aslinya sudah terhapus; FK akan menolak).
--   * DISTINCT ON + dt_deleted DESC NULLS LAST: satu lokasi bisa punya 2-3 arsip.
--   * Jalankan DUA populasi terpisah: lokasi yang dirujuk proyek, lalu yang
--     hanya dirujuk izin (permohonan_izin.id_proyek_lokasi). Satu statement
--     lolos belum berarti sisa menggantung habis.
-- =====================================================================

BEGIN;

-- (1) Lokasi yang dirujuk PROYEK
INSERT INTO oss_rba_perizinan.t_nib_proyek_lokasi
  (id_proyek_lokasi, id_proyek, proyek_daerah_id, polygon, latitude, longitude,
   kawasan, alamat_usaha, id_kegiatan, response_kegiatan, status_lokasi,
   jenis_lokasi, posisi_lokasi, jenis_kawasan, created, updated,
   jenis_lokasi_perairan, flag_migrasi, flag_daratan, flag_perairan,
   id_permohonan, kode_pos, koefisien_dasar_bangunan, koefisien_lantai_bangunan,
   ketentuan_tata_bangunan, persyaratan_pelaksanaan_kegiatan_pemanfaatan,
   flag_kawasan, flag_rdtr, id_upload_kordinat, status_hutan, versi,
   flag_perhutani, flag_rekomendasi_gubernur, jenis_hutan)
SELECT DISTINCT ON (h.id_proyek_lokasi)
   h.id_proyek_lokasi, NULL, h.proyek_daerah_id, h.polygon, h.latitude, h.longitude,
   h.kawasan, h.alamat_usaha, h.id_kegiatan, h.response_kegiatan, h.status_lokasi,
   h.jenis_lokasi, h.posisi_lokasi, h.jenis_kawasan, h.created, h.updated,
   h.jenis_lokasi_perairan, h.flag_migrasi, h.flag_daratan, h.flag_perairan,
   h.id_permohonan, h.kode_pos, h.koefisien_dasar_bangunan, h.koefisien_lantai_bangunan,
   h.ketentuan_tata_bangunan, h.persyaratan_pelaksanaan_kegiatan_pemanfaatan,
   h.flag_kawasan, h.flag_rdtr, h.id_upload_kordinat, h.status_hutan, h.versi,
   h.flag_perhutani, h.flag_rekomendasi_gubernur, h.jenis_hutan
FROM oss_rba_perizinan_log.hist_t_nib_proyek_lokasi h
WHERE h.id_proyek_lokasi IN (
        SELECT p.id_proyek_lokasi
        FROM oss_rba_perizinan.t_nib_proyek p
        WHERE p.id_permohonan = :id_permohonan
          AND p.id_proyek_lokasi IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                          WHERE l.id_proyek_lokasi = p.id_proyek_lokasi))
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = h.id_proyek_lokasi)
ORDER BY h.id_proyek_lokasi, h.dt_deleted DESC NULLS LAST;

-- (2) Lokasi yang hanya dirujuk IZIN
INSERT INTO oss_rba_perizinan.t_nib_proyek_lokasi
  (id_proyek_lokasi, id_proyek, proyek_daerah_id, polygon, latitude, longitude,
   kawasan, alamat_usaha, status_lokasi, jenis_lokasi, jenis_kawasan,
   created, updated, id_permohonan, flag_kawasan, flag_rdtr, versi, kode_pos, flag_migrasi)
SELECT DISTINCT ON (h.id_proyek_lokasi)
   h.id_proyek_lokasi, NULL, h.proyek_daerah_id, h.polygon, h.latitude, h.longitude,
   h.kawasan, h.alamat_usaha, h.status_lokasi, h.jenis_lokasi, h.jenis_kawasan,
   h.created, h.updated, h.id_permohonan, h.flag_kawasan, h.flag_rdtr, h.versi,
   h.kode_pos, h.flag_migrasi
FROM oss_rba_perizinan_log.hist_t_nib_proyek_lokasi h
WHERE h.id_proyek_lokasi IN (
        SELECT i.id_proyek_lokasi
        FROM oss_rba_perizinan.t_permohonan_izin i
        WHERE i.id_permohonan = :id_permohonan
          AND i.id_proyek_lokasi IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                          WHERE l.id_proyek_lokasi = i.id_proyek_lokasi))
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = h.id_proyek_lokasi)
ORDER BY h.id_proyek_lokasi, h.dt_deleted DESC NULLS LAST;

COMMIT;

-- VERIFIKASI: keduanya harus 0
SELECT count(*) AS proyek_menggantung
FROM oss_rba_perizinan.t_nib_proyek p
WHERE p.id_permohonan = :id_permohonan AND p.id_proyek_lokasi IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = p.id_proyek_lokasi);

SELECT count(*) AS izin_menggantung
FROM oss_rba_perizinan.t_permohonan_izin i
WHERE i.id_permohonan = :id_permohonan AND i.id_proyek_lokasi IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM oss_rba_perizinan.t_nib_proyek_lokasi l
                  WHERE l.id_proyek_lokasi = i.id_proyek_lokasi);
