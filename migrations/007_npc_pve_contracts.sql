BEGIN;

-- Scripted NPC fleet contracts. These are authored PvE tasks, not autonomous NPC empires.
CREATE TABLE IF NOT EXISTS npc_pve_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  npc_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE RESTRICT,
  npc_handle TEXT NOT NULL CHECK (npc_handle IN ('asterion_compact','helion_exchange','veyra_survey_union')),
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  contract_key TEXT NOT NULL,
  contract_title VARCHAR(120) NOT NULL,
  mission_type TEXT NOT NULL CHECK (mission_type IN ('escort','combat','recovery','survey')),
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  enemy_manifest JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(enemy_manifest)='object'),
  reward_manifest JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(reward_manifest)='object'),
  fuel_cost BIGINT NOT NULL DEFAULT 0 CHECK (fuel_cost >= 0),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 10),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 60),
  seed BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed','cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  outcome JSONB,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(owner_user_id,idempotency_key)
);

CREATE INDEX IF NOT EXISTS npc_pve_missions_due_idx
  ON npc_pve_missions(status,completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS npc_pve_missions_owner_idx
  ON npc_pve_missions(owner_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS npc_pve_missions_daily_idx
  ON npc_pve_missions(owner_empire_id,contract_key,created_at DESC);

COMMIT;
