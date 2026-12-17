import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_EVENT_TYPES, MAX_EVENT_METADATA_BYTES, normalizeGameEvent } from '../src/game-events.js';
import { METRIC_TARGETS, isIdleSnapshot, judgeMetric, formatMetricsReport } from '../src/metrics-core.js';

const rich = { metal: 50_000, nanite: 50_000, plasma: 50_000, data: 50_000 };
const broke = { metal: 0, nanite: 0, plasma: 0, data: 0 };

function snapshot(planet = {}, extra = {}) {
  return {
    planets: [{ ...broke, buildings: [{ building_key: 'deep_bore', level: 1 }], activeBuildingJob: null, ...planet }],
    technologies: [], activeResearchJob: null, expeditions: [], ...extra
  };
}

test('game events accept only known types and small object metadata', () => {
  assert.deepEqual(GAME_EVENT_TYPES, ['session.login', 'pvp.attack.received', 'tutorial.step']);
  assert.equal(normalizeGameEvent('session.login', { idle: true }).json, '{"idle":true}');
  assert.throws(() => normalizeGameEvent('session.logout'), /Unknown game event type/);
  assert.throws(() => normalizeGameEvent('tutorial.step', []), /must be an object/);
  assert.throws(() => normalizeGameEvent('tutorial.step', { note: 'x'.repeat(MAX_EVENT_METADATA_BYTES) }), /too large/);
});

test('a sign-in is idle only when nothing runs and nothing is affordable', () => {
  assert.equal(isIdleSnapshot(snapshot()), true);
  assert.equal(isIdleSnapshot(snapshot(rich)), false, 'an affordable upgrade is something to do');
  assert.equal(isIdleSnapshot(snapshot({ activeBuildingJob: { id: 'b' } })), false);
  assert.equal(isIdleSnapshot(snapshot({}, { activeResearchJob: { id: 'r' } })), false);
  assert.equal(isIdleSnapshot(snapshot({}, { expeditions: [{ status: 'active' }] })), false);
  assert.equal(isIdleSnapshot(snapshot({}, { expeditions: [{ status: 'completed' }] })), true);
  assert.equal(isIdleSnapshot(snapshot(), { fleetsBusy: true }), false);
  assert.equal(isIdleSnapshot(null), null, 'no empire yet means no assessment');
});

test('locked buildings do not count as something to do', () => {
  // Enough for a Memory Core, which needs Codex 1; every unlocked building is out of reach.
  const levels = (codex) => [
    { building_key: 'deep_bore', level: 10 }, { building_key: 'nanite_hive', level: 10 },
    { building_key: 'star_siphon', level: 10 }, { building_key: 'energy_core', level: 10 },
    { building_key: 'codex', level: codex }
  ];
  const lockedStock = { metal: 500, nanite: 1000, plasma: 100, data: 0 };
  const unlockedStock = { metal: 700, nanite: 1000, plasma: 100, data: 0 };
  assert.equal(isIdleSnapshot(snapshot({ ...lockedStock, buildings: levels(0) })), true);
  assert.equal(isIdleSnapshot(snapshot({ ...unlockedStock, buildings: levels(1) })), false, 'unlocked, the Memory Core is something to do');
});

test('metrics are judged against the plan targets', () => {
  assert.deepEqual(Object.keys(METRIC_TARGETS).sort((a, b) => a.localeCompare(b)), [
    'day1Retention', 'day7Retention', 'firstWeekAttacksPerDay', 'idleShare', 'powerTop10Share', 'tutorialCompletion'
  ]);
  assert.equal(judgeMetric('day1Retention', 0.5), 'PASS');
  assert.equal(judgeMetric('day1Retention', 0.49), 'MISS');
  assert.equal(judgeMetric('idleShare', 0.09), 'PASS');
  assert.equal(judgeMetric('idleShare', 0.10), 'MISS');
  assert.equal(judgeMetric('firstWeekAttacksPerDay', 2), 'MISS');
  assert.equal(judgeMetric('tutorialCompletion', null), 'NO DATA');
});

test('the report lists every metric with its target', () => {
  const metrics = { since: '2026-12-01T00:00:00.000Z', until: '2026-12-08T00:00:00.000Z' };
  for (const key of Object.keys(METRIC_TARGETS)) metrics[key] = { value: null };
  metrics.day1Retention = { value: 0.6 };
  metrics.firstWeekAttacksPerDay = { value: 0.5 };
  const text = formatMetricsReport(metrics);
  assert.match(text, /Came back the next day \| 60\.0% \| ≥ 50% \| PASS/);
  assert.match(text, /Attacks per player-day, first week after protection \| 0\.50 \| < 2 \| PASS/);
  assert.match(text, /Finished the first 10-minute guide \| — \| ≥ 80% \| NO DATA/);
});
