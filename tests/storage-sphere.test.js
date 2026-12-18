// Plan item B2: the Storage Sphere sizes storage for 16 hours of production, so a night offline loses nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS, STARTING_PLANET } from '../src/catalog.js';
import { calcProductionRates, STORAGE_GROWTH, STORAGE_TARGET_HOURS, storageCapacity, storageHours } from '../src/economy.js';
import { runEconomySimulation } from '../src/economy-sim.js';

test('a new planet keeps its starting storage until the Storage Sphere is built', () => {
  assert.deepEqual(storageCapacity(0), {
    metal_capacity: STARTING_PLANET.capacity.metal,
    nanite_capacity: STARTING_PLANET.capacity.nanite,
    plasma_capacity: STARTING_PLANET.capacity.plasma,
    data_capacity: STARTING_PLANET.capacity.data
  });
});

test('Storage Sphere cost and capacity use the same geometric growth curve', () => {
  assert.equal(BUILDINGS.storage_sphere.costGrowth, STORAGE_GROWTH);
});

test('each Storage Sphere level multiplies every storage by the same factor', () => {
  assert.equal(storageCapacity(1).metal_capacity, Math.floor(STARTING_PLANET.capacity.metal * STORAGE_GROWTH));
  assert.equal(storageCapacity(5).plasma_capacity, Math.floor(STARTING_PLANET.capacity.plasma * Math.pow(STORAGE_GROWTH, 5)));
  assert.ok(storageCapacity(6).nanite_capacity > storageCapacity(5).nanite_capacity);
});

test('storage hours divide each capacity by its hourly rate and ignore a resource with no output', () => {
  const planet = { metal_capacity: 16000, nanite_capacity: 8000, plasma_capacity: 6000, data_capacity: 5000 };
  const hours = storageHours(planet, { metal: 1000, nanite: 500, plasma: 0, data: 10 });
  assert.equal(hours.metal, 16);
  assert.equal(hours.nanite, 16);
  assert.equal(hours.plasma, Infinity);
  assert.equal(hours.data, 500);
});

test('the Storage Sphere is a storage building with no requirements', () => {
  assert.equal(BUILDINGS.storage_sphere.production, 'storage');
  assert.deepEqual(BUILDINGS.storage_sphere.requirements, {});
});

test('a mid-game planet with a matching Storage Sphere holds a full night of output', () => {
  const rates = calcProductionRates({
    buildings: [{ building_key: 'deep_bore', level: 8 }, { building_key: 'nanite_hive', level: 7 }, { building_key: 'star_siphon', level: 6 }, { building_key: 'energy_core', level: 6 }],
    planetType: 'terran'
  }).ratesPerHour;
  const hours = storageHours(storageCapacity(4), rates);
  assert.ok(Math.min(hours.metal, hours.nanite, hours.plasma) >= 8, JSON.stringify(hours));
});

test('the simulator keeps storage at 16 hours of output on average and reports it', () => {
  const check = runEconomySimulation({ days: 14 }).checks.find((item) => item.key === 'storage_hours');
  assert.ok(check, 'storage_hours check is reported');
  assert.equal(check.pass, true, JSON.stringify(check.value));
  assert.ok(check.value.average >= STORAGE_TARGET_HOURS);
});
