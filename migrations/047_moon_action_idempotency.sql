BEGIN;

-- One durable replay record for each user-submitted moon action.
-- The unique user/key pair serializes concurrent retries inside the same transaction.
CREATE TABLE IF NOT EXISTS moon_action_idempotency (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 120),
  action_type TEXT NOT NULL CHECK (length(action_type) BETWEEN 1 AND 64),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT moon_action_idempotency_user_key_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT moon_action_idempotency_response_object CHECK (response IS NULL OR jsonb_typeof(response) = 'object')
);

CREATE INDEX IF NOT EXISTS moon_action_idempotency_created_idx
  ON moon_action_idempotency(created_at);

COMMIT;
