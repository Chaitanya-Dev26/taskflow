-- Up Migration

-- Request tracing: the API's request id is stored on the job so one id links the API log
-- line, the coordinator's relay, the worker's execution logs and the dashboard.
ALTER TABLE jobs ADD COLUMN request_id text;

-- Down Migration
ALTER TABLE jobs DROP COLUMN IF EXISTS request_id;
