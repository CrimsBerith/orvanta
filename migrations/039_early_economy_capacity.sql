BEGIN;

-- Give every planet a 20% larger offline buffer without changing its current stock.
-- Existing upgraded planets retain their relative Storage Sphere progress.
ALTER TABLE planets
  ALTER COLUMN metal_capacity SET DEFAULT 12000,
  ALTER COLUMN nanite_capacity SET DEFAULT 9600,
  ALTER COLUMN plasma_capacity SET DEFAULT 7200,
  ALTER COLUMN data_capacity SET DEFAULT 6000;

UPDATE planets
   SET metal_capacity = CEIL(metal_capacity::numeric * 1.20)::bigint,
       nanite_capacity = CEIL(nanite_capacity::numeric * 1.20)::bigint,
       plasma_capacity = CEIL(plasma_capacity::numeric * 1.20)::bigint,
       data_capacity = CEIL(data_capacity::numeric * 1.20)::bigint
 WHERE metal_capacity > 0 AND nanite_capacity > 0 AND plasma_capacity > 0 AND data_capacity > 0;

COMMIT;
