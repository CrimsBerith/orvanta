import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLIANCE_DUTIES, BARGAIN_REPUTATION_LOSS, BREAK_COOLDOWN_HOURS, BREAK_REPUTATION_LOSS, CHARTER_STAGES, ENVOY_TARGETS, ENVOY_TITLES,
  MAX_BARGAIN_ROUNDS, TREATY_DAYS, TREATY_TYPES, bargainChance, bargainRound, breakPenalty, charterProgress, dutyForPath, envoySeconds,
  envoyTitle, npcTemper, openingTribute, surveyReputation, tributeRange
} from '../src/diplomacy-engine.js';
import { EMPIRE_PATHS } from '../src/empire-level.js';
import { STARTER_NPC_HANDLES } from '../src/npc-roster.js';
import { convoyRisk } from '../src/trade-engine.js';
import { runEconomySimulation } from '../src/economy-sim.js';

test('an envoy can visit each starter NPC and no round trip takes over 30 minutes', () => {
  assert.deepEqual(Object.keys(ENVOY_TARGETS).sort((a, b) => a.localeCompare(b)), [...STARTER_NPC_HANDLES].sort((a, b) => a.localeCompare(b)));
  for (const handle of STARTER_NPC_HANDLES) {
    const seconds = envoySeconds(handle);
    assert.ok(seconds > 0 && seconds <= 30 * 60, `${handle} ${seconds}s`);
  }
  assert.throws(() => envoySeconds('drift_pirates'));
});

test('three treaty types: non-aggression, trade and research sharing', () => {
  assert.deepEqual(Object.values(TREATY_TYPES).map((type) => type.kind).sort((a, b) => a.localeCompare(b)), ['non_aggression', 'research', 'trade']);
});

test('the opening tribute stays inside the range shown before the envoy leaves, and better standing asks less', () => {
  for (const type of Object.keys(TREATY_TYPES)) {
    for (const days of Object.keys(TREATY_DAYS)) {
      for (let tier = 1; tier <= 5; tier += 1) {
        const range = tributeRange({ type, days, tier });
        for (let seed = 1; seed <= 200; seed += 1) {
          const tribute = openingTribute({ type, days, tier, seed });
          assert.ok(tribute >= range.low && tribute <= range.high, `${type} ${days}d tier ${tier} seed ${seed}: ${tribute}`);
        }
      }
      assert.ok(tributeRange({ type, days, tier: 5 }).high < tributeRange({ type, days, tier: 1 }).low * 1.15);
      assert.ok(openingTribute({ type, days, tier: 4, seed: 9 }) < openingTribute({ type, days, tier: 1, seed: 9 }));
    }
  }
  assert.equal(npcTemper(77), npcTemper(77), 'the temper comes from the seed');
});

test('bargaining is decided by the seed, runs at most two rounds and costs at most one standing point a round', () => {
  let wins = 0;
  for (let seed = 1; seed <= 500; seed += 1) {
    const first = bargainRound({ tribute: 3000, round: 1, tier: 1, seed });
    assert.deepEqual(first, bargainRound({ tribute: 3000, round: 1, tier: 1, seed }));
    assert.equal(first.tribute, first.success ? 2550 : 3150);
    assert.equal(first.reputationLoss, first.success ? 0 : BARGAIN_REPUTATION_LOSS);
    if (first.success) wins += 1;
  }
  assert.ok(Math.abs(wins / 500 - bargainChance(1, 1)) < 0.08, `first-round wins ${wins}/500`);
  assert.ok(bargainChance(2, 1) < bargainChance(1, 1));
  assert.ok(bargainChance(1, 5) > bargainChance(1, 1));
  assert.throws(() => bargainRound({ tribute: 3000, round: MAX_BARGAIN_ROUNDS + 1, tier: 1, seed: 1 }));
});

test('breaking a treaty costs a fixed, written amount whatever the treaty', () => {
  assert.deepEqual(breakPenalty(), { reputationLoss: BREAK_REPUTATION_LOSS, cooldownHours: BREAK_COOLDOWN_HOURS, tributeRefunded: false });
  assert.ok(BREAK_REPUTATION_LOSS <= 10, 'the standing lost stays small next to the -100..100 scale');
  assert.ok(BREAK_COOLDOWN_HOURS <= 48);
});

test('a Shared Survey Compact pays one standing point per full day held', () => {
  const day = 86_400_000;
  assert.equal(surveyReputation(0, 7 * day), 7);
  assert.equal(surveyReputation(0, 2.9 * day), 2);
  assert.equal(surveyReputation(5 * day, 0), 0);
});

test('a Quiet Lanes Accord halves convoy risk', () => {
  const plain = convoyRisk({ distance: 12, margin: 0.4, cargoValue: 8000 });
  const safe = convoyRisk({ distance: 12, margin: 0.4, cargoValue: 8000, safeLane: true });
  assert.ok(Math.abs(safe - plain / 2) <= 0.001, `${plain} -> ${safe}`);
});

test('envoy titles open treaty slots in order and only the last adds a banner', () => {
  assert.equal(envoyTitle(0).key, 'attache');
  assert.equal(envoyTitle(0).treatySlots, 1);
  assert.equal(envoyTitle(3).key, 'envoy');
  assert.equal(envoyTitle(99).key, 'plenipotentiary');
  assert.equal(envoyTitle(99).next, null);
  const slots = ENVOY_TITLES.map((title) => title.treatySlots);
  assert.deepEqual(slots, [...slots].sort((a, b) => a - b));
  assert.deepEqual(ENVOY_TITLES.filter((title) => title.banner).map((title) => title.key), ['plenipotentiary']);
});

test('every alliance duty feeds a real Empire path, one duty per path', () => {
  const paths = Object.values(ALLIANCE_DUTIES).map((duty) => duty.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const path of paths) {
    assert.ok(EMPIRE_PATHS.includes(path));
    assert.equal(dutyForPath(path).path, path);
  }
  assert.equal(dutyForPath('diplomacy'), null);
});

test('the charter raises one banner per stage and reports the next target', () => {
  assert.deepEqual(charterProgress(0), { points: 0, stage: 0, banner: null, bannerName: null, next: { stage: 1, points: CHARTER_STAGES[0].points, name: CHARTER_STAGES[0].name } });
  assert.equal(charterProgress(CHARTER_STAGES[1].points).stage, 2);
  const done = charterProgress(CHARTER_STAGES.at(-1).points + 1);
  assert.equal(done.stage, CHARTER_STAGES.length);
  assert.equal(done.banner, CHARTER_STAGES.at(-1).banner);
  assert.equal(done.next, null);
});

test('a lone diplomat bot reaches every Empire unlock within 14 days and signs treaties on the way', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  const diplomat = report.results.find((result) => result.profile === 'diplomat');
  assert.ok(diplomat.days.find((day) => day.empireLevel >= 10), 'diplomat reaches level 10');
  assert.ok(diplomat.totals.treaties >= 3, `treaties signed: ${diplomat.totals.treaties}`);
  assert.ok(diplomat.days.at(-1).xp.diplomacy > 0);
  assert.ok(diplomat.days.slice(0, 7).every((day) => day.maxWaitSeconds <= 30 * 60), 'no first-week wait over 30 minutes');
});
