BEGIN;

-- Rewards that exceed a planet's current storage remain claimable instead of being discarded.
CREATE TABLE IF NOT EXISTS npc_pve_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES npc_pve_missions(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  crystal BIGINT NOT NULL DEFAULT 0 CHECK (crystal >= 0),
  isotope BIGINT NOT NULL DEFAULT 0 CHECK (isotope >= 0),
  data BIGINT NOT NULL DEFAULT 0 CHECK (data >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  CHECK (metal + crystal + isotope + data > 0)
);
CREATE INDEX IF NOT EXISTS npc_pve_reward_claims_user_idx
  ON npc_pve_reward_claims(user_id,created_at DESC) WHERE claimed_at IS NULL;

COMMIT;
