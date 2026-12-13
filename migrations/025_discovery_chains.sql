-- Plan item D1: discovery chains. One row per empire and chain. The seed is drawn once when the chain starts and
-- never leaves the server; each step's event and each bold answer are drawn from it. A leg is one scout ship
-- away from planet_id until leg_completes_at; the worker (or the next read) brings it back and opens the choice.
CREATE TABLE IF NOT EXISTS empire_discovery_chains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  chain_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','done')),
  step INTEGER NOT NULL DEFAULT 0 CHECK (step >= 0 AND step <= 5),
  phase TEXT CHECK (phase IN ('ready','traveling','deciding')),
  seed BIGINT NOT NULL,
  planet_id UUID REFERENCES planets(id) ON DELETE SET NULL,
  ship_key TEXT,
  leg_started_at TIMESTAMPTZ,
  leg_completes_at TIMESTAMPTZ,
  event JSONB,
  history JSONB NOT NULL DEFAULT '[]'::jsonb,
  artifact_key TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (empire_id, chain_key)
);

CREATE INDEX IF NOT EXISTS empire_discovery_chains_due_idx
  ON empire_discovery_chains (leg_completes_at) WHERE status='active' AND phase='traveling';
