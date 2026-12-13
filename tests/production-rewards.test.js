// Unit tests for plan item D4: rewards tied to the planet's production.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REWARD_FLOOR_RATES, REWARD_MULTIPLIER_MAX, REWARD_MULTIPLIER_MIN,
  clampRewardMultiplier, hourlyOutputValue, productionReward
} from '../src/production-rewards.js';
import { EXPEDITION_TYPES } from '../src/catalog.js';
import { NPC_CONTRACTS } from '../src/npc-contract-catalog.js';

const shape = { metal: 100, nanite: 50, plasma: 0, data: 0 };

test('the multiplier stays between 1.5 and 3', () => {
  assert.equal(clampRewardMultiplier(1), REWARD_MULTIPLIER_MIN);
  assert.equal(clampRewardMultiplier(9), REWARD_MULTIPLIER_MAX);
  assert.equal(clampRewardMultiplier(2.25), 2.25);
  assert.equal(clampRewardMultiplier('x'), REWARD_MULTIPLIER_MIN);
});

test('a planet below a new planet\'s output is valued as a new planet', () => {
  assert.equal(hourlyOutputValue({}), hourlyOutputValue(REWARD_FLOOR_RATES));
  assert.ok(hourlyOutputValue({ metal: 10000 }) > hourlyOutputValue({}));
});

test('the fixed reward is the floor', () => {
  assert.deepEqual(productionReward(shape, 2, {}, 0), shape);
  assert.deepEqual(productionReward(shape, 2, {}, 1), shape);
});

test('the reward grows with output and time and keeps its mix', () => {
  const rates = { metal: 20000, nanite: 20000, plasma: 5000, data: 0 };
  const short = productionReward(shape, 2, rates, 600);
  const long = productionReward(shape, 2, rates, 1200);
  assert.ok(short.metal > shape.metal);
  assert.ok(long.metal > short.metal);
  assert.ok(Math.abs(short.metal / short.nanite - 2) < 0.01, 'two metal for each nanite, as in the shape');
  assert.equal(short.plasma, 0);
  const higher = productionReward(shape, 3, rates, 600);
  assert.ok(higher.metal > short.metal);
});

test('every expedition outcome and contract carries a multiplier in range', () => {
  for (const mission of Object.values(EXPEDITION_TYPES)) {
    for (const outcome of mission.outcomes) {
      assert.ok(outcome.hours >= REWARD_MULTIPLIER_MIN && outcome.hours <= REWARD_MULTIPLIER_MAX, outcome.key);
    }
  }
  for (const [key, contract] of Object.entries(NPC_CONTRACTS)) {
    assert.ok(contract.rewardHours >= REWARD_MULTIPLIER_MIN && contract.rewardHours <= REWARD_MULTIPLIER_MAX, key);
  }
});
