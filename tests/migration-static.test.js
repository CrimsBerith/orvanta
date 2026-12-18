import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../migrations/002_galaxy_npc_multiplayer.sql', import.meta.url);
const migration = await readFile(migrationUrl, 'utf8');
const onboardingMigration = await readFile(new URL('../migrations/003_npc_onboarding_inbox.sql', import.meta.url), 'utf8');
const capacityMigration = await readFile(new URL('../migrations/039_early_economy_capacity.sql', import.meta.url), 'utf8');
const planetMoonMigration = await readFile(new URL('../migrations/040_planet_fields_and_moons.sql', import.meta.url), 'utf8');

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


test('capacity migration expands existing buffers and new planet defaults without changing stock', () => {
  assert.match(capacityMigration, /ALTER COLUMN metal_capacity SET DEFAULT 12000/);
  assert.match(capacityMigration, /ALTER COLUMN nanite_capacity SET DEFAULT 9600/);
  assert.match(capacityMigration, /ALTER COLUMN plasma_capacity SET DEFAULT 7200/);
  assert.match(capacityMigration, /ALTER COLUMN data_capacity SET DEFAULT 6000/);
  assert.match(capacityMigration, /UPDATE planets[\s\S]*metal_capacity = CEIL\(metal_capacity::numeric \* 1\.20\)::bigint/);
  assert.doesNotMatch(capacityMigration, /SET\s+(?:metal|nanite|plasma|data)\s*=/);
});

test('planet and moon persistence is ordered after the capacity migration', () => {
  assert.match(planetMoonMigration, /ALTER TABLE planets[\s\S]*ADD COLUMN IF NOT EXISTS diameter_km/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moons/);
  assert.match(planetMoonMigration, /planet_id UUID NOT NULL UNIQUE REFERENCES planets/);
  assert.match(planetMoonMigration, /CREATE TABLE IF NOT EXISTS moon_buildings/);
});
