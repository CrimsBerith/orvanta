// PostgreSQL tests: the game worker is killed in the middle of a cycle and restarted.
// Each stage of a cycle is its own transaction (plan item Y9), so a killed worker keeps the stages it finished,
// loses the stage in progress whole, and the next workers (even two at once) finish every due job exactly once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, shipInventory, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_recovery');

if (!database) {
  test('worker recovery suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const root = fileURLToPath(new URL('..', import.meta.url));

  test.after(() => database.drop(pool));

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function waitFor(check, label, timeoutMs = 30_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await check();
      if (value) return value;
      await sleep(100);
    }
    throw new Error(`timed out waiting for ${label}`);
  }

  function startWorkerProcess() {
    const child = spawn(process.execPath, ['src/worker-runner.js'], {
      cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL, NODE_ENV: 'test' }
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.output = () => output;
    return child;
  }

  async function stopWorkerProcess(child, signal) {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill(signal);
    await exited;
  }

  /** Players that each have one due building job and one due ship job of 3 fighters. */
  async function playersWithDueJobs(count, prefix) {
    const players = [];
    for (let index = 0; index < count; index += 1) {
      const player = await createPlayer(pool, { prefix: `${prefix}${index}` });
      await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 500 });
      const { job } = await startBuilding(player.userId, player.planetId, 'deep_bore');
      await pool.query("UPDATE building_jobs SET completes_at=now()-interval '1 minute' WHERE id=$1", [job.id]);
      await pool.query(
        `INSERT INTO ship_jobs(empire_id,planet_id,ship_key,quantity,costs,completes_at)
         VALUES($1,$2,'lance',3,'{}'::jsonb,now()-interval '1 minute')`, [player.empireId, player.planetId]
      );
      players.push({ ...player, buildingJobId: job.id, targetLevel: Number(job.target_level), fightersBefore: (await shipInventory(pool, player)).lance || 0 });
    }
    return players;
  }

  async function jobStatuses(players) {
    const empireIds = players.map((player) => player.empireId);
    const planetIds = players.map((player) => player.planetId);
    const building = await pool.query('SELECT status,count(*)::int AS n FROM building_jobs WHERE planet_id=ANY($1) GROUP BY status', [planetIds]);
    const ships = await pool.query('SELECT status,count(*)::int AS n FROM ship_jobs WHERE empire_id=ANY($1) GROUP BY status', [empireIds]);
    const tally = (rows) => Object.fromEntries(rows.map((row) => [row.status, row.n]));
    return { building: tally(building.rows), ships: tally(ships.rows) };
  }

  async function assertCompletedExactlyOnce(players) {
    assert.deepEqual(await jobStatuses(players), { building: { completed: players.length }, ships: { completed: players.length } });
    for (const player of players) {
      const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='deep_bore'", [player.planetId]);
      assert.equal(Number(level.rows[0].level), player.targetLevel, 'the building is raised once');
      assert.equal((await shipInventory(pool, player)).lance || 0, player.fightersBefore + 3, 'the fighters are delivered once');
    }
  }

  test('a worker killed mid-stage keeps finished stages, loses the stage in progress whole, and restarted workers finish each job once', async () => {
    const players = await playersWithDueJobs(6, 'wk');

    // Hold the ship hangars so the worker finishes the construction stage and then waits inside the ships stage.
    const holder = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    await holder.query('BEGIN');
    await holder.query('LOCK TABLE ship_inventory IN SHARE MODE');
    const holderPid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;

    const victim = startWorkerProcess();
    const blockedPid = await waitFor(async () => {
      const blocked = await pool.query(
        'SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))', [holderPid]
      );
      return blocked.rows[0]?.pid;
    }, 'the worker to reach the ships stage');

    // The ships stage is open inside its transaction; kill the process and its connection.
    await stopWorkerProcess(victim, 'SIGKILL');
    await pool.query('SELECT pg_terminate_backend($1)', [blockedPid]);
    await holder.query('ROLLBACK');
    await holder.end();

    // Construction committed before the kill; the ships stage in progress left nothing behind.
    assert.deepEqual(await jobStatuses(players), { building: { completed: players.length }, ships: { active: players.length } }, victim.output());
    for (const player of players) {
      const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='deep_bore'", [player.planetId]);
      assert.equal(Number(level.rows[0].level), player.targetLevel, 'the building is raised once');
      assert.equal((await shipInventory(pool, player)).lance || 0, player.fightersBefore, 'no fighters from the killed stage');
    }
    const finished = await pool.query("SELECT count(*)::int AS n FROM service_heartbeats WHERE service_name='game-worker' AND last_completed_at IS NOT NULL");
    assert.equal(finished.rows[0].n, 0, 'the killed cycle never reported success');

    // Two fresh workers start together; the advisory lock lets one cycle run at a time.
    const workers = [startWorkerProcess(), startWorkerProcess()];
    try {
      await waitFor(async () => {
        const statuses = await jobStatuses(players);
        return statuses.building.completed === players.length && statuses.ships.completed === players.length;
      }, 'the restarted workers to finish the due jobs');
    } finally {
      await Promise.all(workers.map((worker) => stopWorkerProcess(worker, 'SIGTERM')));
    }
    await assertCompletedExactlyOnce(players);

    // Another cycle afterwards changes nothing.
    await runWorkerCycle('recovery-test', { logger: quietLogger });
    await assertCompletedExactlyOnce(players);
  });

  test('a SIGTERM lets the current cycle finish and commit', async () => {
    const players = await playersWithDueJobs(3, 'wt');
    const worker = startWorkerProcess();
    await waitFor(async () => {
      const done = await pool.query("SELECT count(*)::int AS n FROM service_heartbeats WHERE service_name='game-worker' AND last_completed_at IS NOT NULL AND successful_cycles>0 AND instance_id LIKE $1", [`%:${worker.pid}:%`]);
      return done.rows[0].n > 0;
    }, 'the worker to complete a cycle');
    await stopWorkerProcess(worker, 'SIGTERM');
    assert.equal(worker.exitCode, 0, worker.output());
    await assertCompletedExactlyOnce(players);
  });
}
