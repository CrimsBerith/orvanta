BEGIN;

-- Findings Y1 and Y2: alliance management. A player who leaves an alliance, or is removed from one, waits 24 hours
-- before joining any alliance again. The departure row is replaced each time; only the latest one counts.
CREATE TABLE IF NOT EXISTS alliance_departures (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  alliance_id UUID,
  reason TEXT NOT NULL CHECK (reason IN ('left','kicked')),
  left_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- An open alliance takes anyone who joins; an invite-only one takes members by invitation or by an approved
-- application. Existing alliances stay open, as they were.
ALTER TABLE alliances ADD COLUMN IF NOT EXISTS join_policy TEXT NOT NULL DEFAULT 'open'
  CHECK (join_policy IN ('open','invite_only'));

-- Applications to an invite-only alliance; a founder or officer accepts or declines them.
CREATE TABLE IF NOT EXISTS alliance_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alliance_id UUID NOT NULL REFERENCES alliances(id) ON DELETE CASCADE,
  applicant_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message VARCHAR(280) NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','withdrawn','expired')),
  decided_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
  responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS alliance_applications_pending_idx
  ON alliance_applications(alliance_id,applicant_user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS alliance_applications_alliance_idx ON alliance_applications(alliance_id,status,created_at);
CREATE INDEX IF NOT EXISTS alliance_applications_applicant_idx ON alliance_applications(applicant_user_id,status,created_at DESC);

-- Finding O6: a megastructure project is unique per sector, type and alliance. An alliance that takes a sector over
-- can start its own project there; the old owner's project gives no bonus while it does not control the sector.
ALTER TABLE mega_projects DROP CONSTRAINT IF EXISTS mega_projects_sector_key_project_type_key;
CREATE UNIQUE INDEX IF NOT EXISTS mega_projects_sector_alliance_type_idx ON mega_projects(sector_key,alliance_id,project_type);

COMMIT;
