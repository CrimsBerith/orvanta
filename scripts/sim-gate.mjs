#!/usr/bin/env node
// Plan item F1: the balance targets as a CI gate. Runs the economy simulation on a few seeds and the combat
// matrix, prints one line per target and exits 1 when a gated target misses: npm run sim:gate -- [--seeds 3]
import { gateFailures, runEconomySimulation } from '../src/economy-sim.js';
import { combatGateFailures, runCombatMatrix } from '../src/combat-sim.js';

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 20) throw new Error(`--${name} needs a whole number from 1 to 20.`);
  return value;
}

const failures = [];
for (let seed = 1; seed <= option('seeds', 3); seed += 1) {
  const report = runEconomySimulation({ days: 14, seed });
  for (const check of report.checks) {
    const tag = check.gate ? 'GATE' : 'TRACK';
    console.log(`economy seed ${seed}: ${check.pass ? 'PASS' : 'MISS'} [${tag}] ${check.label}`);
  }
  failures.push(...gateFailures(report.checks).map((check) => `economy seed ${seed}: ${check.label}`));
}

const combat = runCombatMatrix({ trials: 200, seed: 1 });
const combatFailures = combatGateFailures(combat);
console.log(`combat: ${combatFailures.length ? 'MISS' : 'PASS'} [GATE] role triangle holds and no ship beats every other`);
failures.push(...combatFailures.map((line) => `combat: ${line}`));

if (failures.length) {
  console.error(`\nBalance gate failed (${failures.length}):\n${failures.map((line) => `- ${line}`).join('\n')}`);
  process.exit(1);
}
console.log('\nBalance gate passed.');
