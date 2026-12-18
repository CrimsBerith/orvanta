BEGIN;

-- Give every planet a 20% larger offline buffer without changing its current stock.
-- Existing upgraded planets retain their relative Storage Sphere progress.
ALTER TABLE planets
  ALTER COLUMN metal_capacity SET DEFAULT 12000,
  ALTER COLUMN crystal_capacity SET DEFAULT 9600,
  ALTER COLUMN isotope_capacity SET DEFAULT 7200,
  ALTER COLUMN data_capacity SET DEFAULT 6000;

UPDATE planets
   SET metal_capacity = CEIL(metal_capacity::numeric * 1.20)::bigint,
       crystal_capacity = CEIL(crystal_capacity::numeric * 1.20)::bigint,
       isotope_capacity = CEIL(isotope_capacity::numeric * 1.20)::bigint,
       data_capacity = CEIL(data_capacity::numeric * 1.20)::bigint;

COMMIT;
