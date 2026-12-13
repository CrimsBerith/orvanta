-- Plan item C2: the task board. Tasks wait on the board until they are claimed; nothing expires.
CREATE TABLE IF NOT EXISTS empire_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL CHECK (char_length(task_key) BETWEEN 1 AND 40),
  seq INTEGER NOT NULL CHECK (seq >= 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','claimed')),
  reward JSONB,
  planet_id UUID REFERENCES planets(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  UNIQUE (empire_id, seq)
);
CREATE INDEX IF NOT EXISTS empire_tasks_open_idx ON empire_tasks(empire_id, created_at) WHERE status = 'open';
