// Plan item E1: pirate nests. Nests scale with the player's fleet within fixed bounds, the risk label comes from
// the shared battle engine, a raid's result pays by outcome, and the raid is wired in as PvE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calculateFleetTravel } from '../src/combat-engine.js';
import {
  MAX_NEST_SCALE, MIN_NEST_SCALE, PIRATE_NEST_TIERS, evaluateRaid, fleetStrength, nestPosition, nestScale,
  nestTier, raidWinChance, riskLabel, scaleRewardShape, spawnNest
} from '../src/pirate-nests.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('five tiers grow in level, distance, enemy and loot, and every raid stays under 30 minutes', () => {
  assert.equal(PIRATE_NEST_TIERS.length, 5);
  PIRATE_NEST_TIERS.forEach((definition, index) => {
    assert.equal(nestTier(definition.tier), definition);
    if (index === 0) return;
    const previous = PIRATE_NEST_TIERS[index - 1];
    assert.ok(definition.minEmpireLevel >= previous.minEmpireLevel);
    assert.ok(definition.distance > previous.distance);
    assert.ok(fleetStrength(definition.enemyShips) > fleetStrength(previous.enemyShips));
    assert.ok(definition.rewards.metal > previous.rewards.metal);
  });
  for (const definition of PIRATE_NEST_TIERS) {
    const travel = calculateFleetTravel(definition.distance, { bastion: 1 }); // the slowest warship
    assert.ok(travel.flightSeconds * 2 + definition.operationSeconds <= 30 * 60, `${definition.name} fits the 30-minute rule`);
  }
  assert.equal(nestTier(6), null);
});

test('a nest scales with the fleet but never below or above its bounds', () => {
  const definition = nestTier(2);
  assert.equal(nestScale(definition, 0), MIN_NEST_SCALE);
  assert.equal(nestScale(definition, fleetStrength(definition.enemyShips) * 1.5), MIN_NEST_SCALE);
  assert.equal(nestScale(definition, 1e9), MAX_NEST_SCALE);
  const middle = nestScale(definition, fleetStrength(definition.enemyShips) * 6);
  assert.ok(middle > MIN_NEST_SCALE && middle < MAX_NEST_SCALE);
  const spawned = spawnNest(definition, 1e9);
  for (const [ship, count] of Object.entries(definition.enemyShips)) assert.ok(spawned.enemyShips[ship] >= count * 2);
  assert.ok(scaleRewardShape(definition.rewards, 2).metal >= definition.rewards.metal * 2 - 1);
});

test('civilian ships add no strength', () => {
  assert.equal(fleetStrength({ seed_ark: 10 }), 0);
  assert.ok(fleetStrength({ spark: 1 }) > 0);
});

test('a nest sits at its tier distance from home, and a new generation can move it', () => {
  const home = { system_x: 10, system_y: -4 };
  for (const definition of PIRATE_NEST_TIERS) {
    const position = nestPosition(home, 'empire-1', definition.tier, 1);
    assert.equal(Math.abs(position.systemX - 10) + Math.abs(position.systemY + 4), definition.distance);
    assert.deepEqual(nestPosition(home, 'empire-1', definition.tier, 1), position, 'the same inputs give the same place');
  }
});

test('risk follows the win chance, and a strong fleet beats the first nest', () => {
  assert.equal(riskLabel(0.9), 'low');
  assert.equal(riskLabel(0.6), 'medium');
  assert.equal(riskLabel(0.3), 'high');
  assert.equal(riskLabel(0.1), 'extreme');
  const enemy = nestTier(1).enemyShips;
  assert.equal(raidWinChance({}, enemy), 0);
  assert.equal(raidWinChance({ bastion: 10 }, enemy), 1);
  assert.equal(riskLabel(raidWinChance({ bastion: 10 }, enemy)), 'low');
});

test('a won raid pays in full and clears the nest; a lost raid pays nothing and leaves pirates', () => {
  const won = evaluateRaid({ ships: { bastion: 10 }, enemyShips: nestTier(1).enemyShips, seed: 42 });
  assert.equal(won.battleOutcome, 'attacker_won');
  assert.equal(won.rewardFactor, 1);
  assert.equal(won.cleared, true);
  const lost = evaluateRaid({ ships: { spark: 1 }, enemyShips: nestTier(5).enemyShips, seed: 42 });
  assert.equal(lost.success, false);
  assert.equal(lost.rewardFactor, 0);
  assert.equal(lost.cleared, false);
  assert.ok(Object.keys(lost.enemyLeft).length > 0);
});

test('raids are wired in as PvE: worker, claims, power score, and no protection check', async () => {
  const [worker, server, raids, combat, game, invariants, wreckage] = await Promise.all(
    ['src/worker.js', 'src/server.js', 'src/pirate-raids.js', 'src/combat.js', 'src/game.js', 'src/invariants.js', 'src/wreckage.js'].map(read)
  );
  assert.match(worker, /processDuePirateRaids\(client, 25, isolated\)/);
  assert.match(server, /\/api\/pirates/);
  assert.doesNotMatch(raids, /pvp_protection_until/, 'a raid neither checks nor ends PvP protection');
  const powerScore = await read('migrations/034_power_score.sql');
  assert.match(powerScore, /FROM pirate_raids pr[\s\S]*?pr\.owner_empire_id=e\.id AND pr\.status='active'/, 'ships on raids count toward power');
  assert.doesNotMatch(combat, /FROM pirate_raids pr/, 'combat.js reads the one shared score');
  assert.match(game, /'pirate_raid_reward_claims'/);
  assert.match(invariants, /'pirate_raid_reward_claims'/);
  assert.match(wreckage, /'pirate_raid'/);
});
