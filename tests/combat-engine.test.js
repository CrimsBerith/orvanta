import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIPS } from '../src/catalog.js';
import { launchAttack } from '../src/combat.js';
import {
  COMBAT_SHIPS, calculateBattleCargo, calculateFleetTravel,
  calculatePvpEligibility, selectDefenderFleet, simulateBattle, validateFleetManifest
} from '../src/combat-engine.js';

test('fleet manifest accepts supported ships and totals quantity', () => {
  const result = validateFleetManifest({ spark: 2, lance: 3, wayfarer: 0 });
  assert.equal(result.total, 5);
  assert.equal(result.totalAttack, 2 * COMBAT_SHIPS.spark.attack + 3 * COMBAT_SHIPS.lance.attack);
  assert.deepEqual(result.manifest, { spark: 2, lance: 3 });
});

test('fleet manifest rejects unknown, fractional, excessive and empty fleets', () => {
  assert.throws(() => validateFleetManifest({ battleship: 1 }), /Unknown ship type/);
  assert.throws(() => validateFleetManifest({ spark: 1.5 }), /must be an integer/);
  assert.throws(() => validateFleetManifest({ spark: 501 }), /must be an integer/);
  assert.throws(() => validateFleetManifest({ spark: 0 }), /Fleet must contain/);
});

test('fleet travel uses the slowest selected ship and has a minimum travel time', () => {
  const one = calculateFleetTravel(0, { spark: 1 });
  const mixed = calculateFleetTravel(8, { spark: 2, bastion: 1 });
  assert.equal(one.distance, 1);
  assert.ok(one.flightSeconds >= 90);
  assert.equal(mixed.slowestSpeed, COMBAT_SHIPS.bastion.speed);
  assert.ok(mixed.flightSeconds > one.flightSeconds);
  assert.ok(mixed.fuelCost > 0);
});

test('battle result is deterministic for the same fleet and seed', () => {
  const input = {
    attackerShips: { falcon: 4, lance: 3 },
    defenderShips: { lance: 4, bastion: 1 },
    seed: 183721
  };
  assert.deepEqual(simulateBattle(input), simulateBattle(input));
});

test('caller-supplied attack bonuses cannot change battle outcomes', () => {
  const input = { attackerShips: { lance: 12 }, defenderShips: { lance: 8 }, seed: 11 };
  const baseline = simulateBattle(input);
  const forged = simulateBattle({ ...input, attackerBonus: 0.50 });
  assert.deepEqual(forged, baseline);
  assert.equal(baseline.attackerBonus, 0);
});

test('legacy paid-combat requests are rejected before database access', async () => {
  await assert.rejects(launchAttack('legacy-user', {
    originPlanetId: '00000000-0000-0000-0000-000000000001',
    targetPlanetId: '00000000-0000-0000-0000-000000000002',
    ships: { lance: 1 },
    useCombatBoost: true
  }, 'legacy-combat-boost-01'), { code: 'COMBAT_BONUS_RETIRED' });
});

test('empty defender fleet resolves without a combat round', () => {
  const result = simulateBattle({ attackerShips: { spark: 2 }, defenderShips: {}, seed: 4 });
  assert.equal(result.outcome, 'attacker_won');
  assert.equal(result.rounds, 0);
  assert.deepEqual(result.attackerSurvivors, { spark: 2 });
});

test('battle cargo never exceeds surviving fleet cargo capacity or 10% resource plunder', () => {
  const result = calculateBattleCargo({
    defenderResources: { metal: 1000, nanite: 1000, plasma: 1000, data: 1000 },
    attackerSurvivors: { lance: 2 }, attackerLosses: {}, defenderLosses: {}
  });
  assert.equal(result.plunder.metal, 60);
  assert.equal(result.cargoCapacityUsed, 60);
  assert.ok(result.cargoCapacityUsed <= 2 * COMBAT_SHIPS.lance.cargo);
});

test('wreckage can only be salvaged by surviving explorers', () => {
  const withoutWayfarer = calculateBattleCargo({
    defenderResources: {}, attackerSurvivors: { lance: 1 },
    attackerLosses: { bastion: 1 }, defenderLosses: { falcon: 2 }
  });
  const withWayfarer = calculateBattleCargo({
    defenderResources: {}, attackerSurvivors: { lance: 1, wayfarer: 1 },
    attackerLosses: { bastion: 1 }, defenderLosses: { lance: 2 }
  });
  assert.deepEqual(withoutWayfarer.salvaged, { metal: 0, nanite: 0, plasma: 0 });
  assert.ok(withoutWayfarer.wreckage.plasma > 0, 'destroyed ships leave plasma in the wreckage');
  assert.ok(withWayfarer.salvaged.metal + withWayfarer.salvaged.nanite > 0);
});

test('new player protection, alliance rules and three-to-one power band are enforced', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  assert.equal(calculatePvpEligibility({ attackerScore: 100, defenderScore: 100, defenderProtectionUntil: '2026-12-11T00:00:00Z', now }).reason, 'NEW_PLAYER_PROTECTION');
  assert.equal(calculatePvpEligibility({ attackerScore: 100, defenderScore: 100, sameAlliance: true, now }).reason, 'ALLIED_TARGET');
  assert.equal(calculatePvpEligibility({ attackerScore: 400, defenderScore: 100, now }).reason, 'TARGET_TOO_WEAK');
  assert.equal(calculatePvpEligibility({ attackerScore: 100, defenderScore: 400, now }).reason, 'TARGET_TOO_STRONG');
  assert.equal(calculatePvpEligibility({ attackerScore: 300, defenderScore: 100, now }).allowed, true);
});


test('defender deployment is capped per battle without deleting reserve ships', () => {
  const selected = selectDefenderFleet({ bastion: 700, lance: 700, unknown_legacy_ship: 12 });
  assert.equal(Object.values(selected.engaged).reduce((sum, n) => sum + n, 0), 1000);
  assert.equal(selected.engaged.lance, 500);
  assert.equal(selected.engaged.bastion, 500);
  assert.equal(selected.reserve.lance, 200);
  assert.equal(selected.reserve.bastion, 200);
  assert.equal(selected.reserve.unknown_legacy_ship, 12);
});


test('maximum-size battle stays bounded and returns valid ship counts', () => {
  const manifest = { spark: 200, falcon: 200, lance: 200, bastion: 200, wayfarer: 200 };
  const result = simulateBattle({ attackerShips: manifest, defenderShips: manifest, seed: 991827 });
  assert.ok(result.rounds >= 1 && result.rounds <= 6);
  assert.ok(Object.values(result.attackerSurvivors).reduce((sum, n) => sum + n, 0) <= 1000);
  assert.ok(Object.values(result.defenderSurvivors).reduce((sum, n) => sum + n, 0) <= 1000);
  assert.ok(Object.values(result.attackerLosses).reduce((sum, n) => sum + n, 0) <= 1000);
  assert.ok(Object.values(result.defenderLosses).reduce((sum, n) => sum + n, 0) <= 1000);
});


test('defender deployment distributes a full-cap fleet across available ship classes', () => {
  const selected = selectDefenderFleet({ spark: 500, falcon: 500, lance: 500, bastion: 500, wayfarer: 500 });
  assert.equal(Object.values(selected.engaged).reduce((sum, n) => sum + n, 0), 1000);
  for (const count of Object.values(selected.engaged)) assert.ok(count >= 199 && count <= 201);
  for (const [key, count] of Object.entries(selected.engaged)) assert.equal(count + (selected.reserve[key] || 0), 500);
});


test('combat cargo capacity stays aligned with the slipway catalog', () => {
  for (const [key, ship] of Object.entries(SHIPS)) {
    assert.equal(COMBAT_SHIPS[key].cargo, ship.cargo, `${key} cargo mismatch between slipway and combat engine`);
  }
});
