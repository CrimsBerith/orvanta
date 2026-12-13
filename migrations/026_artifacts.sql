BEGIN;

-- Plan item D3: a finished discovery chain's artifact can be equipped. At most three per empire, checked in code
-- under a lock on the empire row.
ALTER TABLE empire_discovery_chains ADD COLUMN IF NOT EXISTS equipped_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS empire_discovery_chains_equipped_idx
  ON empire_discovery_chains (empire_id) WHERE equipped_at IS NOT NULL;

COMMIT;
