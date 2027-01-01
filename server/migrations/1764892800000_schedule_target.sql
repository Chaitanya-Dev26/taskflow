-- Up Migration

-- Apps that receive their jobs over HTTP send their address with every job. A schedule had no place
-- for it, so the jobs it started reached nobody (ISSUE-051).
ALTER TABLE schedules ADD COLUMN target_url text;

-- Down Migration
ALTER TABLE schedules DROP COLUMN IF EXISTS target_url;
