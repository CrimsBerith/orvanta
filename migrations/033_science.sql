BEGIN;

-- Plan item Y3: the science path writes Empire points of its own.
ALTER TABLE empire_xp_events DROP CONSTRAINT IF EXISTS empire_xp_events_path_check;
ALTER TABLE empire_xp_events ADD CONSTRAINT empire_xp_events_path_check
  CHECK (path IN ('combat','build','quest','trade','diplomacy','science'));

-- One row per empire: the first signal it was given, charted nest weaknesses and whether the science chain is open.
CREATE TABLE IF NOT EXISTS empire_science (
  empire_id UUID PRIMARY KEY REFERENCES empires(id) ON DELETE CASCADE,
  home_signal_given BOOLEAN NOT NULL DEFAULT FALSE,
  weakness_charges SMALLINT NOT NULL DEFAULT 0 CHECK (weakness_charges BETWEEN 0 AND 3),
  science_chain_open BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- An anomaly waiting at the station, being studied, or already studied.
CREATE TABLE IF NOT EXISTS science_anomalies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  anomaly_class TEXT NOT NULL CHECK (anomaly_class IN ('faint','stable','volatile')),
  source TEXT NOT NULL CHECK (source IN ('home_signal','scan','expedition')),
  source_id TEXT,
  status TEXT NOT NULL DEFAULT 'stored' CHECK (status IN ('stored','studying','studied')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id,source,source_id)
);
CREATE INDEX IF NOT EXISTS science_anomalies_empire_idx ON science_anomalies(empire_id,status);

-- A station scan. Its seed decides the class of the anomaly it finds.
CREATE TABLE IF NOT EXISTS science_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  seed INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed')),
  data_cost INTEGER NOT NULL CHECK (data_cost >= 0),
  anomaly_id UUID REFERENCES science_anomalies(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completes_at TIMESTAMPTZ NOT NULL,
  resolved_at TIMESTAMPTZ,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS science_scans_due_idx ON science_scans(completes_at) WHERE status='active';

-- An experiment: calibrating, then waiting for the player's protocol, then resolving, then complete.
CREATE TABLE IF NOT EXISTS science_experiments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  anomaly_id UUID NOT NULL REFERENCES science_anomalies(id) ON DELETE CASCADE,
  anomaly_class TEXT NOT NULL CHECK (anomaly_class IN ('faint','stable','volatile')),
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  phase TEXT NOT NULL DEFAULT 'calibrating' CHECK (phase IN ('calibrating','deciding','resolving','complete')),
  protocol TEXT CHECK (protocol IN ('steady','push')),
  seed INTEGER NOT NULL,
  data_cost INTEGER NOT NULL CHECK (data_cost >= 0),
  stage_completes_at TIMESTAMPTZ,
  result JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  idempotency_key VARCHAR(120) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  UNIQUE(user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS science_experiments_due_idx ON science_experiments(stage_completes_at) WHERE phase IN ('calibrating','resolving');
CREATE INDEX IF NOT EXISTS science_experiments_empire_idx ON science_experiments(empire_id,started_at DESC);

-- The galaxy atlas: one entry per empire and phenomenon; first_finder marks the empire that charted it first.
CREATE TABLE IF NOT EXISTS science_atlas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  phenomenon_key TEXT NOT NULL,
  quality TEXT NOT NULL CHECK (quality IN ('minor','major','breakthrough')),
  first_finder BOOLEAN NOT NULL DEFAULT FALSE,
  experiment_id UUID REFERENCES science_experiments(id) ON DELETE SET NULL,
  found_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(empire_id,phenomenon_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS science_atlas_first_idx ON science_atlas(phenomenon_key) WHERE first_finder;

-- Side technologies an empire has the plan for, and whether each is switched on.
CREATE TABLE IF NOT EXISTS science_side_techs (
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  tech_key TEXT NOT NULL CHECK (tech_key IN ('ember_drive','patient_foundry','ballast_holds')),
  active BOOLEAN NOT NULL DEFAULT FALSE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(empire_id,tech_key)
);

-- A raid that used a charted weakness says so.
ALTER TABLE pirate_raids ADD COLUMN IF NOT EXISTS weakened BOOLEAN NOT NULL DEFAULT FALSE;

COMMIT;
