-- Plan item C1: the Empire Level. Fighting, building and questing write points to one shared level, and each
-- award is recorded once per source so a retried worker cycle cannot pay twice.
ALTER TABLE empires ADD COLUMN IF NOT EXISTS empire_xp BIGINT NOT NULL DEFAULT 0;
ALTER TABLE empires ADD COLUMN IF NOT EXISTS empire_level INTEGER NOT NULL DEFAULT 1;
ALTER TABLE empires DROP CONSTRAINT IF EXISTS empires_empire_level_check;
ALTER TABLE empires ADD CONSTRAINT empires_empire_level_check CHECK (empire_xp >= 0 AND empire_level BETWEEN 1 AND 30);

CREATE TABLE IF NOT EXISTS empire_xp_events (
  id BIGSERIAL PRIMARY KEY,
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  path TEXT NOT NULL CHECK (path IN ('combat','build','quest')),
  source_type TEXT NOT NULL CHECK (char_length(source_type) BETWEEN 1 AND 40),
  source_id TEXT NOT NULL CHECK (char_length(source_id) BETWEEN 1 AND 80),
  points INTEGER NOT NULL CHECK (points >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empire_id, source_type, source_id)
);
CREATE INDEX IF NOT EXISTS empire_xp_events_empire_idx ON empire_xp_events(empire_id, created_at DESC);

-- Empire Level 5 opens a second build line, so a planet can have two active construction jobs. The scheduler in
-- src/game.js keeps the number of active jobs at the planet's build lines.
DROP INDEX IF EXISTS one_active_build_job_per_planet;
