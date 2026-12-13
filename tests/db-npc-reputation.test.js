// PostgreSQL test for plan item D2: NPC reputation tiers. A new tier pays Empire points and sends one notice
// once, the tier-3 contract stays closed until the player is a Partner, the market price follows the tier, and a
// discovery chain step raises standing with its NPC.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_reputation');

if (!database) {
  test('PostgreSQL NPC reputation suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { adjustNpcRelation, getNpcReputation, TIER_SOURCE } = await import('../src/npc-reputation-db.js');
  const { discountedAmount, REPUTATION_TIERS } = await import('../src/npc-reputation.js');
  const { startNpcContract, getNpcContractBoard } = await import('../src/npc-contracts.js');
  const { acceptNpcMarketOffer, processNpcMarketMaintenance } = await import('../src/npc-engine.js');
  const { chooseChainStep, dispatchChainLeg, startChain } = await import('../src/discovery-chains-db.js');

  test.after(() => database.drop(pool));

  const npcId = async (handle) => (await pool.query(
    'SELECT e.id FROM empires e JOIN npc_profiles np ON np.empire_id=e.id WHERE np.handle=$1', [handle]
  )).rows[0].id;
  const setScore = (player, npcEmpireId, score) => pool.query(
    `INSERT INTO empire_relations(source_empire_id,target_empire_id,relation_score,relation_status) VALUES($1,$2,$3,'unknown')
     ON CONFLICT(source_empire_id,target_empire_id) DO UPDATE SET relation_score=EXCLUDED.relation_score`, [player.empireId, npcEmpireId, score]
  );
  const scoreOf = async (player, npcEmpireId) => Number((await pool.query(
    'SELECT relation_score FROM empire_relations WHERE source_empire_id=$1 AND target_empire_id=$2', [player.empireId, npcEmpireId]
  )).rows[0]?.relation_score || 0);
  const xpOf = async (player) => Number((await pool.query('SELECT empire_xp FROM empires WHERE id=$1', [player.empireId])).rows[0].empire_xp);

  test('a new tier pays once and sends one notice; falling and climbing again pays nothing', async () => {
    const player = await createPlayer(pool, { prefix: 'rp1' });
    const asterion = await npcId('asterion_compact');
    const xp0 = await xpOf(player);
    const first = await withTransaction((client) => adjustNpcRelation(client, { playerEmpireId: player.empireId, npcEmpireId: asterion, delta: 40 }));
    assert.equal(first.score, 40);
    assert.equal(first.tier, 3);
    assert.deepEqual(first.tiersReached, [2, 3]);
    const xp1 = await xpOf(player);
    assert.ok(xp1 > xp0, 'reaching tiers earns Empire points');
    const notices = await pool.query("SELECT count(*)::int AS n FROM player_notifications WHERE user_id=$1 AND notification_type='npc_tier_reached'", [player.userId]);
    assert.equal(notices.rows[0].n, 2);

    await withTransaction((client) => adjustNpcRelation(client, { playerEmpireId: player.empireId, npcEmpireId: asterion, delta: -30 }));
    const again = await withTransaction((client) => adjustNpcRelation(client, { playerEmpireId: player.empireId, npcEmpireId: asterion, delta: 30 }));
    assert.equal(again.tier, 3);
    assert.deepEqual(again.tiersReached, [], 'the tiers were already reached');
    assert.equal(await xpOf(player), xp1);
    const events = await pool.query('SELECT count(*)::int AS n FROM empire_xp_events WHERE empire_id=$1 AND source_type=$2', [player.empireId, TIER_SOURCE]);
    assert.equal(events.rows[0].n, 2);

    const top = await withTransaction((client) => adjustNpcRelation(client, { playerEmpireId: player.empireId, npcEmpireId: asterion, delta: 500 }));
    assert.equal(top.score, 100, 'the score is clamped');
    assert.deepEqual(top.tiersReached, [4, 5]);
    await setScore(player, asterion, 20);
    const view = (await getNpcReputation(player.userId)).npcs.find((item) => item.handle === 'asterion_compact');
    assert.equal(view.tier, 2);
    assert.equal(view.modulePlan.unlocked, true, 'the plan stays once earned');
  });

  test('the tier-3 contract opens at Partner, and the board says why it is closed', async () => {
    const player = await createPlayer(pool, { prefix: 'rp2' });
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 5000, data: 100 });
    await setShips(pool, player, { spark: 2, wayfarer: 2 });
    const helion = await npcId('helion_exchange');
    const board = await getNpcContractBoard(player.userId);
    const vault = board.contracts.find((contract) => contract.key === 'helion_vault_transfer');
    assert.equal(vault.tierLocked, true);
    assert.equal(vault.canLaunch, false);
    assert.equal(vault.requiredTierName, REPUTATION_TIERS[2].name);
    assert.equal(board.reputation.length, 3);
    const input = { originPlanetId: player.planetId, ships: { spark: 1, wayfarer: 1 } };
    await assert.rejects(startNpcContract(player.userId, 'helion_vault_transfer', input, idemKey('vault')), { code: 'NPC_TIER_LOCKED' });

    await setScore(player, helion, 35);
    const started = await startNpcContract(player.userId, 'helion_vault_transfer', input, idemKey('vault'));
    assert.equal(started.replayed, false);
    assert.equal(started.mission.contract_key, 'helion_vault_transfer');
    await pool.query("UPDATE npc_pve_missions SET completes_at=now()-interval '1 second' WHERE id=$1", [started.mission.id]);
    await runWorkerCycle('reputation-test', { logger: quietLogger });
    const mission = (await pool.query('SELECT status,outcome FROM npc_pve_missions WHERE id=$1', [started.mission.id])).rows[0];
    assert.notEqual(mission.status, 'active');
    assert.equal(mission.outcome.reputationTier, (await getNpcReputation(player.userId)).npcs.find((item) => item.handle === 'helion_exchange').tier);
  });

  test('the market price follows the buyer tier with the seller', async () => {
    await withTransaction((client) => processNpcMarketMaintenance(client));
    const offer = (await pool.query(
      `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id AND np.enabled=TRUE AND np.is_starter_npc=TRUE
        WHERE o.active=TRUE AND o.stock_remaining>0 AND o.expires_at>now() AND o.want_amount>=20 ORDER BY o.created_at LIMIT 1`
    )).rows[0];
    assert.ok(offer, 'the NPC market has a lot');
    const player = await createPlayer(pool, { prefix: 'rp3' });
    await setScore(player, offer.npc_empire_id, 60);
    const pay = discountedAmount(offer.want_amount, REPUTATION_TIERS[3].marketDiscount);
    assert.ok(pay < Number(offer.want_amount));
    await setResources(pool, player.planetId, { [offer.want_resource]: pay });
    const result = await acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('lot'));
    assert.equal(Number(result.receipt.gave_amount), pay);
    assert.equal(Number((await planetRow(pool, player.planetId))[offer.want_resource]), 0, 'exactly the discounted price was paid');
  });

  test('a discovery chain step raises standing with its NPC', async () => {
    const player = await createPlayer(pool, { prefix: 'rp4' });
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 2000, data: 500 });
    await setShips(pool, player, { spark: 1 });
    const veyra = await npcId('veyra_survey_union');
    await startChain(player.userId, 'whispering_signal');
    await dispatchChainLeg(player.userId, 'whispering_signal', player.planetId, 'spark');
    await pool.query("UPDATE empire_discovery_chains SET leg_completes_at=now()-interval '1 second' WHERE empire_id=$1", [player.empireId]);
    await runWorkerCycle('reputation-chain', { logger: quietLogger });
    const answered = await chooseChainStep(player.userId, 'whispering_signal', 'careful', player.planetId);
    assert.equal(answered.result.reputation.delta, 2);
    assert.equal(await scoreOf(player, veyra), 2);
  });
}
