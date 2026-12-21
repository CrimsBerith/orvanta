// PostgreSQL test for plan item B3: the three-slot construction queue, cancel with refund, and a queue that keeps
// its order and loses no time when the worker was down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, quietLogger, setResources, planetRow } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_build_queue');

if (!database) {
  test('PostgreSQL build queue suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding, cancelBuildingJob, getEmpireSnapshot } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { assertWorldInvariants } = await import('../src/invariants.js');

  test.after(() => database.drop(pool));

  const funded = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 9000, nanite: 7000, plasma: 3000, data: 100 });
    return player;
  };
  const jobs = async (planetId) => (await pool.query(
    'SELECT id,building_key,target_level,status,started_at,completes_at,duration_seconds FROM building_jobs WHERE planet_id=$1 ORDER BY created_at', [planetId]
  )).rows;
  const stock = async (planetId) => {
    const row = await planetRow(pool, planetId);
    return { metal: Number(row.metal), nanite: Number(row.nanite), plasma: Number(row.plasma) };
  };

  test('three jobs fit in the queue, run one after another, and a fourth is refused', async () => {
    const player = await funded('q3');
    const first = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const second = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const third = await startBuilding(player.userId, player.planetId, 'nanite_hive');
    assert.equal(first.job.status, 'active');
    assert.equal(second.job.status, 'queued');
    assert.equal(Number(second.job.target_level), Number(first.job.target_level) + 1, 'the second deep bore job is the next level');
    assert.equal(new Date(second.job.started_at).getTime(), new Date(first.job.completes_at).getTime());
    assert.equal(third.queueLength, 3);
    await assert.rejects(() => startBuilding(player.userId, player.planetId, 'star_siphon'), (error) => error.code === 'BUILD_QUEUE_FULL');
    const planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.deepEqual(planet.buildQueue.map((job) => job.id), [first.job.id, second.job.id, third.job.id]);
    assert.equal(planet.activeBuildingJob.id, first.job.id);
  });

  test('cancelling a job refunds it and every later level that needed it, and the queue moves up', async () => {
    const player = await funded('qc');
    const before = await stock(player.planetId);
    const first = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const second = await startBuilding(player.userId, player.planetId, 'nanite_hive');
    const third = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const result = await cancelBuildingJob(player.userId, player.planetId, first.job.id);
    assert.deepEqual(result.cancelled.sort((a, b) => a.localeCompare(b)), [first.job.id, third.job.id].sort((a, b) => a.localeCompare(b)), 'the later deep bore level goes with it');
    assert.equal(result.queue.length, 1);
    assert.equal(result.queue[0].id, second.job.id);
    assert.equal(result.queue[0].status, 'active', 'the nanite hive starts at once');
    const after = await stock(player.planetId);
    for (const key of ['metal', 'nanite', 'plasma']) {
      assert.equal(after[key], before[key] - Number(second.costs[key] || 0), `${key}: only the kept job stays paid`);
    }
    await assert.rejects(() => cancelBuildingJob(player.userId, player.planetId, first.job.id), (error) => error.code === 'BUILD_JOB_NOT_FOUND');
    await assertWorldInvariants(pool);
  });

  test('a refund that does not fit in storage is refused and changes nothing', async () => {
    const player = await funded('qf');
    const started = await startBuilding(player.userId, player.planetId, 'deep_bore');
    await pool.query('UPDATE planets SET metal=metal_capacity WHERE id=$1', [player.planetId]);
    await assert.rejects(() => cancelBuildingJob(player.userId, player.planetId, started.job.id), (error) => error.code === 'REFUND_STORAGE_FULL');
    assert.equal((await jobs(player.planetId))[0].status, 'active');
  });

  test('someone else cannot cancel a job on your planet', async () => {
    const owner = await funded('qo');
    const other = await funded('qx');
    const started = await startBuilding(owner.userId, owner.planetId, 'deep_bore');
    await assert.rejects(() => cancelBuildingJob(other.userId, owner.planetId, started.job.id), (error) => error.code === 'PLANET_NOT_FOUND');
  });

  test('after the worker was down, the queue finishes in order and each job starts when the one before it ended', async () => {
    const player = await funded('qw');
    const first = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const second = await startBuilding(player.userId, player.planetId, 'nanite_hive');
    const third = await startBuilding(player.userId, player.planetId, 'deep_bore');
    // The worker was down for a day: the first job finished long ago.
    await pool.query("UPDATE building_jobs SET started_at=now()-interval '25 hours', completes_at=now()-interval '24 hours' WHERE id=$1", [first.job.id]);
    const settledBefore = new Date((await planetRow(pool, player.planetId)).last_economy_at).getTime();
    await runWorkerCycle('build-queue', { logger: quietLogger });
    const settledAfter = new Date((await planetRow(pool, player.planetId)).last_economy_at).getTime();
    assert.ok(settledAfter >= settledBefore, 'late jobs never move the economy clock back, so nothing is produced twice');
    const rows = await jobs(player.planetId);
    assert.deepEqual(rows.map((row) => row.status), ['completed', 'completed', 'completed']);
    assert.equal(new Date(rows[1].started_at).getTime(), new Date(rows[0].completes_at).getTime());
    assert.equal(new Date(rows[2].started_at).getTime(), new Date(rows[1].completes_at).getTime());
    const levels = Object.fromEntries((await pool.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [player.planetId])).rows.map((row) => [row.building_key, Number(row.level)]));
    assert.equal(levels.deep_bore, Number(third.job.target_level));
    assert.equal(levels.nanite_hive, Number(second.job.target_level));
    await assertWorldInvariants(pool);
  });

  test('the snapshot shows each next level at the cost and time a build then charges, after the queue', async () => {
    const player = await funded('nu');
    const findPlanet = (snapshot) => snapshot.planets.find((planet) => planet.id === player.planetId);
    const before = findPlanet(await getEmpireSnapshot(player.userId)).nextUpgrades;
    assert.ok(before.deep_bore && before.storage_sphere, 'every building has a next level');
    const started = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.equal(before.deep_bore.targetLevel, Number(started.job.target_level));
    assert.deepEqual(before.deep_bore.costs, started.costs, 'the card shows what the build charged');
    assert.equal(before.deep_bore.seconds, started.durationSeconds, 'the card shows how long the build takes');
    // With that job queued, the card moves on to the level after it.
    const after = findPlanet(await getEmpireSnapshot(player.userId)).nextUpgrades;
    assert.equal(after.deep_bore.targetLevel, before.deep_bore.targetLevel + 1);
    const queued = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.deepEqual(after.deep_bore.costs, queued.costs);
  });
}
