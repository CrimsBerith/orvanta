BEGIN;

-- Safe even on installations that already applied the original v0.4 NPC seed.
-- If an interrupted older seed left duplicate NPC shells, retain the earliest named empire;
-- dependent NPC-only records cascade with the duplicate shell.
WITH ranked_npcs AS (
  SELECT id, row_number() OVER (PARTITION BY name ORDER BY created_at,id) AS row_rank
    FROM empires WHERE owner_type='npc'
)
DELETE FROM empires e USING ranked_npcs r WHERE e.id=r.id AND r.row_rank>1;

CREATE UNIQUE INDEX IF NOT EXISTS empires_npc_name_unique
  ON empires(name) WHERE owner_type='npc';
CREATE INDEX IF NOT EXISTS npc_market_offers_expiry_idx
  ON npc_market_offers(active, expires_at);

CREATE TABLE IF NOT EXISTS npc_inbox_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  npc_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL CHECK (message_type IN ('welcome','trade_opportunity','research_signal','diplomacy_alert','discovery_clue')),
  dedupe_key TEXT NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 160),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1200),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  UNIQUE(player_empire_id,dedupe_key),
  CHECK(player_empire_id <> npc_empire_id)
);
CREATE INDEX IF NOT EXISTS npc_inbox_player_idx
  ON npc_inbox_messages(player_empire_id, delivered_at DESC);
CREATE INDEX IF NOT EXISTS npc_inbox_unread_idx
  ON npc_inbox_messages(player_empire_id, delivered_at DESC)
  WHERE read_at IS NULL;

COMMIT;
