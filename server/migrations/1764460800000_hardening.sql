-- Up Migration

-- Idempotency: a fingerprint of the original request so that re-using a key with a
-- DIFFERENT request is rejected (409) instead of silently returning an unrelated job.
ALTER TABLE jobs ADD COLUMN idempotency_fingerprint text;

-- Supports the Postgres-side sweep for jobs stuck in `running` on dead workers.
CREATE INDEX jobs_running_worker_idx ON jobs (worker_id) WHERE state = 'running';

-- Supports the stale-queue reconciler (due but never started).
CREATE INDEX jobs_waiting_run_at_idx ON jobs (run_at) WHERE state IN ('queued', 'retrying', 'scheduled');

-- Down Migration
DROP INDEX IF EXISTS jobs_waiting_run_at_idx;
DROP INDEX IF EXISTS jobs_running_worker_idx;
ALTER TABLE jobs DROP COLUMN IF EXISTS idempotency_fingerprint;
