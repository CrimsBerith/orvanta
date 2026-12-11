import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFENSE_STRUCTURES, defenseBuildCost, defenseBuildDuration, validateDefenseManifest } from '../src/defense-catalog.js';

test('defense catalog defines four static structures with non-negative combat stats', () => {
  assert.deepEqual(Object.keys(DEFENSE_STRUCTURES).sort(), ['drone_swarm','missile_battery','orbital_turret','shield_generator']);
  for (const item of Object.values(DEFENSE_STRUCTURES)) {
    for (const field of ['hull','shield','attack','buildSeconds','maxPerPlanet']) assert.ok(item[field] >= 0);
    for (const amount of Object.values(item.costs)) assert.ok(Number.isSafeInteger(amount) && amount > 0);
  }
  assert.equal(DEFENSE_STRUCTURES.shield_generator.attack, 0);
});

test('defense build cost and duration scale with quantity', () => {
  const one = defenseBuildCost('missile_battery', 1);
  const five = defenseBuildCost('missile_battery', 5);
  assert.ok(five.metal > one.metal * 5);
  assert.ok(defenseBuildDuration('missile_battery', 5) > defenseBuildDuration('missile_battery', 1));
  assert.throws(() => defenseBuildCost('unknown', 1), /Unknown defense/);
});

test('defense manifest validates known structures, integer counts and maximums', () => {
  assert.deepEqual(validateDefenseManifest({ missile_battery: 4, shield_generator: 1 }), { missile_battery: 4, shield_generator: 1 });
  assert.throws(() => validateDefenseManifest({ battleship: 1 }), /Unknown defense structure/);
  assert.throws(() => validateDefenseManifest({ missile_battery: 1.5 }), /Invalid quantity/);
  assert.throws(() => validateDefenseManifest({ missile_battery: 251 }), /Invalid quantity/);
  assert.throws(() => validateDefenseManifest({ drone_swarm: 10, missile_battery: 1 }, { maxTotal: 10 }), /exceeds/);
});
