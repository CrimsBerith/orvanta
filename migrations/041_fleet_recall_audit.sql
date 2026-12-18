BEGIN;

-- Distinguish a recalled deployment from a normal fleet return for Sensor Phalanx visibility.
ALTER TABLE fleet_missions
  ADD COLUMN IF NOT EXISTS recalled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS fleet_missions_recalled_idx
  ON fleet_missions(recalled_at)
  WHERE recalled_at IS NOT NULL;

COMMIT;
