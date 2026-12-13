import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/009_wreckage_defense.sql', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
const combat = await readFile(new URL('../src/combat.js', import.meta.url), 'utf8');
const allianceDefense = await readFile(new URL('../src/alliance-defense.js', import.meta.url), 'utf8');
const html = await clientSource();
const docs = await readFile(new URL('../docs/API.md', import.meta.url), 'utf8');

test('migration creates defense, persistent wreckage, salvage escrow and allied support tables', () => {
  for (const table of ['planetary_defense_inventory','planetary_defense_jobs','wreckage_fields','wreckage_salvage_missions','wreckage_salvage_claims','alliance_defense_deployments']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.match(migration, /UNIQUE\(source_type, source_id\)/);
  assert.match(migration, /UNIQUE\(owner_user_id,idempotency_key\)/);
  assert.match(migration, /UNIQUE\(donor_user_id,idempotency_key\)/);
  assert.match(migration, /reserved_metal BIGINT NOT NULL/);
  assert.match(migration, /reserved_crystal BIGINT NOT NULL/);
  assert.match(migration, /WHERE status IN \('outbound','active','returning'\)/);
});

test('authenticated API exposes planetary defense, wreckage, salvage and ally support routes', () => {
  for (const route of [
    '/api/defense/catalog','/api/defense/planet','/api/defense/build',
    '/api/wreckage','/api/wreckage/missions','/api/wreckage/salvage','/api/wreckage/claims',
    '/api/alliances/defense-eligible-planets','/api/alliances/defense-deployments'
  ]) assert.ok(server.includes(route), `Missing ${route}`);
  assert.match(server, /recallAllianceDefense/);
});

test('worker processes all new construction, salvage, expiry and alliance support events', () => {
  for (const symbol of ['processDueDefenseJobs','processDueSalvageMissions','expireWreckageFields','processDueAllianceDefenseDeployments']) {
    assert.ok(worker.includes(symbol), `Worker missing ${symbol}`);
  }
});

test('combat combines local planetary defenses and current allied support fleets', () => {
  assert.match(combat, /defenderStructures: defenseManifest/);
  assert.match(combat, /alliance_defense_deployments/);
  assert.match(combat, /splitSurvivorsAcrossSources/);
  assert.match(combat, /createWreckageField/);
  assert.match(combat, /empire_power_score\(/);
});

test('support fleets are automatically recalled if either ally leaves the alliance', () => {
  assert.match(allianceDefense, /invalidActive/);
  assert.match(allianceDefense, /NOT EXISTS \(SELECT 1 FROM alliance_members/);
  assert.match(allianceDefense, /status='returning'/);
});

test('browser client includes working defense and wreckage panels and actions', () => {
  for (const feature of [
    'data-tab="defense"','data-panel="defense"','renderDefense','buildDefense','deployAllianceSupport',
    'data-tab="wreckage"','data-panel="wreckage"','renderWreckage','launchSalvage','claimSalvage'
  ]) assert.ok(html.includes(feature), `Missing browser feature ${feature}`);
});

test('API documentation describes wreckage, defense and support behavior', () => {
  for (const phrase of ['Planetary Defense','Persistent wreckage','Salvage mission','defense-eligible-planets','alliance defense deployments']) {
    assert.ok(docs.toLowerCase().includes(phrase.toLowerCase()), `Missing API documentation: ${phrase}`);
  }
});

test('allied support contributes to host power only while both players remain alliance members', async () => {
  // Plan item F3: target listing, attacker score and battle checks all call the one empire_power_score function.
  const scoreSource = await readFile(new URL('../migrations/034_power_score.sql', import.meta.url), 'utf8');
  const hostPowerClauses = [...scoreSource.matchAll(/WHERE d\.host_empire_id=e\.id AND d\.status='active'[\s\S]{0,500}?\),0\)/g)].map((match) => match[0]);
  assert.equal(hostPowerClauses.length, 1, 'the shared power score accounts for support once');
  for (const clause of hostPowerClauses) {
    assert.match(clause, /alliance_members hm/);
    assert.match(clause, /alliance_members dm/);
  }
});
