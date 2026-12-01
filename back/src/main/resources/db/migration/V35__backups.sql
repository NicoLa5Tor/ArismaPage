-- Each copy of the database the store made: frequent (daily or weekly) or monthly, where it is stored, and how it went.
-- removed_at: the rotation deleted the file because newer copies took its place.
CREATE TABLE backup_run (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('recent', 'monthly')),
  trigger text NOT NULL CHECK (trigger IN ('schedule', 'manual')),
  status text NOT NULL CHECK (status IN ('running', 'ok', 'failed')),
  object_key text,
  size_bytes bigint,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  removed_at timestamptz,
  started_by uuid REFERENCES admin_user(id) ON DELETE SET NULL
);
CREATE INDEX backup_run_started ON backup_run(started_at DESC);
