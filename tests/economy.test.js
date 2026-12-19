import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/catalog.js';
import { buildingCost, buildingDuration, buildingDurationFromCost, researchDurationFromCost, shipProductionDuration, UNIVERSE_SPEED, researchCost, researchDuration, calcProductionRates, allocateEnergy, DEFAULT_ENERGY_PRIORITY, accrueResources, accrueResourcesWithBonusWindows, canAfford, applyResourceGrant } from '../src/economy.js';

test('the early resource economy uses calibrated producer and storage growth factors', () => {
  assert.equal(BUILDINGS.deep_bore.costGrowth, 1.25);
  assert.equal(BUILDINGS.nanite_hive.costGrowth, 1.25);
  assert.equal(BUILDINGS.star_siphon.costGrowth, 1.25);
  assert.equal(BUILDINGS.storage_sphere.costGrowth, 1.6);
});

test('building costs use one geometric curve with an explicit per-building factor', () => {
  const base = { metal: 500, nanite: 200 };
  assert.deepEqual(buildingCost(base, 1, 1.5), { metal: 500, nanite: 200 });
  assert.deepEqual(buildingCost(base, 2, 1.5), { metal: 750, nanite: 300 });
  assert.equal(buildingCost(base, 10, 1.5).metal, Math.ceil(500 * Math.pow(1.5, 9)));
  assert.equal(buildingCost(base, 12, 1.5).metal, Math.ceil(500 * Math.pow(1.5, 11)));
  assert.equal(buildingCost(base, 13, 1.5).metal, Math.ceil(500 * Math.pow(1.5, 12)));
  assert.equal(buildingCost(base, 15, 1.5).metal, Math.ceil(500 * Math.pow(1.5, 14)));
  assert.equal(buildingCost(base, 4, 2.0).metal, Math.ceil(500 * Math.pow(2, 3)));
});

test('research costs use one geometric curve and may declare an item-specific factor', () => {
  assert.equal(researchCost({ metal: 100, data: 20 }, 1, 2.0).metal, 100);
  assert.equal(researchCost({ metal: 100, data: 20 }, 2, 2.0).metal, 200);
  assert.equal(researchCost({ metal: 100 }, 13, 2.0).metal, Math.ceil(100 * Math.pow(2, 12)));
  assert.equal(researchCost({ metal: 100 }, 3, 1.75).metal, Math.ceil(100 * Math.pow(1.75, 2)));
});

test('build and research timers grow gently and stay within 30 minutes below level 12', () => {
  assert.equal(buildingDuration(90, 0), 90);
  assert.equal(buildingDuration(90, 1), Math.ceil(90 * 1.35));
  assert.ok(buildingDuration(90, 4) > buildingDuration(90, 1));
  assert.ok(buildingDuration(90, 0, 0.9) >= 15);
  for (let level = 0; level < 12; level += 1) {
    assert.ok(buildingDuration(600, level) <= 1800, `orbital ring from level ${level}`);
    assert.ok(researchDuration(720, level, 0) <= 1800, `quantum mind from level ${level}`);
  }
  assert.ok(buildingDuration(600, 12) > 1800, 'from level 12 on, timers move into hours');
  assert.equal(buildingDuration(600, 14), Math.ceil(1800 * Math.pow(1.3, 3)));
});

test('construction, research and ship timers derive from KE cost and the correct facility', () => {
  const upgrade = { metal: 1000, nanite: 100, plasma: 0, data: 0 }; // 1150 KE
  assert.equal(buildingDurationFromCost(upgrade, 0, 0), Math.ceil(1150 / (2500 * UNIVERSE_SPEED) * 3600));
  assert.equal(buildingDurationFromCost(upgrade, 2, 0), Math.ceil(1150 / (2500 * UNIVERSE_SPEED * 3) * 3600));
  assert.equal(buildingDurationFromCost(upgrade, 0, 1), Math.ceil(1150 / (2500 * UNIVERSE_SPEED * 2) * 3600));
  const research = { metal: 800, nanite: 400, plasma: 0, data: 40 }; // 1520 KE
  assert.equal(researchDurationFromCost(research, 1), Math.ceil(1520 / (2500 * UNIVERSE_SPEED * 2) * 3600));
  const ship = { metal: 300, nanite: 180, plasma: 80 }; // 730 KE
  assert.equal(shipProductionDuration(ship, 1, 0), Math.ceil(730 / (2500 * UNIVERSE_SPEED * 2) * 3600));
  assert.equal(shipProductionDuration(ship, 1, 1), Math.ceil(730 / (2500 * UNIVERSE_SPEED * 4) * 3600));
  assert.ok(buildingDurationFromCost(upgrade, 2, 1) < buildingDurationFromCost(upgrade, 1, 0));
});

test('energy scales with facility level and partially powers the marginal priority building', () => {
  const levels = { deep_bore: 1, nanite_hive: 1, star_siphon: 1, memory_core: 1 };
  const grid = allocateEnergy(levels, 16, DEFAULT_ENERGY_PRIORITY);
  assert.equal(grid.energyDemand, 17);
  assert.equal(grid.energyUsed, 16);
  assert.equal(grid.energyEfficiencyByBuilding.deep_bore, 1);
  assert.equal(grid.energyEfficiencyByBuilding.nanite_hive, 1);
  assert.equal(grid.energyEfficiencyByBuilding.star_siphon, 1);
  assert.equal(grid.energyEfficiencyByBuilding.memory_core, 0.5);
  assert.deepEqual(grid.partialBuildings, ['memory_core']);
  assert.deepEqual(grid.stoppedBuildings, []);
});

test('planet specialization changes the matching production rate', () => {
  const buildings = [
    { building_key: 'deep_bore', level: 2 },
    { building_key: 'nanite_hive', level: 2 },
    { building_key: 'star_siphon', level: 2 },
    { building_key: 'energy_core', level: 3 },
    { building_key: 'memory_core', level: 2 }
  ];
  const volcanic = calcProductionRates({ buildings, planetType: 'volcanic' });
  const terran = calcProductionRates({ buildings, planetType: 'terran' });
  assert.ok(volcanic.ratesPerHour.metal > terran.ratesPerHour.metal);
  assert.ok(volcanic.energyProduction > 0);
});

test('production accrual is time-based and respects storage caps', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const planet = {
    metal: 100, nanite: 100, plasma: 100, data: 100,
    metal_capacity: 150, nanite_capacity: 1000, plasma_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T11:00:00Z')
  };
  const result = accrueResources(planet, { ratesPerHour: { metal: 100, nanite: 10, plasma: 0, data: 5 }, energyProduction: 20, energyDemand: 5 }, now);
  assert.equal(result.metal, 150);
  assert.equal(result.nanite, 110);
  assert.equal(result.data, 105);
  assert.equal(result.energy_balance, 15);
});

test('resource grants return overflow rather than silently losing it', () => {
  const planet = { metal: 90, nanite: 20, plasma: 1, data: 0, metal_capacity: 100, nanite_capacity: 50, plasma_capacity: 100, data_capacity: 100 };
  const result = applyResourceGrant(planet, { metal: 30, nanite: 10, plasma: 5, data: 25 });
  assert.deepEqual(result.resources, { metal: 100, nanite: 30, plasma: 6, data: 25 });
  assert.deepEqual(result.overflow, { metal: 20, nanite: 0, plasma: 0, data: 0 });
});

test('canAfford checks every requested resource', () => {
  assert.equal(canAfford({ metal: 100, nanite: 100 }, { metal: 50, nanite: 100 }), true);
  assert.equal(canAfford({ metal: 100, nanite: 99 }, { metal: 50, nanite: 100 }), false);
});


test('new production bonuses do not apply retroactively', () => {
  const planet = {
    metal: 0, nanite: 0, plasma: 0, data: 0,
    metal_capacity: 1000, nanite_capacity: 1000, plasma_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T11:00:00Z')
  };
  const result = accrueResourcesWithBonusWindows(
    planet,
    { ratesPerHour: { metal: 100, nanite: 0, plasma: 0, data: 0 }, energyProduction: 0, energyDemand: 0 },
    [{ percent: 0.20, starts_at: '2026-12-09T11:30:00Z', expires_at: '2026-12-09T12:30:00Z' }],
    new Date('2026-12-09T12:00:00Z')
  );
  assert.equal(result.metal, 110);
});

test('expired production bonuses only affect the interval before expiry', () => {
  const planet = {
    metal: 0, nanite: 0, plasma: 0, data: 0,
    metal_capacity: 1000, nanite_capacity: 1000, plasma_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T12:00:00Z')
  };
  const result = accrueResourcesWithBonusWindows(
    planet,
    { ratesPerHour: { metal: 100, nanite: 0, plasma: 0, data: 0 }, energyProduction: 0, energyDemand: 0 },
    [{ percent: 0.20, starts_at: '2026-12-09T11:00:00Z', expires_at: '2026-12-09T12:30:00Z' }],
    new Date('2026-12-09T13:00:00Z')
  );
  assert.equal(result.metal, 110);
});

test('fractional production is carried across short worker ticks', () => {
  let planet = {
    metal: 0, nanite: 0, plasma: 0, data: 0,
    metal_capacity: 1000, nanite_capacity: 1000, plasma_capacity: 1000, data_capacity: 1000,
    production_remainders: { metal: 0, nanite: 0, plasma: 0, data: 0 },
    last_economy_at: new Date('2026-12-09T10:00:00Z')
  };
  const production = { ratesPerHour: { metal: 100, nanite: 0, plasma: 0, data: 0 }, energyProduction: 0, energyDemand: 0 };
  for (let i = 1; i <= 360; i += 1) {
    planet = accrueResources(planet, production, new Date(new Date('2026-12-09T10:00:00Z').getTime() + i * 5000));
  }
  assert.equal(planet.metal, 50);
  assert.ok(planet.production_remainders.metal >= 0 && planet.production_remainders.metal < 1);
});
test('planet environment gently changes population conditions and resource specialization', () => {
  const buildings = [
    { building_key: 'deep_bore', level: 2 }, { building_key: 'nanite_hive', level: 2 },
    { building_key: 'star_siphon', level: 2 }, { building_key: 'energy_core', level: 3 },
    { building_key: 'memory_core', level: 2 }
  ];
  const richMetal = calcProductionRates({
    buildings, planetType: 'terran', planetSlot: 4,
    planetEnvironment: { gravityMilliG: 1000, atmosphereType: 'breathable', toxicityIndex: 0, usableAreaPercent: 90,
      resourceAffinityBp: { metal: 10300, nanite: 10000, plasma: 10000, data: 10000 } }
  });
  const poorMetal = calcProductionRates({
    buildings, planetType: 'terran', planetSlot: 4,
    planetEnvironment: { gravityMilliG: 1000, atmosphereType: 'breathable', toxicityIndex: 0, usableAreaPercent: 90,
      resourceAffinityBp: { metal: 9700, nanite: 10000, plasma: 10000, data: 10000 } }
  });
  assert.ok(richMetal.ratesPerHour.metal > poorMetal.ratesPerHour.metal);
  assert.ok(Math.abs(richMetal.ratesPerHour.metal / poorMetal.ratesPerHour.metal - 1.03 / 0.97) < 0.0001);
  const hospitable = calcProductionRates({ buildings, planetType: 'terran',
    planetEnvironment: { gravityMilliG: 1000, atmosphereType: 'breathable', toxicityIndex: 0, usableAreaPercent: 90 } });
  const hostile = calcProductionRates({ buildings, planetType: 'terran',
    planetEnvironment: { gravityMilliG: 1300, atmosphereType: 'corrosive', toxicityIndex: 80, usableAreaPercent: 40 } });
  assert.ok(hostile.population.cap < hospitable.population.cap);
  assert.ok(hostile.population.growthPerHour < hospitable.population.growthPerHour);
});
