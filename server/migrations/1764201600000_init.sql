-- Up Migration

-- Jobs: the source of truth for every job's state.
CREATE TABLE jobs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type             text        NOT NULL CHECK (length(type) BETWEEN 1 AND 100),
  queue            text        NOT NULL DEFAULT 'default' CHECK (queue IN ('high', 'default', 'low')),
  payload          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  state            text        NOT NULL CHECK (state IN ('scheduled', 'queued', 'running', 'retrying', 'succeeded', 'dead', 'cancelled')),
  attempts         integer     NOT NULL DEFAULT 0,
  max_attempts     integer     CHECK (max_attempts BETWEEN 1 AND 25),  -- NULL = use the @task default
  timeout_s        integer     CHECK (timeout_s BETWEEN 1 AND 3600),    -- NULL = use the @task default
  run_at           timestamptz NOT NULL DEFAULT now(),
  idempotency_key  text UNIQUE,
  worker_id        text,
  last_error       text,
  result           jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  finished_at      timestamptz
);
CREATE INDEX jobs_state_run_at_idx ON jobs (state, run_at);
CREATE INDEX jobs_created_at_idx   ON jobs (created_at DESC);

-- One row per execution attempt (a job retried 3 times has 3 rows).
CREATE TABLE job_attempts (
  job_id       uuid        NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  attempt_no   integer     NOT NULL,
  worker_id    text        NOT NULL,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  outcome      text CHECK (outcome IN ('succeeded', 'failed', 'timed_out', 'lost')),
  error        text,
  duration_ms  integer,
  PRIMARY KEY (job_id, attempt_no)
);

-- Log lines written by handlers via ctx.log().
CREATE TABLE job_logs (
  id          bigserial PRIMARY KEY,
  job_id      uuid        NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  attempt_no  integer     NOT NULL,
  level       text        NOT NULL DEFAULT 'info',
  message     text        NOT NULL,
  ts          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_logs_job_idx ON job_logs (job_id, id);

-- Registered worker processes.
CREATE TABLE workers (
  id                 text PRIMARY KEY,
  hostname           text        NOT NULL,
  pid                integer     NOT NULL,
  queues             text[]      NOT NULL,
  status             text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopping', 'stopped', 'dead')),
  started_at         timestamptz NOT NULL DEFAULT now(),
  last_heartbeat_at  timestamptz NOT NULL DEFAULT now(),
  jobs_processed     bigint      NOT NULL DEFAULT 0,
  current_job_id     uuid
);

-- Transactional outbox: the ONLY path by which job ids reach Redis.
CREATE TABLE outbox (
  id          bigserial PRIMARY KEY,
  job_id      uuid        NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  queue       text        NOT NULL,
  target      text        NOT NULL CHECK (target IN ('ready', 'delayed')),
  run_at      timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Wake the relay immediately when outbox rows are inserted.
CREATE FUNCTION tf_notify_outbox() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('tf_outbox', '');
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER outbox_notify
  AFTER INSERT ON outbox
  FOR EACH STATEMENT EXECUTE FUNCTION tf_notify_outbox();

-- Down Migration
DROP TRIGGER IF EXISTS outbox_notify ON outbox;
DROP FUNCTION IF EXISTS tf_notify_outbox();
DROP TABLE IF EXISTS outbox;
DROP TABLE IF EXISTS workers;
DROP TABLE IF EXISTS job_logs;
DROP TABLE IF EXISTS job_attempts;
DROP TABLE IF EXISTS jobs;
