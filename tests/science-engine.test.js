// Plan item Y3: the science path's pure rules. Science is research: side technologies and the science chain open at
// research levels, and side technologies give options, not power.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as scienceEngine from '../src/science-engine.js';
import { TECHNOLOGIES } from '../src/catalog.js';

const {
  SCIENCE_CHAIN_REQUIREMENT, SIDE_TECHS, SIDE_TECH_STATS, meetsResearch, researchLevelTotal, scaleCost, scienceChainUnlocked,
  scienceTitle, sideTechFactors, sideTechTradeOff, sideTechUnlocked
} = scienceEngine;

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

test('each side technology and the science chain open at a level of a real technology', () => {
  for (const tech of Object.values(SIDE_TECHS)) {
    assert.ok(TECHNOLOGIES[tech.requires.technology], `${tech.key} needs a known technology`);
    assert.ok(tech.requires.level >= 1);
    assert.equal(sideTechUnlocked(tech.key, {}), false);
    assert.equal(sideTechUnlocked(tech.key, { [tech.requires.technology]: tech.requires.level - 1 }), false);
    assert.equal(sideTechUnlocked(tech.key, { [tech.requires.technology]: tech.requires.level }), true);
  }
  assert.equal(sideTechUnlocked('warp_cheat', { alloy_science: 99 }), false);
  assert.ok(TECHNOLOGIES[SCIENCE_CHAIN_REQUIREMENT.technology]);
  assert.equal(scienceChainUnlocked({}), false);
  assert.equal(scienceChainUnlocked({ [SCIENCE_CHAIN_REQUIREMENT.technology]: SCIENCE_CHAIN_REQUIREMENT.level }), true);
  assert.equal(meetsResearch({ technology: 'star_atlas', level: 2 }, { star_atlas: 3 }), true);
});

test('science titles grow with research levels across the tree', () => {
  assert.equal(researchLevelTotal({ alloy_science: 3, star_atlas: 2, bogus: -4 }), 5);
  assert.equal(scienceTitle(0).key, 'surveyor');
  assert.equal(scienceTitle(4).key, 'observer');
  assert.equal(scienceTitle(10).key, 'archivist');
  assert.equal(scienceTitle(18).key, 'luminary');
  assert.equal(scienceTitle(18).next, null);
  assert.equal(scienceTitle(1).next.key, 'observer');
});

test('no anomaly rules are left in the science path', () => {
  const names = Object.keys(scienceEngine);
  assert.equal(names.some((name) => /anomal|phenomen|protocol|experiment|scan|atlas/i.test(name)), false, names.join(', '));
});
