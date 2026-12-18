// Plan item B0: nanite growth, plasma by orbit and star, the energy priority grid and the Memory Core base.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accrueResources, allocateEnergy, calcProductionRates, DEFAULT_ENERGY_PRIORITY, HIVE_CAPACITY_HOURS, integrateNaniteStock,
  normalizeEnergyPriority, plasmaLocationMultiplier, PRODUCTION_BASE
} from '../src/economy.js';
import { planetSlotBonuses } from '../src/planet-fields.js';

const rows = (levels) => Object.entries(levels).map(([building_key, level]) => ({ building_key, level }));
const production = (levels, extra = {}) => calcProductionRates({ buildings: rows(levels), planetType: 'terran', ...extra });

test('a short grid fully powers the top mines and partially powers the marginal one', () => {
  // At 20 energy: Deep Bore uses 8.8, Nanite Hive 5, Star Siphon gets 6.2 of 13.2, Memory Core gets none.
  const levels = { energy_core: 1, deep_bore: 2, nanite_hive: 1, star_siphon: 2, memory_core: 1 };
  const short = production(levels);
  const ample = production({ ...levels, energy_core: 10 });
  assert.equal(short.energyProduction, 20);
  assert.equal(short.energyDemand, 29);
  assert.deepEqual(short.partialBuildings, ['star_siphon']);
  assert.deepEqual(short.stoppedBuildings, ['memory_core']);
  assert.equal(short.energyUsed, 20);
  assert.equal(short.energyEfficiencyByBuilding.deep_bore, 1);
  assert.equal(short.energyEfficiencyByBuilding.nanite_hive, 1);
  assert.ok(short.energyEfficiencyByBuilding.star_siphon > 0 && short.energyEfficiencyByBuilding.star_siphon < 1);
  assert.equal(short.ratesPerHour.metal, ample.ratesPerHour.metal);
  assert.equal(short.ratesPerHour.nanite, ample.ratesPerHour.nanite);
  assert.ok(short.ratesPerHour.plasma > 0 && short.ratesPerHour.plasma < ample.ratesPerHour.plasma);
  assert.equal(short.ratesPerHour.data, 0);
  assert.deepEqual(ample.stoppedBuildings, []);
  assert.deepEqual(ample.partialBuildings, []);
});

test('the player order decides which building stops first', () => {
  const levels = { energy_core: 1, deep_bore: 2, nanite_hive: 1, star_siphon: 2, memory_core: 1 };
  const result = production(levels, { energyPriority: ['memory_core', 'nanite_hive', 'star_siphon', 'deep_bore'] });
  assert.deepEqual(result.stoppedBuildings, ['deep_bore']);
  assert.equal(result.ratesPerHour.metal, 0);
  assert.ok(result.ratesPerHour.data > 0);
  assert.deepEqual(result.energyPriority, ['memory_core', 'nanite_hive', 'star_siphon', 'deep_bore']);
});

test('a deeper shortfall partially powers the highest-priority mine first', () => {
  const grid = allocateEnergy({ deep_bore: 3, nanite_hive: 2, star_siphon: 2, memory_core: 1 }, 20, []);
  assert.equal(grid.energyDemand, 40.72);
  assert.deepEqual(grid.partialBuildings, ['nanite_hive']);
  assert.deepEqual(grid.stoppedBuildings, ['star_siphon', 'memory_core']);
  assert.equal(grid.energyUsed, 20);
  assert.equal(grid.energyEfficiencyByBuilding.deep_bore, 1);
  assert.ok(grid.energyEfficiencyByBuilding.nanite_hive > 0 && grid.energyEfficiencyByBuilding.nanite_hive < 1);
  assert.deepEqual(allocateEnergy({ deep_bore: 1 }, 0, []).stoppedBuildings, ['deep_bore']);
  assert.deepEqual(allocateEnergy({}, 0, []).stoppedBuildings, []);
});

test('energy priority keeps known grid buildings once and fills the rest in default order', () => {
  assert.deepEqual(normalizeEnergyPriority([]), DEFAULT_ENERGY_PRIORITY);
  assert.deepEqual(normalizeEnergyPriority(null), DEFAULT_ENERGY_PRIORITY);
  assert.deepEqual(normalizeEnergyPriority(['star_siphon', 'codex', 'star_siphon', 'memory_core']),
    ['star_siphon', 'memory_core', 'deep_bore', 'nanite_hive']);
});

test('plasma output follows planet temperature and star class', () => {
  assert.equal(plasmaLocationMultiplier(0, 'G'), 1.36);
  assert.equal(plasmaLocationMultiplier(100, 'G'), 0.96);
  assert.equal(plasmaLocationMultiplier(0, 'A'), 1.632);
  assert.equal(plasmaLocationMultiplier(0, 'K'), 1.156);
  assert.equal(plasmaLocationMultiplier(0, 'unknown'), 1.36);

  const levels = { energy_core: 10, star_siphon: 3 };
  const cold = production(levels, { temperatureC: -100, starClass: 'G' });
  const warm = production(levels, { temperatureC: 100, starClass: 'G' });
  assert.equal(cold.plasmaMultiplier, 1.76);
  assert.equal(warm.plasmaMultiplier, 0.96);
  assert.ok(cold.ratesPerHour.plasma > warm.ratesPerHour.plasma);
});

test('orbital slots specialise Nanite on inner positions and Metal on positions 6–10', () => {
  assert.deepEqual(planetSlotBonuses(1), { metal: 1, nanite: 1.4 });
  assert.deepEqual(planetSlotBonuses(3), { metal: 1, nanite: 1.2 });
  assert.deepEqual(planetSlotBonuses(6), { metal: 1.17, nanite: 1 });
  assert.deepEqual(planetSlotBonuses(8), { metal: 1.35, nanite: 1 });
  assert.deepEqual(planetSlotBonuses(10), { metal: 1.17, nanite: 1 });
  const middle = production({ energy_core: 10, deep_bore: 4 }, { planetSlot: 4 });
  const outerMiddle = production({ energy_core: 10, deep_bore: 4 }, { planetSlot: 8 });
  assert.ok(Math.abs(outerMiddle.ratesPerHour.metal / middle.ratesPerHour.metal - 1.35) < 0.001);
});

test('the Memory Core gives only a small linear data base', () => {
  assert.equal(production({ energy_core: 10, memory_core: 5 }).ratesPerHour.data, 10);
  assert.equal(production({ energy_core: 10, memory_core: 1 }).ratesPerHour.data, 2);
});

test('the hive sets nanite growth; a stopped or missing hive grows nothing', () => {
  const running = production({ energy_core: 2, nanite_hive: 1 });
  assert.deepEqual(running.naniteGrowth, { ratePerHour: 0.04, hiveCapacity: PRODUCTION_BASE.nanite * HIVE_CAPACITY_HOURS });
  assert.equal(production({ energy_core: 2 }).naniteGrowth, null);
  assert.equal(production({ energy_core: 0, nanite_hive: 1 }).naniteGrowth, null);
});

test('nanite growth never carries stock past hive capacity over 14 days', () => {
  const growth = { ratePerHour: 0.04, hiveCapacity: 960 };
  for (const start of [1, 100, 959, 960]) {
    let stock = start;
    for (let hour = 0; hour < 14 * 24; hour += 1) {
      stock = integrateNaniteStock(stock, 0, growth, 1);
      assert.ok(stock <= growth.hiveCapacity + 1e-9, `start ${start}, hour ${hour}: ${stock}`);
    }
    assert.ok(stock > 0.99 * growth.hiveCapacity, `start ${start} ends near capacity: ${stock}`);
  }
  // One long settlement gives the same bound as many short ones.
  assert.ok(integrateNaniteStock(1, 0, growth, 14 * 24) <= growth.hiveCapacity);
});

test('base nanite output runs at zero stock and above hive capacity, while growth stops there', () => {
  const growth = { ratePerHour: 0.04, hiveCapacity: 960 };
  assert.equal(integrateNaniteStock(0, 0, growth, 10), 0, 'no stock and no base output means no growth');
  assert.ok(Math.abs(integrateNaniteStock(0, 12, null, 10) - 120) < 1e-9);
  assert.ok(integrateNaniteStock(0, 12, growth, 10) > 120, 'growth adds to base output once there is stock');
  assert.ok(Math.abs(integrateNaniteStock(2000, 12, growth, 10) - 2120) < 1e-9, 'above hive capacity only base output adds');
  assert.equal(integrateNaniteStock(900, 12, growth, 100, 1000), 1000, 'stock never exceeds storage');
});

test('settling a planet applies nanite growth and keeps stock within storage', () => {
  const planet = {
    metal: 0, nanite: 500, plasma: 0, data: 0,
    metal_capacity: 10000, nanite_capacity: 8000, plasma_capacity: 6000, data_capacity: 5000,
    production_remainders: {}, last_economy_at: '2026-01-01T00:00:00.000Z'
  };
  const hive = production({ energy_core: 2, nanite_hive: 1 });
  const day = accrueResources(planet, hive, new Date('2026-01-02T00:00:00.000Z'));
  assert.ok(day.nanite > 500 + 24 * 12, `growth adds to base output: ${day.nanite}`);
  const full = accrueResources({ ...planet, nanite: 8000 }, hive, new Date('2026-01-02T00:00:00.000Z'));
  assert.equal(full.nanite, 8000);
  const tiny = accrueResources({ ...planet, nanite_capacity: 600 }, hive, new Date('2026-01-03T00:00:00.000Z'));
  assert.equal(tiny.nanite, 600);
});
