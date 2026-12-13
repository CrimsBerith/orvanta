BEGIN;

-- Plan item Y2: the diplomacy path writes Empire points of its own.
ALTER TABLE empire_xp_events DROP CONSTRAINT IF EXISTS empire_xp_events_path_check;
ALTER TABLE empire_xp_events ADD CONSTRAINT empire_xp_events_path_check
  CHECK (path IN ('combat','build','quest','trade','diplomacy'));

-- An envoy to one starter NPC. A goodwill envoy carries a gift; a treaty envoy comes home with an offer
-- (status 'offer') that the player signs, bargains over or lets lapse. tribute is in resource equivalent (KE).
CREATE TABLE IF NOT EXISTS diplomacy_envoys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  npc_handle TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('goodwill','treaty')),
  treaty_type TEXT CHECK (treaty_type IN ('quiet_lanes','tariff_concord','shared_survey')),
  treaty_days SMALLINT CHECK (treaty_days IN (3,7)),
  gift JSONB,
  seed INTEGER NOT NULL,
  tribute INTEGER CHECK (tribute >= 0),
  bargain_rounds SMALLINT NOT NULL DEFAULT 0 CHECK (bargain_rounds BETWEEN 0 AND 2),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','offer','signed','declined','expired','completed')),
  outcome JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  offer_expires_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind='treaty') = (treaty_type IS NOT NULL AND treaty_days IS NOT NULL)),
  UNIQUE(owner_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS diplomacy_envoys_due_idx ON diplomacy_envoys(completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS diplomacy_envoys_offer_idx ON diplomacy_envoys(offer_expires_at) WHERE status='offer';
CREATE INDEX IF NOT EXISTS diplomacy_envoys_owner_idx ON diplomacy_envoys(owner_user_id,created_at DESC);

-- A signed treaty. One running treaty per NPC; a broken one blocks a new one with that NPC until cooldown_until.
CREATE TABLE IF NOT EXISTS diplomacy_treaties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  envoy_id UUID NOT NULL UNIQUE REFERENCES diplomacy_envoys(id) ON DELETE CASCADE,
  npc_handle TEXT NOT NULL,
  treaty_type TEXT NOT NULL CHECK (treaty_type IN ('quiet_lanes','tariff_concord','shared_survey')),
  tribute INTEGER NOT NULL CHECK (tribute >= 0),
  payment JSONB NOT NULL CHECK (jsonb_typeof(payment)='object'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','broken')),
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  cooldown_until TIMESTAMPTZ,
  outcome JSONB
);
CREATE UNIQUE INDEX IF NOT EXISTS diplomacy_treaties_one_active_idx ON diplomacy_treaties(empire_id,npc_handle) WHERE status='active';
CREATE INDEX IF NOT EXISTS diplomacy_treaties_due_idx ON diplomacy_treaties(ends_at) WHERE status='active';

-- Each alliance member may take one duty; points earned on the duty's path count toward the alliance charter.
CREATE TABLE IF NOT EXISTS alliance_duties (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  duty TEXT NOT NULL CHECK (duty IN ('commander','merchant','architect','explorer')),
  chosen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alliance_duties_alliance_idx ON alliance_duties(alliance_id,duty);

CREATE TABLE IF NOT EXISTS alliance_charters (
  alliance_id UUID PRIMARY KEY REFERENCES alliances(id) ON DELETE CASCADE,
  points BIGINT NOT NULL DEFAULT 0 CHECK (points >= 0),
  stage SMALLINT NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 4),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
