BEGIN;

-- Planet geometry and field limits. Existing worlds receive a neutral 15,000 km diameter
-- (225 base fields) so no existing building levels are removed by the migration.
ALTER TABLE planets
  ADD COLUMN IF NOT EXISTS diameter_km INTEGER NOT NULL DEFAULT 15000,
  ADD COLUMN IF NOT EXISTS temperature_c SMALLINT NOT NULL DEFAULT 30;
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_planet_slot_range;
ALTER TABLE planets ADD CONSTRAINT planets_planet_slot_range CHECK (planet_slot BETWEEN 1 AND 15);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_diameter_km_check;
ALTER TABLE planets ADD CONSTRAINT planets_diameter_km_check CHECK (diameter_km BETWEEN 1000 AND 100000);
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_temperature_c_check;
ALTER TABLE planets ADD CONSTRAINT planets_temperature_c_check CHECK (temperature_c BETWEEN -200 AND 400);

-- Older planets had no stored climate. Assign the midpoint of their orbital slot's
-- published range as a stable legacy backfill; newly created planets use a seeded roll.
UPDATE planets
   SET temperature_c = CASE planet_slot
     WHEN 1 THEN 240
     WHEN 2 THEN 190
     WHEN 3 THEN 140
     WHEN 4 THEN 90
     WHEN 5 THEN 80
     WHEN 6 THEN 70
     WHEN 7 THEN 60
     WHEN 8 THEN 50
     WHEN 9 THEN 40
     WHEN 10 THEN 30
     WHEN 11 THEN 20
     WHEN 12 THEN 10
     WHEN 13 THEN -30
     WHEN 14 THEN -70
     WHEN 15 THEN -110
     ELSE 30
   END
 WHERE temperature_c = 30;

-- Preserve existing empires: backfill enough diameter-derived fields for every already-built level
-- plus 20 free spaces. Existing levels are never deleted or made impossible to maintain by this migration.
WITH field_usage AS (
  SELECT p.id, COALESCE(SUM(b.level),0)::bigint AS used
    FROM planets p LEFT JOIN buildings b ON b.planet_id=p.id
   GROUP BY p.id
)
UPDATE planets p
   SET diameter_km = GREATEST(
     p.diameter_km,
     (CEIL(SQRT(GREATEST(225,field_usage.used+20)+1) * 1000)::integer - 1)
   )
  FROM field_usage
 WHERE field_usage.id=p.id;

-- OGame-compatible orbital positions 1..15; existing reservations remain valid.
ALTER TABLE colony_missions DROP CONSTRAINT IF EXISTS colony_missions_planet_slot_check;
ALTER TABLE colony_missions ADD CONSTRAINT colony_missions_planet_slot_check CHECK (planet_slot BETWEEN 1 AND 15);

-- A moon is a separate body at its planet's coordinates. It has independent stock and fleets,
-- but no resource mines and no mine-generated production.
CREATE TABLE IF NOT EXISTS moons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planet_id UUID NOT NULL UNIQUE REFERENCES planets(id) ON DELETE CASCADE,
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  name VARCHAR(32) NOT NULL,
  diameter_km INTEGER NOT NULL CHECK (diameter_km BETWEEN 2000 AND 10000),
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  nanite BIGINT NOT NULL DEFAULT 0 CHECK (nanite >= 0),
  plasma BIGINT NOT NULL DEFAULT 0 CHECK (plasma >= 0),
  data BIGINT NOT NULL DEFAULT 0 CHECK (data >= 0),
  metal_capacity BIGINT NOT NULL DEFAULT 12000 CHECK (metal_capacity > 0),
  nanite_capacity BIGINT NOT NULL DEFAULT 9600 CHECK (nanite_capacity > 0),
  plasma_capacity BIGINT NOT NULL DEFAULT 7200 CHECK (plasma_capacity > 0),
  data_capacity BIGINT NOT NULL DEFAULT 6000 CHECK (data_capacity > 0),
  jump_gate_ready_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by_battle_id UUID UNIQUE REFERENCES battle_reports(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moons_empire_idx ON moons(empire_id,created_at);
CREATE INDEX IF NOT EXISTS moons_parent_planet_idx ON moons(planet_id);

-- Only structures permitted on a moon appear here; storage, mines, research, Terraformer and missile silos
-- are deliberately absent. Defensive structures and ships use their own inventories and do not use fields.
CREATE TABLE IF NOT EXISTS moon_buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  building_key TEXT NOT NULL CHECK (building_key IN ('lunar_base','robotics_factory','slipway','sensor_phalanx','jump_gate')),
  level INTEGER NOT NULL DEFAULT 0 CHECK (level >= 0 AND level <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(moon_id,building_key)
);

CREATE TABLE IF NOT EXISTS moon_building_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  building_key TEXT NOT NULL CHECK (building_key IN ('lunar_base','robotics_factory','slipway','sensor_phalanx','jump_gate')),
  target_level INTEGER NOT NULL CHECK (target_level BETWEEN 1 AND 100),
  costs JSONB NOT NULL CHECK (jsonb_typeof(costs)='object'),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moon_building_jobs_due_idx ON moon_building_jobs(completes_at) WHERE status='active';

CREATE TABLE IF NOT EXISTS moon_ship_inventory (
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  ship_key TEXT NOT NULL,
  quantity BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(moon_id,ship_key)
);

CREATE TABLE IF NOT EXISTS moon_defense_inventory (
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  defense_key TEXT NOT NULL,
  quantity BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(moon_id,defense_key)
);

CREATE TABLE IF NOT EXISTS moon_defense_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  defense_key TEXT NOT NULL CHECK (defense_key IN ('thorn_battery','sentinel','aegis_dome','swarm_drones')),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  costs JSONB NOT NULL CHECK (jsonb_typeof(costs)='object'),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  completes_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS moon_defense_jobs_one_active_idx
  ON moon_defense_jobs(moon_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS moon_defense_jobs_due_idx
  ON moon_defense_jobs(completes_at) WHERE status='active';

-- Real transport is required for resources and ships to reach or leave a moon. The same mission
-- representation supports planet<->moon and moon<->planet journeys without teleporting resources.
CREATE TABLE IF NOT EXISTS moon_transport_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  origin_planet_id UUID REFERENCES planets(id) ON DELETE CASCADE,
  origin_moon_id UUID REFERENCES moons(id) ON DELETE CASCADE,
  target_planet_id UUID REFERENCES planets(id) ON DELETE CASCADE,
  target_moon_id UUID REFERENCES moons(id) ON DELETE CASCADE,
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  cargo JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(cargo)='object'),
  distance INTEGER NOT NULL CHECK (distance >= 0),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 1),
  status TEXT NOT NULL DEFAULT 'outbound' CHECK (status IN ('outbound','returning','completed','failed')),
  arrives_at TIMESTAMPTZ NOT NULL,
  returns_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((origin_planet_id IS NOT NULL) <> (origin_moon_id IS NOT NULL)),
  CHECK ((target_planet_id IS NOT NULL) <> (target_moon_id IS NOT NULL)),
  CHECK (origin_planet_id IS DISTINCT FROM target_planet_id OR origin_moon_id IS DISTINCT FROM target_moon_id)
);
CREATE INDEX IF NOT EXISTS moon_transport_due_idx ON moon_transport_missions(status,arrives_at) WHERE status IN ('outbound','returning');
CREATE INDEX IF NOT EXISTS moon_transport_owner_idx ON moon_transport_missions(owner_empire_id,created_at DESC);

ALTER TABLE moon_transport_missions
  ADD COLUMN IF NOT EXISTS outcome JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS moon_transport_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES moon_transport_missions(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  resources JSONB NOT NULL CHECK (jsonb_typeof(resources)='object'),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moon_transport_claims_owner_idx ON moon_transport_claims(owner_empire_id,created_at DESC) WHERE claimed_at IS NULL;

CREATE TABLE IF NOT EXISTS moon_phalanx_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  scanned_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  scan_cost BIGINT NOT NULL DEFAULT 5000 CHECK (scan_cost >= 0),
  result JSONB NOT NULL CHECK (jsonb_typeof(result)='object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moon_phalanx_scans_owner_idx ON moon_phalanx_scans(moon_id,created_at DESC);


CREATE UNIQUE INDEX IF NOT EXISTS moon_building_jobs_one_active_idx
  ON moon_building_jobs(moon_id) WHERE status='active';

CREATE TABLE IF NOT EXISTS moon_ship_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moon_id UUID NOT NULL REFERENCES moons(id) ON DELETE CASCADE,
  ship_key TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 100),
  costs JSONB NOT NULL CHECK (jsonb_typeof(costs)='object'),
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  completes_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moon_ship_jobs_due_idx ON moon_ship_jobs(completes_at) WHERE status='active';

CREATE TABLE IF NOT EXISTS moon_destruction_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  defender_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  target_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  target_moon_id UUID REFERENCES moons(id) ON DELETE SET NULL,
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  seed BIGINT NOT NULL,
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 1),
  fuel_cost BIGINT NOT NULL CHECK (fuel_cost >= 0),
  status TEXT NOT NULL DEFAULT 'outbound' CHECK (status IN ('outbound','returning','completed','failed')),
  arrives_at TIMESTAMPTZ NOT NULL,
  returns_at TIMESTAMPTZ,
  outcome JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS moon_destruction_due_idx ON moon_destruction_missions(status,arrives_at) WHERE status='outbound';
CREATE INDEX IF NOT EXISTS moon_destruction_owner_idx ON moon_destruction_missions(owner_empire_id,created_at DESC);

COMMIT;
