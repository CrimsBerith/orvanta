// Plan item B3: the construction queue rules shared by the game, the worker and the simulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILD_QUEUE_SLOTS, chainQueue, planQueueCancel, projectedLevels, refundOf } from '../src/build-queue.js';
import { runEconomySimulation } from '../src/economy-sim.js';

const job = (id, building_key, target_level, extra = {}) => ({ id, building_key, target_level, costs: { metal: 100 * target_level, nanite: 10 }, duration_seconds: 60, ...extra });

test('a planet queue holds three jobs', () => {
  assert.equal(BUILD_QUEUE_SLOTS, 3);
});

test('projected levels count every queued level', () => {
  assert.deepEqual(projectedLevels({ deep_bore: 2 }, [job('a', 'deep_bore', 3), job('b', 'deep_bore', 4), job('c', 'codex', 1)]), { deep_bore: 4, codex: 1 });
});

test('cancelling a level also cancels the higher levels of that building queued after it', () => {
  const jobs = [job('a', 'deep_bore', 3), job('b', 'nanite_hive', 2), job('c', 'deep_bore', 4)];
  const plan = planQueueCancel({ deep_bore: 2, nanite_hive: 1 }, {}, jobs, 'a');
  assert.deepEqual(plan.cancelled.map((item) => item.id), ['a', 'c']);
  assert.deepEqual(plan.kept.map((item) => item.id), ['b']);
});

test('cancelling a requirement also cancels the building queued on it', () => {
  // The Slipway needs Codex 1, and the Orbital Ring needs Slipway 2.
  const jobs = [job('a', 'codex', 1), job('b', 'slipway', 1), job('c', 'deep_bore', 2)];
  const plan = planQueueCancel({ deep_bore: 1 }, {}, jobs, 'a');
  assert.deepEqual(plan.kept.map((item) => item.id), ['c']);
  assert.deepEqual(plan.cancelled.map((item) => item.id), ['a', 'b']);
  assert.deepEqual(planQueueCancel({ codex: 1, slipway: 1 }, {}, [job('x', 'slipway', 2), job('y', 'orbital_ring', 1)], 'x').cancelled.map((item) => item.id), ['x', 'y']);
});

test('cancelling the last job keeps the rest, and an unknown job is not found', () => {
  const jobs = [job('a', 'deep_bore', 3), job('b', 'codex', 1)];
  assert.deepEqual(planQueueCancel({ deep_bore: 2 }, {}, jobs, 'b').kept.map((item) => item.id), ['a']);
  assert.equal(planQueueCancel({ deep_bore: 2 }, {}, jobs, 'zzz'), null);
});

test('the refund is everything the cancelled jobs cost', () => {
  assert.deepEqual(refundOf([job('a', 'deep_bore', 3), { costs: JSON.stringify({ plasma: 5, data: 2 }) }]), { metal: 300, nanite: 10, plasma: 5, data: 2 });
});

test('queued jobs start when the one before them finishes', () => {
  const start = new Date('2026-01-01T00:00:00Z');
  const running = job('a', 'deep_bore', 3, { started_at: start, completes_at: new Date(start.getTime() + 600_000) });
  const times = chainQueue([running, job('b', 'codex', 1, { duration_seconds: 120 }), job('c', 'codex', 2, { duration_seconds: 30 })], new Date(), { keepFirst: true });
  assert.equal(times[0].completesAt.toISOString(), '2026-01-01T00:10:00.000Z');
  assert.equal(times[1].startsAt.toISOString(), '2026-01-01T00:10:00.000Z');
  assert.equal(times[1].completesAt.toISOString(), '2026-01-01T00:12:00.000Z');
  assert.equal(times[2].completesAt.toISOString(), '2026-01-01T00:12:30.000Z');
  const fresh = chainQueue([job('b', 'codex', 1, { duration_seconds: 120 })], start);
  assert.equal(fresh[0].completesAt.toISOString(), '2026-01-01T00:02:00.000Z');
});

test('with the queue, play styles stay within 15% and no one waits over 30 minutes in week 1', () => {
  const report = runEconomySimulation({ days: 14 });
  const checks = Object.fromEntries(report.checks.map((check) => [check.key, check]));
  const profileSummary = report.results.map((result) => {
    const last = result.days.at(-1);
    const week = result.days.slice(0, 7);
    const longestWait = week.reduce((best, day) => day.maxWaitSeconds > best.maxWaitSeconds ? day : best, week[0]);
    return {
      profile: result.profile, level: last.empireLevel, score: last.score,
      maxWait: longestWait.maxWaitSeconds, maxWaitKey: longestWait.maxWaitKey,
      waitDay: longestWait.day, levels: last.levels, techs: last.techs
    };
  });
  assert.equal(checks.active_spread.pass, true, `spread ${checks.active_spread.value}; ${JSON.stringify(profileSummary)}`);
  assert.equal(checks.first_week_wait.pass, true, `wait ${checks.first_week_wait.value}; ${JSON.stringify(profileSummary)}`);
});

test('two build lines run independent jobs side by side and wait for a dependency (plan item C1)', async () => {
  const { scheduleQueue } = await import('../src/build-queue.js');
  const start = new Date('2026-01-01T00:00:00Z');
  const jobs = [
    job('a', 'deep_bore', 3, { duration_seconds: 600 }),
    job('b', 'nanite_hive', 2, { duration_seconds: 300 }),
    job('c', 'deep_bore', 4, { duration_seconds: 60 }),
    job('d', 'codex', 1, { duration_seconds: 60 }),
    job('e', 'slipway', 1, { duration_seconds: 60 })
  ];
  const times = Object.fromEntries(scheduleQueue(jobs, start, { lines: 2 }).map((time) => [time.id, time]));
  const at = (id, key) => (times[id][key].getTime() - start.getTime()) / 1000;
  assert.equal(at('a', 'startsAt'), 0);
  assert.equal(at('b', 'startsAt'), 0, 'the second line takes another building at once');
  assert.equal(at('c', 'startsAt'), 600, 'the next level waits for the one before it');
  assert.equal(at('d', 'startsAt'), 300, 'Codex takes the line that freed up and does not wait behind it');
  assert.equal(at('e', 'startsAt'), 360, 'the Slipway waits for the Codex it needs');
  const single = scheduleQueue(jobs, start, { lines: 1 }).at(-1);
  assert.equal((single.completesAt.getTime() - start.getTime()) / 1000, 1080, 'one line runs everything in a row');
});

test('a running job keeps its time and holds a line', async () => {
  const { scheduleQueue } = await import('../src/build-queue.js');
  const start = new Date('2026-01-01T00:00:00Z');
  const running = job('a', 'deep_bore', 3, { status: 'active', started_at: start, completes_at: new Date(start.getTime() + 600_000) });
  const times = scheduleQueue([running, job('b', 'codex', 1, { duration_seconds: 60 })], new Date(start.getTime() + 60_000), { lines: 2, isRunning: (item) => item.status === 'active' });
  assert.equal(times[0].completesAt.toISOString(), '2026-01-01T00:10:00.000Z');
  assert.equal(times[1].startsAt.toISOString(), '2026-01-01T00:01:00.000Z');
});
