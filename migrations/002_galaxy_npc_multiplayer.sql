BEGIN;

-- Empires can now be player-owned or first-class, server-operated NPC civilizations.
ALTER TABLE empires ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE empires ADD COLUMN IF NOT EXISTS owner_type TEXT NOT NULL DEFAULT 'player';
ALTER TABLE empires ADD COLUMN IF NOT EXISTS public_visibility BOOLEAN NOT NULL DEFAULT TRUE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empires_owner_type_check') THEN
    ALTER TABLE empires ADD CONSTRAINT empires_owner_type_check CHECK (owner_type IN ('player','npc'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'empires_owner_consistency_check') THEN
    ALTER TABLE empires ADD CONSTRAINT empires_owner_consistency_check
      CHECK ((owner_type = 'player' AND user_id IS NOT NULL) OR (owner_type = 'npc' AND user_id IS NULL));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS empires_owner_type_idx ON empires(owner_type, public_visibility);
-- Repair duplicate NPC shells from an interrupted older seed before adding the unique index.
WITH ranked_npcs AS (
  SELECT id, row_number() OVER (PARTITION BY name ORDER BY created_at,id) AS row_rank
    FROM empires WHERE owner_type='npc'
)
DELETE FROM empires e USING ranked_npcs r WHERE e.id=r.id AND r.row_rank>1;
CREATE UNIQUE INDEX IF NOT EXISTS empires_npc_name_unique ON empires(name) WHERE owner_type='npc';

CREATE TABLE IF NOT EXISTS galaxy_systems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  system_x INTEGER NOT NULL,
  system_y INTEGER NOT NULL,
  name TEXT NOT NULL,
  sector_name TEXT NOT NULL DEFAULT 'Haven Reach',
  star_class TEXT NOT NULL DEFAULT 'G',
  region TEXT NOT NULL DEFAULT 'frontier',
  danger_level SMALLINT NOT NULL DEFAULT 1 CHECK (danger_level BETWEEN 0 AND 10),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(system_x, system_y)
);
CREATE INDEX IF NOT EXISTS galaxy_systems_region_idx ON galaxy_systems(region, system_x, system_y);

-- Preserve coordinates of any empires created by an earlier v0.3 database.
INSERT INTO galaxy_systems(system_x,system_y,name,sector_name,star_class,region)
SELECT DISTINCT p.system_x,p.system_y,'LEGACY-'||p.system_x||'-'||p.system_y,'Outer Reach','G','frontier'
FROM planets p
ON CONFLICT(system_x,system_y) DO NOTHING;

CREATE TABLE IF NOT EXISTS npc_profiles (
  empire_id UUID PRIMARY KEY REFERENCES empires(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE,
  archetype TEXT NOT NULL CHECK (archetype IN ('industrialist','explorer','trader','militarist','diplomat','archivist','frontier')),
  tagline TEXT NOT NULL,
  bio TEXT NOT NULL,
  behavior_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  decision_interval_seconds INTEGER NOT NULL DEFAULT 120 CHECK (decision_interval_seconds BETWEEN 30 AND 3600),
  next_action_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_action_at TIMESTAMPTZ,
  action_count BIGINT NOT NULL DEFAULT 0 CHECK (action_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS npc_profiles_due_idx ON npc_profiles(next_action_at) WHERE enabled = TRUE;

CREATE TABLE IF NOT EXISTS npc_activity_events (
  id BIGSERIAL PRIMARY KEY,
  empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  headline TEXT NOT NULL,
  narrative TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS npc_activity_feed_idx ON npc_activity_events(created_at DESC);
CREATE INDEX IF NOT EXISTS npc_activity_empire_idx ON npc_activity_events(empire_id, created_at DESC);

CREATE TABLE IF NOT EXISTS empire_relations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  target_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  relation_score SMALLINT NOT NULL DEFAULT 0 CHECK (relation_score BETWEEN -100 AND 100),
  relation_status TEXT NOT NULL DEFAULT 'unknown' CHECK (relation_status IN ('hostile','wary','unknown','contacted','friendly','trusted','allied')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(source_empire_id, target_empire_id),
  CHECK(source_empire_id <> target_empire_id)
);
CREATE INDEX IF NOT EXISTS empire_relations_source_idx ON empire_relations(source_empire_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS npc_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  npc_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('greeting','trade_inquiry','research_inquiry','non_aggression')),
  response_text TEXT NOT NULL,
  disposition_delta SMALLINT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(player_empire_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS npc_interactions_pair_idx ON npc_interactions(player_empire_id, npc_empire_id, created_at DESC);

CREATE TABLE IF NOT EXISTS npc_market_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  npc_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  planet_id UUID NOT NULL REFERENCES planets(id) ON DELETE CASCADE,
  give_resource TEXT NOT NULL CHECK (give_resource IN ('metal','crystal','isotope','data')),
  want_resource TEXT NOT NULL CHECK (want_resource IN ('metal','crystal','isotope','data')),
  give_amount BIGINT NOT NULL CHECK (give_amount > 0),
  want_amount BIGINT NOT NULL CHECK (want_amount > 0),
  stock_initial INTEGER NOT NULL CHECK (stock_initial > 0),
  stock_remaining INTEGER NOT NULL CHECK (stock_remaining >= 0),
  escrow_remaining BIGINT NOT NULL DEFAULT 0 CHECK (escrow_remaining >= 0),
  restock_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '6 hours',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '90 days',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(give_resource <> want_resource)
);
CREATE INDEX IF NOT EXISTS npc_market_offers_active_idx ON npc_market_offers(active, restock_at);

CREATE TABLE IF NOT EXISTS npc_trade_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_empire_id UUID NOT NULL REFERENCES empires(id) ON DELETE CASCADE,
  npc_offer_id UUID NOT NULL REFERENCES npc_market_offers(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  gave_resource TEXT NOT NULL,
  gave_amount BIGINT NOT NULL,
  received_resource TEXT NOT NULL,
  received_amount BIGINT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(player_empire_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS npc_trade_receipts_empire_idx ON npc_trade_receipts(player_empire_id, created_at DESC);

-- Starter sector: a dense but finite neighborhood so new players always meet other civilizations.
INSERT INTO galaxy_systems(system_x, system_y, name, sector_name, star_class, region, danger_level)
SELECT 10000 + gx, 10000 + gy,
       'HR-' || lpad((gx + 13)::text, 2, '0') || '-' || lpad((gy + 13)::text, 2, '0'),
       'Haven Reach',
       CASE WHEN (gx + gy) % 7 = 0 THEN 'A' WHEN (gx * gy) % 5 = 0 THEN 'K' ELSE 'G' END,
       'starter',
       CASE WHEN abs(gx) + abs(gy) > 18 THEN 2 ELSE 1 END
FROM generate_series(-13,13) AS x_grid(gx)
CROSS JOIN generate_series(-13,13) AS y_grid(gy)
ON CONFLICT(system_x, system_y) DO NOTHING;

-- Seeded empires are NPC civilizations, never disguised as human players.
INSERT INTO empires(user_id, name, owner_type, public_visibility)
VALUES
  (NULL, 'Asterion Compact', 'npc', TRUE),
  (NULL, 'Helion Exchange', 'npc', TRUE),
  (NULL, 'Veyra Survey Union', 'npc', TRUE),
  (NULL, 'Iron Meridian', 'npc', TRUE),
  (NULL, 'Nacre Archivists', 'npc', TRUE),
  (NULL, 'Frontier Syndicate', 'npc', TRUE),
  (NULL, 'Solace Assembly', 'npc', TRUE),
  (NULL, 'Kestrel Combine', 'npc', TRUE),
  (NULL, 'Pelagic Concord', 'npc', TRUE),
  (NULL, 'Obsidian Watch', 'npc', TRUE),
  (NULL, 'Eon Cartographers', 'npc', TRUE),
  (NULL, 'Quiet Remnant', 'npc', TRUE)
ON CONFLICT DO NOTHING;

INSERT INTO npc_profiles(empire_id, handle, archetype, tagline, bio, behavior_config, decision_interval_seconds)
SELECT e.id, seed.handle, seed.archetype, seed.tagline, seed.bio, seed.behavior_config::jsonb, seed.interval_seconds
FROM (VALUES
  ('Asterion Compact','asterion_compact','industrialist','Industrial systems first.','An openly identified NPC civilization focused on efficient production, infrastructure and stable expansion.','{"build_priority":["metal_extractor","crystal_synthesizer","solar_array","shipyard","isotope_extractor"],"research_priority":["advanced_metallurgy","fusion_technology"]}',95),
  ('Helion Exchange','helion_exchange','trader','Trade routes connect the frontier.','An NPC commercial network known for publishing visible resource exchange offers.','{"build_priority":["crystal_synthesizer","metal_extractor","solar_array","trade_exchange"],"market_refresh":true}',115),
  ('Veyra Survey Union','veyra_survey_union','explorer','Every signal has a story.','An NPC exploration collective that regularly dispatches survey and deep-space missions.','{"mission_priority":["deep_space_exploration","resource_survey","anomaly_research"],"ship_key":"explorer"}',80),
  ('Iron Meridian','iron_meridian','militarist','Order through preparedness.','An openly identified NPC military power that builds ships and maintains a defensive posture.','{"ship_priority":["fighter","frigate","interceptor"],"build_priority":["shipyard","solar_array","metal_extractor"]}',105),
  ('Nacre Archivists','nacre_archivists','archivist','Knowledge outlives empires.','An NPC research civilization devoted to data archives, ancient records and scientific exchange.','{"research_priority":["stellar_cartography","deep_space_scanning","quantum_computing"],"build_priority":["research_lab","data_archive","solar_array"]}',125),
  ('Frontier Syndicate','frontier_syndicate','frontier','The map ends where we begin.','An NPC frontier network that surveys border systems and maintains a small mixed fleet.','{"mission_priority":["resource_survey","deep_space_exploration"],"build_priority":["metal_extractor","shipyard","solar_array"]}',100),
  ('Solace Assembly','solace_assembly','diplomat','Stability is a strategic resource.','An NPC diplomatic assembly that responds positively to greetings and non-aggression proposals.','{"diplomacy_bias":20,"build_priority":["solar_array","research_lab","crystal_synthesizer"]}',150),
  ('Kestrel Combine','kestrel_combine','industrialist','Specialists in difficult worlds.','An NPC industrial combine specializing in mineral extraction and manufacturing.','{"build_priority":["metal_extractor","crystal_synthesizer","isotope_extractor","shipyard"]}',110),
  ('Pelagic Concord','pelagic_concord','diplomat','Cooperation across distant systems.','An NPC oceanic civilization interested in data, research exchange and stable relations.','{"diplomacy_bias":15,"build_priority":["data_archive","research_lab","solar_array"]}',145),
  ('Obsidian Watch','obsidian_watch','militarist','The frontier must be watched.','An NPC defensive coalition that prioritizes ship production and secure infrastructure.','{"ship_priority":["fighter","interceptor","frigate"],"build_priority":["shipyard","solar_array","metal_extractor"]}',100),
  ('Eon Cartographers','eon_cartographers','explorer','We chart what others overlook.','An NPC cartography guild that surveys neighboring systems and maps anomalies.','{"mission_priority":["resource_survey","anomaly_research","deep_space_exploration"],"ship_key":"explorer"}',90),
  ('Quiet Remnant','quiet_remnant','archivist','Fragments remain.','An NPC remnant civilization preserving old records and studying unknown signals.','{"research_priority":["stellar_cartography","deep_space_scanning"],"build_priority":["research_lab","data_archive","solar_array"]}',165)
) AS seed(name,handle,archetype,tagline,bio,behavior_config,interval_seconds)
JOIN empires e ON e.name = seed.name AND e.owner_type = 'npc'
ON CONFLICT(empire_id) DO NOTHING;

WITH seed(name, planet_name, planet_type, x, y, metal, crystal, isotope, data, ship_key, ship_count, specialty_building, specialty_level) AS (VALUES
  ('Asterion Compact','Asterion Prime','terran',9995,9996,4200,2400,1300,300,'fighter',2,'metal_extractor',2),
  ('Helion Exchange','Helion Tradeworld','oceanic',9999,9997,5000,3600,1800,450,'scout',3,'crystal_synthesizer',2),
  ('Veyra Survey Union','Veyra-01','exotic',10000,10002,3000,2600,2100,900,'explorer',2,'research_lab',2),
  ('Iron Meridian','Meridian Bastion','volcanic',10004,10003,5200,2200,1600,250,'fighter',6,'shipyard',2),
  ('Nacre Archivists','Nacre Archive','glacial',10005,9997,2800,3200,2500,1600,'explorer',1,'data_archive',2),
  ('Frontier Syndicate','Frontier Anchorage','arid',9994,10007,3600,2800,3000,400,'scout',4,'shipyard',1),
  ('Solace Assembly','Solace Haven','terran',10009,10004,3500,2800,1800,700,'scout',2,'research_lab',1),
  ('Kestrel Combine','Kestrel Foundry','arid',9990,10000,6500,2400,1400,250,'fighter',2,'metal_extractor',2),
  ('Pelagic Concord','Pelagia','oceanic',10010,9992,3200,3300,1600,850,'explorer',1,'data_archive',1),
  ('Obsidian Watch','Obsidian Gate','volcanic',9989,10010,5100,2300,1500,300,'frigate',2,'shipyard',2),
  ('Eon Cartographers','Eon Meridian','glacial',10002,9988,3300,2800,2300,900,'explorer',3,'research_lab',2),
  ('Quiet Remnant','Remnant-7','exotic',10012,10011,2600,3100,2200,1400,'scout',2,'data_archive',2)
)
INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot,metal,crystal,isotope,data,population)
SELECT e.id,s.planet_name,s.planet_type,s.x,s.y,1,s.metal,s.crystal,s.isotope,s.data,1500
FROM seed s JOIN empires e ON e.name=s.name AND e.owner_type='npc'
ON CONFLICT(system_x,system_y,planet_slot) DO NOTHING;

UPDATE empires e SET home_planet_id = p.id
FROM planets p
WHERE p.empire_id=e.id AND e.owner_type='npc' AND e.home_planet_id IS NULL;

WITH seed(name, ship_key, ship_count, specialty_building, specialty_level) AS (VALUES
  ('Asterion Compact','fighter',2,'metal_extractor',2),('Helion Exchange','scout',3,'crystal_synthesizer',2),
  ('Veyra Survey Union','explorer',2,'research_lab',2),('Iron Meridian','fighter',6,'shipyard',2),
  ('Nacre Archivists','explorer',1,'data_archive',2),('Frontier Syndicate','scout',4,'shipyard',1),
  ('Solace Assembly','scout',2,'research_lab',1),('Kestrel Combine','fighter',2,'metal_extractor',2),
  ('Pelagic Concord','explorer',1,'data_archive',1),('Obsidian Watch','frigate',2,'shipyard',2),
  ('Eon Cartographers','explorer',3,'research_lab',2),('Quiet Remnant','scout',2,'data_archive',2)
)
INSERT INTO buildings(planet_id,building_key,level)
SELECT p.id,b.building_key,MAX(b.level) AS level
FROM seed s JOIN empires e ON e.name=s.name AND e.owner_type='npc'
JOIN planets p ON p.empire_id=e.id
CROSS JOIN LATERAL (VALUES
  ('metal_extractor',1),('crystal_synthesizer',1),('solar_array',2),('research_lab',1),('shipyard',1),(s.specialty_building,s.specialty_level)
) AS b(building_key,level)
GROUP BY p.id,b.building_key
ON CONFLICT(planet_id,building_key) DO UPDATE SET level=GREATEST(buildings.level,EXCLUDED.level);

WITH seed(name,ship_key,ship_count) AS (VALUES
 ('Asterion Compact','scout',2),('Asterion Compact','fighter',2),('Helion Exchange','scout',3),
 ('Veyra Survey Union','explorer',2),('Iron Meridian','fighter',6),('Nacre Archivists','explorer',1),
 ('Frontier Syndicate','scout',4),('Solace Assembly','scout',2),('Kestrel Combine','fighter',2),
 ('Pelagic Concord','explorer',1),('Obsidian Watch','frigate',2),('Eon Cartographers','explorer',3),('Quiet Remnant','scout',2)
)
INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity)
SELECT e.id,p.id,s.ship_key,s.ship_count FROM seed s
JOIN empires e ON e.name=s.name AND e.owner_type='npc'
JOIN planets p ON p.empire_id=e.id
ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=GREATEST(ship_inventory.quantity,EXCLUDED.quantity);

INSERT INTO npc_activity_events(empire_id,event_type,headline,narrative,metadata)
SELECT e.id,'welcome_signal',
       e.name || ' entered the Haven Reach network',
       np.tagline || ' This is an ORVANTA-operated NPC civilization.',
       jsonb_build_object('archetype',np.archetype,'isNpc',true)
FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
WHERE e.owner_type='npc'
  AND NOT EXISTS (SELECT 1 FROM npc_activity_events ev WHERE ev.empire_id=e.id);

-- Transparent NPC trade board. One lot is exchanged atomically by the API.
INSERT INTO npc_market_offers(npc_empire_id,planet_id,give_resource,want_resource,give_amount,want_amount,stock_initial,stock_remaining)
SELECT e.id,p.id,o.give_resource,o.want_resource,o.give_amount,o.want_amount,o.stock,o.stock
FROM (VALUES
 ('Helion Exchange','crystal','metal',250,360,12),
 ('Helion Exchange','isotope','crystal',180,220,5),
 ('Asterion Compact','metal','crystal',500,260,8),
 ('Nacre Archivists','data','crystal',120,300,8),
 ('Kestrel Combine','metal','isotope',420,180,12),
 ('Pelagic Concord','data','isotope',100,160,8),
 ('Frontier Syndicate','isotope','metal',220,300,10),
 ('Veyra Survey Union','crystal','data',180,110,8)
) AS o(empire_name,give_resource,want_resource,give_amount,want_amount,stock)
JOIN empires e ON e.name=o.empire_name AND e.owner_type='npc'
JOIN planets p ON p.empire_id=e.id
WHERE NOT EXISTS (
  SELECT 1 FROM npc_market_offers old
  WHERE old.npc_empire_id=e.id AND old.give_resource=o.give_resource AND old.want_resource=o.want_resource
);

-- Reserve each newly published lot exactly once. RETURNING keeps a retry after a
-- process crash from subtracting already escrowed stock from the NPC planet twice.
WITH escrowed AS (
  UPDATE npc_market_offers
     SET escrow_remaining = give_amount * stock_remaining
   WHERE escrow_remaining = 0 AND stock_remaining > 0
   RETURNING planet_id, give_resource, escrow_remaining
), reserved AS (
  SELECT planet_id,
         SUM(CASE WHEN give_resource='metal' THEN escrow_remaining ELSE 0 END) AS metal,
         SUM(CASE WHEN give_resource='crystal' THEN escrow_remaining ELSE 0 END) AS crystal,
         SUM(CASE WHEN give_resource='isotope' THEN escrow_remaining ELSE 0 END) AS isotope,
         SUM(CASE WHEN give_resource='data' THEN escrow_remaining ELSE 0 END) AS data
    FROM escrowed GROUP BY planet_id
)
UPDATE planets p SET metal=p.metal-r.metal,crystal=p.crystal-r.crystal,isotope=p.isotope-r.isotope,data=p.data-r.data
  FROM reserved r WHERE p.id=r.planet_id;

COMMIT;
