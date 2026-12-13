-- Plan item C4: the return report. While the player is active, seen_at and resources follow each visit. After an
-- absence of fifteen minutes or more the report becomes pending: seen_at stays at the last visit, so the report
-- can say what happened since, until the player reads it.
CREATE TABLE IF NOT EXISTS empire_return_reports (
  empire_id UUID PRIMARY KEY REFERENCES empires(id) ON DELETE CASCADE,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resources JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_visit_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  pending BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
