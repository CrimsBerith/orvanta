BEGIN;

-- B0: each planet keeps the order in which its buildings draw from the energy grid.
-- An empty list means the default order (deep_bore, nanite_hive, star_siphon, memory_core).
ALTER TABLE planets ADD COLUMN IF NOT EXISTS energy_priority JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'planets_energy_priority_array') THEN
    ALTER TABLE planets ADD CONSTRAINT planets_energy_priority_array CHECK (jsonb_typeof(energy_priority) = 'array');
  END IF;
END $$;

COMMIT;
