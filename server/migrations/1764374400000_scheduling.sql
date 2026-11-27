-- Up Migration

-- Queue settings. Postgres is the source of truth for "paused"; Redis keeps a cached copy
-- (tf:paused) that the coordinator re-syncs, so pausing survives a Redis wipe.
CREATE TABLE queues (
  name        text PRIMARY KEY CHECK (name IN ('high', 'default', 'low')),
  paused      boolean     NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO queues (name) VALUES ('high'), ('default'), ('low');

-- Cron schedules. Each fire inserts a job with idempotency_key 'sched:<id>:<fire_time>',
-- so the UNIQUE constraint on jobs.idempotency_key makes double-firing impossible.
CREATE TABLE schedules (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text        NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 100),
  cron_expr     text        NOT NULL,
  timezone      text        NOT NULL DEFAULT 'UTC',
  job_type      text        NOT NULL CHECK (length(job_type) BETWEEN 1 AND 100),
  payload       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  queue         text        NOT NULL DEFAULT 'default' CHECK (queue IN ('high', 'default', 'low')),
  max_attempts  integer     CHECK (max_attempts BETWEEN 1 AND 25),
  timeout_s     integer     CHECK (timeout_s BETWEEN 1 AND 3600),
  enabled       boolean     NOT NULL DEFAULT true,
  next_run_at   timestamptz,           -- NULL while disabled
  last_run_at   timestamptz,
  last_job_id   uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX schedules_due_idx ON schedules (next_run_at) WHERE enabled;

ALTER TABLE jobs ADD COLUMN schedule_id uuid REFERENCES schedules (id) ON DELETE SET NULL;
CREATE INDEX jobs_schedule_idx ON jobs (schedule_id, created_at DESC) WHERE schedule_id IS NOT NULL;

-- Down Migration
DROP INDEX IF EXISTS jobs_schedule_idx;
ALTER TABLE jobs DROP COLUMN IF EXISTS schedule_id;
DROP TABLE IF EXISTS schedules;
DROP TABLE IF EXISTS queues;
