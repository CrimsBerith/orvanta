import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFleetCargoCapacity, resolveMoonCreation } from '../src/moon-engine.js';

test('moon transport cargo capacity equals the selected fleet cargo holds', () => {
  assert.equal(calculateFleetCargoCapacity({ spark: 2, wayfarer: 3 }), 700);
  assert.equal(calculateFleetCargoCapacity({ singularity_engine: 1 }), 0);
  assert.equal(calculateFleetCargoCapacity({ falcon: 4, bastion: 2 }), 280);
});

test('battle moon formation derives independent chance and size rolls from the battle seed', () => {
  const formed = resolveMoonCreation({ metalAndNaniteDebris: 100000, seed: '100' });
  assert.equal(formed.chancePercent, 1);
  assert.equal(formed.chanceRoll, 0);
  assert.equal(formed.sizeRoll, 1);
  assert.equal(formed.created, true);
  assert.ok(formed.diameterKm > 0);

  const missed = resolveMoonCreation({ metalAndNaniteDebris: 100000, seed: '199' });
  assert.equal(missed.chanceRoll, 99);
  assert.equal(missed.created, false);
  assert.equal(missed.diameterKm, null);
});

test('moon creation chance never runs below 100,000 ship debris and caps at 20 percent', () => {
  assert.deepEqual(
    resolveMoonCreation({ metalAndNaniteDebris: 99999, seed: '0' }),
    {
      eligibleDebris: 99999, chancePercent: 0, chanceRoll: 0, sizeRoll: 0,
      created: false, diameterKm: null
    }
  );
  assert.equal(resolveMoonCreation({ metalAndNaniteDebris: 20_000_000, seed: '19' }).chancePercent, 20);
});

test('one deterministic seed gives repeatable moon chance and diameter', () => {
  const input = { metalAndNaniteDebris: 2_000_000, seed: '123456789' };
  assert.deepEqual(resolveMoonCreation(input), resolveMoonCreation(input));
});

test('moon destruction loss roll removes the entire surviving attacker fleet', async () => {
  const { resolveMoonDestructionAttempt } = await import('../src/moon-engine.js');
  const survivors = { singularity_engine: 2, lance: 8, spark: 3 };

  const lost = resolveMoonDestructionAttempt({
    moonDiameterKm: 8000,
    survivingDeathStars: 2,
    seed: '0',
    survivorManifest: survivors
  });
  assert.equal(lost.attempted, true);
  assert.equal(lost.attackerFleetDestroyed, true);
  assert.deepEqual(lost.returningShips, {});

  const escaped = resolveMoonDestructionAttempt({
    moonDiameterKm: 8000,
    survivingDeathStars: 2,
    seed: '9900',
    survivorManifest: survivors
  });
  assert.equal(escaped.attempted, true);
  assert.equal(escaped.attackerFleetDestroyed, false);
  assert.deepEqual(escaped.returningShips, survivors);

  const moonSurvivesFleetLost = resolveMoonDestructionAttempt({
    moonDiameterKm: 8000,
    survivingDeathStars: 2,
    seed: '50',
    survivorManifest: survivors
  });
  assert.equal(moonSurvivesFleetLost.moonDestroyed, false);
  assert.equal(moonSurvivesFleetLost.attackerFleetDestroyed, true);
  assert.deepEqual(moonSurvivesFleetLost.returningShips, {});

  const bothSurvive = resolveMoonDestructionAttempt({
    moonDiameterKm: 8000,
    survivingDeathStars: 2,
    seed: '9950',
    survivorManifest: survivors
  });
  assert.equal(bothSurvive.moonDestroyed, false);
  assert.equal(bothSurvive.attackerFleetDestroyed, false);
  assert.deepEqual(bothSurvive.returningShips, survivors);

  const noDeathStars = resolveMoonDestructionAttempt({
    moonDiameterKm: 8000,
    survivingDeathStars: 0,
    seed: '0',
    survivorManifest: { lance: 8, spark: 3 }
  });
  assert.equal(noDeathStars.attempted, false);
  assert.equal(noDeathStars.attackerFleetDestroyed, false);
  assert.deepEqual(noDeathStars.returningShips, { lance: 8, spark: 3 });
});


test('Sensor Phalanx visibility respects deployment, return and moon endpoint rules', async () => {
  const { isPhalanxMovementVisible } = await import('../src/moon-engine.js');
  const origin = '00000000-0000-4000-8000-000000000001';
  const target = '00000000-0000-4000-8000-000000000002';

  const deployment = { mission_type: 'deployment', status: 'outbound', origin_planet_id: origin, target_planet_id: target };
  assert.equal(isPhalanxMovementVisible(deployment, origin), false);
  assert.equal(isPhalanxMovementVisible(deployment, target), true);

  const returningDeployment = { ...deployment, status: 'returning' };
  assert.equal(isPhalanxMovementVisible(returningDeployment, origin), true);
  assert.equal(isPhalanxMovementVisible(returningDeployment, target), false);

  const attack = { mission_type: 'attack', status: 'outbound', origin_planet_id: origin, target_planet_id: target };
  assert.equal(isPhalanxMovementVisible(attack, origin), true);
  assert.equal(isPhalanxMovementVisible(attack, target), true);
  assert.equal(isPhalanxMovementVisible({ ...attack, status: 'returning' }, origin), true);
  assert.equal(isPhalanxMovementVisible({ ...attack, status: 'returning' }, target), false);

  const moonDestruction = { mission_type: 'moon_destruction', status: 'outbound', origin_planet_id: origin, target_planet_id: target };
  assert.equal(isPhalanxMovementVisible(moonDestruction, origin), true);
  assert.equal(isPhalanxMovementVisible(moonDestruction, target), true);
  assert.equal(isPhalanxMovementVisible({ ...moonDestruction, status: 'returning' }, origin), true);
  assert.equal(isPhalanxMovementVisible({ ...moonDestruction, status: 'returning' }, target), false);

  const planetToMoon = { mission_type: 'moon_transport', status: 'outbound', origin_planet_id: origin, target_planet_id: null };
  assert.equal(isPhalanxMovementVisible(planetToMoon, origin), true);
  const moonToPlanet = { mission_type: 'moon_transport', status: 'outbound', origin_planet_id: null, target_planet_id: target };
  assert.equal(isPhalanxMovementVisible(moonToPlanet, target), true);
  assert.equal(isPhalanxMovementVisible({ ...moonToPlanet, status: 'returning' }, target), false);

  const moonToMoon = { mission_type: 'moon_transport', status: 'outbound', origin_planet_id: null, target_planet_id: null };
  assert.equal(isPhalanxMovementVisible(moonToMoon, origin), false);
  assert.equal(isPhalanxMovementVisible({ ...attack, status: 'recalled' }, origin), false);
});


test('recalled deployments disappear from every Sensor Phalanx view', async () => {
  const { isPhalanxMovementVisible } = await import('../src/moon-engine.js');
  const origin = '00000000-0000-4000-8000-000000000001';
  const target = '00000000-0000-4000-8000-000000000002';
  const recalled = {
    mission_type: 'deployment',
    status: 'returning',
    origin_planet_id: origin,
    target_planet_id: target,
    recalled_at: '2026-12-18T00:00:00.000Z'
  };
  assert.equal(isPhalanxMovementVisible(recalled, origin), false);
  assert.equal(isPhalanxMovementVisible(recalled, target), false);
});
