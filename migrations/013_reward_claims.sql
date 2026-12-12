BEGIN;

-- Expedition rewards that exceed a planet's current storage remain claimable instead of being discarded.
CREATE TABLE IF NOT EXISTS expedition_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expedition_id UUID NOT NULL UNIQUE REFERENCES expeditions(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  crystal BIGINT NOT NULL DEFAULT 0 CHECK (crystal >= 0),
  isotope BIGINT NOT NULL DEFAULT 0 CHECK (isotope >= 0),
  data BIGINT NOT NULL DEFAULT 0 CHECK (data >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ,
  CONSTRAINT expedition_reward_claims_open_nonempty CHECK (claimed_at IS NOT NULL OR metal + crystal + isotope + data > 0)
);
CREATE INDEX IF NOT EXISTS expedition_reward_claims_user_idx
  ON expedition_reward_claims(user_id,created_at DESC) WHERE claimed_at IS NULL;

-- A claim that is collected in full ends with every amount at zero. The original checks rejected that
-- final update, so a reward that fit in one go could never be collected. Only open claims must be non-empty.
ALTER TABLE fleet_cargo_claims DROP CONSTRAINT IF EXISTS fleet_cargo_claims_check;
ALTER TABLE fleet_cargo_claims DROP CONSTRAINT IF EXISTS fleet_cargo_claims_open_nonempty;
ALTER TABLE fleet_cargo_claims ADD CONSTRAINT fleet_cargo_claims_open_nonempty
  CHECK (claimed_at IS NOT NULL OR metal + crystal + isotope + data > 0);

ALTER TABLE npc_pve_reward_claims DROP CONSTRAINT IF EXISTS npc_pve_reward_claims_check;
ALTER TABLE npc_pve_reward_claims DROP CONSTRAINT IF EXISTS npc_pve_reward_claims_open_nonempty;
ALTER TABLE npc_pve_reward_claims ADD CONSTRAINT npc_pve_reward_claims_open_nonempty
  CHECK (claimed_at IS NOT NULL OR metal + crystal + isotope + data > 0);

ALTER TABLE wreckage_salvage_claims DROP CONSTRAINT IF EXISTS wreckage_salvage_claims_check;
ALTER TABLE wreckage_salvage_claims DROP CONSTRAINT IF EXISTS wreckage_salvage_claims_open_nonempty;
ALTER TABLE wreckage_salvage_claims ADD CONSTRAINT wreckage_salvage_claims_open_nonempty
  CHECK (claimed_at IS NOT NULL OR metal + crystal > 0);

COMMIT;
