BEGIN;

-- Plan item E1: each empire's five pirate nests, one per tier. A nest is 'active' (open to a raid), 'engaged'
-- (a raid is on its way) or 'cleared' (empty until respawns_at). Each spawn is a new generation.
CREATE TABLE IF NOT EXISTS pirate_nests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  tier SMALLINT NOT NULL CHECK (tier BETWEEN 1 AND 5),
  generation INTEGER NOT NULL DEFAULT 1 CHECK (generation >= 1),
  system_x INTEGER NOT NULL,
  system_y INTEGER NOT NULL,
  scale NUMERIC(4,2) NOT NULL DEFAULT 1 CHECK (scale >= 1),
  enemy_manifest JSONB NOT NULL CHECK (jsonb_typeof(enemy_manifest)='object'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','engaged','cleared')),
  respawns_at TIMESTAMPTZ,
  cleared_count INTEGER NOT NULL DEFAULT 0 CHECK (cleared_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id, tier),
  CHECK (status <> 'cleared' OR respawns_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS pirate_raids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  nest_id UUID NOT NULL REFERENCES pirate_nests(id) ON DELETE CASCADE,
  tier SMALLINT NOT NULL CHECK (tier BETWEEN 1 AND 5),
  nest_generation INTEGER NOT NULL,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  enemy_manifest JSONB NOT NULL CHECK (jsonb_typeof(enemy_manifest)='object'),
  reward_manifest JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(reward_manifest)='object'),
  fuel_cost BIGINT NOT NULL DEFAULT 0 CHECK (fuel_cost >= 0),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 10),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 1),
  seed BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  outcome JSONB,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(owner_user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS pirate_raids_due_idx ON pirate_raids(status, completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS pirate_raids_owner_idx ON pirate_raids(owner_user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS pirate_raids_one_per_nest_idx ON pirate_raids(nest_id) WHERE status='active';

-- Loot that does not fit in storage stays claimable, as for contracts and expeditions.
CREATE TABLE IF NOT EXISTS pirate_raid_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  raid_id UUID NOT NULL UNIQUE REFERENCES pirate_raids(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  nanite BIGINT NOT NULL DEFAULT 0 CHECK (nanite >= 0),
  plasma BIGINT NOT NULL DEFAULT 0 CHECK (plasma >= 0),
  data BIGINT NOT NULL DEFAULT 0 CHECK (data >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS pirate_raid_reward_claims_user_idx
  ON pirate_raid_reward_claims(user_id, created_at DESC) WHERE claimed_at IS NULL;

ALTER TABLE wreckage_fields DROP CONSTRAINT IF EXISTS wreckage_fields_source_type_check;
ALTER TABLE wreckage_fields ADD CONSTRAINT wreckage_fields_source_type_check
  CHECK (source_type IN ('pvp_battle','npc_pve','expedition','pirate_raid'));

COMMIT;
