-- Up Migration

-- When a worker first handed this job back because it couldn't run it (ISSUE-035). The grace
-- period before dead-lettering runs from here, not from created_at: a job that was delayed or
-- sat in a backlog is old before any worker has seen it. NULL = never handed back, or a capable
-- worker has run it since.
ALTER TABLE jobs ADD COLUMN unhandled_since timestamptz;

-- Down Migration
ALTER TABLE jobs DROP COLUMN IF EXISTS unhandled_since;
