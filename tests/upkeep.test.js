// Plan item F5: resource sinks (ship upkeep, colony administration, market commission) from the second week.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLONY_ADMIN_MAX_SHARE, MARKET_COMMISSION, UPKEEP_GRACE_DAYS, afterCommission, colonyAdminShare, fleetUpkeepPerHour,
  netRates, planetUpkeep, shipUpkeepPerHour, sinksActive
} from '../src/upkeep.js';
import { accrueResources, accrueResourcesWithBonusWindows } from '../src/economy.js';
import { TARGETS, runEconomySimulation, stockGrowthAfterGrace } from '../src/economy-sim.js';

const DAY = 86_400_000;
const created = Date.UTC(2026, 0, 1);

test('nothing is charged in the first week, everything from the eighth day', () => {
  assert.equal(UPKEEP_GRACE_DAYS, 7);
  assert.equal(sinksActive(created, created + 7 * DAY - 1), false);
  assert.equal(sinksActive(created, created + 7 * DAY), true);
  assert.equal(sinksActive(null, created), false);
  const young = planetUpkeep({ grossRatesPerHour: { metal: 1000, plasma: 300 }, ships: { lance: 50 }, planetCount: 4, empireCreatedAt: created, now: created + DAY });
  assert.equal(young.active, false);
  assert.deepEqual(young.perHour, { metal: 0, nanite: 0, plasma: 0, data: 0 });
});

test('ship upkeep follows build cost, administration grows with colonies up to its ceiling', () => {
  assert.equal(shipUpkeepPerHour('lance'), 0.42);
  assert.equal(shipUpkeepPerHour('unknown'), 0);
  assert.equal(fleetUpkeepPerHour({ lance: 10, spark: 5 }), 5.32);
  assert.equal(colonyAdminShare(1), 0);
  assert.equal(colonyAdminShare(3), 0.1);
  assert.equal(colonyAdminShare(20), COLONY_ADMIN_MAX_SHARE);
  const old = planetUpkeep({ grossRatesPerHour: { metal: 1000, nanite: 800, plasma: 300, data: 5 }, ships: { lance: 20 }, planetCount: 3, empireCreatedAt: created, now: created + 8 * DAY });
  assert.deepEqual(old.perHour, { metal: 100, nanite: 80, plasma: 38.4, data: 0 });
  assert.deepEqual(netRates({ metal: 1000, plasma: 300 }, old.perHour), { metal: 900, plasma: 261.6 });
});

test('the market keeps its commission only after the grace week', () => {
  assert.equal(MARKET_COMMISSION, 0.05);
  assert.equal(afterCommission(1000, false), 1000);
  assert.equal(afterCommission(1000, true), 950);
  assert.equal(afterCommission(-5, true), 0);
});

const planet = (plasma) => ({
  metal: 0, nanite: 0, plasma, data: 0, metal_capacity: 1e6, nanite_capacity: 1e6, plasma_capacity: 1e6, data_capacity: 1e6,
  production_remainders: {}, last_economy_at: new Date(created).toISOString()
});

test('upkeep larger than output drains plasma to zero and never below', () => {
  const production = { ratesPerHour: { metal: 0, nanite: 0, plasma: 10, data: 0 }, upkeepPerHour: { plasma: 40 }, energyProduction: 0, energyDemand: 0 };
  assert.equal(accrueResources(planet(100), production, new Date(created + 3600_000)).plasma, 70);
  assert.equal(accrueResources(planet(100), production, new Date(created + 10 * 3600_000)).plasma, 0);
});

test('upkeep applies only after the grace week ends, and boosts never raise it', () => {
  const base = { ratesPerHour: { metal: 0, nanite: 0, plasma: 100, data: 0 }, upkeepPerHour: { plasma: 50 }, energyProduction: 0, energyDemand: 0 };
  const start = planet(0);
  const end = new Date(created + 2 * 3600_000);
  // The grace week ends one hour in: 100 in the first hour, 50 in the second.
  const graced = accrueResourcesWithBonusWindows(start, base, [], end, { upkeepFromMs: created + 3600_000 });
  assert.equal(graced.plasma, 150);
  const boosted = accrueResourcesWithBonusWindows(start, base, [{ percent: 0.5, starts_at: new Date(created).toISOString(), expires_at: null }], end, { upkeepFromMs: created });
  assert.equal(boosted.plasma, 2 * (150 - 50));
  assert.equal(accrueResourcesWithBonusWindows(start, base, [], end).plasma, 200, 'no grace end given: no upkeep');
});

test('the simulation keeps stock growth a fraction of production after the first week, and the sinks take something', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  const check = report.checks.find((entry) => entry.key === 'stock_growth');
  assert.ok(check.gate, 'the stock check is a CI gate');
  assert.ok(check.pass, JSON.stringify(check.value));
  assert.ok(check.value.worstShare <= TARGETS.stockGrowthShare);
  assert.ok(check.value.upkeepValue > 0);
  assert.equal(stockGrowthAfterGrace(report.results.map((result) => ({ ...result, days: result.days.slice(0, 7) }))).upkeepValue, 0);
});
