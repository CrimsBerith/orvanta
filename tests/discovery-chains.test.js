// Plan item D1: the discovery chains' rules. Six chains, two per starter NPC, three to five steps each; every
// event and bold answer comes from the hidden seed and is repeatable; the public view never carries the seed or
// a draw that has not been revealed yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_NPC_HANDLES } from '../src/npc-roster.js';
import {
  BOLD_FAILURE_MULTIPLIER, BOLD_SUCCESS_MULTIPLIER, CHAIN_TIERS, DISCOVERY_CHAINS, FINALE_MULTIPLIER,
  boldSucceeds, chainEvent, chainRoll, chainUnlocked, publicChain, stepOutcome
} from '../src/discovery-chains.js';

test('seven chains: two per starter NPC plus one that research opens, three to five steps, each with an artifact', () => {
  assert.equal(DISCOVERY_CHAINS.length, 7);
  assert.equal(new Set(DISCOVERY_CHAINS.map((chain) => chain.key)).size, 7);
  const npcChains = DISCOVERY_CHAINS.filter((chain) => !chain.requires);
  for (const npc of STARTER_NPC_HANDLES) {
    const own = npcChains.filter((chain) => chain.npc === npc);
    assert.equal(own.length, 2, `${npc} tells two chains`);
    assert.deepEqual(own.map((chain) => chain.tier).sort(), [1, 2], `${npc} has one early and one later chain`);
  }
  assert.deepEqual(DISCOVERY_CHAINS.filter((chain) => chain.requires).map((chain) => [chain.key, chain.requires]), [['hollow_star', 'science']]);
  for (const chain of DISCOVERY_CHAINS) {
    assert.ok(chain.steps.length >= 3 && chain.steps.length <= 5, `${chain.key} has ${chain.steps.length} steps`);
    assert.ok(chain.artifact.key && chain.artifact.name && chain.artifact.effect);
    for (const step of chain.steps) {
      assert.ok(step.title && step.briefing && step.seconds > 0);
      assert.ok(step.events.length >= 2 && step.events.every((event) => event.weight > 0 && event.mult > 0 && event.text));
      assert.ok(step.careful.label && step.careful.text);
      assert.ok(step.bold.chance > 0 && step.bold.chance < 1 && step.bold.success && step.bold.failure);
    }
  }
  assert.equal(new Set(DISCOVERY_CHAINS.map((chain) => chain.artifact.key)).size, 7, 'every chain has its own artifact');
});

test('the early chains are open from the start, the later ones at their tier level, the science chain after Star Atlas research', () => {
  for (const chain of DISCOVERY_CHAINS.filter((item) => !item.requires)) {
    assert.equal(chainUnlocked(chain, CHAIN_TIERS[chain.tier].level), true);
    assert.equal(chainUnlocked(chain, CHAIN_TIERS[chain.tier].level - 1), chain.tier === 1 ? true : false);
  }
  assert.equal(chainUnlocked(DISCOVERY_CHAINS[0], 1), true);
  const science = DISCOVERY_CHAINS.find((chain) => chain.key === 'hollow_star');
  assert.equal(chainUnlocked(science, 10), false);
  assert.equal(chainUnlocked(science, 1, { scienceChainOpen: true }), true);
});

test('draws are repeatable from the seed, independent per step, and follow the event weights', () => {
  const chain = DISCOVERY_CHAINS[0];
  assert.equal(chainEvent(chain, 0, 12345).key, chainEvent(chain, 0, 12345).key);
  assert.equal(boldSucceeds(chain, 1, 999), boldSucceeds(chain, 1, 999));
  assert.notEqual(chainRoll(42, 0, 1), chainRoll(42, 1, 1), 'steps draw differently');
  assert.notEqual(chainRoll(42, 0, 1), chainRoll(42, 0, 2), 'the event and the bold answer draw differently');
  const counts = {};
  const runs = 20_000;
  for (let seed = 1; seed <= runs; seed += 1) {
    const key = chainEvent(chain, 0, seed * 7919).key;
    counts[key] = (counts[key] || 0) + 1;
  }
  const total = chain.steps[0].events.reduce((sum, event) => sum + event.weight, 0);
  for (const event of chain.steps[0].events) {
    const share = counts[event.key] / runs;
    assert.ok(Math.abs(share - event.weight / total) < 0.02, `${event.key}: ${share}`);
  }
  let wins = 0;
  for (let seed = 1; seed <= runs; seed += 1) if (boldSucceeds(chain, 0, seed * 104729)) wins += 1;
  assert.ok(Math.abs(wins / runs - chain.steps[0].bold.chance) < 0.02, `bold works ${wins / runs} of the time`);
});

test('a step pays the tier reward times the event and the answer, and the last step pays double with the artifact', () => {
  const chain = DISCOVERY_CHAINS.find((item) => item.tier === 1);
  const seed = 777;
  const event = chainEvent(chain, 0, seed);
  const careful = stepOutcome(chain, 0, seed, 'careful');
  assert.equal(careful.success, null);
  assert.equal(careful.finale, false);
  assert.equal(careful.artifact, null);
  const base = CHAIN_TIERS[1].reward;
  assert.equal(careful.reward.metal, Math.round((base.metal * event.mult) / 10) * 10);
  const bold = stepOutcome(chain, 0, seed, 'bold');
  const factor = bold.success ? BOLD_SUCCESS_MULTIPLIER : BOLD_FAILURE_MULTIPLIER;
  assert.equal(bold.reward.metal, Math.round((base.metal * event.mult * factor) / 10) * 10);
  assert.equal(bold.text, bold.success ? chain.steps[0].bold.success : chain.steps[0].bold.failure);
  const last = chain.steps.length - 1;
  const finale = stepOutcome(chain, last, seed, 'careful');
  assert.equal(finale.finale, true);
  assert.deepEqual(finale.artifact, { ...chain.artifact });
  const lastEvent = chainEvent(chain, last, seed);
  assert.equal(finale.reward.metal, Math.round((base.metal * lastEvent.mult * FINALE_MULTIPLIER) / 10) * 10);
  assert.throws(() => stepOutcome(chain, 0, seed, 'reckless'));
});

test('every chain can be played end to end with either answer, and rewards are never negative', () => {
  for (const chain of DISCOVERY_CHAINS) {
    for (const choice of ['careful', 'bold']) {
      for (const seed of [1, 2, 3, 1_999_999_999]) {
        const outcomes = chain.steps.map((_, index) => stepOutcome(chain, index, seed, choice));
        assert.equal(outcomes.filter((outcome) => outcome.finale).length, 1);
        assert.ok(outcomes.at(-1).finale);
        for (const outcome of outcomes) assert.ok(Object.values(outcome.reward).every((value) => Number.isInteger(value) && value >= 0));
      }
    }
  }
});

test('the public view never carries the seed, and shows each draw only once it is revealed', () => {
  const chain = DISCOVERY_CHAINS[2];
  const seed = 1_234_567_891;
  const leaks = (view) => {
    const text = JSON.stringify(view);
    assert.doesNotMatch(text, /seed/i);
    assert.ok(!text.includes(String(seed)));
  };
  const available = publicChain(chain, null);
  assert.equal(available.status, 'available');
  leaks(available);

  const row = { id: 'x', empire_id: 'e', chain_key: chain.key, status: 'active', step: 0, phase: 'ready', seed: String(seed), history: [] };
  const ready = publicChain(chain, row);
  leaks(ready);
  assert.equal(ready.current.eventText, undefined);
  assert.equal(ready.current.choices, undefined);

  const now = new Date('2026-12-13T12:00:00Z');
  const traveling = publicChain(chain, { ...row, phase: 'traveling', leg_completes_at: new Date(now.getTime() + 90_000) }, { now });
  leaks(traveling);
  assert.equal(traveling.current.secondsLeft, 90);
  assert.equal(traveling.current.eventText, undefined, 'the event stays hidden while the scout is out');

  const event = chainEvent(chain, 0, seed);
  const deciding = publicChain(chain, { ...row, phase: 'deciding', event: { key: event.key, text: event.text } });
  leaks(deciding);
  assert.equal(deciding.current.eventText, event.text);
  assert.deepEqual(Object.keys(deciding.current.choices), ['careful', 'bold']);
  assert.equal(deciding.current.choices.bold.chance, chain.steps[0].bold.chance);
  const text = JSON.stringify(deciding);
  assert.ok(!text.includes(chain.steps[0].bold.success) && !text.includes(chain.steps[0].bold.failure), 'a bold answer\'s result shows only after it is chosen');

  const done = publicChain(chain, { ...row, status: 'done', step: chain.steps.length - 1, phase: null, artifact_key: chain.artifact.key, history: [{ step: 0, title: 't', eventText: 'e', choice: 'bold', success: true, text: 'won', reward: { metal: 1 }, planetId: 'p' }] });
  leaks(done);
  assert.equal(done.artifactKey, chain.artifact.key);
  assert.equal(done.history[0].planetId, undefined);
});
