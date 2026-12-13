-- Plan item C3: the first-ten-minutes guide. One row per empire created after this migration; older empires have
-- none and never see the guide. Progress is counted from the game's own records since created_at.
CREATE TABLE IF NOT EXISTS empire_guide (
  empire_id UUID PRIMARY KEY REFERENCES empires(id) ON DELETE CASCADE,
  step SMALLINT NOT NULL DEFAULT 0 CHECK (step BETWEEN 0 AND 4),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','skipped')),
  rewards JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
