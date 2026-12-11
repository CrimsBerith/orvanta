BEGIN;

-- Haven Reach is split into nine compact strategic sectors. Bounds match the
-- 27x27 starter map seeded in migration 002 (coordinates 9987..10013).
CREATE TABLE IF NOT EXISTS sector_definitions (
  sector_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  min_x INTEGER NOT NULL,
  max_x INTEGER NOT NULL,
  min_y INTEGER NOT NULL,
  max_y INTEGER NOT NULL,
  center_x INTEGER NOT NULL,
  center_y INTEGER NOT NULL,
  control_threshold BIGINT NOT NULL DEFAULT 1000 CHECK (control_threshold BETWEEN 100 AND 1000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (min_x <= max_x AND min_y <= max_y)
);

INSERT INTO sector_definitions(sector_key,display_name,min_x,max_x,min_y,max_y,center_x,center_y) VALUES
 ('haven-nw','Haven Reach · North-West',9987,9995,10005,10013,9991,10009),
 ('haven-n','Haven Reach · North',9996,10004,10005,10013,10000,10009),
 ('haven-ne','Haven Reach · North-East',10005,10013,10005,10013,10009,10009),
 ('haven-w','Haven Reach · West',9987,9995,9996,10004,9991,10000),
 ('haven-core','Haven Reach · Core',9996,10004,9996,10004,10000,10000),
 ('haven-e','Haven Reach · East',10005,10013,9996,10004,10009,10000),
 ('haven-sw','Haven Reach · South-West',9987,9995,9987,9995,9991,9991),
 ('haven-s','Haven Reach · South',9996,10004,9987,9995,10000,9991),
 ('haven-se','Haven Reach · South-East',10005,10013,9987,9995,10009,9991)
ON CONFLICT(sector_key) DO UPDATE SET
 display_name=EXCLUDED.display_name,min_x=EXCLUDED.min_x,max_x=EXCLUDED.max_x,
 min_y=EXCLUDED.min_y,max_y=EXCLUDED.max_y,center_x=EXCLUDED.center_x,center_y=EXCLUDED.center_y;

CREATE TABLE IF NOT EXISTS sector_influence (
  sector_key TEXT NOT NULL REFERENCES sector_definitions(sector_key) ON DELETE CASCADE,
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  influence_points BIGINT NOT NULL DEFAULT 0 CHECK (influence_points >= 0),
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(sector_key,alliance_id)
);
CREATE INDEX IF NOT EXISTS sector_influence_rank_idx ON sector_influence(sector_key,influence_points DESC,updated_at DESC);

CREATE TABLE IF NOT EXISTS sector_control (
  sector_key TEXT PRIMARY KEY REFERENCES sector_definitions(sector_key) ON DELETE CASCADE,
  controller_alliance_id UUID REFERENCES alliances(id) ON DELETE SET NULL,
  controlled_at TIMESTAMPTZ,
  control_lock_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO sector_control(sector_key) SELECT sector_key FROM sector_definitions ON CONFLICT(sector_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS sector_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  alliance_id UUID REFERENCES alliances(id) ON DELETE SET NULL,
  origin_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  sector_key TEXT NOT NULL REFERENCES sector_definitions(sector_key) ON DELETE RESTRICT,
  operation_type TEXT NOT NULL CHECK (operation_type IN ('patrol','survey')),
  ship_manifest JSONB NOT NULL CHECK (jsonb_typeof(ship_manifest)='object'),
  fuel_cost BIGINT NOT NULL CHECK (fuel_cost >= 0),
  distance SMALLINT NOT NULL CHECK (distance BETWEEN 1 AND 40),
  flight_seconds INTEGER NOT NULL CHECK (flight_seconds >= 60),
  influence_awarded INTEGER NOT NULL DEFAULT 0 CHECK (influence_awarded >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','failed')),
  outcome JSONB,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(owner_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS sector_operations_due_idx ON sector_operations(status,completes_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS sector_operations_owner_idx ON sector_operations(owner_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS sector_operations_alliance_idx ON sector_operations(alliance_id,sector_key,created_at DESC);

CREATE TABLE IF NOT EXISTS sector_operation_events (
  id BIGSERIAL PRIMARY KEY,
  operation_id UUID NOT NULL UNIQUE REFERENCES sector_operations(id) ON DELETE CASCADE,
  sector_key TEXT NOT NULL REFERENCES sector_definitions(sector_key) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alliance_id UUID REFERENCES alliances(id) ON DELETE SET NULL,
  influence_awarded INTEGER NOT NULL CHECK (influence_awarded >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mega_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sector_key TEXT NOT NULL REFERENCES sector_definitions(sector_key) ON DELETE RESTRICT,
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  project_type TEXT NOT NULL CHECK (project_type IN ('galactic_gate','orbital_shipyard','research_array')),
  status TEXT NOT NULL DEFAULT 'funding' CHECK (status IN ('funding','building','operational','cancelled')),
  requirements JSONB NOT NULL CHECK (jsonb_typeof(requirements)='object'),
  funded JSONB NOT NULL DEFAULT '{"metal":0,"crystal":0,"isotope":0,"data":0}'::jsonb CHECK (jsonb_typeof(funded)='object'),
  build_seconds INTEGER NOT NULL CHECK (build_seconds BETWEEN 3600 AND 1209600),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  started_at TIMESTAMPTZ,
  completes_at TIMESTAMPTZ,
  operational_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(sector_key,project_type)
);
CREATE INDEX IF NOT EXISTS mega_projects_alliance_idx ON mega_projects(alliance_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS mega_projects_due_idx ON mega_projects(completes_at) WHERE status='building';

CREATE TABLE IF NOT EXISTS mega_project_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES mega_projects(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE RESTRICT,
  resources JSONB NOT NULL CHECK (jsonb_typeof(resources)='object'),
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS mega_contributions_project_idx ON mega_project_contributions(project_id,created_at DESC);

CREATE TABLE IF NOT EXISTS game_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_number INTEGER NOT NULL UNIQUE CHECK (season_number > 0),
  name VARCHAR(80) NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('scheduled','active','completed')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_game_season ON game_seasons(status) WHERE status='active';
INSERT INTO game_seasons(season_number,name,status,starts_at,ends_at)
VALUES(1,'Genesis · First Sectors','active',now(),now()+interval '90 days')
ON CONFLICT(season_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS season_player_scores (
  season_id UUID NOT NULL REFERENCES game_seasons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score BIGINT NOT NULL DEFAULT 0 CHECK (score >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(season_id,user_id)
);
CREATE INDEX IF NOT EXISTS season_player_rank_idx ON season_player_scores(season_id,score DESC,updated_at ASC);

CREATE TABLE IF NOT EXISTS season_alliance_scores (
  season_id UUID NOT NULL REFERENCES game_seasons(id) ON DELETE CASCADE,
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  score BIGINT NOT NULL DEFAULT 0 CHECK (score >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(season_id,alliance_id)
);
CREATE INDEX IF NOT EXISTS season_alliance_rank_idx ON season_alliance_scores(season_id,score DESC,updated_at ASC);

CREATE TABLE IF NOT EXISTS galactic_chronicle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (event_type IN ('sector_captured','mega_project_started','mega_project_completed','season_completed','season_started')),
  sector_key TEXT REFERENCES sector_definitions(sector_key) ON DELETE SET NULL,
  alliance_id UUID REFERENCES alliances(id) ON DELETE SET NULL,
  project_id UUID REFERENCES mega_projects(id) ON DELETE SET NULL,
  title VARCHAR(140) NOT NULL,
  narrative VARCHAR(1000) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chronicle_events_recent_idx ON galactic_chronicle_events(created_at DESC);

COMMIT;
