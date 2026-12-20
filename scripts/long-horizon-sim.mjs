#!/usr/bin/env node
// Long-horizon economy diagnostics (plan item LT-001).
// Profiles run independently in worker threads; each still advances in exact one-minute game steps.
// Usage: npm run sim:long -- [--horizons 90,180,365,800] [--seeds 1,2,3] [--json]
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { evaluateEconomySimulation, PROFILES, simulateProfile } from '../src/economy-sim.js';

const ALLOWED_HORIZONS = Object.freeze([90, 180, 365, 800]);
const CHECKPOINT_DAYS = Object.freeze([30, 60, 90, 180, 365, 800]);

function usage() {
  return [
    'ORVANTA long-horizon economy diagnostics',
    '',
    'Usage: npm run sim:long -- [--horizons 90,180,365,800] [--seeds 1,2,3] [--json]',
    '',
    'The simulator uses the current authoritative economy, expedition, contract and combat formulas.',
    'It reports existing-game economy survival only; it does not yet simulate the planned Frontier v2 content.',
    'Allowed horizons: 90, 180, 365, 800 days. Seeds: integers from 1 to 20.',
    'Independent player profiles run in parallel, up to the available CPU count.',
    'Set ORVANTA_SIM_WORKERS to override the worker count.'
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

function summarize(report) {
  const checkpoints = CHECKPOINT_DAYS.filter((day) => day <= report.days);
  const invariantErrors = report.results.reduce((sum, result) => sum + result.invariantErrors.length, 0);
  const profiles = report.results.map((result) => ({
    profile: result.profile,
    schedule: result.schedule,
    totals: result.totals,
    invariantErrors: result.invariantErrors.length,
    checkpoints: Object.fromEntries(checkpoints.map((day) => [day, checkpoint(result.days[day - 1])]))
  }));
  const misses = report.checks.filter((check) => !check.pass).map((check) => ({
    key: check.key,
    gate: check.gate,
    label: check.label
  }));
  return {
    days: report.days,
    seed: report.seed,
    invariantErrors,
    balanceCheckMisses: misses,
    profiles
  };
}

function runProfileInWorker(profileKey, days, seed) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { profileKey, days, seed }
    });
    let received = false;
    worker.once('message', (message) => {
      received = true;
      if (!message?.ok) {
        const error = new Error(message?.error?.message || `Worker failed for profile ${profileKey}.`);
        if (message?.error?.stack) error.stack = message.error.stack;
        reject(error);
        return;
      }
      resolve(message.result);
    });
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`Worker for ${profileKey} exited with code ${code}.`));
      else if (!received) reject(new Error(`Worker for ${profileKey} exited without a result.`));
    });
  });
}

async function simulateProfilesInParallel(days, seed, workerCount) {
  const profileKeys = Object.keys(PROFILES);
  const results = new Array(profileKeys.length);
  let nextIndex = 0;
  const lane = async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= profileKeys.length) return;
      results[index] = await runProfileInWorker(profileKeys[index], days, seed + index * 7919);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workerCount, profileKeys.length) }, () => lane()));
  return results;
}

if (!isMainThread) {
  try {
    const { profileKey, days, seed } = workerData;
    const result = simulateProfile(profileKey, { days, seed });
    parentPort.postMessage({ ok: true, result });
  } catch (error) {
    parentPort.postMessage({ ok: false, error: { message: error?.message || String(error), stack: error?.stack } });
  } finally {
    parentPort.close();
  }
} else {
  if (process.argv.includes('--help')) {
    process.stdout.write(`${usage()}\n`);
  } else {
    const allowedFlags = new Set(['--horizons', '--seeds', '--json']);
    for (const arg of process.argv.slice(2)) {
      if (arg.startsWith('--') && !allowedFlags.has(arg)) throw new Error(`Unknown option: ${arg}`);
    }
    const horizons = listOption('horizons', ALLOWED_HORIZONS, ALLOWED_HORIZONS);
    const seeds = listOption('seeds', [1], null, { min: 1, max: 20 });
    const configuredWorkers = Number(process.env.ORVANTA_SIM_WORKERS);
    const workerCount = Math.max(1, Math.min(
      Object.keys(PROFILES).length,
      Number.isInteger(configuredWorkers) && configuredWorkers > 0 ? configuredWorkers : availableParallelism()
    ));
    const reports = [];

    for (const days of horizons) {
      for (const seed of seeds) {
        const results = await simulateProfilesInParallel(days, seed, workerCount);
        reports.push(summarize(evaluateEconomySimulation({ days, seed, results })));
      }
    }

    if (process.argv.includes('--json')) {
      process.stdout.write(`${JSON.stringify(reports, null, 2)}\n`);
    } else {
      process.stdout.write(`Long-horizon worker pool: ${workerCount} CPU worker(s).\n`);
      for (const report of reports) {
        process.stdout.write(
          `\n${report.days}-day horizon · seed ${report.seed} · invariant errors: ${report.invariantErrors}\n`
        );
        process.stdout.write(`Balance-check misses: ${report.balanceCheckMisses.map((item) => item.key).join(', ') || 'none'}\n`);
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
  }
}
