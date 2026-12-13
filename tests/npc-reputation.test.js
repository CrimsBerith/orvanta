// Plan item D2: NPC reputation tiers. The score maps to five tiers, each tier gives something, the tier contracts
// are well formed, and the module plan opens at the top.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAIN_FINALE_REPUTATION, CHAIN_STEP_REPUTATION, MODULE_PLAN_TIER, NPC_MODULE_PLANS, REPUTATION_TIERS,
  discountedAmount, reputationView, tierForScore, tiersGained
} from '../src/npc-reputation.js';
import { NPC_CONTRACTS, contractMinTier, evaluateNpcContract, getNpcContractDefinitions } from '../src/npc-contract-catalog.js';
import { STARTER_NPC_HANDLES } from '../src/npc-roster.js';
import { DISCOVERY_CHAINS } from '../src/discovery-chains.js';

test('five tiers, rising thresholds, each tier gives more than the one before', () => {
  assert.equal(REPUTATION_TIERS.length, 5);
  REPUTATION_TIERS.forEach((tier, index) => {
    assert.equal(tier.tier, index + 1);
    if (index === 0) return;
    const prev = REPUTATION_TIERS[index - 1];
    assert.ok(tier.minScore > prev.minScore, `${tier.key} needs more score`);
    assert.ok(tier.marketDiscount >= prev.marketDiscount && tier.extraDailyRuns >= prev.extraDailyRuns);
    const opensContract = Object.values(NPC_CONTRACTS).some((contract) => contractMinTier(contract) === tier.tier);
    const gives = tier.marketDiscount > prev.marketDiscount || tier.extraDailyRuns > prev.extraDailyRuns || opensContract || tier.tier === MODULE_PLAN_TIER;
    assert.ok(gives, `tier ${tier.tier} opens something`);
  });
});

test('scores map to tiers, and only upward crossings count as reached', () => {
  assert.equal(tierForScore(-100).tier, 1);
  assert.equal(tierForScore(9).tier, 1);
  assert.equal(tierForScore(10).tier, 2);
  assert.equal(tierForScore(35).tier, 3);
  assert.equal(tierForScore(59).tier, 3);
  assert.equal(tierForScore(85).tier, 5);
  assert.equal(tierForScore(500).tier, 5, 'scores are clamped');
  assert.deepEqual(tiersGained(5, 40), [2, 3]);
  assert.deepEqual(tiersGained(40, 5), []);
  assert.deepEqual(tiersGained(12, 20), []);
  assert.deepEqual(tiersGained(-50, 100), [2, 3, 4, 5]);
});

test('discounts round up and never make a lot free', () => {
  assert.equal(discountedAmount(100, 0), 100);
  assert.equal(discountedAmount(100, 0.06), 94);
  assert.equal(discountedAmount(101, 0.12), 89);
  assert.equal(discountedAmount(1, 0.12), 1);
  assert.equal(discountedAmount(0, 0.12), 0);
  assert.equal(discountedAmount(100, 5), 50, 'a broken rate is capped');
});

test('the view shows progress to the next tier and the module plan once earned', () => {
  const fresh = reputationView('asterion_compact', 0);
  assert.equal(fresh.tier, 1);
  assert.deepEqual(fresh.nextTier, { tier: 2, name: 'Contact', minScore: 10 });
  assert.equal(fresh.progress, 0);
  assert.equal(fresh.modulePlan.unlocked, false);
  const mid = reputationView('helion_exchange', 47);
  assert.equal(mid.tier, 3);
  assert.equal(mid.progress, 0.48);
  assert.equal(mid.marketDiscount, 0.06);
  const top = reputationView('veyra_survey_union', 90);
  assert.equal(top.nextTier, null);
  assert.equal(top.progress, 1);
  assert.equal(top.modulePlan.unlocked, true);
  assert.equal(reputationView('veyra_survey_union', 40, { planEarned: true }).modulePlan.unlocked, true, 'a plan stays after a fall');
  for (const handle of STARTER_NPC_HANDLES) assert.ok(NPC_MODULE_PLANS[handle], `${handle} has a module plan`);
});

test('every NPC has a tier-3 contract that is well formed and resolves', () => {
  const definitions = getNpcContractDefinitions();
  for (const handle of STARTER_NPC_HANDLES) {
    const tiered = definitions.filter((contract) => contract.npcHandle === handle && contract.minTier === 3);
    assert.equal(tiered.length, 1, `${handle} has one tier-3 contract`);
    const [contract] = tiered;
    assert.ok(contract.rewards.metal + contract.rewards.nanite > 0 && contract.relationGain >= 5);
    if (!Object.keys(contract.enemyShips).length) {
      assert.equal(contract.outcomes.reduce((sum, item) => sum + item.weight, 0), 100);
    }
    const ships = Object.fromEntries(Object.entries(contract.minimumShips).map(([key, n]) => [key, n * 3]));
    const result = evaluateNpcContract(contract.key, { ships, seed: 4242 });
    assert.deepEqual(evaluateNpcContract(contract.key, { ships, seed: 4242 }), result, 'deterministic per seed');
  }
  assert.equal(definitions.filter((contract) => contract.minTier === 1).length, 6, 'the starter contracts stay open');
});

test('a whole chain moves its NPC at least one tier', () => {
  for (const chain of DISCOVERY_CHAINS) {
    const gain = CHAIN_STEP_REPUTATION * chain.steps.length + CHAIN_FINALE_REPUTATION;
    assert.ok(tiersGained(0, gain).length >= 1, `${chain.key} gives ${gain}`);
  }
});
