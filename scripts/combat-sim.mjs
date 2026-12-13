#!/usr/bin/env node
import { runCombatMatrix, formatCombatReport } from '../src/combat-sim.js';

function readOption(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isSafeInteger(value) || value < 1) {
    console.error(`--${name} needs a positive whole number.`);
    process.exit(2);
  }
  return value;
}

const report = runCombatMatrix({
  trials: readOption('trials', 200),
  budget: readOption('budget', 26_000),
  seed: readOption('seed', 1)
});
console.log(process.argv.includes('--json') ? JSON.stringify(report, null, 2) : formatCombatReport(report));
