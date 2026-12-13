// Plan item Y3: the science path's pure rules. Side technologies give options, not power; an experiment's result
// comes only from its hidden seed and the protocol, and the player's view never carries the seed or an early result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANOMALY_CLASSES, EXPEDITION_ANOMALIES, PHENOMENA, PROTOCOLS, QUALITIES, SIDE_TECHS, SIDE_TECH_STATS, experimentResult,
  protocolOdds, publicExperiment, scaleCost, scanClass, scienceRoll, scienceTitle, sideTechFactors, sideTechTradeOff
} from '../src/science-engine.js';

test('no side technology is a straight gain: each trades one figure for another', () => {
  for (const tech of Object.values(SIDE_TECHS)) {
    const factors = Object.values(tech.factors);
    assert.equal(factors.length, 2, `${tech.key} pairs two figures`);
    assert.ok(factors.some((factor) => factor < 1) && factors.some((factor) => factor > 1), `${tech.key} gives and takes`);
    assert.ok(sideTechTradeOff(tech.key) >= 1 - 1e-9, `${tech.key} comes out at ${sideTechTradeOff(tech.key)}`);
    for (const stat of Object.keys(tech.factors)) assert.ok(SIDE_TECH_STATS.includes(stat));
  }
  assert.deepEqual(sideTechFactors([]), Object.fromEntries(SIDE_TECH_STATS.map((stat) => [stat, 1])));
  const all = sideTechFactors(Object.keys(SIDE_TECHS));
  assert.ok(all.expeditionFuel * all.expeditionTime >= 1 - 1e-9);
  assert.ok(all.buildingCost * all.buildingTime >= 1 - 1e-9);
  assert.ok(all.convoyRisk * all.convoyTime >= 1 - 1e-9);
  assert.deepEqual(sideTechFactors(['unknown']), sideTechFactors([]));
});

test('a cheaper build rounds its cost up, so rounding never adds to the cut', () => {
  const costs = { metal: 101, nanite: 55, plasma: 0, data: 0 };
  const cut = scaleCost(costs, SIDE_TECHS.patient_foundry.factors.buildingCost);
  for (const key of Object.keys(costs)) assert.ok(cut[key] >= costs[key] * 0.9 && cut[key] <= costs[key]);
});

test('an experiment result is drawn from its seed and protocol alone', () => {
  for (const seed of [1, 77, 4242, 1999999999]) {
    const first = experimentResult({ anomalyClass: 'stable', protocol: 'push', seed });
    assert.deepEqual(first, experimentResult({ anomalyClass: 'stable', protocol: 'push', seed }));
  }
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed += 1) {
    const result = experimentResult({ anomalyClass: 'volatile', protocol: 'steady', seed });
    assert.notEqual(result.quality, 'failed', 'the steady protocol never fails');
    assert.equal(PHENOMENA.find((entry) => entry.key === result.phenomenon).anomalyClass, 'volatile', 'a class finds its own phenomena');
    seen.add(result.phenomenon);
  }
  assert.equal(seen.size, 4, 'every phenomenon of the class can be found');
  let failed = 0;
  for (let seed = 1; seed <= 1000; seed += 1) if (experimentResult({ anomalyClass: 'faint', protocol: 'push', seed }).quality === 'failed') failed += 1;
  assert.ok(failed > 180 && failed < 320, `about a quarter of pushed experiments fail (${failed})`);
  assert.throws(() => experimentResult({ anomalyClass: 'faint', protocol: 'reckless', seed: 1 }));
});

test('protocol odds add up and the pushed protocol finds more breakthroughs', () => {
  for (const key of Object.keys(PROTOCOLS)) {
    const odds = protocolOdds(key);
    assert.deepEqual(Object.keys(odds), QUALITIES);
    assert.ok(Math.abs(Object.values(odds).reduce((sum, value) => sum + value, 0) - 1) < 0.02);
  }
  assert.ok(protocolOdds('push').breakthrough > protocolOdds('steady').breakthrough);
  assert.equal(protocolOdds('steady').failed, 0);
});

test('the player view carries no seed and no result before the experiment is complete', () => {
  const now = new Date('2026-12-13T10:00:00Z');
  const row = {
    id: 'e1', anomaly_id: 'a1', anomaly_class: 'stable', phase: 'calibrating', protocol: null, data_cost: 160, seed: 123456,
    started_at: now.toISOString(), stage_completes_at: new Date(now.getTime() + 600_000).toISOString(), result: null
  };
  const calibrating = publicExperiment(row, now);
  assert.equal(calibrating.secondsLeft, 600);
  assert.doesNotMatch(JSON.stringify(calibrating), /seed|123456/);
  const deciding = publicExperiment({ ...row, phase: 'deciding', stage_completes_at: null }, now);
  assert.deepEqual(deciding.protocols.map((entry) => entry.key), ['steady', 'push']);
  assert.equal(deciding.result, undefined);
  const resolving = publicExperiment({ ...row, phase: 'resolving', protocol: 'push' }, now);
  assert.equal(resolving.result, undefined);
  assert.doesNotMatch(JSON.stringify(resolving), /seed|123456/);
  const done = publicExperiment({ ...row, phase: 'complete', result: { quality: 'major', phenomenon: 'cinder_halo' } }, now);
  assert.equal(done.result.quality, 'major');
});

test('twelve phenomena, four per class, every yield kind in each class and one plan per side technology', () => {
  assert.equal(PHENOMENA.length, 12);
  for (const classKey of Object.keys(ANOMALY_CLASSES)) {
    const pool = PHENOMENA.filter((entry) => entry.anomalyClass === classKey);
    assert.equal(pool.length, 4);
    assert.deepEqual([...new Set(pool.map((entry) => entry.yield))].sort((a, b) => a.localeCompare(b)), ['chain', 'plan', 'weakness']);
  }
  const plans = PHENOMENA.filter((entry) => entry.yield === 'plan').map((entry) => entry.techKey).sort((a, b) => a.localeCompare(b));
  assert.deepEqual(plans, Object.keys(SIDE_TECHS).sort((a, b) => a.localeCompare(b)));
});

test('no science wait in the first week runs over 30 minutes; scans find every class', () => {
  for (const anomalyClass of Object.values(ANOMALY_CLASSES)) assert.ok(anomalyClass.stageSeconds <= 1800);
  const classes = new Set();
  for (let seed = 1; seed <= 200; seed += 1) classes.add(scanClass(seed));
  assert.deepEqual([...classes].sort((a, b) => a.localeCompare(b)), ['faint', 'stable', 'volatile']);
  assert.deepEqual(Object.values(EXPEDITION_ANOMALIES).sort((a, b) => a.localeCompare(b)), ['faint', 'stable', 'volatile']);
  assert.ok(scienceRoll(5, 'a') >= 0 && scienceRoll(5, 'a') < 1);
});

test('science titles grow with atlas entries', () => {
  assert.equal(scienceTitle(0).key, 'surveyor');
  assert.equal(scienceTitle(2).key, 'observer');
  assert.equal(scienceTitle(5).key, 'archivist');
  assert.equal(scienceTitle(12).key, 'luminary');
  assert.equal(scienceTitle(12).next, null);
  assert.equal(scienceTitle(1).next.key, 'observer');
});
