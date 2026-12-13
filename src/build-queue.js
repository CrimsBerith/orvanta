// Plan item B3: the construction queue. These rules have no database access, so the game, the worker and the
// tests share them. A queue holds BUILD_QUEUE_SLOTS jobs per planet (five from Empire Level 10); they run one
// after another on one build line, or on two from Empire Level 5 (plan item C1).
import { BUILDINGS } from './catalog.js';
import { missingRequirement } from './economy.js';

export const BUILD_QUEUE_SLOTS = 3;

/** Building levels once every job in the queue has finished. */
export function projectedLevels(levels, jobs) {
  const projected = { ...levels };
  for (const job of jobs) projected[job.building_key] = Math.max(projected[job.building_key] || 0, Number(job.target_level));
  return projected;
}

/**
 * Which jobs a cancel removes. Cancelling a job also removes every later job that no longer makes sense without it:
 * a later level of the same building, or a building whose requirement it was. Jobs are in queue order.
 */
export function planQueueCancel(levels, techLevels, jobs, jobId) {
  if (!jobs.some((job) => job.id === jobId)) return null;
  const projected = { ...levels };
  const kept = [];
  const cancelled = [];
  for (const job of jobs) {
    const definition = BUILDINGS[job.building_key];
    const valid = job.id !== jobId
      && Number(job.target_level) === (projected[job.building_key] || 0) + 1
      && !missingRequirement(definition?.requirements || {}, projected, techLevels);
    if (valid) {
      projected[job.building_key] = Number(job.target_level);
      kept.push(job);
    } else {
      cancelled.push(job);
    }
  }
  return { kept, cancelled };
}

/** Resources a list of cancelled jobs gives back: everything they cost. */
export function refundOf(jobs) {
  const refund = { metal: 0, nanite: 0, plasma: 0, data: 0 };
  for (const job of jobs) {
    const costs = typeof job.costs === 'string' ? JSON.parse(job.costs) : job.costs || {};
    for (const key of Object.keys(refund)) refund[key] += Number(costs[key] || 0);
  }
  return refund;
}

/**
 * Start and finish times for jobs in queue order, on `lines` parallel build lines (plan item C1: Empire Level 5
 * opens a second line). Running jobs (`isRunning`) keep their times and hold a line until they finish; a free line
 * is free from `now`. Every other job takes the line where it can start soonest, but never starts before an earlier job it
 * depends on has finished: a lower level of the same building, or a building it requires.
 */
export function scheduleQueue(jobs, now, { lines = 1, isRunning = () => false } = {}) {
  const nowMs = new Date(now).getTime();
  const ends = new Map();
  const running = jobs.filter((job) => isRunning(job));
  const lineFree = running.map((job) => new Date(job.completes_at).getTime()).sort((a, b) => b - a).slice(0, Math.max(1, lines));
  while (lineFree.length < Math.max(1, lines)) lineFree.push(nowMs);
  const times = [];
  jobs.forEach((job, index) => {
    if (isRunning(job)) {
      const completesAt = new Date(job.completes_at);
      ends.set(job.id, completesAt.getTime());
      times.push({ id: job.id, startsAt: new Date(job.started_at), completesAt, running: true });
      return;
    }
    const requirements = BUILDINGS[job.building_key]?.requirements || {};
    let dependencyEnd = Number.NEGATIVE_INFINITY;
    for (const earlier of jobs.slice(0, index)) {
      if (earlier.building_key === job.building_key || earlier.building_key in requirements) {
        dependencyEnd = Math.max(dependencyEnd, ends.get(earlier.id));
      }
    }
    // Take the line where the job can start soonest; on a tie, the one that has been busy longest, so a line that
    // freed up earlier stays open for a later job that does not have to wait.
    let line = 0;
    for (let index = 1; index < lineFree.length; index += 1) {
      const start = Math.max(lineFree[index], dependencyEnd);
      const best = Math.max(lineFree[line], dependencyEnd);
      if (start < best || (start === best && lineFree[index] > lineFree[line])) line = index;
    }
    const start = Math.max(lineFree[line], dependencyEnd);
    const end = start + Number(job.duration_seconds) * 1000;
    lineFree[line] = end;
    ends.set(job.id, end);
    times.push({ id: job.id, startsAt: new Date(start), completesAt: new Date(end), running: false });
  });
  return times;
}

/**
 * One build line: the first job starts at `firstStart` unless it is already running (`keepFirst`); each later job
 * starts when the one before it finishes.
 */
export function chainQueue(jobs, firstStart, { keepFirst = false } = {}) {
  return scheduleQueue(jobs, firstStart, { lines: 1, isRunning: (job) => keepFirst && job === jobs[0] })
    .map(({ id, startsAt, completesAt }) => ({ id, startsAt, completesAt }));
}
