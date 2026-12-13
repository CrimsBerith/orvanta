// PostgreSQL test for plan item Y1: trade routes. A convoy pays for its cargo and fuel when it leaves and moves the
// buying market's price; the worker sells the cargo, pays the proceeds and trade points; pirates can take part of
// the cargo; a trade contract is delivered once and raises standing; locked markets, short cargo space, missing
// resources and a third convoy are refused without taking anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, quietLogger, setResources, setShips, shipInventory } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_trade');

if (!database) {
  test('PostgreSQL trade route suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { getTradeBoard, merchantListingBonus, quoteTradeConvoy, startTradeConvoy } = await import('../src/trade.js');
  const { PRICE_CEILING, PRICE_FLOOR, TRADE_GOODS, resolveConvoy } = await import('../src/trade-engine.js');

  test.after(() => database.drop(pool));

  const finishConvoys = async (player, { risk = 0, seed = null } = {}) => {
    await pool.query(
      `UPDATE trade_convoys SET completes_at=now()-interval '1 second',risk=$2,seed=COALESCE($3,seed)
        WHERE owner_empire_id=$1 AND status='active'`, [player.empireId, risk, seed]
    );
    await runWorkerCycle('trade-worker', { logger: quietLogger });
  };
  const tradePoints = async (player) => Number((await pool.query(
    "SELECT COALESCE(sum(points),0) AS points FROM empire_xp_events WHERE empire_id=$1 AND path='trade'", [player.empireId]
  )).rows[0].points);
  const nanite = { fromMarket: 'helion_bazaar', toMarket: 'asterion_foundry', goodKey: 'nanite_gel' };

  test('the board lists four markets, opens two, keeps every price inside its limits and offers contracts', async () => {
    const player = await createPlayer(pool, { prefix: 'tr1' });
    const board = await getTradeBoard(player.userId);
    assert.equal(board.markets.length, 4);
    assert.deepEqual(board.markets.map((market) => market.open), [true, true, false, false]);
    for (const market of board.markets) {
      for (const good of market.goods) {
        const base = TRADE_GOODS[good.key].basePrice;
        assert.ok(good.price >= base * PRICE_FLOOR && good.price <= base * PRICE_CEILING, `${market.key} ${good.key} ${good.price}`);
      }
    }
    assert.ok(board.contracts.length >= 3);
    assert.ok(board.contracts.every((contract) => ['helion_bazaar', 'asterion_foundry'].includes(contract.marketKey)));
    assert.equal(board.merchant.key, 'peddler');
    assert.equal(board.routes.filter((route) => route.open).length, 2);
  });

  test('a convoy pays for its cargo, moves the price, sells on arrival and earns trade points', async () => {
    const player = await createPlayer(pool, { prefix: 'tr2' });
    await setResources(pool, player.planetId, { metal: 6000, nanite: 6000, plasma: 5000, data: 0 });
    await setShips(pool, player, { wayfarer: 2 });
    const input = { ...nanite, quantity: 400, ships: { wayfarer: 2 }, originPlanetId: player.planetId };
    const before = await quoteTradeConvoy(player.userId, input);
    assert.ok(before.sellEstimate > before.buyCost, 'Helion makes nanite gel and Asterion wants it');
    assert.ok(before.risk > 0 && before.risk <= 0.35);

    const key = idemKey('convoy');
    const launched = await startTradeConvoy(player.userId, input, key);
    assert.equal(launched.replayed, false);
    assert.equal(launched.convoy.seed, undefined, 'the seed stays on the server');
    assert.equal((await startTradeConvoy(player.userId, input, key)).replayed, true);
    await assert.rejects(startTradeConvoy(player.userId, { ...input, quantity: 10 }, key), { code: 'IDEMPOTENCY_CONFLICT' });
    const planet = await planetRow(pool, player.planetId);
    assert.ok(Number(planet.metal) <= 6000 - launched.payment.metal + 50, 'the cargo was paid for');
    assert.equal((await shipInventory(pool, player)).wayfarer || 0, 0, 'the ships are out');
    const after = await quoteTradeConvoy(player.userId, input);
    assert.ok(after.buyUnitPrice >= before.buyUnitPrice, 'buying raised the price at Helion');

    await finishConvoys(player, { risk: 0 });
    const convoy = (await pool.query('SELECT status,outcome FROM trade_convoys WHERE id=$1', [launched.convoy.id])).rows[0];
    assert.equal(convoy.status, 'completed');
    assert.equal(convoy.outcome.raided, false);
    assert.equal(convoy.outcome.delivered, 400);
    assert.ok(convoy.outcome.saleTotal > 0);
    assert.equal((await shipInventory(pool, player)).wayfarer, 2, 'the ships come home');
    assert.ok(await tradePoints(player) > 0);
    const notes = await pool.query("SELECT 1 FROM player_notifications WHERE user_id=$1 AND notification_type='trade_convoy_returned'", [player.userId]);
    assert.equal(notes.rowCount, 1);
  });

  test('pirates who catch a convoy take part of its cargo; the ships still come home', async () => {
    const player = await createPlayer(pool, { prefix: 'tr3' });
    await setResources(pool, player.planetId, { metal: 6000, nanite: 6000, plasma: 5000, data: 0 });
    await setShips(pool, player, { wayfarer: 1 });
    await startTradeConvoy(player.userId, { ...nanite, quantity: 200, ships: { wayfarer: 1 }, originPlanetId: player.planetId }, idemKey('raided'));
    let seed = 1;
    while (!resolveConvoy({ quantity: 200, risk: 0.35, seed }).raided) seed += 1;
    await finishConvoys(player, { risk: 0.35, seed });
    const convoy = (await pool.query('SELECT outcome FROM trade_convoys WHERE owner_empire_id=$1', [player.empireId])).rows[0];
    assert.equal(convoy.outcome.raided, true);
    assert.equal(convoy.outcome.lost, 80);
    assert.equal(convoy.outcome.delivered, 120);
    assert.equal((await shipInventory(pool, player)).wayfarer, 1);
  });

  test('a trade contract is delivered once, pays a bonus and raises standing with its NPC', async () => {
    const player = await createPlayer(pool, { prefix: 'tr4' });
    await setResources(pool, player.planetId, { metal: 9000, nanite: 7000, plasma: 5000, data: 0 });
    await setShips(pool, player, { wayfarer: 5 });
    const board = await getTradeBoard(player.userId);
    const contract = board.contracts[0];
    const other = contract.marketKey === 'helion_bazaar' ? 'asterion_foundry' : 'helion_bazaar';
    const base = { fromMarket: other, toMarket: contract.marketKey, goodKey: contract.goodKey, quantity: contract.quantity, ships: { wayfarer: 5 }, originPlanetId: player.planetId, contractKey: contract.key };
    await assert.rejects(startTradeConvoy(player.userId, { ...base, quantity: contract.quantity - 10 }, idemKey('short')), { code: 'TRADE_CONTRACT_SHORT' });
    await assert.rejects(startTradeConvoy(player.userId, { ...base, toMarket: other, fromMarket: contract.marketKey }, idemKey('wrong')), { code: 'TRADE_CONTRACT_MISMATCH' });
    await startTradeConvoy(player.userId, base, idemKey('contract'));
    await assert.rejects(startTradeConvoy(player.userId, base, idemKey('again')), { code: 'TRADE_CONTRACT_IN_TRANSIT' });

    await finishConvoys(player, { risk: 0 });
    const convoy = (await pool.query("SELECT outcome FROM trade_convoys WHERE owner_empire_id=$1 AND contract IS NOT NULL", [player.empireId])).rows[0];
    assert.equal(convoy.outcome.contractDelivered, true);
    assert.equal(convoy.outcome.contractBonus, Math.floor(convoy.outcome.saleTotal * 0.3));
    const delivered = await pool.query('SELECT 1 FROM trade_contract_deliveries WHERE empire_id=$1 AND contract_key=$2', [player.empireId, contract.key]);
    assert.equal(delivered.rowCount, 1);
    const score = await pool.query(
      `SELECT er.relation_score FROM empire_relations er JOIN npc_profiles np ON np.empire_id=er.target_empire_id
        WHERE er.source_empire_id=$1 AND np.handle=$2`, [player.empireId, contract.npcHandle]
    );
    assert.equal(Number(score.rows[0].relation_score), 3);
    const contractPoints = await pool.query("SELECT 1 FROM empire_xp_events WHERE empire_id=$1 AND source_type='trade_contract'", [player.empireId]);
    assert.equal(contractPoints.rowCount, 1);
    assert.equal((await getTradeBoard(player.userId)).contracts.find((item) => item.key === contract.key).delivered, true);
    await assert.rejects(startTradeConvoy(player.userId, base, idemKey('done')), { code: 'TRADE_CONTRACT_DELIVERED' });
  });

  test('locked markets, short cargo space, missing resources and a third convoy are refused without taking anything', async () => {
    const player = await createPlayer(pool, { prefix: 'tr5' });
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    await setShips(pool, player, { wayfarer: 3 });
    const input = { ...nanite, quantity: 100, ships: { wayfarer: 1 }, originPlanetId: player.planetId };
    await assert.rejects(startTradeConvoy(player.userId, { ...input, toMarket: 'drift_free_port' }, idemKey('locked')), { code: 'TRADE_MARKET_LOCKED' });
    await assert.rejects(startTradeConvoy(player.userId, { ...input, quantity: 201 }, idemKey('cargo')), { code: 'CARGO_TOO_SMALL' });
    await assert.rejects(startTradeConvoy(player.userId, input, idemKey('broke')), { code: 'INSUFFICIENT_RESOURCES' });
    assert.equal((await shipInventory(pool, player)).wayfarer, 3);

    await setResources(pool, player.planetId, { metal: 6000, nanite: 6000, plasma: 5000, data: 0 });
    await startTradeConvoy(player.userId, input, idemKey('one'));
    await startTradeConvoy(player.userId, input, idemKey('two'));
    await assert.rejects(startTradeConvoy(player.userId, input, idemKey('three')), { code: 'TRADE_CONVOY_LIMIT' });
  });

  test('a Guild Factor lists one more offer on the player market', async () => {
    const player = await createPlayer(pool, { prefix: 'tr6' });
    assert.equal(await merchantListingBonus(pool, player.userId), 0);
    await pool.query(
      "INSERT INTO empire_xp_events(empire_id,path,source_type,source_id,points) VALUES($1,'trade','trade_run','test-run',250)", [player.empireId]
    );
    assert.equal(await merchantListingBonus(pool, player.userId), 1);
  });
}
