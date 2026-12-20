import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const migration = await read('../migrations/006_pvp_combat.sql');
const server = await read('../src/server.js');
const worker = await read('../src/worker.js');
const html = await clientSource();
const catalog = await read('../src/catalog.js');
const combat = await read('../src/combat.js');
const powerScore = await read('../migrations/034_power_score.sql');
const apiDocs = await read('../docs/API.md');
const store = await read('../src/store.js');
const retirementMigration = await read('../migrations/045_retire_combat_protocol_charge.sql');

test('PvP migration defines protection, fleet missions, battle reports and anti-abuse history', () => {
  assert.match(migration, /created_at \+ interval '72 hours'/);
  assert.match(migration, /DEFAULT \(now\(\) \+ interval '72 hours'\)/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS fleet_missions/);
  assert.match(migration, /request_hash CHAR\(64\) NOT NULL/);
  assert.match(migration, /combat_entitlement_id UUID REFERENCES entitlements/);
  assert.match(migration, /combat_charge_refunded_at TIMESTAMPTZ/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS battle_reports/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS pvp_attack_history/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS fleet_cargo_claims/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS player_notifications/);
  assert.match(migration, /entitlements_quantity_nonnegative CHECK \(quantity >= 0\)/);
});

test('authenticated API exposes the combat routes and worker processes due fleet missions', () => {
  for (const route of ['/api/combat/targets', '/api/combat/fleets', '/api/combat/attacks', '/api/combat/reports', '/api/combat/cargo-claims', '/api/combat/notifications']) {
    assert.ok(server.includes(route), `Missing API route ${route}`);
  }
  assert.match(worker, /import \{ processDueFleetMissions \} from '\.\/combat\.js'/);
  assert.match(worker, /await processDueFleetMissions\(client, FLEET_MISSION_BATCH,/);
});

test('browser client provides combat navigation, attack controls, fleet recall and reports', () => {
  assert.match(html, /data-tab="combat"/);
  assert.match(html, /data-panel="combat"/);
  for (const id of ['combatTarget', 'launchAttackBtn', 'combatFleets', 'combatNotifications', 'combatCargoClaims']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /function renderCombat\(/);
  assert.match(html, /function launchPvpAttack\(/);
  assert.match(html, /function recallCombatFleet\(/);
});

test('PvP has no paid attack entitlement and legacy charges are retired safely', () => {
  assert.doesNotMatch(catalog, /combat_protocol_charge|combat_charge/);
  assert.doesNotMatch(store, /combat_protocol_charge|combat_charge/);
  assert.doesNotMatch(combat, /consumeCombatCharge|refundCombatCharge|combat_protocol_charge/);
  assert.match(combat, /input\.useCombatBoost === true/);
  assert.match(combat, /manifest, useCombatBoost: false/);
  assert.match(combat, /COMBAT_BONUS_RETIRED/);
  assert.match(combat, /attackerBonus: battle\.attackerBonus/);
  assert.match(retirementMigration, /UPDATE entitlements[\s\S]*SET quantity=0[\s\S]*entitlement_key='combat_protocol_charge'/);
  assert.match(retirementMigration, /UPDATE fleet_missions[\s\S]*attack_bonus=0[\s\S]*status IN \('outbound','returning'\)/);
  assert.match(combat, /ship_manifest,distance,flight_seconds,fuel_cost,attack_bonus,seed,combat_entitlement_id/);
  // Finding K1: a private profile hides the display name but never makes an empire immune to attack.
  assert.doesNotMatch(combat, /defender_profile_public/);
  assert.doesNotMatch(combat, /AND COALESCE\(pp\.is_public,TRUE\)=TRUE/);
  assert.match(combat, /TARGET_UNAVAILABLE/);
  assert.match(powerScore, /fm\.ship_manifest ELSE fm\.survivor_manifest[\s\S]*?fm\.status IN \('outbound','returning'\)/);
  assert.match(combat, /empire_power_score\(\$1\)/);
  assert.match(combat, /WHERE defender_empire_id=\$1 AND created_at>now\(\)-interval '24 hours'/);
});

test('API documentation describes combat payload and protections', () => {
  assert.match(apiDocs, /POST \/api\/combat\/attacks/);
  assert.match(apiDocs, /originPlanetId/);
  assert.match(apiDocs, /Newcomer protection lasts 7 days/);
  assert.match(apiDocs, /endProtection/);
  assert.match(apiDocs, /COMBAT_BONUS_RETIRED/);
});
