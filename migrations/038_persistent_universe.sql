BEGIN;

-- Permanent universe metadata: this database represents one persistent game world.
-- Start from the oldest existing empire when upgrading an established world; otherwise start now.
CREATE TABLE IF NOT EXISTS game_universe (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name VARCHAR(80) NOT NULL DEFAULT 'ORVANTA · Genesis',
  started_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO game_universe(id,name,started_at)
SELECT 1,'ORVANTA · Genesis',COALESCE((SELECT min(created_at) FROM empires),now())
ON CONFLICT(id) DO NOTHING;

-- Permanent, all-time universe rankings. There is no period key and no automatic reset.
CREATE TABLE IF NOT EXISTS universe_player_scores (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  score BIGINT NOT NULL DEFAULT 0 CHECK (score >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS universe_player_rank_idx
  ON universe_player_scores(score DESC,updated_at ASC);

CREATE TABLE IF NOT EXISTS universe_alliance_scores (
  alliance_id UUID PRIMARY KEY REFERENCES alliances(id) ON DELETE CASCADE,
  score BIGINT NOT NULL DEFAULT 0 CHECK (score >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS universe_alliance_rank_idx
  ON universe_alliance_scores(score DESC,updated_at ASC);

-- Preserve every point already earned in the legacy 90-day ranking tables.
-- The old tables stay in place as read-only historical records; runtime scoring no longer writes to them.
INSERT INTO universe_player_scores(user_id,score)
SELECT user_id,SUM(score)::bigint
  FROM season_player_scores
 GROUP BY user_id
ON CONFLICT(user_id) DO UPDATE
  SET score=EXCLUDED.score,updated_at=now();

INSERT INTO universe_alliance_scores(alliance_id,score)
SELECT alliance_id,SUM(score)::bigint
  FROM season_alliance_scores
 GROUP BY alliance_id
ON CONFLICT(alliance_id) DO UPDATE
  SET score=EXCLUDED.score,updated_at=now();

-- Complete the obsolete active season row after its scores have been archived into lifetime totals.
UPDATE game_seasons SET status='completed' WHERE status IN ('scheduled','active');

COMMIT;
