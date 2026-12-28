import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gateFailures, runEconomySimulation, TRACKED_ONLY, simulateProfile } from '../src/economy-sim.js';
import { combatGateFailures, runCombatMatrix } from '../src/combat-sim.js';

test('plan item F1: every gated economy target passes, and each tracked target still misses', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  assert.deepEqual(gateFailures(report.checks), [], JSON.stringify(report.checks));
  const keys = report.checks.map((check) => check.key);
  for (const key of Object.keys(TRACKED_ONLY)) {
    assert.ok(keys.includes(key), `${key} is a real check`);
    const check = report.checks.find((c) => c.key === key);
    assert.equal(check.gate, false);
    assert.equal(check.pass, false, `${key} passes now, so move it back to the gate`);
  }
  assert.ok(report.checks.filter((check) => check.gate).length >= 7, 'most targets are gated');
});

test('cached production matches uncached output after build and research completions', () => {
  const options = { days: 30, seed: 19 };
  const cached = simulateProfile('scientist', options);
  const uncached = simulateProfile('scientist', { ...options, cacheProduction: false });
  assert.deepEqual(cached, uncached);
});

test('gateFailures lists only gated misses', () => {
  const checks = [
    { key: 'a', gate: true, pass: true }, { key: 'b', gate: true, pass: false },
    { key: 'c', gate: false, pass: false }, { key: 'd', gate: false, pass: true }
  ];
  assert.deepEqual(gateFailures(checks).map((check) => check.key), ['b']);
});

test('the combat gate passes today and names a broken counter or a dominant ship', () => {
  assert.deepEqual(combatGateFailures(runCombatMatrix({ trials: 100, seed: 1 })), []);
  const broken = {
    triangle: [{ stronger: 'lance', weaker: 'bastion', winRate: 0.41, pass: false }, { stronger: 'spark', weaker: 'falcon', winRate: 0.7, pass: true }],
    dominant: ['lance']
  };
  assert.deepEqual(combatGateFailures(broken), ['lance beats bastion in 41% of battles (target 60%)', 'dominant ship: lance']);
});

test('CI checks pull requests and main pushes without duplicating feature-branch pushes', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(workflow, /push:\n\s+branches:\n\s+- main/);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /workflow_dispatch:/);
});

test('CI runs all 800-day profiles in parallel and aggregates their survival results', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const longScript = readFileSync('scripts/long-horizon-sim.mjs', 'utf8');
  const profileJobStart = workflow.indexOf('\n  long-horizon-profile:');
  const aggregateJobStart = workflow.indexOf('\n  long-horizon-economy:');
  assert.notEqual(profileJobStart, -1, 'each long-horizon profile has its own CI job');
  assert.notEqual(aggregateJobStart, -1, 'the aggregate survival check keeps its stable job name');
  const mainJob = workflow.slice(workflow.indexOf('  verify-postgres-staging:'), profileJobStart);
  const profileJob = workflow.slice(profileJobStart, aggregateJobStart);
  const aggregateJob = workflow.slice(aggregateJobStart);
  assert.doesNotMatch(mainJob, /sim:long/, 'the 25-minute staging job is not blocked by the long simulation');
  assert.match(profileJob, /timeout-minutes: 120/);
  assert.match(profileJob, /profile: \[warrior, architect, explorer, trader, diplomat, scientist, passive\]/);
  assert.match(profileJob, /run: npm run sim:long -- --horizons 800 --seeds 1 --profiles \$\{\{ matrix\.profile \}\}/);
  assert.match(aggregateJob, /needs: long-horizon-profile/);
  assert.match(aggregateJob, /needs\.long-horizon-profile\.result/);
  assert.match(longScript, /simulateProfile\(profile, \{ days, seed \}\)/);
  assert.match(longScript, /CHECKPOINT_DAYS = Object\.freeze\(\[30, 60, 90, 180, 365, 800\]\)/);
  assert.match(longScript, /checkpoints: Object\.fromEntries\(checkpoints\.map/);
});

test('the gate script passes on the current balance and CI runs it', () => {
  const out = execFileSync(process.execPath, ['scripts/sim-gate.mjs', '--seeds', '1'], { encoding: 'utf8' });
  assert.match(out, /Balance gate passed\./);
  assert.match(out, /\[TRACK\]/);
  assert.match(readFileSync('.github/workflows/ci.yml', 'utf8'), /run: npm run sim:gate/);
});
