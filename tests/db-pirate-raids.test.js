// PostgreSQL test for plan item E1: pirate nests. A protected newcomer can raid and stays protected, the raid
// is fought by the worker, a cleared nest waits for its respawn, one raid at a time goes to a nest, and a
// repeated request with the same key is answered once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, quietLogger, setResources, setShips, shipInventory } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_pirates');

if (!database) {
  test('PostgreSQL pirate nest suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { getPirateBoard, startPirateRaid } = await import('../src/pirate-raids.js');

  test.after(() => database.drop(pool));

  const protectionOf = async (player) => (await pool.query('SELECT pvp_protection_until FROM empires WHERE id=$1', [player.empireId])).rows[0].pvp_protection_until;
  const finishRaids = async (player) => {
    await pool.query("UPDATE pirate_raids SET completes_at=now()-interval '1 second' WHERE owner_empire_id=$1 AND status='active'", [player.empireId]);
    await runWorkerCycle('pirate-worker', { logger: quietLogger });
  };

  test('the board lists five nests, opens the first two and prices the loot', async () => {
    const player = await createPlayer(pool, { prefix: 'pn1' });
    const board = await getPirateBoard(player.userId);
    assert.equal(board.nests.length, 5);
    assert.deepEqual(board.nests.map((nest) => nest.locked), [false, false, true, true, true]);
    assert.ok(board.nests.every((nest) => nest.status === 'active' && nest.rewards.metal > 0));
  });

  test('a protected newcomer raids, wins with the shared battle engine and stays protected', async () => {
    const player = await createPlayer(pool, { prefix: 'pn2' });
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 5000, data: 0 });
    await setShips(pool, player, { bastion: 12 });
    const protectedUntil = await protectionOf(player);
    assert.ok(protectedUntil && new Date(protectedUntil) > new Date(), 'the newcomer starts protected');
    const before = await getPirateBoard(player.userId);
    assert.equal(before.nests[0].risk, 'low');

    const input = { originPlanetId: player.planetId, ships: { bastion: 12 } };
    const key = idemKey('raid');
    const launched = await startPirateRaid(player.userId, 1, input, key);
    assert.equal(launched.replayed, false);
    assert.ok(launched.durationSeconds < 30 * 60);
    const replay = await startPirateRaid(player.userId, 1, input, key);
    assert.equal(replay.replayed, true);
    assert.equal(replay.raid.id, launched.raid.id);
    await assert.rejects(startPirateRaid(player.userId, 1, input, idemKey('second')), { code: 'PIRATE_NEST_UNAVAILABLE' });

    await finishRaids(player);
    const raid = (await pool.query('SELECT status,outcome FROM pirate_raids WHERE id=$1', [launched.raid.id])).rows[0];
    assert.equal(raid.status, 'completed');
    assert.equal(raid.outcome.battleOutcome, 'attacker_won');
    assert.ok(raid.outcome.rewards.metal > 0);
    const ships = await shipInventory(pool, player);
    assert.ok((ships.bastion || 0) > 0, 'survivors come home');
    assert.equal(String(await protectionOf(player)), String(protectedUntil), 'raiding keeps protection');

    const after = await getPirateBoard(player.userId);
    assert.equal(after.nests[0].status, 'cleared');
    assert.equal(after.nests[0].clearedCount, 1);
    assert.ok(new Date(after.nests[0].respawnsAt) > new Date());
  });

  test('a cleared nest respawns as a new generation once its time comes', async () => {
    const player = await createPlayer(pool, { prefix: 'pn3' });
    await getPirateBoard(player.userId);
    await pool.query("UPDATE pirate_nests SET status='cleared',respawns_at=now()-interval '1 second' WHERE empire_id=$1 AND tier=1", [player.empireId]);
    const board = await getPirateBoard(player.userId);
    assert.equal(board.nests[0].status, 'active');
    const nest = (await pool.query('SELECT generation FROM pirate_nests WHERE empire_id=$1 AND tier=1', [player.empireId])).rows[0];
    assert.equal(Number(nest.generation), 2);
  });

  test('a locked nest, missing ships and missing fuel are refused without taking anything', async () => {
    const player = await createPlayer(pool, { prefix: 'pn4' });
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    await setShips(pool, player, { spark: 2 });
    const input = { originPlanetId: player.planetId, ships: { spark: 2 } };
    await assert.rejects(startPirateRaid(player.userId, 3, input, idemKey('locked')), { code: 'PIRATE_NEST_LOCKED' });
    await assert.rejects(startPirateRaid(player.userId, 1, { ...input, ships: { spark: 5 } }, idemKey('ships')), { code: 'INSUFFICIENT_SHIPS' });
    await assert.rejects(startPirateRaid(player.userId, 1, input, idemKey('fuel')), { code: 'INSUFFICIENT_FUEL' });
    assert.equal((await shipInventory(pool, player)).spark, 2);
  });
}
