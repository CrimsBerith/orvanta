import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gateFailures, runEconomySimulation, TRACKED_ONLY } from '../src/economy-sim.js';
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

test('CI runs one 800-day simulation with all long-horizon checkpoints', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const longScript = readFileSync('scripts/long-horizon-sim.mjs', 'utf8');
  const simulator = readFileSync('src/economy-sim.js', 'utf8');
  const longJobStart = workflow.indexOf('\n  long-horizon-economy:');
  assert.notEqual(longJobStart, -1, 'long-horizon simulation has its own CI job');
  const mainJob = workflow.slice(workflow.indexOf('  verify-postgres-staging:'), longJobStart);
  const longJob = workflow.slice(longJobStart);
  assert.doesNotMatch(mainJob, /sim:long/, 'the 25-minute staging job is not blocked by the long simulation');
  assert.match(longJob, /timeout-minutes: 45/);
  assert.match(longScript, /node:worker_threads/, 'independent profiles run in worker threads');
  assert.match(longScript, /new Worker\(/, 'the long run uses actual worker threads');
  assert.match(longScript, /evaluateEconomySimulation/, 'parallel results pass through the canonical balance checks');
  assert.match(simulator, /productionCache: new Map\(\)/, 'simulator caches repeated production states');
  assert.match(simulator, /accrueSimulationMinute/, 'minute resolution uses the allocation-light simulation accrual');
  assert.match(longJob, /run: npm run sim:long -- --horizons 800 --seeds 1/);
  assert.match(longScript, /if \(!allowed && values\.some/ , 'explicit allowed horizons must not be rejected by the generic 1–20 seed bounds');
  assert.match(longScript, /CHECKPOINT_DAYS = Object\.freeze\(\[30, 60, 90, 180, 365, 800\]\)/);
  assert.match(longScript, /checkpoints: Object\.fromEntries\(checkpoints\.map/);
});

test('the gate script passes on the current balance and CI runs it', () => {
  const out = execFileSync(process.execPath, ['scripts/sim-gate.mjs', '--seeds', '1'], { encoding: 'utf8' });
  assert.match(out, /Balance gate passed\./);
  assert.match(out, /\[TRACK\]/);
  assert.match(readFileSync('.github/workflows/ci.yml', 'utf8'), /run: npm run sim:gate/);
});
