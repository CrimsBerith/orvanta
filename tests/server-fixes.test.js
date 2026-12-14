// Unit tests for the server correctness fixes K3, Y4, O2, D7, D8 and D13 (pure functions only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { guideCapSeconds } from '../src/guide.js';
import { CHAIN_TIERS, DISCOVERY_CHAINS, stepMaxReward, stepOutcome } from '../src/discovery-chains.js';
import { playerTradeRatioAllowed } from '../src/social.js';
import { applyResourceGrant, buildingCost, researchCost } from '../src/economy.js';
import { peaceEntryCheck } from '../src/peace-mode.js';
import { PROTECTION_POWER_THRESHOLD } from '../src/protection.js';

test('K3: guide caps ignore prototype keys such as constructor or toString', () => {
  assert.equal(guideCapSeconds(0, 'building', 'deep_bore'), 60);
  for (const key of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.equal(guideCapSeconds(0, 'building', key), null, `building ${key}`);
    assert.equal(guideCapSeconds(3, 'contract', key), null, `contract ${key}`);
    assert.equal(guideCapSeconds(0, key, 'deep_bore'), null, `action ${key}`);
  }
});

test('Y4: the most a step can pay bounds every drawn outcome and does not depend on the bold draw', () => {
  for (const definition of DISCOVERY_CHAINS) {
    for (let stepIndex = 0; stepIndex < definition.steps.length; stepIndex += 1) {
      for (let seed = 1; seed <= 40; seed += 1) {
        const careful = stepMaxReward(definition, stepIndex, seed, 'careful');
        const bold = stepMaxReward(definition, stepIndex, seed, 'bold');
        for (const [choice, max] of [['careful', careful], ['bold', bold]]) {
          const drawn = stepOutcome(definition, stepIndex, seed, choice).reward;
          for (const key of Object.keys(CHAIN_TIERS[definition.tier].reward)) assert.ok(drawn[key] <= max[key], `${definition.key} ${stepIndex} ${seed} ${choice} ${key}`);
        }
        // The bound for bold is the bold success amount, whether or not this seed succeeds.
        const success = [stepOutcome(definition, stepIndex, seed, 'bold')].find((outcome) => outcome.success);
        if (success) assert.deepEqual(bold, success.reward);
      }
    }
  }
});

test('O2: player trades stay within a band of 1/3x to 3x of reference value', () => {
  assert.equal(playerTradeRatioAllowed('metal', 300, 'nanite', 200), true);
  assert.equal(playerTradeRatioAllowed('metal', 300, 'data', 100), true);
  assert.equal(playerTradeRatioAllowed('metal', 1, 'data', 1000), false, 'a gift to an alt is refused');
  assert.equal(playerTradeRatioAllowed('data', 1000, 'metal', 1), false, 'a dump from an alt is refused');
});

test('D7: levels above 100 or below 1 answer with a stable HTTP error', () => {
  assert.throws(() => buildingCost({ metal: 10 }, 101), (error) => error.status === 409 && error.code === 'MAX_LEVEL');
  assert.throws(() => researchCost({ data: 10 }, 101), (error) => error.status === 409 && error.code === 'MAX_LEVEL');
  assert.throws(() => buildingCost({ metal: 10 }, 0), (error) => error.status === 400 && error.code === 'INVALID_LEVEL');
  assert.ok(buildingCost({ metal: 10 }, 100).metal > 0);
});

test('D8: an empire that outgrew protection may enter peace mode before the protection date', () => {
  const protectionUntil = new Date(Date.now() + 3 * 86_400_000).toISOString();
  assert.equal(peaceEntryCheck({ protectionUntil, powerScore: 0 }).reason, 'STILL_PROTECTED');
  assert.equal(peaceEntryCheck({ protectionUntil, powerScore: PROTECTION_POWER_THRESHOLD + 1 }).allowed, true);
});

test('D13: only the granted amount overflows; stock above capacity is kept and not claimed again', () => {
  const planet = { metal: 150, nanite: 40, plasma: 0, data: 0, metal_capacity: 100, nanite_capacity: 50, plasma_capacity: 10, data_capacity: 10 };
  const { resources, overflow } = applyResourceGrant(planet, { metal: 30, nanite: 30, plasma: 5 });
  assert.deepEqual(resources, { metal: 150, nanite: 50, plasma: 5, data: 0 });
  assert.deepEqual(overflow, { metal: 30, nanite: 20, plasma: 0, data: 0 });
});
