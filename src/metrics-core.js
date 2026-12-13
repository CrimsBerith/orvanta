// Pure parts of the balance metrics (plan step A5): targets, the "nothing to do" test and the
// report layout. No database here, so unit tests can load it.
import { BUILDINGS } from './catalog.js';
import { buildingCost, canAfford, missingRequirement } from './economy.js';

export const METRIC_TARGETS = Object.freeze({
  tutorialCompletion: { min: 0.80 },
  day1Retention: { min: 0.50 },
  day7Retention: { min: 0.25 },
  idleShare: { max: 0.10 },
  firstWeekAttacksPerDay: { max: 2 },
  powerTop10Share: { max: 0.40 }
});

// "Nothing to do" at sign-in: no construction or research running, no fleet out, and no
// building's next level is both unlocked and affordable on any planet.
export function isIdleSnapshot(snapshot, { fleetsBusy = false } = {}) {
  if (!snapshot) return null;
  if (fleetsBusy || snapshot.activeResearchJob) return false;
  if ((snapshot.expeditions || []).some((row) => row.status === 'active')) return false;
  const techs = Object.fromEntries((snapshot.technologies || []).map((row) => [row.technology_key, Number(row.level)]));
  for (const planet of snapshot.planets || []) {
    if (planet.activeBuildingJob) return false;
    const levels = Object.fromEntries((planet.buildings || []).map((row) => [row.building_key, Number(row.level)]));
    for (const [key, definition] of Object.entries(BUILDINGS)) {
      if (missingRequirement(definition.requirements, levels, techs)) continue;
      if (canAfford(planet, buildingCost(definition.base, (levels[key] || 0) + 1))) return false;
    }
  }
  return true;
}

export function judgeMetric(key, value) {
  const target = METRIC_TARGETS[key];
  if (!target || value === null || value === undefined) return 'NO DATA';
  if (target.min !== undefined && value < target.min) return 'MISS';
  if (target.max !== undefined && value >= target.max) return 'MISS';
  return 'PASS';
}

const LABELS = Object.freeze({
  tutorialCompletion: 'Finished the first 10-minute guide',
  day1Retention: 'Came back the next day',
  day7Retention: 'Came back on day 7',
  idleShare: 'Sign-ins with nothing to do',
  firstWeekAttacksPerDay: 'Attacks per player-day, first week after protection',
  powerTop10Share: 'Power held by the top 10%'
});

function formatValue(key, value) {
  if (value === null || value === undefined) return '—';
  return key === 'firstWeekAttacksPerDay' ? value.toFixed(2) : `${(value * 100).toFixed(1)}%`;
}

function formatTarget(key) {
  const target = METRIC_TARGETS[key];
  if (key === 'firstWeekAttacksPerDay') return `< ${target.max}`;
  return target.min !== undefined ? `≥ ${target.min * 100}%` : `< ${target.max * 100}%`;
}

export function formatMetricsReport(metrics) {
  const rows = Object.keys(METRIC_TARGETS).map((key) =>
    `| ${LABELS[key]} | ${formatValue(key, metrics[key].value)} | ${formatTarget(key)} | ${judgeMetric(key, metrics[key].value)} |`);
  return [
    `# Balance metrics ${metrics.since} → ${metrics.until}`,
    '',
    '| metric | value | target | result |',
    '|---|---|---|---|',
    ...rows,
    '',
    'The server error rate and resource waits come from the API log and `npm run sim:economy`.'
  ].join('\n');
}
