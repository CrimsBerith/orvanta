BEGIN;

-- New player protection is server-enforced and starts when the empire is created.
ALTER TABLE empires ADD COLUMN IF NOT EXISTS pvp_protection_until TIMESTAMPTZ;
UPDATE empires
   SET pvp_protection_until = created_at + interval '72 hours'
 WHERE owner_type='player' AND pvp_protection_until IS NULL;
ALTER TABLE empires ALTER COLUMN pvp_protection_until SET DEFAULT (now() + interval '72 hours');

-- Single-use boosts must remain as zero-quantity rows so a pre-battle recall can refund them.
ALTER TABLE entitlements DROP CONSTRAINT IF EXISTS entitlements_quantity_check;
ALTER TABLE entitlements DROP CONSTRAINT IF EXISTS entitlements_quantity_nonnegative;
ALTER TABLE entitlements ADD CONSTRAINT entitlements_quantity_nonnegative CHECK (quantity >= 0);
CREATE INDEX IF NOT EXISTS empires_pvp_protection_idx ON empires(pvp_protection_until) WHERE owner_type='player';

CREATE TABLE IF NOT EXISTS fleet_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  target_planet_id UUID REFERENCES planets(id) ON DELETE SET NULL,
  mission_type TEXT NOT NULL CHECK (mission_type IN ('attack')),
  status TEXT NOT NULL DEFAULT 'outbound' CHECK (status IN ('outbound','returning','completed','recalled','failed')),
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  survivor_manifest JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(survivor_manifest)='object'),
  cargo JSONB NOT NULL DEFAULT '{"metal":0,"crystal":0,"isotope":0,"data":0}'::jsonb CHECK (jsonb_typeof(cargo)='object'),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 40),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 60),
  fuel_cost BIGINT NOT NULL CHECK (fuel_cost >= 0),
  attack_bonus NUMERIC(4,3) NOT NULL DEFAULT 0 CHECK (attack_bonus BETWEEN 0 AND 0.05),
  combat_entitlement_id UUID REFERENCES entitlements(id) ON DELETE SET NULL,
  combat_charge_refunded_at TIMESTAMPTZ,
  seed BIGINT NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  next_event_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(owner_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS fleet_missions_due_idx ON fleet_missions(status,next_event_at) WHERE status IN ('outbound','returning');
CREATE INDEX IF NOT EXISTS fleet_missions_owner_idx ON fleet_missions(owner_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS fleet_missions_target_idx ON fleet_missions(target_planet_id,status);

CREATE TABLE IF NOT EXISTS battle_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES fleet_missions(id) ON DELETE RESTRICT,
  attacker_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  defender_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  target_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (outcome IN ('attacker_won','defender_won','draw','mutual_destruction')),
  rounds SMALLINT NOT NULL CHECK (rounds BETWEEN 0 AND 6),
  attacker_losses JSONB NOT NULL DEFAULT '{}'::jsonb,
  defender_losses JSONB NOT NULL DEFAULT '{}'::jsonb,
  attacker_survivors JSONB NOT NULL DEFAULT '{}'::jsonb,
  defender_survivors JSONB NOT NULL DEFAULT '{}'::jsonb,
  plunder JSONB NOT NULL DEFAULT '{}'::jsonb,
  wreckage JSONB NOT NULL DEFAULT '{}'::jsonb,
  salvaged JSONB NOT NULL DEFAULT '{}'::jsonb,
  seed BIGINT NOT NULL,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS battle_reports_attacker_idx ON battle_reports(attacker_empire_id,created_at DESC);
CREATE INDEX IF NOT EXISTS battle_reports_defender_idx ON battle_reports(defender_empire_id,created_at DESC);

ALTER TABLE fleet_missions ADD COLUMN IF NOT EXISTS battle_report_id UUID REFERENCES battle_reports(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS pvp_attack_history (
  id BIGSERIAL PRIMARY KEY,
  attacker_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  defender_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  target_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  mission_id UUID NOT NULL UNIQUE REFERENCES fleet_missions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (attacker_empire_id <> defender_empire_id)
);
CREATE INDEX IF NOT EXISTS pvp_attack_pair_recent_idx ON pvp_attack_history(attacker_empire_id,defender_empire_id,created_at DESC);
CREATE INDEX IF NOT EXISTS pvp_defender_daily_idx ON pvp_attack_history(defender_empire_id,created_at DESC);

CREATE TABLE IF NOT EXISTS fleet_cargo_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES fleet_missions(id) ON DELETE RESTRICT,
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
CREATE INDEX IF NOT EXISTS fleet_cargo_claims_user_idx ON fleet_cargo_claims(user_id,created_at DESC) WHERE claimed_at IS NULL;

CREATE TABLE IF NOT EXISTS player_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(500) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS player_notifications_inbox_idx ON player_notifications(user_id,created_at DESC) WHERE read_at IS NULL;

COMMIT;
