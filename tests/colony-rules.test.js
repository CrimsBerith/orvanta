// Plan item B4: the colony rules that need no database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLONY_ROLES, ROLE_CHANGE_SECONDS, FIRST_WEEK_SECONDS, colonyPlanetType, isFirstWeek, roleChangeSeconds, roleProductionMultiplier
} from '../src/colony-rules.js';
import { PLANET_TYPES, SHIPS, STARTING_BUILDINGS } from '../src/catalog.js';
import { calcProductionRates } from '../src/economy.js';
import { calculateFleetTravel, selectDefenderFleet, validateFleetManifest } from '../src/combat-engine.js';

const buildings = Object.entries({ ...STARTING_BUILDINGS, memory_core: 2 }).map(([building_key, level]) => ({ building_key, level }));

test('each role steers production, and no role leaves it as it was', () => {
  const rates = (colonyRole) => calcProductionRates({ buildings, planetType: 'terran', colonyRole }).ratesPerHour;
  const none = rates(null);
  assert.ok(rates('mining').metal > none.metal);
  assert.ok(rates('mining').data < none.data);
  assert.ok(rates('research').data > 2 * none.data);
  assert.ok(rates('research').metal < none.metal);
  assert.ok(rates('trade').nanite > none.nanite);
  assert.equal(roleProductionMultiplier(null, 'metal'), 1);
  assert.equal(roleProductionMultiplier('unknown', 'metal'), 1);
});

test('every role gives something up or spreads its gain', () => {
  for (const [key, role] of Object.entries(COLONY_ROLES)) {
    const values = Object.values(role.production);
    const total = values.reduce((sum, value) => sum + value, 0);
    assert.ok(total <= 5.5, `${key} is not strictly better than no role by a wide margin`);
  }
  assert.ok(COLONY_ROLES.shipyard.shipBuildTime < 1);
});

test('a role change takes 30 minutes in the first week and 12 hours after', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const fresh = new Date(now.getTime() - 2 * 24 * 3600 * 1000);
  const old = new Date(now.getTime() - FIRST_WEEK_SECONDS * 1000 - 1000);
  assert.equal(isFirstWeek(fresh, now), true);
  assert.equal(isFirstWeek(old, now), false);
  assert.equal(roleChangeSeconds(fresh, now), ROLE_CHANGE_SECONDS.firstWeek);
  assert.equal(roleChangeSeconds(old, now), ROLE_CHANGE_SECONDS.later);
  assert.equal(ROLE_CHANGE_SECONDS.firstWeek, 1800);
});

test('a coordinate always has the same planet type, and types vary across slots', () => {
  assert.equal(colonyPlanetType(10002, 9998, 3), colonyPlanetType(10002, 9998, 3));
  const seen = new Set();
  for (let slot = 1; slot <= 15; slot += 1) for (let x = 9990; x < 10010; x += 1) seen.add(colonyPlanetType(x, 10000, slot));
  for (const type of seen) assert.ok(Object.hasOwn(PLANET_TYPES, type));
  assert.ok(seen.size >= 4, 'many types appear');
});

test('the Seed Ark is civilian: it needs Slipway 2 and never joins a fight', () => {
  assert.equal(SHIPS.seed_ark.civilian, true);
  assert.deepEqual({ ...SHIPS.seed_ark.requirements }, { slipway: 2 });
  assert.throws(() => validateFleetManifest({ seed_ark: 1, lance: 2 }), (error) => error.code === 'CIVILIAN_SHIP');
  const defenders = selectDefenderFleet({ seed_ark: 3, spark: 2 });
  assert.equal(defenders.engaged.seed_ark, undefined);
  const flight = calculateFleetTravel(10, { seed_ark: 1 });
  assert.ok(flight.flightSeconds > 0 && flight.fuelCost === 200);
});
