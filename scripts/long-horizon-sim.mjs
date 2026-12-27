#!/usr/bin/env node
// Long-horizon economy diagnostics (plan item LT-001).
// Usage: npm run sim:long -- [--horizons 90,180,365,800] [--seeds 1,2,3] [--json]
import { PROFILES, simulateProfile } from '../src/economy-sim.js';

const ALLOWED_HORIZONS = Object.freeze([90, 180, 365, 800]);
const ALLOWED_PROFILES = Object.freeze(Object.keys(PROFILES));
const CHECKPOINT_DAYS = Object.freeze([30, 60, 90, 180, 365, 800]);

function usage() {
  return [
    'ORVANTA long-horizon economy diagnostics',
    '',
    'Usage: npm run sim:long -- [--horizons 90,180,365,800] [--seeds 1,2,3] [--profiles warrior,architect,explorer,trader,diplomat,scientist,passive] [--json]',
    '',
    'The simulator uses the current authoritative economy, expedition, contract and combat formulas.',
    'It reports existing-game economy survival only; it does not yet simulate the planned Frontier v2 content.',
    'Allowed horizons: 90, 180, 365, 800 days. Seeds: integers from 1 to 20.',
    `Allowed profiles: ${ALLOWED_PROFILES.join(', ')}.`
  ].join('\n');
}

function listOption(name, fallback, allowed, { min = 1, max = 20 } = {}) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return [...fallback];
  const raw = process.argv[index + 1];
  if (!raw || raw.startsWith('--')) throw new Error(`--${name} requires a comma-separated list.`);
  const values = raw.split(',').map((part) => Number(part.trim()));
  if (!values.length || values.some((value) => !Number.isInteger(value))) {
    throw new Error(`--${name} values must be whole numbers.`);
  }
  if (allowed && values.some((value) => !allowed.includes(value))) {
    throw new Error(`--${name} supports only: ${allowed.join(', ')}.`);
  }
  if (!allowed && values.some((value) => value < min || value > max)) {
    throw new Error(`--${name} values must be from ${min} to ${max}.`);
  }
  if (new Set(values).size !== values.length) throw new Error(`--${name} cannot contain duplicates.`);
  return values;
}

function stringListOption(name, fallback, allowed) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return [...fallback];
  const raw = process.argv[index + 1];
  if (!raw || raw.startsWith('--')) throw new Error(`--${name} requires a comma-separated list.`);
  const values = raw.split(',').map((part) => part.trim());
  if (!values.length || values.some((value) => !value)) throw new Error(`--${name} values cannot be empty.`);
  if (values.some((value) => !allowed.includes(value))) {
    throw new Error(`--${name} supports only: ${allowed.join(', ')}.`);
  }
  if (new Set(values).size !== values.length) throw new Error(`--${name} cannot contain duplicates.`);
  return values;
}

function checkpoint(day) {
  if (!day) return null;
  return {
    empireLevel: day.empireLevel,
    empireXp: day.empireXp,
    score: day.score,
    buildingLevels: day.buildingLevels,
    researchLevels: Object.values(day.techs || {}).reduce((sum, level) => sum + Number(level || 0), 0),
    ships: Object.values(day.ships || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0),
    shipsByType: day.ships,
    stock: day.stock,
    storageHours: day.storageHours,
    fullStorageMinutes: day.fullStorageMinutes
  };
}

function summarize(result, days, seed) {
  const checkpoints = CHECKPOINT_DAYS.filter((day) => day <= days);
  const profile = {
    profile: result.profile,
    schedule: result.schedule,
    totals: result.totals,
    invariantErrors: result.invariantErrors.length,
    checkpoints: Object.fromEntries(checkpoints.map((day) => [day, checkpoint(result.days[day - 1])]))
  };
  return {
    days,
    seed,
    invariantErrors: result.invariantErrors.length,
    balanceCheckMisses: null,
    profiles: [profile]
  };
}

if (process.argv.includes('--help')) {
  process.stdout.write(`${usage()}\n`);
  process.exit(0);
}

const allowedFlags = new Set(['--horizons', '--seeds', '--profiles', '--json']);
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--') && !allowedFlags.has(arg)) throw new Error(`Unknown option: ${arg}`);
}
const horizons = listOption('horizons', ALLOWED_HORIZONS, ALLOWED_HORIZONS);
const seeds = listOption('seeds', [1], null, { min: 1, max: 20 });
const profiles = stringListOption('profiles', ALLOWED_PROFILES, ALLOWED_PROFILES);
const reports = [];

for (const days of horizons) {
  for (const seed of seeds) {
    for (const profile of profiles) {
      const result = simulateProfile(profile, { days, seed });
      reports.push(summarize(result, days, seed));
    }
  }
}

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`);
} else {
  for (const report of reports) {
    process.stdout.write(
      `\n${report.days}-day horizon · seed ${report.seed} · invariant errors: ${report.invariantErrors}\n`
    );
    if (report.balanceCheckMisses) {
      process.stdout.write(`Balance-check misses: ${report.balanceCheckMisses.map((item) => item.key).join(', ') || 'none'}\n`);
    } else {
      process.stdout.write('Balance gate: covered by the aggregate 14-day simulation.\n');
    }
    for (const profile of report.profiles) {
      const checkpoints = Object.entries(profile.checkpoints).map(([day, value]) =>
        `D${day}: L${value.empireLevel}, research ${value.researchLevels}, ships ${value.ships}, score ${Math.round(value.score)}`
      );
      process.stdout.write(`- ${profile.profile} (${profile.schedule}): ${checkpoints.join(' | ')}; missions ${profile.totals.expeditions}; contracts ${profile.totals.contracts}; ships lost ${profile.totals.shipsLost}\n`);
    }
  }
}

if (reports.some((report) => report.invariantErrors > 0)) {
  process.stderr.write('\nLong-horizon simulation found resource/storage invariant violations.\n');
  process.exitCode = 1;
}
