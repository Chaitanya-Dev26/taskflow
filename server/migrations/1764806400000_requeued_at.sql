-- Up Migration

-- When the reconciler last re-added this job's id to Redis (ISSUE-039). It makes the reconciler
-- work through a long backlog instead of re-adding the same oldest jobs on every run.
ALTER TABLE jobs ADD COLUMN requeued_at timestamptz;

-- Down Migration
ALTER TABLE jobs DROP COLUMN IF EXISTS requeued_at;
