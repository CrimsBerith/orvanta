import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/010_sector_control_megastructures_seasons.sql', import.meta.url), 'utf8');
const universeMigration = await readFile(new URL('../migrations/038_persistent_universe.sql', import.meta.url), 'utf8');
const stagingSmoke = await readFile(new URL('../scripts/staging-smoke.mjs', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
const frontend = await clientSource();
const sectors = await readFile(new URL('../src/sectors.js', import.meta.url), 'utf8');

test('migration creates nine sector control definitions', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS sector_definitions/);
  for (const key of ['haven-nw','haven-n','haven-ne','haven-w','haven-core','haven-e','haven-sw','haven-s','haven-se']) assert.ok(migration.includes(`'${key}'`));
});

test('legacy migration remains readable for established-world upgrade compatibility', () => {
  for (const table of ['sector_influence','sector_control','sector_operations','mega_projects','mega_project_contributions','game_seasons','season_player_scores','season_alliance_scores','galactic_chronicle_events']) {
    assert.ok(migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${table} missing`);
  }
});

test('persistent universe migration records world age and preserves old ranking points', () => {
  for (const table of ['game_universe','universe_player_scores','universe_alliance_scores','universe_player_contribution_totals']) {
    assert.ok(universeMigration.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${table} missing`);
  }
  assert.match(universeMigration, /SELECT min\(created_at\) FROM empires/);
  assert.match(universeMigration, /SELECT user_id,SUM\(score\)::bigint[\s\S]*FROM season_player_scores/);
  assert.match(universeMigration, /SELECT alliance_id,SUM\(score\)::bigint[\s\S]*FROM season_alliance_scores/);
  assert.match(universeMigration, /UPDATE game_seasons SET status='completed'/);
  assert.match(universeMigration, /FROM mega_project_contributions[\s\S]*GROUP BY user_id/);
});

test('operation and contribution rows have idempotency protections', () => {
  assert.match(migration, /UNIQUE\(owner_user_id,idempotency_key\)/);
  assert.match(migration, /UNIQUE\(user_id,idempotency_key\)/);
  assert.match(migration, /request_hash CHAR\(64\)/);
});

test('staging smoke verifies the permanent universe route, not retired season endpoints', () => {
  assert.match(stagingSmoke, /\/api\/universe\/current/);
  assert.doesNotMatch(stagingSmoke, /\/api\/seasons\//);
});

test('server exposes permanent universe routes rather than seasonal endpoints', () => {
  for (const route of ['/api/sectors','/api/sectors/operations','/api/megastructures','/api/universe/current','/api/universe/leaderboard']) assert.ok(server.includes(route));
  assert.doesNotMatch(server, /\/api\/seasons\//);
});

test('worker processes persistent-world operations without rotating or resetting the universe', () => {
  assert.match(worker, /processDueSectorOperations/);
  assert.match(worker, /processDueMegaProjects/);
  assert.doesNotMatch(worker, /rotateSeasonsIfDue|name: 'seasons'/);
});

test('frontend contains sector operations and permanent-universe controls', () => {
  for (const id of ['sectorCards','sectorOperationTarget','launchSectorOperationBtn','megaProjectList','createMegaProjectBtn','universeAgeTag','universeRankCategory','universeRankings']) {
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
  const score = await readFile(new URL('../migrations/034_power_score.sql', import.meta.url), 'utf8');
  assert.match(score, /FROM sector_operations so[\s\S]*?so\.owner_empire_id=e\.id AND so\.status='active'/);
  const combat = await readFile(new URL('../src/combat.js', import.meta.url), 'utf8');
  assert.match(combat, /empire_power_score\(/);
  assert.doesNotMatch(combat, /FROM sector_operations so/);
});

test('project contributions use an atomic cached lifetime total rather than scanning season or history windows', () => {
  assert.match(sectors, /request_hash/);
  assert.match(sectors, /universe_player_contribution_totals/);
  assert.match(sectors, /total_value=universe_player_contribution_totals\.total_value\+EXCLUDED\.total_value/);
  assert.match(sectors, /SELECT \* FROM mega_project_contributions WHERE user_id=\$1 AND idempotency_key=\$2/);
  assert.doesNotMatch(sectors, /SELECT\s+SUM\s*\([\s\S]*?FROM mega_project_contributions[\s\S]*?WHERE user_id=/);
  assert.match(sectors, /universe_player_scores/);
  assert.match(sectors, /universe_alliance_scores/);
  // Contributions by one player are serialized on the user row before idempotency and cached-total updates.
  assert.match(sectors, /SELECT id FROM users WHERE id=\$1 FOR UPDATE/);
});

test('sector-operation completion revalidates the original alliance membership before granting influence', async () => {
  assert.match(sectors, /SELECT alliance_id FROM alliance_members WHERE user_id=\$1/);
  assert.match(sectors, /effectiveAllianceId/);
  assert.match(sectors, /allianceInfluenceGranted/);
});
