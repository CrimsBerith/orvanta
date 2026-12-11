import test from 'node:test';
import assert from 'node:assert/strict';
import { buildingCost, buildingDuration, researchCost, calcProductionRates, accrueResources, accrueResourcesWithBonusWindows, canAfford, applyResourceGrant } from '../src/economy.js';

test('building cost grows by the configured 1.48 factor', () => {
  const first = buildingCost({ metal: 500, crystal: 200 }, 1);
  const second = buildingCost({ metal: 500, crystal: 200 }, 2);
  assert.deepEqual(first, { metal: 500, crystal: 200 });
  assert.equal(second.metal, 740);
  assert.equal(second.crystal, 296);
});

test('building and research duration are bounded and grow by level', () => {
  assert.equal(buildingDuration(90, 0), 90);
  assert.ok(buildingDuration(90, 4) > buildingDuration(90, 1));
  assert.ok(buildingDuration(90, 0, 0.9) >= 15);
  assert.equal(researchCost({ metal: 100, data: 20 }, 1).metal, 100);
  assert.equal(researchCost({ metal: 100, data: 20 }, 2).metal, 155);
});

test('planet specialization changes the matching production rate', () => {
  const buildings = [
    { building_key: 'metal_extractor', level: 2 },
    { building_key: 'crystal_synthesizer', level: 2 },
    { building_key: 'isotope_extractor', level: 2 },
    { building_key: 'solar_array', level: 3 },
    { building_key: 'data_archive', level: 2 }
  ];
  const volcanic = calcProductionRates({ buildings, planetType: 'volcanic' });
  const terran = calcProductionRates({ buildings, planetType: 'terran' });
  assert.ok(volcanic.ratesPerHour.metal > terran.ratesPerHour.metal);
  assert.ok(volcanic.energyProduction > 0);
});

test('production accrual is time-based and respects storage caps', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const planet = {
    metal: 100, crystal: 100, isotope: 100, data: 100,
    metal_capacity: 150, crystal_capacity: 1000, isotope_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T11:00:00Z')
  };
  const result = accrueResources(planet, { ratesPerHour: { metal: 100, crystal: 10, isotope: 0, data: 5 }, energyProduction: 20, energyDemand: 5 }, now);
  assert.equal(result.metal, 150);
  assert.equal(result.crystal, 110);
  assert.equal(result.data, 105);
  assert.equal(result.energy_balance, 15);
});

test('resource grants return overflow rather than silently losing it', () => {
  const planet = { metal: 90, crystal: 20, isotope: 1, data: 0, metal_capacity: 100, crystal_capacity: 50, isotope_capacity: 100, data_capacity: 100 };
  const result = applyResourceGrant(planet, { metal: 30, crystal: 10, isotope: 5, data: 25 });
  assert.deepEqual(result.resources, { metal: 100, crystal: 30, isotope: 6, data: 25 });
  assert.deepEqual(result.overflow, { metal: 20, crystal: 0, isotope: 0, data: 0 });
});

test('canAfford checks every requested resource', () => {
  assert.equal(canAfford({ metal: 100, crystal: 100 }, { metal: 50, crystal: 100 }), true);
  assert.equal(canAfford({ metal: 100, crystal: 99 }, { metal: 50, crystal: 100 }), false);
});


test('new production bonuses do not apply retroactively', () => {
  const planet = {
    metal: 0, crystal: 0, isotope: 0, data: 0,
    metal_capacity: 1000, crystal_capacity: 1000, isotope_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T11:00:00Z')
  };
  const result = accrueResourcesWithBonusWindows(
    planet,
    { ratesPerHour: { metal: 100, crystal: 0, isotope: 0, data: 0 }, energyProduction: 0, energyDemand: 0 },
    [{ percent: 0.20, starts_at: '2026-12-09T11:30:00Z', expires_at: '2026-12-09T12:30:00Z' }],
    new Date('2026-12-09T12:00:00Z')
  );
  assert.equal(result.metal, 110);
});

test('expired production bonuses only affect the interval before expiry', () => {
  const planet = {
    metal: 0, crystal: 0, isotope: 0, data: 0,
    metal_capacity: 1000, crystal_capacity: 1000, isotope_capacity: 1000, data_capacity: 1000,
    last_economy_at: new Date('2026-12-09T12:00:00Z')
  };
  const result = accrueResourcesWithBonusWindows(
    planet,
    { ratesPerHour: { metal: 100, crystal: 0, isotope: 0, data: 0 }, energyProduction: 0, energyDemand: 0 },
    [{ percent: 0.20, starts_at: '2026-12-09T11:00:00Z', expires_at: '2026-12-09T12:30:00Z' }],
    new Date('2026-12-09T13:00:00Z')
  );
  assert.equal(result.metal, 110);
});

test('fractional production is carried across short worker ticks', () => {
  let planet = {
    metal: 0, crystal: 0, isotope: 0, data: 0,
    metal_capacity: 1000, crystal_capacity: 1000, isotope_capacity: 1000, data_capacity: 1000,
    production_remainders: { metal: 0, crystal: 0, isotope: 0, data: 0 },
    last_economy_at: new Date('2026-12-09T10:00:00Z')
  };
  const production = { ratesPerHour: { metal: 100, crystal: 0, isotope: 0, data: 0 }, energyProduction: 0, energyDemand: 0 };
  for (let i = 1; i <= 360; i += 1) {
    planet = accrueResources(planet, production, new Date(new Date('2026-12-09T10:00:00Z').getTime() + i * 5000));
  }
  assert.equal(planet.metal, 50);
  assert.ok(planet.production_remainders.metal >= 0 && planet.production_remainders.metal < 1);
});
