-- The daily copy of the store's files outside its cloud storage is recorded with the database backups (kind 'files'),
-- with what it did in detail ("120 copiados, 2 borrados, 3.402 en la copia").
ALTER TABLE backup_run DROP CONSTRAINT backup_run_kind_check;
ALTER TABLE backup_run ADD CONSTRAINT backup_run_kind_check CHECK (kind IN ('recent', 'monthly', 'files'));
ALTER TABLE backup_run ADD COLUMN detail text;

-- Files that are in the copy but no longer in the cloud storage, since when: deleted from the copy after 30 days, so a
-- file deleted by mistake can still be brought back meanwhile.
CREATE TABLE file_mirror_missing (
  object_key text PRIMARY KEY,
  missing_since timestamptz NOT NULL DEFAULT now()
);
