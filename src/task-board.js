/**
 * Plan item C2: the task board. Three to five ready tasks of mixed kinds (building, fleet, exploration, trade)
 * stand on the board at any time. Tasks wait until they are done and claimed: there is no daily streak, no expiry
 * and no counter that punishes a missed day. A new task arrives every TASK_INTERVAL_HOURS while the board has room.
 * No database access: the API, the tests and the client share these rules.
 */
import { createHash } from 'node:crypto';

export const BOARD_MIN = 3;
export const BOARD_MAX = 5;
export const TASK_INTERVAL_HOURS = 6;

/**
 * Each task counts one kind of finished work since it reached the board. `hours` is the reward in hours of the
 * claiming planet's own output, so a task is worth the same early and late (plan item D4 aims at 1.5–3 hours).
 */
export const TASK_CATALOG = Object.freeze({
  finish_buildings: Object.freeze({ kind: 'build', target: 2, hours: 2, title: 'Finish two building upgrades' }),
  finish_research: Object.freeze({ kind: 'build', target: 1, hours: 2, title: 'Finish a research level' }),
  build_ships: Object.freeze({ kind: 'fleet', target: 5, hours: 2, title: 'Launch five ships from the Slipway' }),
  combat_contract: Object.freeze({ kind: 'fleet', target: 1, hours: 2.5, title: 'Win an NPC combat contract' }),
  return_expedition: Object.freeze({ kind: 'explore', target: 1, hours: 2, title: 'Bring an expedition home' }),
  npc_mission: Object.freeze({ kind: 'explore', target: 1, hours: 2.5, title: 'Complete an escort, recovery or survey contract' }),
  make_trade: Object.freeze({ kind: 'trade', target: 1, hours: 1.5, title: 'Make a trade on the market' }),
  // Plan item Y1: trade runs and trade contracts appear on the board.
  trade_run: Object.freeze({ kind: 'trade', target: 1, hours: 2, title: 'Bring a trade convoy home' }),
  trade_contract: Object.freeze({ kind: 'trade', target: 1, hours: 2.5, title: 'Deliver a trade contract' })
});

export const TASK_KINDS = Object.freeze(['build', 'fleet', 'explore', 'trade']);

/** Output per hour that a reward never goes below, so an empty colony still pays something worth claiming. */
export const REWARD_FLOOR_PER_HOUR = Object.freeze({ metal: 200, nanite: 150, plasma: 60 });

/**
 * How many tasks to add now: enough to reach BOARD_MIN, plus one for every TASK_INTERVAL_HOURS since the last
 * task arrived, never past BOARD_MAX.
 */
export function tasksToAdd(openCount, lastCreatedAt, now = new Date()) {
  const room = Math.max(0, BOARD_MAX - openCount);
  const toMinimum = Math.max(0, BOARD_MIN - openCount);
  if (!lastCreatedAt) return Math.min(room, Math.max(toMinimum, BOARD_MIN));
  const elapsedHours = (new Date(now).getTime() - new Date(lastCreatedAt).getTime()) / 3_600_000;
  const arrived = Math.max(0, Math.floor(elapsedHours / TASK_INTERVAL_HOURS));
  return Math.min(room, Math.max(toMinimum, arrived));
}

function rank(empireId, seq, key) {
  return createHash('sha256').update(`${empireId}:${seq}:${key}`).digest().readUInt32BE(0);
}

/**
 * Picks `count` new task keys. A key already on the board is never picked twice, and a kind the board lacks
 * comes first, so the board stays mixed. The choice is fixed by the empire and its task count, so it is
 * the same on every server and in the tests.
 */
export function pickTasks(empireId, nextSeq, openKeys, count) {
  const picked = [];
  const onBoard = new Set(openKeys);
  for (let index = 0; index < count; index += 1) {
    const seq = nextSeq + index;
    const kinds = new Set([...onBoard].map((key) => TASK_CATALOG[key]?.kind));
    const candidates = Object.keys(TASK_CATALOG).filter((key) => !onBoard.has(key));
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const missing = Number(kinds.has(TASK_CATALOG[a].kind)) - Number(kinds.has(TASK_CATALOG[b].kind));
      return missing || rank(empireId, seq, a) - rank(empireId, seq, b);
    });
    picked.push({ key: candidates[0], seq });
    onBoard.add(candidates[0]);
  }
  return picked;
}

/** The reward for a task: its hours of the planet's output of metal, nanites and plasma, floored per resource. */
export function taskReward(taskKey, ratesPerHour = {}) {
  const definition = TASK_CATALOG[taskKey];
  if (!definition) throw new Error(`Unknown task: ${taskKey}`);
  return Object.fromEntries(Object.entries(REWARD_FLOOR_PER_HOUR).map(([resource, floor]) => [
    resource, Math.floor(Math.max(floor, Number(ratesPerHour[resource]) || 0) * definition.hours)
  ]));
}
