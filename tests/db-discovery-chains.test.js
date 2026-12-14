// PostgreSQL test for plan item D1: a discovery chain plays end to end. A leg takes a scout and plasma, the worker
// brings it back with the event drawn from the hidden seed, an answer pays once and earns quest points, and the
// last step names the artifact. Limits, levels and the seed's secrecy are checked too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, setShips, planetRow, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_chains');

if (!database) {
  test('PostgreSQL discovery chain suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { chooseChainStep, dispatchChainLeg, listChains, startChain } = await import('../src/discovery-chains-db.js');
  const { CHAIN_BY_KEY, CHAIN_TIERS, chainEvent, stepOutcome } = await import('../src/discovery-chains.js');

  test.after(() => database.drop(pool));

  const funded = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 2000, data: 500 });
    await setShips(pool, player, { spark: 2 });
    return player;
  };
  const shipsOf = async (player, key = 'spark') => Number((await pool.query(
    'SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [player.empireId, player.planetId, key]
  )).rows[0]?.quantity || 0);
  const chainRow = async (player, key) => (await pool.query('SELECT * FROM empire_discovery_chains WHERE empire_id=$1 AND chain_key=$2', [player.empireId, key])).rows[0];
  const landLeg = (player, key) => pool.query(
    "UPDATE empire_discovery_chains SET leg_completes_at=now()-interval '1 second' WHERE empire_id=$1 AND chain_key=$2", [player.empireId, key]
  );
  const fails = (promise, code) => assert.rejects(promise, (error) => error.code === code);

  test('a whole chain: legs, events from the seed, answers, rewards, quest points and the artifact', async () => {
    const player = await funded('ch1');
    const key = 'whispering_signal';
    const definition = CHAIN_BY_KEY[key];
    const listed = await listChains(player.userId);
    assert.equal(listed.chains.length, 7);
    assert.equal(listed.chains.find((item) => item.key === 'hollow_star').unlocked, false, 'the science chain waits for Star Atlas research');
    assert.equal(listed.chains.find((item) => item.key === key).status, 'available');
    assert.doesNotMatch(JSON.stringify(listed), /seed/i);

    const started = await startChain(player.userId, key);
    assert.equal(started.chains.find((item) => item.key === key).phase, 'ready');
    await fails(startChain(player.userId, key), 'CHAIN_ALREADY_STARTED');
    await fails(chooseChainStep(player.userId, key, 'careful', player.planetId), 'CHAIN_NOT_DECIDING');
    const seed = (await chainRow(player, key)).seed;

    const xpBefore = Number((await pool.query('SELECT empire_xp FROM empires WHERE id=$1', [player.empireId])).rows[0].empire_xp);
    for (let index = 0; index < definition.steps.length; index += 1) {
      const plasmaBefore = Number((await planetRow(pool, player.planetId)).plasma);
      const sent = await dispatchChainLeg(player.userId, key, player.planetId, 'spark');
      assert.equal(sent.seconds, definition.steps[index].seconds);
      assert.equal(await shipsOf(player), 1, 'one scout is out');
      assert.ok(Number((await planetRow(pool, player.planetId)).plasma) <= plasmaBefore - CHAIN_TIERS[1].fuel + 1, 'the leg burns plasma');
      const out = sent.chains.find((item) => item.key === key);
      assert.equal(out.phase, 'traveling');
      assert.equal(out.current.eventText, undefined);
      await fails(dispatchChainLeg(player.userId, key, player.planetId, 'spark'), 'CHAIN_STEP_BUSY');

      await landLeg(player, key);
      await runWorkerCycle('chain-test', { logger: quietLogger });
      assert.equal(await shipsOf(player), 2, 'the worker brings the scout home');
      const back = (await listChains(player.userId)).chains.find((item) => item.key === key);
      assert.equal(back.phase, 'deciding');
      assert.equal(back.current.eventText, chainEvent(definition, index, seed).text, 'the event comes from the seed');

      const choice = index % 2 ? 'bold' : 'careful';
      const expected = stepOutcome(definition, index, seed, choice);
      const before = await planetRow(pool, player.planetId);
      const answered = await chooseChainStep(player.userId, key, choice, player.planetId);
      assert.deepEqual(answered.result.reward, expected.reward);
      assert.equal(answered.result.success, expected.success);
      const after = await planetRow(pool, player.planetId);
      assert.ok(Number(after.data) - Number(before.data) >= expected.reward.data, 'the reward lands on the planet');
      await fails(chooseChainStep(player.userId, key, choice, player.planetId), index === definition.steps.length - 1 ? 'CHAIN_NOT_ACTIVE' : 'CHAIN_NOT_DECIDING');
    }

    const done = (await listChains(player.userId)).chains.find((item) => item.key === key);
    assert.equal(done.status, 'done');
    assert.equal(done.artifactKey, definition.artifact.key);
    assert.equal(done.history.length, definition.steps.length);
    const xp = await pool.query("SELECT source_type, count(*)::int AS n FROM empire_xp_events WHERE empire_id=$1 AND source_type IN ('chain_step','chain') GROUP BY source_type", [player.empireId]);
    assert.deepEqual(Object.fromEntries(xp.rows.map((row) => [row.source_type, row.n])), { chain_step: definition.steps.length, chain: 1 });
    const xpAfter = Number((await pool.query('SELECT empire_xp FROM empires WHERE id=$1', [player.empireId])).rows[0].empire_xp);
    assert.ok(xpAfter > xpBefore, 'the chain earns Empire points');
  });

  test('levels, the active limit, ships, fuel and storage are enforced', async () => {
    const player = await funded('ch2');
    await fails(startChain(player.userId, 'kessar_rings'), 'CHAIN_LOCKED');
    await fails(startChain(player.userId, 'no_such_chain'), 'CHAIN_NOT_FOUND');
    await startChain(player.userId, 'silent_foundry');
    await startChain(player.userId, 'lost_manifest');
    await fails(startChain(player.userId, 'whispering_signal'), 'CHAIN_LIMIT');

    await fails(dispatchChainLeg(player.userId, 'silent_foundry', player.planetId, 'falcon'), 'INVALID_CHAIN_SHIP');
    await fails(dispatchChainLeg(player.userId, 'silent_foundry', player.planetId, 'wayfarer'), 'INSUFFICIENT_SHIPS');
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 0, data: 500 });
    await fails(dispatchChainLeg(player.userId, 'silent_foundry', player.planetId, 'spark'), 'INSUFFICIENT_FUEL');
    assert.equal(await shipsOf(player), 2, 'a refused leg keeps its ship');

    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 500, data: 500 });
    await dispatchChainLeg(player.userId, 'silent_foundry', player.planetId, 'spark');
    await landLeg(player, 'silent_foundry');
    // A refused answer rolls its whole transaction back, so the worker brings the leg home first.
    await runWorkerCycle('chain-test', { logger: quietLogger });
    await pool.query('UPDATE planets SET metal=metal_capacity,nanite=nanite_capacity,plasma=plasma_capacity,data=data_capacity WHERE id=$1', [player.planetId]);
    await fails(chooseChainStep(player.userId, 'silent_foundry', 'careful', player.planetId), 'STORAGE_CAPACITY');
    assert.equal((await chainRow(player, 'silent_foundry')).phase, 'deciding', 'a reward that does not fit leaves the step open');
    assert.equal(await shipsOf(player), 2, 'the worker brought the scout home');
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    await chooseChainStep(player.userId, 'silent_foundry', 'careful', player.planetId);
    assert.equal((await chainRow(player, 'silent_foundry')).step, 1);

    await pool.query('UPDATE empires SET empire_level=4 WHERE id=$1', [player.empireId]);
    await fails(startChain(player.userId, 'kessar_rings'), 'CHAIN_LIMIT');
    await fails(chooseChainStep(player.userId, 'silent_foundry', 'wild', player.planetId), 'INVALID_CHAIN_CHOICE');
  });
}
