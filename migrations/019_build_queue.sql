-- Plan item B3: a planet's construction queue holds up to three jobs. The first is active; the rest wait as
-- 'queued' and start, in queue_position order, when the one before them completes. duration_seconds keeps each
-- job's own build time so the worker can start it from the previous job's completion time.
ALTER TABLE building_jobs DROP CONSTRAINT IF EXISTS building_jobs_status_check;
ALTER TABLE building_jobs ADD CONSTRAINT building_jobs_status_check CHECK (status IN ('active','queued','completed','cancelled'));
ALTER TABLE building_jobs ADD COLUMN IF NOT EXISTS duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds > 0);
ALTER TABLE building_jobs ADD COLUMN IF NOT EXISTS queue_position INTEGER;
CREATE INDEX IF NOT EXISTS building_jobs_queue_idx ON building_jobs(planet_id, queue_position) WHERE status = 'queued';
