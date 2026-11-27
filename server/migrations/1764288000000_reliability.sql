-- Up Migration

-- Manual retries from the dead-letter queue grant extra attempts (max_attempts = attempts + n),
-- so the cap here is a sanity bound, not the user-facing limit (the API still caps at 25).
ALTER TABLE jobs DROP CONSTRAINT jobs_max_attempts_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_max_attempts_check CHECK (max_attempts BETWEEN 1 AND 1000);

-- Keyset pagination for GET /v1/jobs (also used for the dead-letter list).
DROP INDEX IF EXISTS jobs_created_at_idx;
CREATE INDEX jobs_created_id_idx ON jobs (created_at DESC, id DESC);

-- Down Migration
DROP INDEX IF EXISTS jobs_created_id_idx;
CREATE INDEX jobs_created_at_idx ON jobs (created_at DESC);
ALTER TABLE jobs DROP CONSTRAINT jobs_max_attempts_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_max_attempts_check CHECK (max_attempts BETWEEN 1 AND 25);
