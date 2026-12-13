// Plan item B3: the construction queue. These rules have no database access, so the game, the worker and the
// tests share them. A queue holds up to BUILD_QUEUE_SLOTS jobs per planet; they run one after another.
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
 * Start and finish times for jobs in queue order. The first job starts at `firstStart` unless it is already
 * running (`keepFirst`); each later job starts when the one before it finishes.
 */
export function chainQueue(jobs, firstStart, { keepFirst = false } = {}) {
  const times = [];
  let previousEnd = null;
  jobs.forEach((job, index) => {
    if (index === 0 && keepFirst) {
      previousEnd = new Date(job.completes_at);
      times.push({ id: job.id, startsAt: new Date(job.started_at), completesAt: previousEnd });
      return;
    }
    const startsAt = index === 0 ? new Date(firstStart) : previousEnd;
    const completesAt = new Date(startsAt.getTime() + Number(job.duration_seconds) * 1000);
    times.push({ id: job.id, startsAt, completesAt });
    previousEnd = completesAt;
  });
  return times;
}
