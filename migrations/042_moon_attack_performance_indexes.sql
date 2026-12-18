BEGIN;

-- Support the unified 30-minute pair cooldown, 24-hour incoming-attack cap,
-- and shared active combat-fleet slots introduced with Moon Destruction.
CREATE INDEX IF NOT EXISTS moon_destruction_pair_recent_idx
  ON moon_destruction_missions(owner_empire_id,defender_empire_id,created_at DESC);

CREATE INDEX IF NOT EXISTS moon_destruction_defender_daily_idx
  ON moon_destruction_missions(defender_empire_id,created_at DESC);

CREATE INDEX IF NOT EXISTS moon_destruction_active_owner_idx
  ON moon_destruction_missions(owner_user_id)
  WHERE status IN ('outbound','returning');

CREATE INDEX IF NOT EXISTS fleet_missions_active_owner_idx
  ON fleet_missions(owner_user_id)
  WHERE status IN ('outbound','returning');

COMMIT;
