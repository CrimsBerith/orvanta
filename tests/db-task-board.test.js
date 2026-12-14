// PostgreSQL test for plan item C2: the task board always shows at least three tasks, counts real finished work,
// pays a claimed task into the chosen planet and refills, and fills up over time without expiring anything. Plan item
// Y4 adds diplomacy and science tasks and, in an empire's first two days, one taster task for each newer path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, planetRow } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_task_board');

if (!database) {
  test('PostgreSQL task board suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot } = await import('../src/game.js');
  const { claimTask, getTaskBoard } = await import('../src/tasks.js');
  const { BOARD_MAX, BOARD_MIN, MAX_OPEN_TASTERS } = await import('../src/task-board.js');

  test.after(() => database.drop(pool));

  /** A finish_buildings task on the board, created a minute ago, so work done now counts for it. */
  const plantBuildTask = async (player) => (await pool.query(
    `INSERT INTO empire_tasks(empire_id,task_key,seq,created_at) VALUES($1,'finish_buildings',1000,now()-interval '1 minute') RETURNING id`, [player.empireId]
  )).rows[0].id;
  const finishBuilding = (player, key = 'deep_bore', level = 2) => pool.query(
    `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,status,started_at,completes_at,duration_seconds,queue_position)
     VALUES($1,$2,$3,'{}'::jsonb,'completed',now()-interval '30 seconds',now(),30,1)`, [player.planetId, key, level]
  );

  test('a new empire sees at least three tasks of different kinds in its snapshot', async () => {
    const player = await createPlayer(pool, { prefix: 'tb1' });
    const board = (await getEmpireSnapshot(player.userId)).taskBoard;
    assert.ok(board.tasks.length >= BOARD_MIN && board.tasks.length <= BOARD_MAX);
    assert.equal(new Set(board.tasks.map((task) => task.kind)).size, board.tasks.length >= 3 ? 3 : board.tasks.length);
    assert.ok(board.tasks.every((task) => task.progress === 0 && !task.ready));
    const again = await getTaskBoard(player.userId);
    assert.deepEqual(again.tasks.map((task) => task.id), board.tasks.map((task) => task.id), 'reading the board does not change it');
  });

  test('an unfinished task cannot be claimed; finished work makes it ready and claiming pays and refills', async () => {
    const player = await createPlayer(pool, { prefix: 'tb2' });
    await getTaskBoard(player.userId);
    const taskId = await plantBuildTask(player);
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    await finishBuilding(player);
    await assert.rejects(() => claimTask(player.userId, taskId, player.planetId), (error) => error.code === 'TASK_NOT_DONE' && error.details.progress === 1);
    await finishBuilding(player, 'nanite_hive');
    const ready = (await getTaskBoard(player.userId)).tasks.find((task) => task.id === taskId);
    assert.equal(ready.ready, true);
    const result = await claimTask(player.userId, taskId, player.planetId);
    assert.ok(result.reward.metal >= 400 && result.reward.nanite >= 300 && result.reward.plasma >= 120, 'at least the floor for two hours');
    const planet = await planetRow(pool, player.planetId);
    assert.ok(Number(planet.metal) >= result.reward.metal);
    assert.ok(result.board.tasks.length >= BOARD_MIN, 'the board is back to at least three');
    assert.ok(!result.board.tasks.some((task) => task.id === taskId));
    await assert.rejects(() => claimTask(player.userId, taskId, player.planetId), (error) => error.code === 'TASK_NOT_FOUND', 'a task pays once');
  });

  test('a reward that does not fit in storage is refused and the task stays', async () => {
    const player = await createPlayer(pool, { prefix: 'tb3' });
    const taskId = await plantBuildTask(player);
    await finishBuilding(player);
    await finishBuilding(player, 'nanite_hive');
    await pool.query('UPDATE planets SET metal=metal_capacity, last_economy_at=now() WHERE id=$1', [player.planetId]);
    await assert.rejects(() => claimTask(player.userId, taskId, player.planetId), (error) => error.code === 'STORAGE_CAPACITY');
    assert.equal((await pool.query('SELECT status FROM empire_tasks WHERE id=$1', [taskId])).rows[0].status, 'open');
  });

  test('someone else cannot claim your task or send its reward to your planet', async () => {
    const owner = await createPlayer(pool, { prefix: 'tb4' });
    const other = await createPlayer(pool, { prefix: 'tb5' });
    const taskId = await plantBuildTask(owner);
    await finishBuilding(owner);
    await finishBuilding(owner, 'nanite_hive');
    await assert.rejects(() => claimTask(other.userId, taskId, other.planetId), (error) => error.code === 'TASK_NOT_FOUND');
    await assert.rejects(() => claimTask(owner.userId, taskId, other.planetId), (error) => error.code === 'PLANET_NOT_FOUND');
  });

  test('time away adds a task every six hours up to six, and old tasks never expire', async () => {
    const player = await createPlayer(pool, { prefix: 'tb6' });
    const first = await getTaskBoard(player.userId);
    await pool.query("UPDATE empire_tasks SET created_at=created_at-interval '3 days' WHERE empire_id=$1", [player.empireId]);
    const later = await getTaskBoard(player.userId);
    assert.equal(later.tasks.length, BOARD_MAX);
    for (const task of first.tasks) assert.ok(later.tasks.some((kept) => kept.id === task.id), 'every earlier task is still there');
    assert.equal(later.nextTaskAt, null, 'a full board waits for nothing');
    assert.equal(new Set(later.tasks.map((task) => task.key)).size, later.tasks.length, 'no task twice');
  });

  test('a new empire gets taster tasks for the newer paths, and finished research counts as science on the board', async () => {
    const player = await createPlayer(pool, { prefix: 'tb7' });
    const board = await getTaskBoard(player.userId);
    const tasters = board.tasks.filter((task) => task.taster);
    assert.equal(tasters.length, MAX_OPEN_TASTERS);
    assert.deepEqual(tasters.map((task) => task.key).sort(), ['envoy_home', 'make_trade']);
    assert.deepEqual(tasters.map((task) => task.kind).sort(), ['diplomacy', 'trade']);

    const researchTask = (await pool.query(
      `INSERT INTO empire_tasks(empire_id,task_key,seq,created_at) VALUES($1,'finish_research',1000,now()-interval '1 minute') RETURNING id`, [player.empireId]
    )).rows[0].id;
    await pool.query(
      `INSERT INTO research_jobs(empire_id,planet_id,technology_key,target_level,costs,completes_at,status)
       VALUES($1,$2,'alloy_science',1,'{}'::jsonb,now(),'completed')`, [player.empireId, player.planetId]
    );
    const ready = (await getTaskBoard(player.userId)).tasks.find((task) => task.id === researchTask);
    assert.equal(ready.kind, 'science');
    assert.equal(ready.ready, true);
    assert.equal(ready.taster, true, 'in the first two days finished research is the science taster');

    // After two days no new taster arrives, and the old ones lose their mark only if they came late.
    await pool.query("UPDATE empires SET created_at=created_at-interval '3 days' WHERE id=$1", [player.empireId]);
    await pool.query("UPDATE empire_tasks SET created_at=created_at-interval '3 days' WHERE empire_id=$1", [player.empireId]);
    const later = await getTaskBoard(player.userId);
    assert.ok(!later.tasks.some((task) => task.key === 'finish_research' && task.taster && task.id !== researchTask), 'the science taster is not offered after the window');
  });
}
