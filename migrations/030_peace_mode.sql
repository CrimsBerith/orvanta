BEGIN;

-- Plan item E6: peace mode. An empire in peace mode neither attacks nor is attacked, and stays out of sector
-- operations and the season player ranking. peace_left_at starts the 24-hour wait before it may return.
ALTER TABLE empires ADD COLUMN IF NOT EXISTS peace_since TIMESTAMPTZ;
ALTER TABLE empires ADD COLUMN IF NOT EXISTS peace_left_at TIMESTAMPTZ;

COMMIT;
