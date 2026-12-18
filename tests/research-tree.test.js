import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BUILDINGS as BUILDING_CATALOG, TECHNOLOGIES } from '../src/catalog.js';
import { MOON_BUILDINGS } from '../src/moon-game.js';
import { astrophysicsColonyRights, astrophysicsSlotRange } from '../src/planet-fields.js';
import { calcProductionRates, expeditionDuration, expeditionFuel, researchDuration } from '../src/economy.js';
import {
  RESEARCH_BRANCHES, TECH_EFFECTS, TECH_UNLOCKS, researchTree, scaleExpeditionReward, shipBuildTimeMultiplier, techEffect
} from '../src/research-tree.js';

const BUILDINGS = [
  { building_key: 'deep_bore', level: 5 }, { building_key: 'nanite_hive', level: 5 }, { building_key: 'star_siphon', level: 5 },
  { building_key: 'memory_core', level: 5 }, { building_key: 'energy_core', level: 10 }
];
const rates = (techLevels) => calcProductionRates({ buildings: BUILDINGS, planetType: 'terran', techLevels }).ratesPerHour;

test('the tree has five branches and every branch holds at least one technology', () => {
  assert.deepEqual(Object.keys(RESEARCH_BRANCHES), ['industry', 'quantum', 'military', 'exploration', 'ai']);
  for (const branch of researchTree()) assert.ok(branch.technologies.length >= 1, `${branch.branch} is empty`);
  for (const [key, tech] of Object.entries(TECHNOLOGIES)) {
    assert.ok(RESEARCH_BRANCHES[tech.branch], `${key} has no branch`);
    assert.ok(TECH_EFFECTS[key] || TECH_UNLOCKS[key], `${key} has no passive effect or gameplay unlock`);
  }
});

test('unlock technologies gate their corresponding systems and structures', () => {
  assert.deepEqual(TECH_UNLOCKS.energy_technology, { kind: 'building', key: 'terraformer', level: 12 });
  assert.equal(BUILDING_CATALOG.terraformer.requirements.energy_technology, 12);
  assert.deepEqual(TECH_UNLOCKS.astrophysics, { kind: 'colonies', minimumLevel: 1 });
  assert.equal(astrophysicsColonyRights(1), 1);
  assert.deepEqual(astrophysicsSlotRange(1), { min: 4, max: 12 });
  assert.deepEqual(TECH_UNLOCKS.hyperspace_technology, { kind: 'moon_building', key: 'jump_gate', level: 7 });
  assert.equal(MOON_BUILDINGS.jump_gate.requirements.hyperspace_technology, 7);
});

test('the four technologies that did nothing now change the game', () => {
  const base = rates({});
  assert.ok(rates({ quantum_mind: 3 }).data > base.data, 'Quantum Mind raises data');
  assert.ok(researchDuration(720, 0, 3, { quantum_mind: 3 }) < researchDuration(720, 0, 3), 'Quantum Mind speeds research');
  assert.ok(rates({ plasma_containment: 3 }).plasma > base.plasma, 'Plasma Containment raises plasma');
  assert.ok(expeditionFuel(2, { plasma_containment: 3 }) < expeditionFuel(2), 'Plasma Containment saves fuel');
  assert.ok(expeditionDuration(180, 'spark', 1, { star_atlas: 2 }) < expeditionDuration(180, 'spark', 1), 'Star Atlas shortens expeditions');
  assert.ok(scaleExpeditionReward({ data: 100 }, { far_listening: 2 }).data > 100, 'Far Listening raises rewards');
});

test('the two new branches have their own effect', () => {
  const base = rates({});
  const ai = rates({ overseer_ai: 5 });
  for (const key of ['metal', 'nanite', 'plasma', 'data']) assert.ok(ai[key] > base[key], `Overseer AI raises ${key}`);
  assert.ok(Math.abs(ai.metal / base.metal - 1.05) < 0.001);
  assert.equal(shipBuildTimeMultiplier({ drydock_doctrine: 4 }), 0.88);
});

test('every effect stops at its ceiling and ignores bad levels', () => {
  for (const [key, effects] of Object.entries(TECH_EFFECTS)) {
    for (const [effect, [, ceiling]] of Object.entries(effects)) {
      assert.equal(techEffect({ [key]: 500 }, key, effect), ceiling, `${key}.${effect}`);
      assert.equal(techEffect({ [key]: -3 }, key, effect), 0);
      assert.equal(techEffect({ [key]: 'x' }, key, effect), 0);
    }
  }
  assert.equal(techEffect({}, 'nope', 'metalOutput'), 0);
});

test('rewards stay whole numbers and no technology changes the old defaults', () => {
  assert.deepEqual(scaleExpeditionReward({ metal: 180, data: 90 }, { far_listening: 1 }), { metal: 187, data: 93 });
  assert.equal(expeditionFuel(1), 40);
  assert.equal(expeditionDuration(90, 'spark', 1), 90);
  assert.equal(shipBuildTimeMultiplier({}), 1);
});

test('the research screen lists every technology', async () => {
  const html = await clientSource();
  const branchLine = html.split('\n').find((line) => line.startsWith('const researchBranches='));
  for (const key of Object.keys(TECHNOLOGIES)) assert.ok(branchLine.includes(`${key}:`), `${key} missing from the research screen`);
});
