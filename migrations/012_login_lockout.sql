BEGIN;

-- Per-account protection against password guessing. The in-memory HTTP rate limiter is per process and
-- per client address; these columns lock an account after repeated failures no matter where they come from.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  ADD COLUMN IF NOT EXISTS last_failed_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS login_locked_until TIMESTAMPTZ;

COMMIT;
