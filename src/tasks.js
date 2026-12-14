/**
 * Plan item C2: the task board in the database. A task's progress is counted from the game's own records
 * (finished jobs, returned expeditions, resolved contracts, trades) since the task reached the board, so no
 * game path has to report to it and nothing can be counted twice.
 */
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { applyResourceGrant } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import { uuidField } from './validation.js';
import { guideState } from './guide-progress.js';
import { BOARD_MAX, TASK_CATALOG, TASK_INTERVAL_HOURS, TASTER_HOURS, inTasterWindow, isTasterTask, pickTasks, taskReward, tasksToAdd } from './task-board.js';

/** One query per task: the count of matching work by empire $1 since $2. */
const PROGRESS_SQL = Object.freeze({
  finish_buildings: `SELECT count(*)::int AS done FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id
    WHERE p.empire_id=$1 AND bj.status='completed' AND bj.completes_at>=$2`,
  finish_research: `SELECT count(*)::int AS done FROM research_jobs WHERE empire_id=$1 AND status='completed' AND completes_at>=$2`,
  build_ships: `SELECT COALESCE(sum(quantity),0)::int AS done FROM ship_jobs WHERE empire_id=$1 AND status='completed' AND completes_at>=$2`,
  combat_contract: `SELECT count(*)::int AS done FROM npc_pve_missions
    WHERE owner_empire_id=$1 AND status='completed' AND mission_type='combat' AND resolved_at>=$2`,
  return_expedition: `SELECT count(*)::int AS done FROM expeditions WHERE empire_id=$1 AND status='completed' AND resolved_at>=$2`,
  npc_mission: `SELECT count(*)::int AS done FROM npc_pve_missions
    WHERE owner_empire_id=$1 AND status='completed' AND mission_type<>'combat' AND resolved_at>=$2`,
  make_trade: `SELECT ((SELECT count(*) FROM npc_trade_receipts WHERE player_empire_id=$1 AND created_at>=$2)
    + (SELECT count(*) FROM player_trade_receipts r JOIN empires e ON e.user_id=r.buyer_user_id WHERE e.id=$1 AND r.created_at>=$2))::int AS done`,
  trade_run: `SELECT count(*)::int AS done FROM trade_convoys WHERE owner_empire_id=$1 AND status='completed' AND resolved_at>=$2`,
  trade_contract: `SELECT count(*)::int AS done FROM trade_contract_deliveries WHERE empire_id=$1 AND delivered_at>=$2`,
  // Plan item Y4: an envoy counts once it is home, whether it brought goodwill or an offer.
  envoy_home: `SELECT count(*)::int AS done FROM diplomacy_envoys
    WHERE owner_empire_id=$1 AND status<>'active' AND completes_at>=$2 AND completes_at<=now()`,
  sign_treaty: `SELECT count(*)::int AS done FROM diplomacy_treaties WHERE empire_id=$1 AND signed_at>=$2`
});

async function taskProgress(client, empireId, task) {
  const sql = PROGRESS_SQL[task.task_key];
  if (!sql) return 0;
  return (await client.query(sql, [empireId, task.created_at])).rows[0].done;
}

/**
 * Plan item Y8: the progress of every task on the board in one query, each task's count as a scalar subquery with
 * its own start time, instead of one query per task. Returns the counts in the order of the tasks given.
 */
async function tasksProgress(client, empireId, tasks) {
  const counted = tasks.filter((task) => PROGRESS_SQL[task.task_key]);
  if (!counted.length) return tasks.map(() => 0);
  const params = [empireId];
  const columns = counted.map((task, index) => {
    params.push(task.created_at);
    return `(${PROGRESS_SQL[task.task_key].replace(/\$2\b/g, `$${params.length}`)}) AS t${index}`;
  });
  const row = (await client.query(`SELECT ${columns.join(', ')}`, params)).rows[0];
  return tasks.map((task) => {
    const index = counted.indexOf(task);
    return index < 0 ? 0 : Number(row[`t${index}`] || 0);
  });
}

async function empireCreatedAt(client, empireId) {
  return (await client.query('SELECT created_at FROM empires WHERE id=$1', [empireId])).rows[0]?.created_at || null;
}

/** How many open tasks the board has, when the newest task came, and the database time, read without a lock. */
async function boardState(client, empireId) {
  const result = await client.query(
    `SELECT count(*) FILTER (WHERE status='open')::int AS open, max(created_at) AS last, now() AS now
       FROM empire_tasks WHERE empire_id=$1`, [empireId]
  );
  return result.rows[0];
}

/** Fills the board to at least three tasks, adds one for each six hours waited, and never passes six. */
export async function refillTaskBoard(client, empireId, { createdAt } = {}) {
  // Plan item Y8: the board is read on every poll, so look first without a lock and lock only when a task is due.
  const state = await boardState(client, empireId);
  if (!tasksToAdd(state.open, state.last, state.now)) return 0;
  // An advisory lock, not a row lock, so this never waits on the empire or planet rows that callers already hold.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('empire_tasks:' || $1::text))", [empireId]);
  const open = await client.query("SELECT task_key FROM empire_tasks WHERE empire_id=$1 AND status='open'", [empireId]);
  const last = await client.query('SELECT max(created_at) AS last, COALESCE(max(seq)+1,0)::int AS next FROM empire_tasks WHERE empire_id=$1', [empireId]);
  const now = (await client.query('SELECT now() AS now')).rows[0].now;
  const count = tasksToAdd(open.rowCount, last.rows[0].last, now);
  if (!count) return 0;
  // Plan item Y4: in the first two days each newer path gets one taster task.
  const taster = inTasterWindow(createdAt ?? await empireCreatedAt(client, empireId), now);
  const offered = taster ? (await client.query('SELECT DISTINCT task_key FROM empire_tasks WHERE empire_id=$1', [empireId])).rows.map((row) => row.task_key) : [];
  const picks = pickTasks(empireId, last.rows[0].next, open.rows.map((row) => row.task_key), count, { taster, offeredKeys: offered });
  for (const pick of picks) {
    await client.query(
      'INSERT INTO empire_tasks(empire_id,task_key,seq) VALUES($1,$2,$3) ON CONFLICT (empire_id,seq) DO NOTHING',
      [empireId, pick.key, pick.seq]
    );
  }
  return picks.length;
}

/**
 * The board as the client shows it: each open task with its progress, whether it can be claimed, and when the next
 * task comes. `empire` (its row) saves a lookup when the caller already has it.
 */
export async function taskBoard(client, empireId, { empire } = {}) {
  const createdAt = empire?.created_at ?? await empireCreatedAt(client, empireId);
  await refillTaskBoard(client, empireId, { createdAt });
  const rows = await client.query(
    `SELECT id,task_key,seq,created_at,(SELECT max(created_at) FROM empire_tasks WHERE empire_id=$1) AS newest
       FROM empire_tasks WHERE empire_id=$1 AND status='open' ORDER BY seq`, [empireId]
  );
  const tasks = [];
  const tasterUntil = createdAt ? new Date(new Date(createdAt).getTime() + TASTER_HOURS * 3_600_000) : null;
  const progressCounts = await tasksProgress(client, empireId, rows.rows);
  rows.rows.forEach((row, index) => {
    const definition = TASK_CATALOG[row.task_key];
    const progress = Math.min(definition.target, progressCounts[index]);
    tasks.push({
      id: row.id, key: row.task_key, kind: definition.kind, title: definition.title, target: definition.target,
      progress, ready: progress >= definition.target, rewardHours: definition.hours, createdAt: row.created_at,
      taster: isTasterTask(row.task_key) && Boolean(tasterUntil) && new Date(row.created_at) < tasterUntil
    });
  });
  // A new task arrives TASK_INTERVAL_HOURS after the newest one, while the board has room. With no open task the
  // newest one (claimed) is read on its own.
  const newest = rows.rows.length
    ? rows.rows[0].newest
    : (await client.query('SELECT max(created_at) AS last FROM empire_tasks WHERE empire_id=$1', [empireId])).rows[0].last;
  const nextTaskAt = tasks.length >= BOARD_MAX || !newest ? null : new Date(new Date(newest).getTime() + TASK_INTERVAL_HOURS * 3_600_000);
  // The first-ten-minutes guide (plan item C3) is the board's top card while it is open.
  return { tasks, max: BOARD_MAX, nextTaskAt, guide: await guideState(client, empireId) };
}

export async function getTaskBoard(userId) {
  return withTransaction(async (client) => {
    const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
    if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    return taskBoard(client, empire.rows[0].id);
  });
}

/**
 * Pays a finished task into one of the player's planets: its hours of that planet's output. The reward must fit
 * in storage; when it does not, nothing changes and the task stays on the board.
 */
export async function claimTask(userId, taskIdInput, planetIdInput) {
  const taskId = uuidField(taskIdInput, 'taskId');
  const planetId = uuidField(planetIdInput, 'planetId');
  return withTransaction(async (client) => {
    const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
    if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empireId = empire.rows[0].id;
    const task = await client.query(
      "SELECT * FROM empire_tasks WHERE id=$1 AND empire_id=$2 AND status='open' FOR UPDATE", [taskId, empireId]
    );
    if (!task.rowCount) throw new HttpError(404, 'TASK_NOT_FOUND', 'No open task with this id on your board.');
    const definition = TASK_CATALOG[task.rows[0].task_key];
    const progress = await taskProgress(client, empireId, task.rows[0]);
    if (progress < definition.target) {
      throw new HttpError(409, 'TASK_NOT_DONE', 'This task is not finished yet.', { progress, target: definition.target });
    }
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empireId]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets for the reward.');
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    // Rewards are sized on output without paid boosts, like every other production reward (finding O5).
    const reward = taskReward(task.rows[0].task_key, settled.baseProduction?.ratesPerHour);
    const applied = applyResourceGrant(settled.planet, reward);
    if (Object.values(applied.overflow).some((value) => value > 0)) {
      throw new HttpError(409, 'STORAGE_CAPACITY', 'The reward does not fit in this planet storage. Upgrade the Storage Sphere or choose another planet.', { reward, overflow: applied.overflow });
    }
    await client.query(
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    await client.query(
      "UPDATE empire_tasks SET status='claimed',claimed_at=now(),reward=$2,planet_id=$3 WHERE id=$1",
      [taskId, JSON.stringify(reward), planetId]
    );
    return { taskId, reward, planetId, board: await taskBoard(client, empireId) };
  });
}
