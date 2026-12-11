BEGIN;

-- Public-facing profile metadata. Login credentials and email remain private.
CREATE TABLE IF NOT EXISTS player_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name VARCHAR(32) NOT NULL,
  bio VARCHAR(280) NOT NULL DEFAULT '',
  avatar_key TEXT NOT NULL DEFAULT 'wanderer'
    CHECK (avatar_key IN ('wanderer','pioneer','engineer','scientist','commander','merchant','explorer')),
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO player_profiles(user_id, display_name)
SELECT id, username FROM users
ON CONFLICT(user_id) DO NOTHING;

-- One row per unordered player pair. requested_by identifies the initiator.
CREATE TABLE IF NOT EXISTS player_relationships (
  user_low UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','blocked')),
  blocked_by UUID REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_low, user_high),
  CHECK (user_low < user_high),
  CHECK (requested_by IN (user_low,user_high)),
  CHECK (blocked_by IS NULL OR blocked_by IN (user_low,user_high)),
  CHECK ((status='blocked' AND blocked_by IS NOT NULL) OR (status<>'blocked' AND blocked_by IS NULL))
);
CREATE INDEX IF NOT EXISTS player_relationships_low_idx ON player_relationships(user_low,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS player_relationships_high_idx ON player_relationships(user_high,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS player_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body VARCHAR(2000) NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  idempotency_key VARCHAR(120) NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ,
  CHECK (sender_user_id <> recipient_user_id),
  UNIQUE(sender_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS player_messages_inbox_idx ON player_messages(recipient_user_id,sent_at DESC);
CREATE INDEX IF NOT EXISTS player_messages_conversation_idx ON player_messages(sender_user_id,recipient_user_id,sent_at DESC);

CREATE TABLE IF NOT EXISTS alliances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(32) NOT NULL,
  tag VARCHAR(5) NOT NULL,
  description VARCHAR(280) NOT NULL DEFAULT '',
  founder_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  member_limit SMALLINT NOT NULL DEFAULT 30 CHECK (member_limit BETWEEN 5 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS alliances_name_ci_idx ON alliances(lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS alliances_tag_ci_idx ON alliances(upper(tag));
CREATE INDEX IF NOT EXISTS alliances_directory_idx ON alliances(is_public,created_at DESC);

CREATE TABLE IF NOT EXISTS alliance_members (
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('founder','officer','member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  contribution_points BIGINT NOT NULL DEFAULT 0 CHECK (contribution_points >= 0),
  PRIMARY KEY(alliance_id,user_id)
);
CREATE INDEX IF NOT EXISTS alliance_members_alliance_idx ON alliance_members(alliance_id,role,joined_at);

CREATE TABLE IF NOT EXISTS alliance_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  inviter_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','revoked','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
  responded_at TIMESTAMPTZ,
  CHECK (inviter_user_id <> invitee_user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS alliance_invites_pending_idx
  ON alliance_invites(alliance_id,invitee_user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS alliance_invites_inbox_idx ON alliance_invites(invitee_user_id,status,created_at DESC);

-- Player-to-player barter. The seller's offered resources are removed from the planet
-- and held as escrow until acceptance or a refund claim is created.
CREATE TABLE IF NOT EXISTS player_trade_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  seller_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  give_resource TEXT NOT NULL CHECK (give_resource IN ('metal','crystal','isotope','data')),
  give_amount BIGINT NOT NULL CHECK (give_amount > 0),
  want_resource TEXT NOT NULL CHECK (want_resource IN ('metal','crystal','isotope','data')),
  want_amount BIGINT NOT NULL CHECK (want_amount > 0),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','cancelled','expired')),
  idempotency_key VARCHAR(120) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (give_resource <> want_resource),
  UNIQUE(seller_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS player_trade_open_idx ON player_trade_offers(status,expires_at,created_at DESC);
CREATE INDEX IF NOT EXISTS player_trade_seller_idx ON player_trade_offers(seller_user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS player_trade_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL UNIQUE REFERENCES player_trade_offers(id) ON DELETE RESTRICT,
  seller_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buyer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  buyer_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  give_resource TEXT NOT NULL,
  give_amount BIGINT NOT NULL CHECK (give_amount > 0),
  want_resource TEXT NOT NULL,
  want_amount BIGINT NOT NULL CHECK (want_amount > 0),
  idempotency_key VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (seller_user_id <> buyer_user_id),
  UNIQUE(buyer_user_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS player_trade_receipts_user_idx ON player_trade_receipts(buyer_user_id,created_at DESC);

-- Refunds are claimable into a planet when capacity is available; no escrowed resource
-- is silently lost if production fills the original storage before an offer expires.
CREATE TABLE IF NOT EXISTS player_trade_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL UNIQUE REFERENCES player_trade_offers(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preferred_planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  resource TEXT NOT NULL CHECK (resource IN ('metal','crystal','isotope','data')),
  original_amount BIGINT NOT NULL CHECK (original_amount > 0),
  remaining_amount BIGINT NOT NULL CHECK (remaining_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS player_trade_refunds_user_idx ON player_trade_refunds(user_id,created_at DESC) WHERE remaining_amount > 0;

COMMIT;
