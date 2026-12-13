#!/usr/bin/env node
// Prints the economy simulation report (plan item A3): npm run sim:economy -- [--days 14] [--seed 1] [--json]
import { formatSimulationReport, runEconomySimulation } from '../src/economy-sim.js';

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1) throw new Error(`--${name} needs a whole number of at least 1.`);
  return value;
}

const days = option('days', 14);
if (days > 60) throw new Error('--days can be at most 60.');
const report = runEconomySimulation({ days, seed: option('seed', 1) });
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
else console.log(formatSimulationReport(report));
