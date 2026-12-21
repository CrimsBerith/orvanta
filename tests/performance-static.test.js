// Plan item F3: static checks on the heavy queries (O7, O8) and the 200-player load step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('O7: one power score function, used by combat and metrics, with indexes for ships in flight', () => {
  const migration = read('migrations/034_power_score.sql');
  assert.match(migration, /CREATE OR REPLACE FUNCTION empire_power_score\(target_empire UUID\) RETURNS BIGINT/);
  for (const index of ['fleet_missions_owner_empire_live_idx', 'npc_pve_missions_owner_empire_live_idx', 'pirate_raids_owner_empire_live_idx',
    'sector_operations_owner_empire_live_idx', 'alliance_defense_donor_live_idx', 'alliance_defense_host_live_idx']) {
    assert.ok(migration.includes(index), `${index} missing`);
  }
  const combat = read('src/combat.js');
  assert.match(combat, /SELECT empire_power_score\(\$1\) AS score/);
  assert.match(combat, /p\.system_x BETWEEN \$3-40 AND \$3\+40 AND p\.system_y BETWEEN \$4-40 AND \$4\+40/, 'targets are boxed before scoring');
  assert.ok(!/FROM ship_inventory/.test(combat.slice(combat.indexOf('export async function getCombatTargets'), combat.indexOf('export async function launchAttack'))));
  const metrics = read('src/metrics.js');
  assert.ok(metrics.includes('empire_power_score(e.id)'));
  assert.ok(!metrics.includes('empirePowerScore'), 'metrics no longer scores empires one call at a time');
});

test('O8: rankings aggregate once per table instead of three subqueries per empire', () => {
  const social = read('src/social.js');
  const rankings = social.slice(social.indexOf('export async function getRankings'));
  for (const cte of ['colony_counts AS', 'building_sums AS', 'research_sums AS']) assert.ok(rankings.includes(cte), `${cte} missing`);
  assert.ok(!rankings.includes('WHERE p.empire_id=e.id'), 'no correlated per-empire subquery');
});

test('200-player load: local only address spread, think time, per-route p95 and a CI step with the plan targets', () => {
  const load = read('scripts/staging-load.mjs');
  assert.ok(load.includes('Math.min(250'));
  assert.ok(load.includes("process.env.LOAD_SPREAD_CLIENT_IPS === 'YES'"));
  assert.ok(load.includes("throw new Error('LOAD_SPREAD_CLIENT_IPS is only for a local API.')"));
  assert.ok(load.includes('198.18.'));
  assert.ok(load.includes('THINK_MS'));
  assert.ok(load.includes('routeP95Ms'));
  assert.ok(load.includes('normalizeRouteMetricPath'));
  assert.ok(load.includes('routeSampleCounts'), 'per-route reports must include sample counts');

  const ci = read('.github/workflows/ci.yml');
  const step = ci.slice(ci.indexOf('- name: 200-player load'), ci.indexOf('- name: Configure PostgreSQL 16 client tools'));
  for (const line of ['VUS: 200', 'ACCOUNTS: 200', 'MAX_READ_P95_MS: 750', 'MAX_WRITE_P95_MS: 1500', 'LOAD_SPREAD_CLIENT_IPS: YES', 'INVARIANT_DATABASE_URL']) {
    assert.ok(step.includes(line), `${line} missing from the 200-player step`);
  }
  // The loopback proxy is trusted only by the API started for these checks, never in the job-wide env.
  const jobEnv = ci.slice(ci.indexOf('    env:'), ci.indexOf('    steps:'));
  assert.ok(!jobEnv.includes('TRUSTED_PROXY_IPS'));
  const startApi = ci.slice(ci.indexOf('- name: Start API\n'), ci.indexOf('- name: Start separate game worker'));
  assert.ok(startApi.includes('TRUSTED_PROXY_IPS: 127.0.0.1'));
});
