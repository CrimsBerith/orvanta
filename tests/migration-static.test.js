import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../migrations/002_galaxy_npc_multiplayer.sql', import.meta.url);
const migration = await readFile(migrationUrl, 'utf8');
const onboardingMigration = await readFile(new URL('../migrations/003_npc_onboarding_inbox.sql', import.meta.url), 'utf8');
const storageMigration = await readFile(new URL('../migrations/039_early_economy_capacity.sql', import.meta.url), 'utf8');
const planetMoonMigration = await readFile(new URL('../migrations/040_planet_fields_and_moons.sql', import.meta.url), 'utf8');
const fleetRecallMigration = await readFile(new URL('../migrations/041_fleet_recall_audit.sql', import.meta.url), 'utf8');
const moonAttackIndexMigration = await readFile(new URL('../migrations/042_moon_attack_performance_indexes.sql', import.meta.url), 'utf8');
const moonGameSource = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');
const combatSource = await readFile(new URL('../src/combat.js', import.meta.url), 'utf8');
const moonServerSource = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const coloniesSource = await readFile(new URL('../src/colonies.js', import.meta.url), 'utf8');
const empireUiSource = await readFile(new URL('../public/js/empire.js', import.meta.url), 'utf8');

test('starter sector seeds the intended 27 by 27 system grid', () => {
  assert.match(migration, /generate_series\(-13,13\) AS x_grid\(gx\)/);
  assert.match(migration, /CROSS JOIN generate_series\(-13,13\) AS y_grid\(gy\)/);
  assert.match(migration, /'Haven Reach'/);
});

test('NPC empires have an explicit owner type and unique NPC display names', () => {
  assert.match(migration, /owner_type IN \('player','npc'\)/);
  assert.match(migration, /owner_type = 'npc' AND user_id IS NULL/);
  assert.match(migration, /empires_npc_name_unique ON empires\(name\) WHERE owner_type='npc'/);
  assert.match(migration, /'Asterion Compact'/);
  assert.match(migration, /'Quiet Remnant'/);
});

test('NPC market escrow reservation subtracts only newly escrowed lots', () => {
  assert.match(migration, /WITH escrowed AS \([\s\S]*?UPDATE npc_market_offers[\s\S]*?RETURNING planet_id, give_resource, escrow_remaining/);
  assert.match(migration, /FROM escrowed GROUP BY planet_id/);
  assert.doesNotMatch(migration, /FROM npc_market_offers GROUP BY planet_id/);
});


test('onboarding migration creates a per-player NPC message inbox', () => {
  assert.match(onboardingMigration, /CREATE TABLE IF NOT EXISTS npc_inbox_messages/);
  assert.match(migration, /ranked_npcs AS/);
  assert.match(onboardingMigration, /UNIQUE\(player_empire_id,dedupe_key\)/);
  assert.match(onboardingMigration, /WHERE read_at IS NULL/);
});


test('NPC starter building seeds deduplicate specialty keys before upsert', () => {
  assert.match(migration, /SELECT p\.id,b\.building_key,MAX\(b\.level\) AS level[\s\S]*?GROUP BY p\.id,b\.building_key[\s\S]*?ON CONFLICT\(planet_id,building_key\)/);
});


test('early economy capacity migration raises storage defaults and existing buffers without rewriting stock', () => {
  assert.match(storageMigration, /ALTER COLUMN metal_capacity SET DEFAULT 12000/);
  assert.match(storageMigration, /ALTER COLUMN nanite_capacity SET DEFAULT 9600/);
  assert.match(storageMigration, /ALTER COLUMN plasma_capacity SET DEFAULT 7200/);
  assert.match(storageMigration, /ALTER COLUMN data_capacity SET DEFAULT 6000/);
  assert.match(storageMigration, /UPDATE planets\s+SET metal_capacity = CEIL\(metal_capacity::numeric \* 1\.20\)::bigint/);
  assert.match(storageMigration, /nanite_capacity = CEIL\(nanite_capacity::numeric \* 1\.20\)::bigint/);
  assert.match(storageMigration, /plasma_capacity = CEIL\(plasma_capacity::numeric \* 1\.20\)::bigint/);
  assert.match(storageMigration, /data_capacity = CEIL\(data_capacity::numeric \* 1\.20\)::bigint/);
  assert.doesNotMatch(storageMigration, /SET\s+(?:metal|nanite|plasma|data)\s*=/);
});


test('planet geometry and moon persistence follow the capacity migration', () => {
  assert.match(planetMoonMigration, /ADD COLUMN IF NOT EXISTS diameter_km INTEGER NOT NULL DEFAULT 15000/);
  assert.match(planetMoonMigration, /ADD COLUMN IF NOT EXISTS temperature_c SMALLINT NOT NULL DEFAULT 30/);
  assert.match(planetMoonMigration, /UPDATE planets[\s\S]*SET temperature_c = CASE planet_slot[\s\S]*WHEN 1 THEN 240[\s\S]*WHEN 15 THEN -110/);
  assert.match(planetMoonMigration, /CHECK \(planet_slot BETWEEN 1 AND 15\)/);
  assert.match(planetMoonMigration, /UPDATE planets p[\s\S]*WHERE field_usage\.id=p\.id/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moons/);
  assert.match(planetMoonMigration, /planet_id UUID NOT NULL UNIQUE REFERENCES planets/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_buildings/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_ship_inventory/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_transport_missions/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_phalanx_scans/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_destruction_missions/);
});


test('fleet recall has a durable timestamp for Sensor Phalanx visibility filtering', () => {
  assert.match(fleetRecallMigration, /ADD COLUMN IF NOT EXISTS recalled_at TIMESTAMPTZ/);
  assert.match(fleetRecallMigration, /UPDATE fleet_missions[\s\S]*mission_type='deployment' AND status='returning'[\s\S]*recalled_at IS NULL/);
  assert.match(fleetRecallMigration, /CREATE INDEX IF NOT EXISTS fleet_missions_recalled_idx/);
});


test('Sensor Phalanx target lookup enforces public galaxy visibility server-side', async () => {
  const source = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');
  const start = source.indexOf('export async function scanMoonPhalanx');
  const end = source.indexOf('export async function transferShipsThroughJumpGate', start);
  const scan = source.slice(start, end);
  assert.match(scan, /FROM planets p JOIN empires e ON e\.id=p\.empire_id/);
  assert.match(scan, /e\.public_visibility=TRUE/);
  assert.match(scan, /e\.owner_type='npc' AND np\.enabled=TRUE AND np\.is_starter_npc=TRUE/);
});


test('Moon Destruction UI lists only public enemy player moons and launches through the guarded API', () => {
  const start = moonGameSource.indexOf('export async function listMoonDestructionTargets');
  const end = moonGameSource.indexOf('export async function launchMoonDestruction', start);
  const targetList = moonGameSource.slice(start, end);
  assert.match(targetList, /e\.owner_type='player'/);
  assert.match(targetList, /e\.public_visibility=TRUE/);
  assert.match(targetList, /e\.user_id<>\$1/);
  assert.match(moonGameSource, /const MOON_DESTRUCTION_MAX_DISTANCE = 40/);
  assert.ok(targetList.includes('${MOON_DESTRUCTION_MAX_DISTANCE}'));
  assert.match(moonServerSource, /GET' && path === '\/api\/moon-destruction\/targets'/);
  assert.match(moonServerSource, /launchMoonDestruction\(user\.id, await readJson\(req\), req\.headers\['idempotency-key'\]\)/);
  assert.match(empireUiSource, /api\('\/api\/moon-destruction\/targets\?originPlanetId='/);
  assert.match(empireUiSource, /ships:\{singularity_engine:quantity\}/);
});


test('ordinary PvP counts Moon Destruction missions toward the same active combat fleet slots', () => {
  const start = combatSource.indexOf('export async function launchAttack');
  const end = combatSource.indexOf('const inventoryRows', start);
  const activeFleetLimit = combatSource.slice(start, end);
  assert.match(activeFleetLimit, /FROM fleet_missions WHERE owner_user_id=\$1 AND status IN \('outbound','returning'\)/);
  assert.match(activeFleetLimit, /FROM moon_destruction_missions WHERE owner_user_id=\$1 AND status IN \('outbound','returning'\)/);
});

test('moon transport locks endpoint pairs in a stable order', () => {
  const start = moonGameSource.indexOf('export async function startMoonTransport');
  const end = moonGameSource.indexOf('async function endpointByMission', start);
  const transport = moonGameSource.slice(start, end);
  assert.match(transport, /endpointRequests\.sort\(\(a, b\) => lockKey\(a\)\.localeCompare\(lockKey\(b\)\)\)/);
});

test('Moon Destruction and colony arrival follow the empire-first lock order', () => {
  const moonStart = moonGameSource.indexOf('export async function launchMoonDestruction');
  const moonEnd = moonGameSource.indexOf('async function redirectMoonTraffic', moonStart);
  const moonLaunch = moonGameSource.slice(moonStart, moonEnd);
  assert.ok(moonLaunch.indexOf("SELECT * FROM empires WHERE user_id=$1") < moonLaunch.indexOf('ownedPlanet(client, userId, originPlanetId)'));
  const colonyStart = coloniesSource.indexOf('async function resolveColonyMission');
  const colonyEnd = coloniesSource.indexOf('export async function processDueColonyMissions', colonyStart);
  const resolver = coloniesSource.slice(colonyStart, colonyEnd);
  assert.ok(resolver.indexOf('SELECT * FROM empires WHERE id=$1') < resolver.indexOf('SELECT 1 FROM galaxy_systems'));
});

test('Moon Destruction shared attack and active-fleet queries have supporting indexes', () => {
  assert.match(moonAttackIndexMigration, /moon_destruction_pair_recent_idx[\s\S]*owner_empire_id,defender_empire_id,created_at DESC/);
  assert.match(moonAttackIndexMigration, /moon_destruction_defender_daily_idx[\s\S]*defender_empire_id,created_at DESC/);
  assert.match(moonAttackIndexMigration, /moon_destruction_active_owner_idx[\s\S]*owner_user_id[\s\S]*status IN \('outbound','returning'\)/);
  assert.match(moonAttackIndexMigration, /fleet_missions_active_owner_idx[\s\S]*owner_user_id[\s\S]*status IN \('outbound','returning'\)/);
});

test('ordinary PvP and Moon Destruction share defender serialization and attack limits', () => {
  const ordinary = combatSource.slice(combatSource.indexOf('export async function launchAttack'));
  const moonStart = moonGameSource.indexOf('export async function launchMoonDestruction');
  const moonEnd = moonGameSource.indexOf('async function redirectMoonTraffic', moonStart);
  const moonAttack = moonGameSource.slice(moonStart, moonEnd);
  assert.match(combatSource, /export const ATTACK_PAIR_COOLDOWN_MINUTES = 30/);
  for (const source of [ordinary, moonAttack]) {
    assert.match(source, /pg_advisory_xact_lock\(hashtextextended\('pvp-target:'/);
    assert.match(source, /moon_destruction_missions/);
    assert.match(source, /pvp_attack_history/);
  }
  assert.match(moonGameSource, /ATTACK_PAIR_COOLDOWN_MINUTES/);
});

test('moon transport permits ship-only missions while charging fuel separately', () => {
  const start = moonGameSource.indexOf('export async function startMoonTransport');
  const end = moonGameSource.indexOf('async function endpointByMission', start);
  const transport = moonGameSource.slice(start, end);
  assert.doesNotMatch(transport, /EMPTY_CARGO/);
  assert.match(transport, /const required = \{ \.\.\.cargo, plasma: cargo\.plasma \+ travel\.fuelCost \}/);
});

test('moon transport enforces the combined fleet cargo capacity on the server', () => {
  const start = moonGameSource.indexOf('export async function startMoonTransport');
  const end = moonGameSource.indexOf('async function endpointByMission', start);
  const transport = moonGameSource.slice(start, end);
  assert.match(transport, /calculateFleetCargoCapacity\(ships\)/);
  assert.match(transport, /CARGO_CAPACITY_EXCEEDED/);
});

test('Moon Destruction launch revalidates the 40-step range on the server', () => {
  const start = moonGameSource.indexOf('export async function launchMoonDestruction');
  const end = moonGameSource.indexOf('async function redirectMoonTraffic', start);
  const launch = moonGameSource.slice(start, end);
  assert.match(moonGameSource, /const MOON_DESTRUCTION_MAX_DISTANCE = 40/);
  assert.match(launch, /distance > MOON_DESTRUCTION_MAX_DISTANCE/);
  assert.match(launch, /MOON_DESTRUCTION_OUT_OF_RANGE/);
});

test('Moon Destruction history exposes safe status and outcome summaries only', () => {
  const start = moonGameSource.indexOf('export async function listMyMoonDestructionMissions');
  const end = moonGameSource.indexOf('export async function launchMoonDestruction', start);
  const history = moonGameSource.slice(start, end);
  assert.match(history, /WHERE mdm\.owner_user_id=\$1/);
  assert.match(history, /mdm\.status,mdm\.flight_seconds,mdm\.fuel_cost/);
  assert.match(history, /targetMoonDestroyed: Boolean\(outcome\.moonDestroyed\)/);
  assert.match(history, /returningShipCount:/);
  assert.doesNotMatch(history, /seed:|shipManifest:|ship_manifest AS/);
  assert.match(moonServerSource, /GET' && path === '\/api\/moon-destruction\/missions'/);
});
