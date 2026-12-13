BEGIN;

-- A0: Orvanta's own resource and name set.
-- Resources: crystal -> nanite, isotope -> plasma, energy -> flux (metal and data keep their names).
-- Buildings, ships, defenses and technologies move to their new keys. Game rules do not change here.
-- Every stored row is converted in place, so an existing database keeps every planet, ship and claim.

CREATE FUNCTION pg_temp.orvanta_key_map() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $map$
  SELECT jsonb_build_object(
    'crystal', 'nanite',
    'isotope', 'plasma',
    'energy', 'flux',
    'metal_extractor', 'deep_bore',
    'crystal_synthesizer', 'nanite_hive',
    'isotope_extractor', 'star_siphon',
    'solar_array', 'flux_core',
    'research_lab', 'codex',
    'shipyard', 'slipway',
    'data_archive', 'memory_core',
    'orbital_dock', 'orbital_ring',
    'scout', 'spark',
    'interceptor', 'falcon',
    'fighter', 'lance',
    'frigate', 'bastion',
    'explorer', 'wayfarer',
    'missile_battery', 'thorn_battery',
    'orbital_turret', 'sentinel',
    'shield_generator', 'aegis_dome',
    'drone_swarm', 'swarm_drones',
    'advanced_metallurgy', 'alloy_science',
    'stellar_cartography', 'star_atlas',
    'deep_space_scanning', 'far_listening',
    'quantum_computing', 'quantum_mind',
    'fusion_technology', 'plasma_containment'
  )
$map$;

-- Renames object keys at every depth. String values are left alone: free text and NPC archetypes
-- (an NPC archetype is also called "explorer") must not change.
CREATE FUNCTION pg_temp.orvanta_rename_keys(doc jsonb, key_map jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  result jsonb;
BEGIN
  IF doc IS NULL THEN
    RETURN NULL;
  ELSIF jsonb_typeof(doc) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(COALESCE(key_map->>e.key, e.key), pg_temp.orvanta_rename_keys(e.value, key_map)), '{}'::jsonb)
      INTO result FROM jsonb_each(doc) AS e;
    RETURN result;
  ELSIF jsonb_typeof(doc) = 'array' THEN
    SELECT COALESCE(jsonb_agg(pg_temp.orvanta_rename_keys(a.value, key_map) ORDER BY a.ordinality), '[]'::jsonb)
      INTO result FROM jsonb_array_elements(doc) WITH ORDINALITY AS a;
    RETURN result;
  END IF;
  RETURN doc;
END
$fn$;

-- Renames string values (keys and nested objects included). Used only where every string is a game key.
CREATE FUNCTION pg_temp.orvanta_rename_values(doc jsonb, key_map jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  result jsonb;
BEGIN
  IF doc IS NULL THEN
    RETURN NULL;
  ELSIF jsonb_typeof(doc) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(COALESCE(key_map->>e.key, e.key), pg_temp.orvanta_rename_values(e.value, key_map)), '{}'::jsonb)
      INTO result FROM jsonb_each(doc) AS e;
    RETURN result;
  ELSIF jsonb_typeof(doc) = 'array' THEN
    SELECT COALESCE(jsonb_agg(pg_temp.orvanta_rename_values(a.value, key_map) ORDER BY a.ordinality), '[]'::jsonb)
      INTO result FROM jsonb_array_elements(doc) WITH ORDINALITY AS a;
    RETURN result;
  ELSIF jsonb_typeof(doc) = 'string' AND key_map ? (doc #>> '{}') THEN
    RETURN to_jsonb(key_map->>(doc #>> '{}'));
  END IF;
  RETURN doc;
END
$fn$;

-- 1. Resource columns.
ALTER TABLE planets RENAME COLUMN crystal TO nanite;
ALTER TABLE planets RENAME COLUMN isotope TO plasma;
ALTER TABLE planets RENAME COLUMN crystal_capacity TO nanite_capacity;
ALTER TABLE planets RENAME COLUMN isotope_capacity TO plasma_capacity;
ALTER TABLE planets RENAME COLUMN energy_balance TO flux_balance;
ALTER TABLE expedition_reward_claims RENAME COLUMN crystal TO nanite;
ALTER TABLE expedition_reward_claims RENAME COLUMN isotope TO plasma;
ALTER TABLE npc_pve_reward_claims RENAME COLUMN crystal TO nanite;
ALTER TABLE npc_pve_reward_claims RENAME COLUMN isotope TO plasma;
ALTER TABLE fleet_cargo_claims RENAME COLUMN crystal TO nanite;
ALTER TABLE fleet_cargo_claims RENAME COLUMN isotope TO plasma;
ALTER TABLE wreckage_fields RENAME COLUMN crystal_remaining TO nanite_remaining;
ALTER TABLE wreckage_fields RENAME COLUMN reserved_crystal TO reserved_nanite;
ALTER TABLE wreckage_salvage_missions RENAME COLUMN reserved_crystal TO reserved_nanite;
ALTER TABLE wreckage_salvage_claims RENAME COLUMN crystal TO nanite;

-- Constraint names follow their columns (the expressions already moved with the rename).
DO $rename$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT conrelid::regclass AS table_name, conname
      FROM pg_constraint
     WHERE connamespace = 'public'::regnamespace AND conname ~ '(crystal|isotope)'
  LOOP
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT %I TO %I', item.table_name, item.conname,
      replace(replace(item.conname, 'crystal', 'nanite'), 'isotope', 'plasma'));
  END LOOP;
END
$rename$;

-- 2. Resource names stored as values. The CHECK lists change with the data.
ALTER TABLE npc_market_offers DROP CONSTRAINT npc_market_offers_give_resource_check;
ALTER TABLE npc_market_offers DROP CONSTRAINT npc_market_offers_want_resource_check;
ALTER TABLE player_trade_offers DROP CONSTRAINT player_trade_offers_give_resource_check;
ALTER TABLE player_trade_offers DROP CONSTRAINT player_trade_offers_want_resource_check;
ALTER TABLE player_trade_refunds DROP CONSTRAINT player_trade_refunds_resource_check;

UPDATE npc_market_offers SET give_resource = pg_temp.orvanta_key_map()->>give_resource WHERE give_resource IN ('crystal','isotope');
UPDATE npc_market_offers SET want_resource = pg_temp.orvanta_key_map()->>want_resource WHERE want_resource IN ('crystal','isotope');
UPDATE npc_trade_receipts SET gave_resource = pg_temp.orvanta_key_map()->>gave_resource WHERE gave_resource IN ('crystal','isotope');
UPDATE npc_trade_receipts SET received_resource = pg_temp.orvanta_key_map()->>received_resource WHERE received_resource IN ('crystal','isotope');
UPDATE player_trade_offers SET give_resource = pg_temp.orvanta_key_map()->>give_resource WHERE give_resource IN ('crystal','isotope');
UPDATE player_trade_offers SET want_resource = pg_temp.orvanta_key_map()->>want_resource WHERE want_resource IN ('crystal','isotope');
UPDATE player_trade_receipts SET give_resource = pg_temp.orvanta_key_map()->>give_resource WHERE give_resource IN ('crystal','isotope');
UPDATE player_trade_receipts SET want_resource = pg_temp.orvanta_key_map()->>want_resource WHERE want_resource IN ('crystal','isotope');
UPDATE player_trade_refunds SET resource = pg_temp.orvanta_key_map()->>resource WHERE resource IN ('crystal','isotope');

ALTER TABLE npc_market_offers ADD CONSTRAINT npc_market_offers_give_resource_check CHECK (give_resource IN ('metal','nanite','plasma','data'));
ALTER TABLE npc_market_offers ADD CONSTRAINT npc_market_offers_want_resource_check CHECK (want_resource IN ('metal','nanite','plasma','data'));
ALTER TABLE player_trade_offers ADD CONSTRAINT player_trade_offers_give_resource_check CHECK (give_resource IN ('metal','nanite','plasma','data'));
ALTER TABLE player_trade_offers ADD CONSTRAINT player_trade_offers_want_resource_check CHECK (want_resource IN ('metal','nanite','plasma','data'));
ALTER TABLE player_trade_refunds ADD CONSTRAINT player_trade_refunds_resource_check CHECK (resource IN ('metal','nanite','plasma','data'));

-- 3. Building, technology, ship and defense keys.
UPDATE buildings SET building_key = pg_temp.orvanta_key_map()->>building_key WHERE pg_temp.orvanta_key_map() ? building_key;
UPDATE building_jobs SET building_key = pg_temp.orvanta_key_map()->>building_key WHERE pg_temp.orvanta_key_map() ? building_key;
UPDATE technologies SET technology_key = pg_temp.orvanta_key_map()->>technology_key WHERE pg_temp.orvanta_key_map() ? technology_key;
UPDATE research_jobs SET technology_key = pg_temp.orvanta_key_map()->>technology_key WHERE pg_temp.orvanta_key_map() ? technology_key;
UPDATE ship_inventory SET ship_key = pg_temp.orvanta_key_map()->>ship_key WHERE pg_temp.orvanta_key_map() ? ship_key;
UPDATE ship_jobs SET ship_key = pg_temp.orvanta_key_map()->>ship_key WHERE pg_temp.orvanta_key_map() ? ship_key;
UPDATE expeditions SET ship_key = pg_temp.orvanta_key_map()->>ship_key WHERE pg_temp.orvanta_key_map() ? ship_key;
ALTER TABLE expeditions ALTER COLUMN ship_key SET DEFAULT 'spark';

ALTER TABLE planetary_defense_inventory DROP CONSTRAINT planetary_defense_inventory_defense_key_check;
ALTER TABLE planetary_defense_jobs DROP CONSTRAINT planetary_defense_jobs_defense_key_check;
UPDATE planetary_defense_inventory SET defense_key = pg_temp.orvanta_key_map()->>defense_key WHERE pg_temp.orvanta_key_map() ? defense_key;
UPDATE planetary_defense_jobs SET defense_key = pg_temp.orvanta_key_map()->>defense_key WHERE pg_temp.orvanta_key_map() ? defense_key;
ALTER TABLE planetary_defense_inventory ADD CONSTRAINT planetary_defense_inventory_defense_key_check
  CHECK (defense_key IN ('thorn_battery','sentinel','aegis_dome','swarm_drones'));
ALTER TABLE planetary_defense_jobs ADD CONSTRAINT planetary_defense_jobs_defense_key_check
  CHECK (defense_key IN ('thorn_battery','sentinel','aegis_dome','swarm_drones'));

-- NPC behaviour lists hold building, technology and ship keys as values.
UPDATE npc_profiles SET behavior_config = pg_temp.orvanta_rename_values(behavior_config, pg_temp.orvanta_key_map())
  WHERE behavior_config IS NOT NULL;

-- 4. Every JSON document: costs, cargo, manifests, rewards, remainders, report summaries.
DO $json$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT table_name, column_name
      FROM information_schema.columns
     WHERE table_schema = 'public' AND data_type = 'jsonb' AND NOT (table_name = 'npc_profiles' AND column_name = 'behavior_config')
     ORDER BY table_name, column_name
  LOOP
    EXECUTE format(
      'UPDATE %I SET %I = pg_temp.orvanta_rename_keys(%I, $1) WHERE %I IS NOT NULL AND %I::text ~ $2',
      item.table_name, item.column_name, item.column_name, item.column_name, item.column_name
    ) USING pg_temp.orvanta_key_map(),
      '"(crystal|isotope|energy|metal_extractor|crystal_synthesizer|isotope_extractor|solar_array|research_lab|shipyard|data_archive|orbital_dock|scout|interceptor|fighter|frigate|explorer|missile_battery|orbital_turret|shield_generator|drone_swarm|advanced_metallurgy|stellar_cartography|deep_space_scanning|quantum_computing|fusion_technology)":';
  END LOOP;
END
$json$;

ALTER TABLE planets ALTER COLUMN production_remainders SET DEFAULT '{"metal":0,"nanite":0,"plasma":0,"data":0}'::jsonb;
ALTER TABLE fleet_missions ALTER COLUMN cargo SET DEFAULT '{"metal":0,"nanite":0,"plasma":0,"data":0}'::jsonb;
ALTER TABLE mega_projects ALTER COLUMN funded SET DEFAULT '{"metal":0,"nanite":0,"plasma":0,"data":0}'::jsonb;

COMMIT;
