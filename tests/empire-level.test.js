// Plan item C1: the Empire Level, one shared level filled from three paths, and the unlocks that hang on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPIRE_PATHS, EMPIRE_UNLOCKS, EVENT_HOURS, LEVEL_XP, MAX_EMPIRE_LEVEL, OUTPUT_FLOOR_KE_PER_HOUR,
  attackFleetSlots, buildLines, colonyRightsForLevel, contractPath, empireLevelForXp, empireProgress,
  empireUnlocks, empireXpFor, empireXpForHours, expeditionHours, outputHours, queueSlots, resourceValue
} from '../src/empire-level.js';
import { runEconomySimulation } from '../src/economy-sim.js';

test('level thresholds rise, start at zero and cap at the highest level', () => {
  assert.equal(LEVEL_XP.length, MAX_EMPIRE_LEVEL);
  assert.equal(LEVEL_XP[0], 0);
  for (let index = 1; index < LEVEL_XP.length; index += 1) assert.ok(LEVEL_XP[index] > LEVEL_XP[index - 1], `level ${index + 1}`);
  assert.equal(empireLevelForXp(0), 1);
  assert.equal(empireLevelForXp(LEVEL_XP[4] - 1), 4);
  assert.equal(empireLevelForXp(LEVEL_XP[4]), 5);
  assert.equal(empireLevelForXp(Number.MAX_SAFE_INTEGER), MAX_EMPIRE_LEVEL);
  assert.equal(empireLevelForXp(-50), 1, 'bad input never drops below level 1');
  assert.deepEqual(empireProgress(LEVEL_XP[4] + 10), { level: 5, xp: LEVEL_XP[4] + 10, levelStartXp: LEVEL_XP[4], nextLevelXp: LEVEL_XP[5] });
  assert.equal(empireProgress(Number.MAX_SAFE_INTEGER).nextLevelXp, null);
});

test('unlocks follow the plan: second build line at 5, second colony right at 7, extra fleet at 8, five queue slots at 10', () => {
  assert.deepEqual(EMPIRE_UNLOCKS.map((unlock) => [unlock.level, unlock.key]), [
    [5, 'second_build_line'], [7, 'second_colony_right'], [8, 'extra_fleet_slot'], [10, 'five_queue_slots']
  ]);
  assert.deepEqual([buildLines(4), buildLines(5)], [1, 2]);
  assert.deepEqual([colonyRightsForLevel(6), colonyRightsForLevel(7)], [1, 2]);
  assert.deepEqual([attackFleetSlots(7), attackFleetSlots(8)], [5, 6]);
  assert.deepEqual([queueSlots(9), queueSlots(10)], [3, 5]);
  const atSix = empireUnlocks(6);
  assert.deepEqual(atSix.unlocked, ['second_build_line']);
  assert.equal(atSix.next.key, 'second_colony_right');
  assert.equal(empireUnlocks(10).next, null);
});

test('points are hours of the empire’s own output, so the same share of output is worth the same early and late', () => {
  assert.equal(resourceValue({ metal: 100, nanite: 100, plasma: 100, data: 100 }), 750);
  const early = { metal: 2000, nanite: 800, plasma: 200 };
  const late = { metal: 20000, nanite: 8000, plasma: 2000 };
  const cost = (rates) => Object.fromEntries(Object.entries(rates).map(([key, value]) => [key, value * 3]));
  assert.equal(empireXpFor('build', cost(early), early), empireXpFor('build', cost(late), late), 'three hours of output is three hours');
  assert.equal(outputHours({ metal: OUTPUT_FLOOR_KE_PER_HOUR }, { metal: 10 }), 1, 'a tiny early output is floored');
  assert.equal(empireXpForHours('quest', 2), 20);
  assert.equal(empireXpForHours('build', 2), 22);
  assert.equal(empireXpForHours('combat', -4), 0);
  assert.equal(empireXpForHours('trade', 1), 10);
  assert.equal(empireXpForHours('diplomacy', 1), 10);
  assert.equal(empireXpForHours('science', 1), 11);
  assert.throws(() => empireXpForHours('magic', 1));
  assert.equal(expeditionHours(5400), 1.5);
  assert.ok(EVENT_HOURS.contract > 0 && EVENT_HOURS.battle > 0 && EVENT_HOURS.colony > EVENT_HOURS.contract);
});

test('combat contracts count for the combat path and every other contract for the quest path', () => {
  assert.equal(contractPath('combat'), 'combat');
  for (const category of ['escort', 'recovery', 'survey', undefined]) assert.equal(contractPath(category), 'quest');
  assert.deepEqual(EMPIRE_PATHS, ['combat', 'build', 'quest', 'trade', 'diplomacy', 'science']);
});

test('in the bot simulation each play style reaches every unlock alone and the three stay within 15%', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  const spread = report.checks.find((check) => check.key === 'empire_level_spread');
  const unlocks = report.checks.find((check) => check.key === 'path_unlocks');
  assert.equal(spread.pass, true, `spread ${spread.value}`);
  assert.equal(unlocks.pass, true, JSON.stringify(unlocks.value));
  for (const profile of ['warrior', 'architect', 'explorer']) {
    const days = report.results.find((result) => result.profile === profile).days;
    assert.ok(days[0].empireLevel >= 3, `${profile} reaches level 3 on day 1`);
    assert.ok(days.every((day, index) => index === 0 || day.empireLevel >= days[index - 1].empireLevel), `${profile} never loses a level`);
  }
});
