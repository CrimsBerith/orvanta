// PostgreSQL test for plan item B5: settling a planet's economy grows and stores its population.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, planetRow, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_population');

if (!database) {
  test('PostgreSQL population suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot } = await import('../src/game.js');
  const { assertWorldInvariants } = await import('../src/invariants.js');
  const { runWorkerCycle } = await import('../src/worker.js');

  test.after(() => database.drop(pool));

  test('population grows toward its cap and the snapshot shows the cap and workforce', async () => {
    const player = await createPlayer(pool, { prefix: 'pop' });
    await pool.query("UPDATE planets SET population=1000,last_economy_at=now()-interval '10 hours' WHERE id=$1", [player.planetId]);
    const planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.ok(planet.production.population.cap > 1000);
    assert.ok(Number(planet.population) > 1000, 'ten hours of growth');
    assert.ok(Number(planet.population) <= planet.production.population.cap);
    assert.ok(planet.production.population.workforce > 1);
    // Plan item Y8: the snapshot only reads; the growth is stored when the planet is next settled.
    assert.equal(Number((await planetRow(pool, player.planetId)).population), 1000, 'the snapshot writes nothing');
    await runWorkerCycle('population', { logger: quietLogger });
    assert.ok(Number((await planetRow(pool, player.planetId)).population) >= Number(planet.population), 'the worker stores the growth');
    await assertWorldInvariants(pool);
  });
}
