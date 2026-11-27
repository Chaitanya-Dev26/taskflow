-- Up Migration

-- HTTP target mode: a job type can be registered to an HTTP endpoint in the customer's app.
CREATE TABLE targets (
  job_type    text PRIMARY KEY CHECK (length(job_type) BETWEEN 1 AND 100),
  url         text        NOT NULL,
  secret      text        NOT NULL,           -- HMAC key used to sign requests to this target
  timeout_s   integer     NOT NULL DEFAULT 30 CHECK (timeout_s BETWEEN 1 AND 900),
  enabled     boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Per-job ad-hoc target (signed with the global signing secret) and result callback.
ALTER TABLE jobs ADD COLUMN target_url text;
ALTER TABLE jobs ADD COLUMN callback_url text;

-- Callback outbox: one row per job that reached a final state and has a callback_url.
CREATE TABLE callbacks (
  id               bigserial PRIMARY KEY,
  job_id           uuid        NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  url              text        NOT NULL,
  final_state      text        NOT NULL,
  attempts         integer     NOT NULL DEFAULT 0,
  next_attempt_at  timestamptz NOT NULL DEFAULT now(),
  delivered_at     timestamptz,
  failed_at        timestamptz,              -- gave up after max attempts
  last_status      integer,
  last_error       text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX callbacks_due_idx ON callbacks (next_attempt_at)
  WHERE delivered_at IS NULL AND failed_at IS NULL;

-- Enqueue the callback in the SAME transaction as the state change, whatever component
-- made it (worker, reaper, API cancel). No code path can forget to send a callback.
CREATE FUNCTION tf_enqueue_callback() RETURNS trigger AS $$
BEGIN
  INSERT INTO callbacks (job_id, url, final_state) VALUES (NEW.id, NEW.callback_url, NEW.state);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER jobs_final_state_callback
  AFTER UPDATE OF state ON jobs
  FOR EACH ROW
  WHEN (NEW.callback_url IS NOT NULL
        AND NEW.state IN ('succeeded', 'dead', 'cancelled')
        AND OLD.state IS DISTINCT FROM NEW.state)
  EXECUTE FUNCTION tf_enqueue_callback();

-- Dashboard stats: completed attempts over time.
CREATE INDEX job_attempts_finished_idx ON job_attempts (finished_at) WHERE finished_at IS NOT NULL;

-- Down Migration
DROP INDEX IF EXISTS job_attempts_finished_idx;
DROP TRIGGER IF EXISTS jobs_final_state_callback ON jobs;
DROP FUNCTION IF EXISTS tf_enqueue_callback();
DROP TABLE IF EXISTS callbacks;
ALTER TABLE jobs DROP COLUMN IF EXISTS callback_url;
ALTER TABLE jobs DROP COLUMN IF EXISTS target_url;
DROP TABLE IF EXISTS targets;
