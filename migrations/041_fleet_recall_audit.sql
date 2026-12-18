BEGIN;

-- Distinguish a recalled deployment from a normal fleet return for Sensor Phalanx visibility.
ALTER TABLE fleet_missions
  ADD COLUMN IF NOT EXISTS recalled_at TIMESTAMPTZ;

-- Before this audit column existed, returning deployments could only have entered that state by recall.
UPDATE fleet_missions
   SET recalled_at = COALESCE(updated_at, now())
 WHERE mission_type='deployment' AND status='returning' AND recalled_at IS NULL;

CREATE INDEX IF NOT EXISTS fleet_missions_recalled_idx
  ON fleet_missions(recalled_at)
  WHERE recalled_at IS NOT NULL;

COMMIT;
