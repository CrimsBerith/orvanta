BEGIN;

-- Plan item F3 (O7): one definition of an empire's power score, used by the target list, protection checks,
-- battle resolution and metrics. Buildings 100 a level, research 150 a level, every ship 5 wherever it is.
CREATE OR REPLACE FUNCTION empire_power_score(target_empire UUID) RETURNS BIGINT
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT GREATEST(1,
    e.prestige_points
    + COALESCE((SELECT sum(b.level) * 100 FROM buildings b JOIN planets p ON p.id=b.planet_id WHERE p.empire_id=e.id),0)
    + COALESCE((SELECT sum(t.level) * 150 FROM technologies t WHERE t.empire_id=e.id),0)
    + COALESCE((SELECT sum(si.quantity) * 5 FROM ship_inventory si WHERE si.empire_id=e.id),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM fleet_missions fm
                  CROSS JOIN LATERAL jsonb_each_text(CASE WHEN fm.status='outbound' THEN fm.ship_manifest ELSE fm.survivor_manifest END) AS s(ship_key,quantity_text)
                 WHERE fm.owner_empire_id=e.id AND fm.status IN ('outbound','returning')),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM npc_pve_missions pm
                  CROSS JOIN LATERAL jsonb_each_text(pm.ship_manifest) AS s(ship_key,quantity_text)
                 WHERE pm.owner_empire_id=e.id AND pm.status='active'),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM pirate_raids pr
                  CROSS JOIN LATERAL jsonb_each_text(pr.ship_manifest) AS s(ship_key,quantity_text)
                 WHERE pr.owner_empire_id=e.id AND pr.status='active'),0)
    + COALESCE((SELECT sum(x.ship_count) * 5 FROM expeditions x WHERE x.empire_id=e.id AND x.status='active'),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM sector_operations so
                  CROSS JOIN LATERAL jsonb_each_text(so.ship_manifest) AS s(ship_key,quantity_text)
                 WHERE so.owner_empire_id=e.id AND so.status='active'),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM alliance_defense_deployments d
                  CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                 WHERE d.donor_empire_id=e.id AND d.status IN ('outbound','returning')),0)
    + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM alliance_defense_deployments d
                  CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                 WHERE d.host_empire_id=e.id AND d.status='active'
                   AND EXISTS (SELECT 1 FROM alliance_members hm WHERE hm.alliance_id=d.alliance_id AND hm.user_id=d.host_user_id)
                   AND EXISTS (SELECT 1 FROM alliance_members dm WHERE dm.alliance_id=d.alliance_id AND dm.user_id=d.donor_user_id)),0)
  )::bigint
  FROM empires e WHERE e.id=target_empire
$$;

-- The score reads ships in flight by empire; these lookups had no index on the owning empire.
CREATE INDEX IF NOT EXISTS fleet_missions_owner_empire_live_idx ON fleet_missions(owner_empire_id) WHERE status IN ('outbound','returning');
CREATE INDEX IF NOT EXISTS npc_pve_missions_owner_empire_live_idx ON npc_pve_missions(owner_empire_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS pirate_raids_owner_empire_live_idx ON pirate_raids(owner_empire_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS sector_operations_owner_empire_live_idx ON sector_operations(owner_empire_id) WHERE status='active';
CREATE INDEX IF NOT EXISTS alliance_defense_donor_live_idx ON alliance_defense_deployments(donor_empire_id) WHERE status IN ('outbound','returning');
CREATE INDEX IF NOT EXISTS alliance_defense_host_live_idx ON alliance_defense_deployments(host_empire_id) WHERE status='active';

COMMIT;
