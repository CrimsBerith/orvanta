// PostgreSQL test for plan item B6: research tree effects reach expeditions end to end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_research_tree');

if (!database) {
  test('PostgreSQL research tree suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startExpedition } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { EXPEDITION_TYPES } = await import('../src/catalog.js');
  const { scaleExpeditionReward } = await import('../src/research-tree.js');
  const { planetBaseRates } = await import('../src/game.js');
  const { productionReward } = await import('../src/production-rewards.js');
  const { assertWorldInvariants } = await import('../src/invariants.js');
  const quiet = { error() {} };

  test.after(() => database.drop(pool));

  test('exploration and industry research cut fuel and time and raise the reward', async () => {
    const player = await createPlayer(pool, { prefix: 'tree' });
    const techs = { star_atlas: 2, far_listening: 2, plasma_containment: 2 };
    for (const [key, level] of Object.entries(techs)) {
      await pool.query(
        `INSERT INTO technologies(empire_id,technology_key,level) SELECT empire_id,$2,$3 FROM planets WHERE id=$1`,
        [player.planetId, key, level]
      );
    }
    const started = await startExpedition(player.userId, player.planetId, 'resource_survey', 'SECTOR-07', 'spark', 1);
    assert.equal(started.fuel, 37, 'Plasma Containment 2 saves 8% of 40 plasma');
    assert.equal(started.durationSeconds, 85, 'Star Atlas 2 takes 6% off 90 seconds');
    await pool.query("UPDATE expeditions SET completes_at=now()-interval '1 second' WHERE id=$1", [started.expedition.id]);
    await runWorkerCycle('tree-worker', { logger: quiet });
    const outcome = (await pool.query('SELECT status,outcome FROM expeditions WHERE id=$1', [started.expedition.id])).rows[0];
    assert.equal(outcome.status, 'completed');
    const definition = EXPEDITION_TYPES.resource_survey;
    const picked = definition.outcomes.find((item) => item.key === outcome.outcome.key);
    const planet = (await pool.query('SELECT * FROM planets WHERE id=$1', [player.planetId])).rows[0];
    const base = productionReward(picked.reward, picked.hours, await planetBaseRates(pool, planet), definition.seconds);
    assert.deepEqual(outcome.outcome.reward, scaleExpeditionReward(base, techs));
    await assertWorldInvariants(pool);
  });
}
