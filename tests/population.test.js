// Plan item B5: planet drawbacks and population.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POPULATION_BASE_CAP, POPULATION_GROWTH_PER_HOUR, WORKFORCE_BONUS, accrueResources, calcProductionRates, growPopulation,
  populationCap, populationGrowthPerHour, workforceMultiplier
} from '../src/economy.js';
import { STARTING_BUILDINGS } from '../src/catalog.js';

const buildings = Object.entries(STARTING_BUILDINGS).map(([building_key, level]) => ({ building_key, level }));

test('the population cap follows building levels and the planet type', () => {
  const levels = { deep_bore: 3, nanite_hive: 2 };
  const plain = populationCap(levels, 'oceanic');
  assert.equal(plain, POPULATION_BASE_CAP + 150 * 5);
  assert.equal(populationCap(levels, 'terran'), Math.floor(plain * 1.08), 'Terran houses 8% more');
  assert.equal(populationCap(levels, 'volcanic'), Math.floor(plain * 0.92), 'volcanic costs more to live on');
  assert.equal(populationCap(levels, 'glacial'), Math.floor(plain * 0.92));
  assert.ok(populationCap({ ...levels, codex: 1 }, 'oceanic') > plain, 'every new level makes room');
});

test('population closes the gap to its cap, and arid planets grow slower', () => {
  assert.equal(populationGrowthPerHour('terran'), POPULATION_GROWTH_PER_HOUR);
  assert.ok(populationGrowthPerHour('arid') < POPULATION_GROWTH_PER_HOUR);
  const grown = growPopulation(1000, 2000, POPULATION_GROWTH_PER_HOUR, 10);
  assert.ok(grown > 1000 && grown < 2000);
  assert.equal(growPopulation(1000, 2000, POPULATION_GROWTH_PER_HOUR, 0), 1000);
  assert.ok(growPopulation(1000, 2000, POPULATION_GROWTH_PER_HOUR, 500) >= 1999, 'it reaches the cap');
  assert.ok(growPopulation(3000, 2000, POPULATION_GROWTH_PER_HOUR, 10) < 3000, 'a planet over its cap shrinks toward it');
  const aridGrowth = growPopulation(1000, 2000, populationGrowthPerHour('arid'), 10);
  assert.ok(aridGrowth < grown);
});

test('a planet near its population cap works up to 6% faster', () => {
  assert.equal(workforceMultiplier(0, 2000), 1);
  assert.equal(workforceMultiplier(2000, 2000), 1 + WORKFORCE_BONUS);
  assert.equal(workforceMultiplier(5000, 2000), 1 + WORKFORCE_BONUS, 'the bonus is capped');
  const none = calcProductionRates({ buildings, planetType: 'terran' });
  const full = calcProductionRates({ buildings, planetType: 'terran', population: 100_000 });
  assert.ok(Math.abs(full.ratesPerHour.metal / none.ratesPerHour.metal - (1 + WORKFORCE_BONUS)) < 1e-3);
  assert.equal(none.population.workforce, 1, 'no population given means no bonus');
});

test('oceanic and exotic planets give up 5% metal', () => {
  const terran = calcProductionRates({ buildings, planetType: 'terran' }).ratesPerHour.metal;
  for (const type of ['oceanic', 'exotic']) {
    const metal = calcProductionRates({ buildings, planetType: type }).ratesPerHour.metal;
    assert.ok(Math.abs(metal / terran - 0.95) < 1e-3, type);
  }
});

test('settling the economy grows the population', () => {
  const production = calcProductionRates({ buildings, planetType: 'terran', population: 1000 });
  const planet = {
    metal: 0, nanite: 0, plasma: 0, data: 0, metal_capacity: 1e6, nanite_capacity: 1e6, plasma_capacity: 1e6, data_capacity: 1e6,
    population: 1000, production_remainders: {}, last_economy_at: '2027-01-01T00:00:00Z'
  };
  const later = accrueResources(planet, production, new Date('2027-01-01T05:00:00Z'));
  assert.ok(later.population > 1000 && later.population <= production.population.cap);
  const noPopulation = accrueResources({ ...planet, population: undefined }, production, new Date('2027-01-01T05:00:00Z'));
  assert.equal(noPopulation.population, undefined, 'a planet without a population field keeps none');
});
