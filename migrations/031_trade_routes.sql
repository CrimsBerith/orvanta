BEGIN;

-- Plan item Y1: the trade path writes Empire points of its own.
ALTER TABLE empire_xp_events DROP CONSTRAINT IF EXISTS empire_xp_events_path_check;
ALTER TABLE empire_xp_events ADD CONSTRAINT empire_xp_events_path_check
  CHECK (path IN ('combat','build','quest','trade'));

-- One shared price multiplier per market and good. price_tick is the drift tick it was last brought up to.
CREATE TABLE IF NOT EXISTS trade_market_prices (
  market_key TEXT NOT NULL,
  good_key TEXT NOT NULL,
  multiplier NUMERIC(6,4) NOT NULL DEFAULT 1 CHECK (multiplier BETWEEN 0.6 AND 1.6),
  price_tick BIGINT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (market_key, good_key)
);

-- A convoy buys at from_market when it leaves, sells at to_market and comes home. buy_cost is in resource equivalent.
CREATE TABLE IF NOT EXISTS trade_convoys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  from_market TEXT NOT NULL,
  to_market TEXT NOT NULL CHECK (to_market <> from_market),
  good_key TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20000),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price > 0),
  buy_cost BIGINT NOT NULL CHECK (buy_cost >= 0),
  payment JSONB NOT NULL CHECK (jsonb_typeof(payment)='object'),
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  fuel_cost BIGINT NOT NULL DEFAULT 0 CHECK (fuel_cost >= 0),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 40),
  risk NUMERIC(4,3) NOT NULL CHECK (risk BETWEEN 0 AND 0.35),
  contract JSONB CHECK (contract IS NULL OR jsonb_typeof(contract)='object'),
  seed BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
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
CREATE INDEX IF NOT EXISTS trade_convoys_due_idx ON trade_convoys(status, completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS trade_convoys_owner_idx ON trade_convoys(owner_empire_id, created_at DESC);
-- A contract rides on at most one convoy at a time.
CREATE UNIQUE INDEX IF NOT EXISTS trade_convoys_one_per_contract_idx
  ON trade_convoys(owner_empire_id, (contract->>'key')) WHERE status='active' AND contract IS NOT NULL;

-- A delivered contract, once per empire.
CREATE TABLE IF NOT EXISTS trade_contract_deliveries (
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  contract_key TEXT NOT NULL,
  convoy_id UUID NOT NULL REFERENCES trade_convoys(id) ON DELETE CASCADE,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (empire_id, contract_key)
);

-- Proceeds that do not fit in storage stay claimable, as for raids and contracts.
CREATE TABLE IF NOT EXISTS trade_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  convoy_id UUID NOT NULL UNIQUE REFERENCES trade_convoys(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  metal BIGINT NOT NULL DEFAULT 0 CHECK (metal >= 0),
  nanite BIGINT NOT NULL DEFAULT 0 CHECK (nanite >= 0),
  plasma BIGINT NOT NULL DEFAULT 0 CHECK (plasma >= 0),
  data BIGINT NOT NULL DEFAULT 0 CHECK (data >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS trade_reward_claims_user_idx
  ON trade_reward_claims(user_id, created_at DESC) WHERE claimed_at IS NULL;

COMMIT;
