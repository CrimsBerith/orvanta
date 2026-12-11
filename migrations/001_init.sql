BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS empires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  home_planet_id UUID,
  prestige_points BIGINT NOT NULL DEFAULT 0 CHECK (prestige_points >= 0)
);

CREATE TABLE IF NOT EXISTS planets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  planet_type TEXT NOT NULL CHECK (planet_type IN ('volcanic','oceanic','glacial','arid','terran','exotic')),
  system_x INTEGER NOT NULL DEFAULT 1,
  system_y INTEGER NOT NULL DEFAULT 1,
  planet_slot SMALLINT NOT NULL DEFAULT 1,
  metal BIGINT NOT NULL DEFAULT 1200 CHECK (metal >= 0),
  crystal BIGINT NOT NULL DEFAULT 700 CHECK (crystal >= 0),
  isotope BIGINT NOT NULL DEFAULT 400 CHECK (isotope >= 0),
  data BIGINT NOT NULL DEFAULT 100 CHECK (data >= 0),
  energy_balance BIGINT NOT NULL DEFAULT 0,
  metal_capacity BIGINT NOT NULL DEFAULT 10000 CHECK (metal_capacity > 0),
  crystal_capacity BIGINT NOT NULL DEFAULT 8000 CHECK (crystal_capacity > 0),
  isotope_capacity BIGINT NOT NULL DEFAULT 6000 CHECK (isotope_capacity > 0),
  data_capacity BIGINT NOT NULL DEFAULT 5000 CHECK (data_capacity > 0),
  population BIGINT NOT NULL DEFAULT 1000 CHECK (population >= 0),
  last_economy_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  production_remainders JSONB NOT NULL DEFAULT '{"metal":0,"crystal":0,"isotope":0,"data":0}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(system_x, system_y, planet_slot)
);
CREATE INDEX IF NOT EXISTS planets_empire_id_idx ON planets(empire_id);

ALTER TABLE empires
  DROP CONSTRAINT IF EXISTS empires_home_planet_fk;
ALTER TABLE empires
  ADD CONSTRAINT empires_home_planet_fk FOREIGN KEY (home_planet_id) REFERENCES planets(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  building_key TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0 CHECK (level >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(planet_id, building_key)
);

CREATE TABLE IF NOT EXISTS building_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  building_key TEXT NOT NULL,
  target_level INTEGER NOT NULL CHECK (target_level > 0),
  costs JSONB NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_build_job_per_planet
  ON building_jobs(planet_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS building_jobs_due_idx ON building_jobs(completes_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS technologies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  technology_key TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0 CHECK (level >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id, technology_key)
);
CREATE TABLE IF NOT EXISTS research_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  technology_key TEXT NOT NULL,
  target_level INTEGER NOT NULL CHECK (target_level > 0),
  costs JSONB NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_research_job_per_empire
  ON research_jobs(empire_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS research_jobs_due_idx ON research_jobs(completes_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS ship_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  ship_key TEXT NOT NULL,
  quantity BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id, planet_id, ship_key)
);

CREATE TABLE IF NOT EXISTS expeditions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  mission_type TEXT NOT NULL,
  destination_code TEXT NOT NULL,
  ship_key TEXT NOT NULL DEFAULT 'scout',
  ship_count INTEGER NOT NULL DEFAULT 1 CHECK (ship_count > 0),
  seed BIGINT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed','cancelled')),
  outcome JSONB,
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS expeditions_due_idx ON expeditions(completes_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS expeditions_empire_idx ON expeditions(empire_id, started_at DESC);

CREATE TABLE IF NOT EXISTS ship_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  ship_key TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  costs JSONB NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ship_jobs_due_idx ON ship_jobs(completes_at) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS wallets (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  mode TEXT NOT NULL DEFAULT 'DEMO' CHECK (mode IN ('DEMO','LIVE')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wallet_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta BIGINT NOT NULL CHECK (delta <> 0),
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  entry_type TEXT NOT NULL,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS wallet_ledger_history_idx ON wallet_ledger(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS store_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_version INTEGER NOT NULL DEFAULT 1,
  price_orbits BIGINT NOT NULL CHECK (price_orbits >= 0),
  status TEXT NOT NULL CHECK (status IN ('created','granted','rejected','refunded')),
  idempotency_key TEXT NOT NULL,
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entitlement_key TEXT NOT NULL,
  source_purchase_id UUID REFERENCES store_purchases(id) ON DELETE SET NULL,
  quantity BIGINT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS entitlements_active_idx ON entitlements(user_id, entitlement_key, expires_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_created_idx ON audit_events(created_at DESC);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
