BEGIN;

-- A transport involving a moon may become a same-planet terminal record when that moon is destroyed.
-- Active missions must still have distinct endpoints; completed/failed history rows may retain the
-- parent planet at both ends so their audit trail and any overflow claim survive the moon deletion.
DO $$
DECLARE
  existing_constraint RECORD;
BEGIN
  FOR existing_constraint IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid='moon_transport_missions'::regclass
       AND contype='c'
       AND pg_get_constraintdef(oid) ILIKE '%origin_planet_id IS DISTINCT FROM target_planet_id%'
  LOOP
    EXECUTE format('ALTER TABLE moon_transport_missions DROP CONSTRAINT %I', existing_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE moon_transport_missions
  ADD CONSTRAINT moon_transport_missions_distinct_active_endpoints
  CHECK (
    status NOT IN ('outbound','returning')
    OR origin_planet_id IS DISTINCT FROM target_planet_id
    OR origin_moon_id IS DISTINCT FROM target_moon_id
  );

-- Sensor Phalanx filters active planet-linked transports and Moon Destruction missions
-- by either endpoint. Partial endpoint indexes avoid scanning the full mission history.
CREATE INDEX IF NOT EXISTS moon_transport_phalanx_origin_idx
  ON moon_transport_missions(origin_planet_id,arrives_at)
  WHERE status IN ('outbound','returning') AND origin_planet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS moon_transport_phalanx_target_idx
  ON moon_transport_missions(target_planet_id,arrives_at)
  WHERE status IN ('outbound','returning') AND target_planet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS moon_destruction_phalanx_origin_idx
  ON moon_destruction_missions(origin_planet_id,status,arrives_at)
  WHERE status IN ('outbound','returning');
CREATE INDEX IF NOT EXISTS moon_destruction_phalanx_target_idx
  ON moon_destruction_missions(target_planet_id,status,arrives_at)
  WHERE status IN ('outbound','returning');

COMMIT;
