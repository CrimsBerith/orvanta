// PostgreSQL test for plan item B2: a finished Storage Sphere level raises the planet's storage through the worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, quietLogger, setResources } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_storage_sphere');

if (!database) {
  test('PostgreSQL Storage Sphere suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { storageCapacity } = await import('../src/economy.js');

  test.after(() => database.drop(pool));

  const capacity = async (planetId) => (await pool.query(
    'SELECT metal_capacity,nanite_capacity,plasma_capacity,data_capacity FROM planets WHERE id=$1', [planetId]
  )).rows[0];
  const finish = async (jobId) => {
    await pool.query("UPDATE building_jobs SET completes_at=now()-interval '1 second' WHERE id=$1", [jobId]);
    await runWorkerCycle('storage-sphere', { logger: quietLogger });
  };

  test('a finished Storage Sphere level raises every storage to the level formula', async () => {
    const player = await createPlayer(pool, { prefix: 'stor' });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 100 });
    const started = await startBuilding(player.userId, player.planetId, 'storage_sphere');
    assert.equal(Number(started.job.target_level), 1);
    await finish(started.job.id);
    const expected = storageCapacity(1);
    const row = await capacity(player.planetId);
    for (const key of Object.keys(expected)) assert.equal(Number(row[key]), expected[key], key);
    const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='storage_sphere'", [player.planetId]);
    assert.equal(Number(level.rows[0].level), 1);
  });

  test('a Storage Sphere level never lowers a storage that is already larger', async () => {
    const player = await createPlayer(pool, { prefix: 'stbig' });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 100 });
    await pool.query('UPDATE planets SET metal_capacity=999999 WHERE id=$1', [player.planetId]);
    const started = await startBuilding(player.userId, player.planetId, 'storage_sphere');
    await finish(started.job.id);
    const row = await capacity(player.planetId);
    assert.equal(Number(row.metal_capacity), 999999);
    assert.equal(Number(row.nanite_capacity), storageCapacity(1).nanite_capacity);
  });
}
