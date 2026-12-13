// PostgreSQL test for plan item D3: artifacts. Only a finished chain's artifact can be equipped, three at most, and
// an equipped artifact changes the timer, fuel or price it names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_artifacts');

if (!database) {
  test('PostgreSQL artifacts suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { listArtifacts, setArtifactEquipped } = await import('../src/artifacts-db.js');
  const { ARTIFACT_BY_KEY } = await import('../src/artifacts.js');
  const { startBuilding, startExpedition } = await import('../src/game.js');
  const { skipGuide } = await import('../src/guide-progress.js');
  const { acceptNpcMarketOffer, processNpcMarketMaintenance } = await import('../src/npc-engine.js');
  const { discountedAmount } = await import('../src/npc-reputation.js');

  test.after(() => database.drop(pool));

  /** Marks the chains behind these artifacts as finished, as the last chain step would. */
  const findArtifacts = async (player, keys) => {
    for (const key of keys) {
      await pool.query(
        `INSERT INTO empire_discovery_chains(empire_id,chain_key,status,step,seed,artifact_key,completed_at)
         VALUES($1,$2,'done',0,1,$3,now())`, [player.empireId, ARTIFACT_BY_KEY[key].chainKey, key]
      );
    }
  };
  const newPlayer = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await skipGuide(player.userId);
    return player;
  };

  test('only found artifacts can be equipped, and never more than three', async () => {
    const player = await newPlayer('ar1');
    await assert.rejects(() => setArtifactEquipped(player.userId, 'foundry_core', true), (error) => error.code === 'ARTIFACT_NOT_FOUND_YET');
    await assert.rejects(() => setArtifactEquipped(player.userId, 'nonsense', true), (error) => error.code === 'ARTIFACT_NOT_FOUND');
    await findArtifacts(player, ['foundry_core', 'kessar_lattice', 'echo_lens', 'atlas_shard']);
    for (const key of ['foundry_core', 'kessar_lattice', 'echo_lens']) await setArtifactEquipped(player.userId, key, true);
    const again = await setArtifactEquipped(player.userId, 'echo_lens', true);
    assert.equal(again.equippedCount, 3, 'equipping twice is harmless');
    await assert.rejects(() => setArtifactEquipped(player.userId, 'atlas_shard', true), (error) => error.code === 'ARTIFACT_SLOTS_FULL');
    await setArtifactEquipped(player.userId, 'kessar_lattice', false);
    const view = await setArtifactEquipped(player.userId, 'atlas_shard', true);
    assert.equal(view.equippedCount, 3);
    assert.equal(view.bonuses.expedition_reward, 0.05);
    assert.equal(view.bonuses.research_time, 0, 'the artifact taken off no longer counts');
    const listed = await listArtifacts(player.userId);
    assert.deepEqual(listed.artifacts.filter((a) => a.equipped).map((a) => a.key).sort(), ['atlas_shard', 'echo_lens', 'foundry_core']);
  });

  test('two equip requests at once cannot both take the last slot', async () => {
    const player = await newPlayer('ar2');
    await findArtifacts(player, ['foundry_core', 'kessar_lattice', 'echo_lens', 'atlas_shard']);
    await setArtifactEquipped(player.userId, 'foundry_core', true);
    await setArtifactEquipped(player.userId, 'kessar_lattice', true);
    const results = await Promise.allSettled([
      setArtifactEquipped(player.userId, 'echo_lens', true),
      setArtifactEquipped(player.userId, 'atlas_shard', true)
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const equipped = await pool.query('SELECT count(*)::int AS n FROM empire_discovery_chains WHERE empire_id=$1 AND equipped_at IS NOT NULL', [player.empireId]);
    assert.equal(equipped.rows[0].n, 3);
  });

  test('an equipped Foundry Core shortens a build; Meridian Compass and Echo Lens cut expedition fuel and time', async () => {
    const plain = await newPlayer('ar3');
    const equipped = await newPlayer('ar4');
    await findArtifacts(equipped, ['foundry_core', 'meridian_compass', 'echo_lens']);
    for (const key of ['foundry_core', 'meridian_compass', 'echo_lens']) await setArtifactEquipped(equipped.userId, key, true);
    for (const player of [plain, equipped]) {
      await setResources(pool, player.planetId, { metal: 50_000, nanite: 50_000, plasma: 50_000, data: 5_000 });
      await setShips(pool, player, { spark: 2 });
    }
    const buildPlain = await startBuilding(plain.userId, plain.planetId, 'deep_bore');
    const buildEquipped = await startBuilding(equipped.userId, equipped.planetId, 'deep_bore');
    const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 1, `${label}: ${actual} vs ${expected}`);
    near(buildEquipped.durationSeconds, buildPlain.durationSeconds * 0.95, 'build time');
    const tripPlain = await startExpedition(plain.userId, plain.planetId, 'resource_survey', 'SECTOR-07', 'spark', 1);
    const tripEquipped = await startExpedition(equipped.userId, equipped.planetId, 'resource_survey', 'SECTOR-07', 'spark', 1);
    assert.equal(tripEquipped.fuel, Math.ceil(tripPlain.fuel * 0.9));
    near(tripEquipped.durationSeconds, tripPlain.durationSeconds * 0.95, 'expedition time');
    assert.ok(tripEquipped.durationSeconds < tripPlain.durationSeconds);
  });

  test('an equipped Helion Ledger takes 3% more off the NPC market price', async () => {
    await withTransaction((client) => processNpcMarketMaintenance(client));
    const offer = (await pool.query(
      `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id AND np.enabled=TRUE AND np.is_starter_npc=TRUE
        WHERE o.active=TRUE AND o.stock_remaining>0 AND o.expires_at>now() AND o.want_amount>=40 ORDER BY o.created_at LIMIT 1`
    )).rows[0];
    assert.ok(offer, 'the NPC market has a lot');
    const player = await newPlayer('ar5');
    await findArtifacts(player, ['helion_ledger']);
    await setArtifactEquipped(player.userId, 'helion_ledger', true);
    const pay = discountedAmount(offer.want_amount, 0.03);
    assert.ok(pay < Number(offer.want_amount));
    await setResources(pool, player.planetId, { [offer.want_resource]: pay });
    const result = await acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('ledger'));
    assert.equal(Number(result.receipt.gave_amount), pay);
    assert.equal(Number((await planetRow(pool, player.planetId))[offer.want_resource]), 0, 'exactly the discounted price was paid');
  });
}
