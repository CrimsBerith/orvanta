BEGIN;

-- Plan item O8: indexes for the empire snapshot, the task board and the return report, which read an empire's
-- finished work by owner and time, and for the per-planet reads that load all of an empire's planets at once.
CREATE INDEX IF NOT EXISTS ship_inventory_planet_idx ON ship_inventory(planet_id);
CREATE INDEX IF NOT EXISTS building_jobs_planet_status_idx ON building_jobs(planet_id, status, completes_at);
CREATE INDEX IF NOT EXISTS research_jobs_empire_status_idx ON research_jobs(empire_id, status, completes_at);
CREATE INDEX IF NOT EXISTS ship_jobs_empire_status_idx ON ship_jobs(empire_id, status, completes_at);
CREATE INDEX IF NOT EXISTS npc_pve_missions_owner_resolved_idx ON npc_pve_missions(owner_empire_id, status, resolved_at);
CREATE INDEX IF NOT EXISTS pirate_raids_owner_resolved_idx ON pirate_raids(owner_empire_id, resolved_at);
CREATE INDEX IF NOT EXISTS trade_convoys_owner_resolved_idx ON trade_convoys(owner_empire_id, status, resolved_at);
-- The task board counts envoys home by when they arrived (completes_at), not by when the worker resolved them.
CREATE INDEX IF NOT EXISTS diplomacy_envoys_owner_completes_idx ON diplomacy_envoys(owner_empire_id, completes_at);

-- Plan item Y9: the worker's economy pass picks the planets settled longest ago.
CREATE INDEX IF NOT EXISTS planets_last_economy_idx ON planets(last_economy_at);

-- Plan item D16: the retention pass deletes old rows by age in small batches.
CREATE INDEX IF NOT EXISTS game_events_created_idx ON game_events(created_at);
CREATE INDEX IF NOT EXISTS player_notifications_created_idx ON player_notifications(created_at);
CREATE INDEX IF NOT EXISTS service_heartbeats_updated_idx ON service_heartbeats(updated_at);

-- Plan item O9: Empire points per path, kept up to date by a trigger, so the snapshot reads a few rows instead
-- of summing every award an empire ever had. Every writer of empire_xp_events is covered, tests included.
CREATE TABLE IF NOT EXISTS empire_xp_path_totals (
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  points BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (empire_id, path)
);

-- Awards are only ever inserted (once per source) or removed with their empire, so inserts and deletes are tracked.
CREATE OR REPLACE FUNCTION empire_xp_path_totals_track() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO empire_xp_path_totals(empire_id, path, points) VALUES (NEW.empire_id, NEW.path, NEW.points)
      ON CONFLICT (empire_id, path) DO UPDATE SET points = empire_xp_path_totals.points + EXCLUDED.points;
    RETURN NEW;
  END IF;
  UPDATE empire_xp_path_totals SET points = points - OLD.points WHERE empire_id = OLD.empire_id AND path = OLD.path;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS empire_xp_path_totals_trigger ON empire_xp_events;
CREATE TRIGGER empire_xp_path_totals_trigger
  AFTER INSERT OR DELETE ON empire_xp_events
  FOR EACH ROW EXECUTE FUNCTION empire_xp_path_totals_track();

-- Rebuild the totals from the events, so running this file again leaves them exact.
DELETE FROM empire_xp_path_totals;
INSERT INTO empire_xp_path_totals(empire_id, path, points)
  SELECT empire_id, path, sum(points)::bigint FROM empire_xp_events GROUP BY empire_id, path;

COMMIT;
