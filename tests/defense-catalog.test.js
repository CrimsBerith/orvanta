import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFENSE_STRUCTURES, defenseBuildCost, defenseBuildDuration, validateDefenseManifest } from '../src/defense-catalog.js';

test('defense catalog defines four static structures with non-negative combat stats', () => {
  assert.deepEqual(Object.keys(DEFENSE_STRUCTURES).sort((a, b) => a.localeCompare(b)), ['aegis_dome','sentinel','swarm_drones','thorn_battery']);
  for (const item of Object.values(DEFENSE_STRUCTURES)) {
    for (const field of ['hull','shield','attack','buildSeconds','maxPerPlanet']) assert.ok(item[field] >= 0);
    for (const amount of Object.values(item.costs)) assert.ok(Number.isSafeInteger(amount) && amount > 0);
  }
  assert.equal(DEFENSE_STRUCTURES.aegis_dome.attack, 0);
});

test('defense build cost and duration scale with quantity', () => {
  const one = defenseBuildCost('thorn_battery', 1);
  const five = defenseBuildCost('thorn_battery', 5);
  assert.ok(five.metal > one.metal * 5);
  assert.ok(defenseBuildDuration('thorn_battery', 5) > defenseBuildDuration('thorn_battery', 1));
  assert.throws(() => defenseBuildCost('unknown', 1), /Unknown defense/);
});

test('defense manifest validates known structures, integer counts and maximums', () => {
  assert.deepEqual(validateDefenseManifest({ thorn_battery: 4, aegis_dome: 1 }), { thorn_battery: 4, aegis_dome: 1 });
  assert.throws(() => validateDefenseManifest({ battleship: 1 }), /Unknown defense structure/);
  assert.throws(() => validateDefenseManifest({ thorn_battery: 1.5 }), /Invalid quantity/);
  assert.throws(() => validateDefenseManifest({ thorn_battery: 251 }), /Invalid quantity/);
  assert.throws(() => validateDefenseManifest({ swarm_drones: 10, thorn_battery: 1 }, { maxTotal: 10 }), /exceeds/);
});
