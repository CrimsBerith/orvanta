// Plan item A3 and LT-001: short- and long-horizon economy simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { STARTING_PLANET } from '../src/catalog.js';
import { chooseWeightedOutcome, expeditionDuration, expeditionFuel, missingRequirement, researchDuration } from '../src/economy.js';
import { PATH_BOTS, PROFILES, canStartBuilding, estimateWaitSeconds, formatSimulationReport, runEconomySimulation, simulateProfile } from '../src/economy-sim.js';

test('a 14-day run covers every bot, keeps stock inside storage and prints the report', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  assert.deepEqual(report.results.map((r) => r.profile), ['warrior', 'architect', 'explorer', 'trader', 'diplomat', 'scientist', 'passive']);
  for (const result of report.results) {
    assert.equal(result.days.length, 14, `${result.profile} has one row per day`);
    assert.deepEqual(result.invariantErrors, [], `${result.profile} never goes negative or over storage`);
    for (let i = 1; i < result.days.length; i += 1) {
      assert.ok(result.days[i].buildingLevels >= result.days[i - 1].buildingLevels, `${result.profile} never loses a building level`);
    }
    assert.ok(result.days.at(-1).buildingLevels > result.days[0].buildingLevels, `${result.profile} grows over two weeks`);
  }
  assert.equal(report.checks.find((check) => check.key === 'invariants').pass, true);
  const text = formatSimulationReport(report);
  for (const part of ['Score by day', 'Longest wait for the next upgrade while online', 'Plan targets']) assert.ok(text.includes(part), part);
});

test('LT-001: all seven current play styles survive a 90-day simulation without stock/storage invariant errors', () => {
  const report = runEconomySimulation({ days: 90, seed: 17 });
  assert.equal(report.results.length, 7);
  assert.deepEqual(report.results.map((result) => result.profile), ['warrior', 'architect', 'explorer', 'trader', 'diplomat', 'scientist', 'passive']);
  for (const result of report.results) {
    assert.equal(result.days.length, 90, `${result.profile} has a full 90-day record`);
    assert.deepEqual(result.invariantErrors, [], `${result.profile} keeps resources non-negative and within storage`);
    assert.ok(result.totals.maxPendingClaimRecords <= 1, `${result.profile} keeps pending overflow claims aggregated`);
    for (const day of [30, 60, 90]) {
      assert.ok(result.days[day - 1].score > 0, `${result.profile} retains measurable progress at day ${day}`);
      assert.ok(result.days[day - 1].empireLevel >= 1, `${result.profile} has a valid Empire Level at day ${day}`);
    }
  }
  assert.equal(report.checks.find((check) => check.key === 'invariants').pass, true);
});

test('cached production preserves the full minute-by-minute simulation result', () => {
  const cached = simulateProfile('explorer', { days: 14, seed: 731 });
  const uncached = simulateProfile('explorer', { days: 14, seed: 731, cacheProduction: false });
  assert.deepEqual(cached, uncached, 'memoization must not change economy, missions, timers or checkpoints');
});

test('the same seed gives the same game, so a balance change shows up as a diff', () => {
  assert.deepEqual(simulateProfile('explorer', { days: 2, seed: 42 }), simulateProfile('explorer', { days: 2, seed: 42 }));
  assert.deepEqual(simulateProfile('warrior', { days: 2, seed: 42 }).days, simulateProfile('warrior', { days: 2, seed: 42 }).days);
});

test('every profile names a known schedule and an unknown profile is refused', () => {
  for (const profile of Object.values(PROFILES)) assert.ok(['active', 'passive'].includes(profile.schedule));
  assert.throws(() => simulateProfile('tourist'), /Unknown bot profile/);
});

test('the long-horizon CLI documents its diagnostic scope and rejects unapproved horizons', () => {
  const help = execFileSync(process.execPath, ['scripts/long-horizon-sim.mjs', '--help'], { encoding: 'utf8' });
  assert.match(help, /90, 180, 365, 800 days/);
  assert.match(help, /does not yet simulate the planned Frontier v2 content/);
  assert.match(help, /--profiles warrior,architect,explorer,trader,diplomat,scientist,passive/);
  const invalid = spawnSync(process.execPath, ['scripts/long-horizon-sim.mjs', '--horizons', '30'], { encoding: 'utf8' });
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /supports only: 90, 180, 365, 800/);
  const invalidProfile = spawnSync(process.execPath, ['scripts/long-horizon-sim.mjs', '--profiles', 'tourist'], { encoding: 'utf8' });
  assert.notEqual(invalidProfile.status, 0);
  assert.match(invalidProfile.stderr, /supports only: warrior, architect, explorer, trader, diplomat, scientist, passive/);
});

test('CI cancels superseded PR runs while retaining all seven 800-day profile gates', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(workflow, /^concurrency:\s*\n  group: \\$\\{\\{ github\\.workflow \\}\\}-\\$\\{\\{ github\\.event\\.pull_request\\.number \\|\\| github\\.ref \\}\\}\s*\n  cancel-in-progress: true/m);
  assert.match(workflow, /profile: \\[warrior, architect, explorer, trader, diplomat, scientist, passive\\]/);
  assert.match(workflow, /timeout-minutes: 120/);
});

test('a Storage Sphere priority is eligible only when its next level is affordable', () => {
  const state = {
    levels: {},
    techs: {},
    planet: {
      metal: 0, nanite: 0, plasma: 0, data: 0,
      metal_capacity: 10000, nanite_capacity: 8000, plasma_capacity: 6000, data_capacity: 5000
    }
  };
  assert.equal(canStartBuilding(state, 'storage_sphere'), false);
  state.planet.metal = 1000;
  state.planet.nanite = 500;
  assert.equal(canStartBuilding(state, 'storage_sphere'), true);
});

test('wait estimate uses the slowest missing resource and spots costs that can never be paid', () => {
  const planet = { metal: 100, nanite: 0, plasma: 0, data: 0, metal_capacity: 1000, nanite_capacity: 1000, plasma_capacity: 1000, data_capacity: 1000 };
  assert.equal(estimateWaitSeconds(planet, { metal: 100, nanite: 60 }, { metal: 200, nanite: 30 }), 3600);
  assert.equal(estimateWaitSeconds(planet, { metal: 100, plasma: 0 }, { plasma: 10 }), Infinity);
  assert.equal(estimateWaitSeconds(planet, { metal: 100 }, { metal: 5000 }), Infinity);
});

test('shared rules keep the values the game used before they moved into economy.js', () => {
  assert.equal(researchDuration(240, 0, 1), Math.max(30, Math.ceil(240 / 1.1)));
  assert.equal(researchDuration(720, 3, 4), Math.max(30, Math.ceil(720 * Math.pow(1.35, 3) / 1.4)));
  assert.equal(expeditionFuel(2), 80);
  assert.equal(expeditionDuration(90, 'spark', 1), 90);
  assert.equal(expeditionDuration(240, 'wayfarer', 3), Math.ceil(240 * 0.9 * 0.95));
  assert.equal(missingRequirement({ codex: 2, star_atlas: 1 }, { codex: 2 }, { star_atlas: 1 }), null);
  assert.deepEqual(missingRequirement({ codex: 2 }, { codex: 1 }, {}), { key: 'codex', required: 2, actual: 1 });
  const outcomes = [{ key: 'a', weight: 1 }, { key: 'b', weight: 3 }];
  assert.deepEqual([0, 1, 3, 4].map((seed) => chooseWeightedOutcome(seed, outcomes).key), ['a', 'b', 'b', 'a']);
});

test('the simulator starts from the same stock and storage as a new planet row', () => {
  const sql = readFileSync(new URL('../migrations/001_init.sql', import.meta.url), 'utf8');
  const capacitySql = readFileSync(new URL('../migrations/039_early_economy_capacity.sql', import.meta.url), 'utf8');
  const fallback = (column) => Number(sql.match(new RegExp(`\\b${column} BIGINT NOT NULL DEFAULT (\\d+)`))[1]);
  const capacityDefault = (column) => Number(capacitySql.match(new RegExp(`ALTER COLUMN ${column} SET DEFAULT (\\d+)`))[1]);
  // Migration 015 renamed crystal to nanite and isotope to plasma; migration 039 raises the final capacity defaults.
  assert.deepEqual(STARTING_PLANET.resources, { metal: fallback('metal'), nanite: fallback('crystal'), plasma: fallback('isotope'), data: fallback('data') });
  assert.deepEqual(STARTING_PLANET.capacity, {
    metal: capacityDefault('metal_capacity'), nanite: capacityDefault('nanite_capacity'),
    plasma: capacityDefault('plasma_capacity'), data: capacityDefault('data_capacity')
  });
});
