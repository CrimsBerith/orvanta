BEGIN;

-- Static planetary defenses are not mobile ships and cannot be sent on missions.
CREATE TABLE IF NOT EXISTS planetary_defense_inventory (
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  defense_key TEXT NOT NULL CHECK (defense_key IN ('missile_battery','orbital_turret','shield_generator','drone_swarm')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(empire_id, planet_id, defense_key)
);
CREATE INDEX IF NOT EXISTS planetary_defense_planet_idx ON planetary_defense_inventory(planet_id);

CREATE TABLE IF NOT EXISTS planetary_defense_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  defense_key TEXT NOT NULL CHECK (defense_key IN ('missile_battery','orbital_turret','shield_generator','drone_swarm')),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 500),
  costs JSONB NOT NULL CHECK (jsonb_typeof(costs)='object'),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_defense_job_per_planet
  ON planetary_defense_jobs(planet_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS planetary_defense_jobs_due_idx
  ON planetary_defense_jobs(completes_at) WHERE status='active';

-- Persistent debris fields. Remaining resources exclude amounts reserved by active salvage missions.
CREATE TABLE IF NOT EXISTS wreckage_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type TEXT NOT NULL CHECK (source_type IN ('pvp_battle','npc_pve','expedition')),
  source_id UUID NOT NULL,
  planet_id UUID REFERENCES planets(id) ON DELETE SET NULL,
  system_x INTEGER NOT NULL,
  system_y INTEGER NOT NULL,
  metal_remaining BIGINT NOT NULL DEFAULT 0 CHECK (metal_remaining >= 0),
  crystal_remaining BIGINT NOT NULL DEFAULT 0 CHECK (crystal_remaining >= 0),
  reserved_metal BIGINT NOT NULL DEFAULT 0 CHECK (reserved_metal >= 0),
  reserved_crystal BIGINT NOT NULL DEFAULT 0 CHECK (reserved_crystal >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','depleted','expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(source_type, source_id),
  CHECK (metal_remaining + crystal_remaining + reserved_metal + reserved_crystal > 0 OR status <> 'active')
);
CREATE INDEX IF NOT EXISTS wreckage_fields_sector_idx
  ON wreckage_fields(system_x,system_y,status,expires_at);
CREATE INDEX IF NOT EXISTS wreckage_fields_expiry_idx
  ON wreckage_fields(expires_at) WHERE status='active';

CREATE TABLE IF NOT EXISTS wreckage_salvage_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  wreckage_id UUID NOT NULL REFERENCES wreckage_fields(id) ON DELETE RESTRICT,
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  reserved_metal BIGINT NOT NULL DEFAULT 0 CHECK (reserved_metal >= 0),
  reserved_crystal BIGINT NOT NULL DEFAULT 0 CHECK (reserved_crystal >= 0),
  cargo_capacity BIGINT NOT NULL CHECK (cargo_capacity > 0),
  fuel_cost BIGINT NOT NULL CHECK (fuel_cost >= 0),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 40),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 60),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed','cancelled')),
  outcome JSONB,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(owner_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS wreckage_salvage_due_idx
  ON wreckage_salvage_missions(completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS wreckage_salvage_owner_idx
  ON wreckage_salvage_missions(owner_user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS wreckage_salvage_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES wreckage_salvage_missions(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  crystal BIGINT NOT NULL DEFAULT 0 CHECK (crystal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  CHECK (metal + crystal > 0)
);
CREATE INDEX IF NOT EXISTS wreckage_salvage_claims_user_idx
  ON wreckage_salvage_claims(user_id,created_at DESC) WHERE claimed_at IS NULL;

-- A member can station a limited fleet at an ally's planet. The ships remain owned by the donor.
CREATE TABLE IF NOT EXISTS alliance_defense_deployments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  donor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  donor_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  host_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  host_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  host_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  ships_remaining JSONB NOT NULL CHECK (jsonb_typeof(ships_remaining)='object'),
  fuel_cost BIGINT NOT NULL CHECK (fuel_cost >= 0),
  return_seconds INTEGER NOT NULL CHECK (return_seconds >= 60),
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  status TEXT NOT NULL DEFAULT 'outbound' CHECK (status IN ('outbound','active','returning','returned','depleted')),
  arrives_at TIMESTAMPTZ NOT NULL,
  return_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (donor_user_id <> host_user_id),
  UNIQUE(donor_user_id,idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_alliance_deployment_per_origin_host
  ON alliance_defense_deployments(origin_planet_id,host_planet_id)
  WHERE status IN ('outbound','active','returning');
CREATE INDEX IF NOT EXISTS alliance_defense_host_idx
  ON alliance_defense_deployments(host_planet_id,status,arrives_at);
CREATE INDEX IF NOT EXISTS alliance_defense_donor_idx
  ON alliance_defense_deployments(donor_user_id,status,created_at DESC);

COMMIT;
