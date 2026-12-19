BEGIN;

-- Backfill is deterministic; existing resource stocks, buildings, fields and ownership are unchanged.
ALTER TABLE planets
  ADD COLUMN IF NOT EXISTS gravity_milli_g SMALLINT NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS atmosphere_type TEXT NOT NULL DEFAULT 'breathable',
  ADD COLUMN IF NOT EXISTS toxicity_index SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS usable_area_pct SMALLINT NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS metal_affinity_bp SMALLINT NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS nanite_affinity_bp SMALLINT NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS plasma_affinity_bp SMALLINT NOT NULL DEFAULT 10000,
  ADD COLUMN IF NOT EXISTS data_affinity_bp SMALLINT NOT NULL DEFAULT 10000;

WITH base AS (
  SELECT p.id,p.planet_type,
         (p.system_x::bigint * 31 + p.system_y::bigint * 17 + p.planet_slot::bigint * 101) AS coordinate_key
    FROM planets p
), generated AS (
  SELECT b.id,
         (700 + mod(abs(b.coordinate_key),601))::smallint AS gravity_milli_g,
         CASE b.planet_type
           WHEN 'volcanic' THEN CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'corrosive' WHEN 1 THEN 'dense' ELSE 'thin' END
           WHEN 'oceanic' THEN CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'breathable' WHEN 1 THEN 'dense' ELSE 'thin' END
           WHEN 'glacial' THEN CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'thin' WHEN 1 THEN 'vacuum' ELSE 'breathable' END
           WHEN 'arid' THEN CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'thin' WHEN 1 THEN 'breathable' ELSE 'dense' END
           WHEN 'exotic' THEN CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'corrosive' WHEN 1 THEN 'vacuum' ELSE 'dense' END
           ELSE CASE mod(abs(b.coordinate_key),3) WHEN 0 THEN 'breathable' WHEN 1 THEN 'thin' ELSE 'dense' END
         END::text AS atmosphere_type,
         (40 + mod(abs(b.coordinate_key * 7 + 13),51))::smallint AS usable_area_pct,
         (9700 + mod(abs(b.coordinate_key * 11 + 17),601))::smallint AS metal_affinity_bp,
         (9700 + mod(abs(b.coordinate_key * 13 + 19),601))::smallint AS nanite_affinity_bp,
         (9700 + mod(abs(b.coordinate_key * 17 + 23),601))::smallint AS plasma_affinity_bp,
         (9700 + mod(abs(b.coordinate_key * 19 + 29),601))::smallint AS data_affinity_bp,
         b.coordinate_key
    FROM base b
), resolved AS (
  SELECT g.*,
         CASE g.atmosphere_type
           WHEN 'breathable' THEN mod(abs(g.coordinate_key * 23 + 31),16)
           WHEN 'thin' THEN 5 + mod(abs(g.coordinate_key * 23 + 31),31)
           WHEN 'dense' THEN 10 + mod(abs(g.coordinate_key * 23 + 31),31)
           WHEN 'corrosive' THEN 45 + mod(abs(g.coordinate_key * 23 + 31),36)
           ELSE mod(abs(g.coordinate_key * 23 + 31),6)
         END::smallint AS toxicity_index
    FROM generated g
)
UPDATE planets p
   SET gravity_milli_g=r.gravity_milli_g, atmosphere_type=r.atmosphere_type,
       toxicity_index=r.toxicity_index, usable_area_pct=r.usable_area_pct,
       metal_affinity_bp=r.metal_affinity_bp, nanite_affinity_bp=r.nanite_affinity_bp,
       plasma_affinity_bp=r.plasma_affinity_bp, data_affinity_bp=r.data_affinity_bp
  FROM resolved r WHERE p.id=r.id;

ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_gravity_milli_g_check;
ALTER TABLE planets ADD CONSTRAINT planets_gravity_milli_g_check CHECK (gravity_milli_g BETWEEN 500 AND 2000);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_atmosphere_type_check;
ALTER TABLE planets ADD CONSTRAINT planets_atmosphere_type_check CHECK (atmosphere_type IN ('breathable','thin','dense','corrosive','vacuum'));
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_toxicity_index_check;
ALTER TABLE planets ADD CONSTRAINT planets_toxicity_index_check CHECK (toxicity_index BETWEEN 0 AND 100);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_usable_area_pct_check;
ALTER TABLE planets ADD CONSTRAINT planets_usable_area_pct_check CHECK (usable_area_pct BETWEEN 20 AND 100);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_metal_affinity_bp_check;
ALTER TABLE planets ADD CONSTRAINT planets_metal_affinity_bp_check CHECK (metal_affinity_bp BETWEEN 9000 AND 11000);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_nanite_affinity_bp_check;
ALTER TABLE planets ADD CONSTRAINT planets_nanite_affinity_bp_check CHECK (nanite_affinity_bp BETWEEN 9000 AND 11000);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_plasma_affinity_bp_check;
ALTER TABLE planets ADD CONSTRAINT planets_plasma_affinity_bp_check CHECK (plasma_affinity_bp BETWEEN 9000 AND 11000);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_data_affinity_bp_check;
ALTER TABLE planets ADD CONSTRAINT planets_data_affinity_bp_check CHECK (data_affinity_bp BETWEEN 9000 AND 11000);

COMMIT;
