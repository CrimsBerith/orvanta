import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/010_sector_control_megastructures_seasons.sql', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
const frontend = await clientSource();
const sectors = await readFile(new URL('../src/sectors.js', import.meta.url), 'utf8');

test('migration creates nine sector control definitions', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS sector_definitions/);
  for (const key of ['haven-nw','haven-n','haven-ne','haven-w','haven-core','haven-e','haven-sw','haven-s','haven-se']) assert.ok(migration.includes(`'${key}'`));
});

test('migration includes operations, influence, megaprojects and seasonal score tables', () => {
  for (const table of ['sector_influence','sector_control','sector_operations','mega_projects','mega_project_contributions','game_seasons','season_player_scores','season_alliance_scores','galactic_chronicle_events']) {
    assert.ok(migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${table} missing`);
  }
});

test('operation and contribution rows have idempotency protections', () => {
  assert.match(migration, /UNIQUE\(owner_user_id,idempotency_key\)/);
  assert.match(migration, /UNIQUE\(user_id,idempotency_key\)/);
  assert.match(migration, /request_hash CHAR\(64\)/);
});

test('server exposes sector, mega project and season routes', () => {
  for (const route of ['/api/sectors','/api/sectors/operations','/api/megastructures','/api/seasons/current','/api/seasons/leaderboard']) assert.ok(server.includes(route));
});

test('worker processes operations, project completions and season rotation', () => {
  assert.match(worker, /processDueSectorOperations/);
  assert.match(worker, /processDueMegaProjects/);
  assert.match(worker, /rotateSeasonsIfDue/);
});

test('frontend contains sector operations and alliance megaproject controls', () => {
  for (const id of ['sectorCards','sectorOperationTarget','launchSectorOperationBtn','megaProjectList','createMegaProjectBtn','seasonRankings']) {
    assert.ok(frontend.includes(`id="${id}"`), `${id} missing`);
  }
  assert.match(frontend, /data-tab="sectors"/);
});

test('megaproject effects are checked by the core build and research flows', async () => {
  const game = await readFile(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /hasPlanetMegaBonus\(client, userId, planetId, 'research_array'\)/);
  assert.match(game, /hasPlanetMegaBonus\(client, userId, planetId, 'orbital_shipyard'\)/);
  assert.match(sectors, /hasSectorMegaBonus\(client, sectorKey, allianceId, 'galactic_gate'\)/);
  for (const source of [game, sectors]) assert.doesNotMatch(source, /project_type='(research_array|orbital_shipyard|galactic_gate)'/);
});

test('sector-operation fleets remain included in PvP power accounting', async () => {
  // Plan item F3: the power score lives in one database function that combat.js calls everywhere.
  const score = await readFile(new URL('../migrations/034_power_score.sql', import.meta.url), 'utf8');
  assert.match(score, /FROM sector_operations so[\s\S]*?so\.owner_empire_id=e\.id AND so\.status='active'/);
  const combat = await readFile(new URL('../src/combat.js', import.meta.url), 'utf8');
  assert.match(combat, /empire_power_score\(/);
  assert.doesNotMatch(combat, /FROM sector_operations so/);
});

test('project contributions use request hashes and resource-ledger source data', () => {
  assert.match(sectors, /request_hash/);
  assert.match(sectors, /created_at >= \$2/);
  assert.match(sectors, /pg_advisory_xact_lock/);
});

test('sector operation completion revalidates the original alliance membership before granting influence', async () => {
  assert.match(sectors, /SELECT alliance_id FROM alliance_members WHERE user_id=\$1/);
  assert.match(sectors, /effectiveAllianceId/);
  assert.match(sectors, /allianceInfluenceGranted/);
});
