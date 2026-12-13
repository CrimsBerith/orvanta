-- Plan item B4: Seed Ark flights found colonies, and each colony carries a role that steers its production.
ALTER TABLE planets ADD COLUMN IF NOT EXISTS colony_role TEXT;
ALTER TABLE planets ADD COLUMN IF NOT EXISTS pending_role TEXT;
ALTER TABLE planets ADD COLUMN IF NOT EXISTS role_change_at TIMESTAMPTZ;
ALTER TABLE planets DROP CONSTRAINT IF EXISTS planets_colony_role_check;
ALTER TABLE planets ADD CONSTRAINT planets_colony_role_check CHECK (
  (colony_role IS NULL OR colony_role IN ('mining','research','shipyard','trade'))
  AND (pending_role IS NULL OR pending_role IN ('mining','research','shipyard','trade'))
  AND ((pending_role IS NULL) = (role_change_at IS NULL))
);
CREATE INDEX IF NOT EXISTS planets_role_change_due_idx ON planets(role_change_at) WHERE role_change_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS colony_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  system_x INTEGER NOT NULL,
  system_y INTEGER NOT NULL,
  planet_slot SMALLINT NOT NULL CHECK (planet_slot BETWEEN 1 AND 8),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 32),
  role TEXT NOT NULL CHECK (role IN ('mining','research','shipyard','trade')),
  fuel_cost BIGINT NOT NULL DEFAULT 0 CHECK (fuel_cost >= 0),
  status TEXT NOT NULL DEFAULT 'outbound' CHECK (status IN ('outbound','founded','returned')),
  planet_id UUID REFERENCES planets(id) ON DELETE SET NULL,
  launched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  arrives_at TIMESTAMPTZ NOT NULL,
  outcome JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS colony_missions_one_flight_per_slot ON colony_missions(system_x, system_y, planet_slot) WHERE status = 'outbound';
CREATE INDEX IF NOT EXISTS colony_missions_due_idx ON colony_missions(arrives_at) WHERE status = 'outbound';
CREATE INDEX IF NOT EXISTS colony_missions_empire_idx ON colony_missions(empire_id, created_at DESC);
