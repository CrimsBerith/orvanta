BEGIN;

-- Lightweight service heartbeat for operational readiness. No player data is stored here.
CREATE TABLE IF NOT EXISTS service_heartbeats (
  service_name TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  last_started_at TIMESTAMPTZ NOT NULL,
  last_completed_at TIMESTAMPTZ,
  successful_cycles BIGINT NOT NULL DEFAULT 0 CHECK (successful_cycles >= 0),
  last_error TEXT,
  last_error_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(service_name, instance_id)
);
CREATE INDEX IF NOT EXISTS service_heartbeats_freshness_idx
  ON service_heartbeats(service_name, last_completed_at DESC);

-- Common moderation/support and economy audit queries should remain bounded.
CREATE INDEX IF NOT EXISTS audit_events_user_created_idx
  ON audit_events(user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_ledger_type_created_idx
  ON wallet_ledger(entry_type, created_at DESC);

COMMIT;
