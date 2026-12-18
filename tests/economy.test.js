import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDINGS } from '../src/catalog.js';
import { buildingCost, buildingDuration, researchCost, researchDuration, calcProductionRates, accrueResources, accrueResourcesWithBonusWindows, canAfford, applyResourceGrant } from '../src/economy.js';

test('the three core extractors use the calibrated early-game cost growth', () => {
  for (const key of ['deep_bore', 'nanite_hive', 'star_siphon']) assert.equal(BUILDINGS[key].costGrowth, 1.25);
  assert.equal(buildingCost({ metal: 500 }, 2, BUILDINGS.deep_bore.costGrowth).metal, 625);
});

test('building cost grows by 1.30 per level up to level 12, then by 1.48', () => {
  const base = { metal: 500, nanite: 200 };
  assert.deepEqual(buildingCost(base, 1), { metal: 500, nanite: 200 });
  assert.deepEqual(buildingCost(base, 2), { metal: 650, nanite: 260 });
  assert.equal(buildingCost(base, 10).metal, Math.ceil(500 * Math.pow(1.3, 9)));
  assert.equal(buildingCost(base, 12).metal, Math.ceil(500 * Math.pow(1.3, 11)));
  assert.equal(buildingCost(base, 13).metal, Math.ceil(500 * Math.pow(1.3, 11) * 1.48));
  assert.equal(buildingCost(base, 15).metal, Math.ceil(500 * Math.pow(1.3, 11) * Math.pow(1.48, 3)));
});

test('research cost grows by 1.35 per level up to level 12, then by 1.55', () => {
  assert.equal(researchCost({ metal: 100, data: 20 }, 1).metal, 100);
  assert.equal(researchCost({ metal: 100, data: 20 }, 2).metal, 135);
  assert.equal(researchCost({ metal: 100 }, 13).metal, Math.ceil(100 * Math.pow(1.35, 11) * 1.55));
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
