BEGIN;

-- A5: in-game event log for the balance metrics table. One row per player event that a metric
-- needs (sign-ins, attacks received, tutorial steps). The metric queries live in src/metrics.js.

CREATE TABLE IF NOT EXISTS game_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('session.login','pvp.attack.received','tutorial.step')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS game_events_type_created_idx ON game_events(event_type, created_at);
CREATE INDEX IF NOT EXISTS game_events_user_type_created_idx ON game_events(user_id, event_type, created_at);

COMMIT;
