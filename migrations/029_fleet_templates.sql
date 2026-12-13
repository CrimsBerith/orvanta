BEGIN;

-- Plan item E5: saved fleet compositions. The commander rank decides how many an empire may keep.
CREATE TABLE IF NOT EXISTS fleet_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 32),
  ships JSONB NOT NULL CHECK (jsonb_typeof(ships)='object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id, name)
);

COMMIT;
