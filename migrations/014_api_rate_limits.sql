BEGIN;

-- Fixed-window request counters shared by every API instance. The bucket is a SHA-256 of the
-- subject (user, client address or account email) and the route key, so no address or email is stored.
CREATE TABLE IF NOT EXISTS api_rate_limits (
  bucket TEXT PRIMARY KEY CHECK (length(bucket) = 64),
  hits INTEGER NOT NULL CHECK (hits >= 1),
  window_ends_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS api_rate_limits_expiry_idx ON api_rate_limits(window_ends_at);

COMMIT;
