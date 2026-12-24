// PostgreSQL concurrency tests: one query at a time per client, a single lock order between the
// worker and players, idempotent replays that must match, and multi-account races on shared offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { ageAccount, createPlayer, setResources, planetRow, idemKey } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_conc');

if (!database) {
  test('PostgreSQL concurrency suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { getEmpireSnapshot, startBuilding, startResearch } = await import('../src/game.js');
  const { processDueFleetMissions } = await import('../src/combat.js');
  const { acceptNpcMarketOffer, interactWithNpc, processNpcMarketMaintenance } = await import('../src/npc-engine.js');
  const social = await import('../src/social.js');
  test.after(() => database.drop(pool));

  async function waitForLockWaiters(count) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const waiting = await pool.query(
        "SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'"
      );
      if (waiting.rows[0].count >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('no session started waiting for a lock');
  }

  test('no transaction sends a second query while one is running on the same client', async () => {
    const warnings = [];
    const onWarning = (warning) => warnings.push(warning.message);
    process.on('warning', onWarning);
    try {
      const player = await createPlayer(pool, { prefix: 'q' });
      await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 5000, data: 500 });
      await getEmpireSnapshot(player.userId);
      await startBuilding(player.userId, player.planetId, 'deep_bore');
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.off('warning', onWarning);
    }
    assert.deepEqual(warnings.filter((message) => message.includes('already executing a query')), []);
  });

  test('the worker and a defender lock empire before planet, so an attack landing during a launch cannot deadlock', async () => {
    const attacker = await createPlayer(pool, { prefix: 'atk' });
    const defender = await createPlayer(pool, { prefix: 'def' });
    await pool.query(
      `INSERT INTO fleet_missions(owner_empire_id,owner_user_id,origin_planet_id,target_planet_id,mission_type,status,ship_manifest,
         distance,flight_seconds,fuel_cost,seed,idempotency_key,request_hash,next_event_at)
       VALUES($1,$2,$3,$4,'attack','outbound','{"lance":1}'::jsonb,5,60,0,7,'conc-lock-order',repeat('b',64),now()-interval '1 second')`,
      [attacker.empireId, attacker.userId, attacker.planetId, defender.planetId]
    );
    // The defender's transaction, in the order launchAttack uses: empire, then its own planet.
    const defenderClient = await pool.connect();
    const errors = [];
    try {
      await defenderClient.query('BEGIN');
      await defenderClient.query("SET LOCAL lock_timeout='10s'");
      await defenderClient.query('SELECT id FROM empires WHERE id=$1 FOR UPDATE', [defender.empireId]);
      const worker = withTransaction((client) => processDueFleetMissions(client, 5, { logger: { error: (...args) => errors.push(args.join(' ')) } }));
      await waitForLockWaiters(1);
      await defenderClient.query('SELECT id FROM planets WHERE id=$1 FOR UPDATE', [defender.planetId]);
      await defenderClient.query('COMMIT');
      await worker;
    } catch (error) {
      await defenderClient.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      defenderClient.release();
    }
    assert.deepEqual(errors, []);
    const mission = (await pool.query("SELECT status FROM fleet_missions WHERE idempotency_key='conc-lock-order'")).rows[0];
    assert.notEqual(mission.status, 'outbound');
  });

  async function openNpcOffers() {
    let offers = await pool.query('SELECT * FROM npc_market_offers WHERE active=TRUE AND expires_at>now() AND stock_remaining>=2 ORDER BY id');
    if (offers.rowCount < 2) {
      await withTransaction((client) => processNpcMarketMaintenance(client));
      offers = await pool.query('SELECT * FROM npc_market_offers WHERE active=TRUE AND expires_at>now() AND stock_remaining>=2 ORDER BY id');
    }
    return offers.rows;
  }

  test('an NPC market key reused for another offer or quantity is a conflict, not a replay', async () => {
    const offers = await openNpcOffers();
    assert.ok(offers.length >= 2, 'the seeded NPC market should have at least two open offers');
    const player = await createPlayer(pool, { prefix: 'nm' });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 5000, data: 2000 });
    const key = idemKey('npc');
    const first = await acceptNpcMarketOffer(player.userId, offers[0].id, 1, key);
    assert.notEqual(first.replayed, true);
    const replay = await acceptNpcMarketOffer(player.userId, offers[0].id, 1, key);
    assert.equal(replay.replayed, true);
    await assert.rejects(acceptNpcMarketOffer(player.userId, offers[0].id, 2, key), { code: 'IDEMPOTENCY_CONFLICT' });
    await assert.rejects(acceptNpcMarketOffer(player.userId, offers[1].id, 1, key), { code: 'IDEMPOTENCY_CONFLICT' });
    const receipts = await pool.query('SELECT count(*)::int AS count FROM npc_trade_receipts WHERE idempotency_key=$1', [key]);
    assert.equal(receipts.rows[0].count, 1);
  });

  test('an NPC contact key reused for another NPC or message type is a conflict', async () => {
    const npcs = await pool.query("SELECT empire_id FROM npc_profiles WHERE enabled=TRUE AND is_starter_npc=TRUE ORDER BY empire_id LIMIT 2");
    const player = await createPlayer(pool, { prefix: 'nc' });
    const key = idemKey('contact');
    await interactWithNpc(player.userId, npcs.rows[0].empire_id, { interactionType: 'greeting' }, key);
    const replay = await interactWithNpc(player.userId, npcs.rows[0].empire_id, { interactionType: 'greeting' }, key);
    assert.equal(replay.replayed, true);
    await assert.rejects(interactWithNpc(player.userId, npcs.rows[0].empire_id, { interactionType: 'trade_inquiry' }, key), { code: 'IDEMPOTENCY_CONFLICT' });
    if (npcs.rowCount > 1) {
      await assert.rejects(interactWithNpc(player.userId, npcs.rows[1].empire_id, { interactionType: 'greeting' }, key), { code: 'IDEMPOTENCY_CONFLICT' });
    }
  });

  test('five accounts racing for one player trade offer: exactly one wins and resources are conserved', async () => {
    const seller = await createPlayer(pool, { prefix: 'rs' });
    await ageAccount(pool, seller.userId);
    await setResources(pool, seller.planetId, { metal: 1000 });
    const { offer } = await social.createPlayerTradeOffer(seller.userId,
      { planetId: seller.planetId, giveResource: 'metal', giveAmount: 300, wantResource: 'nanite', wantAmount: 200 }, idemKey('race'));
    const buyers = [];
    for (let index = 0; index < 5; index += 1) {
      const buyer = await createPlayer(pool, { prefix: `rb${index}` });
      await ageAccount(pool, buyer.userId);
      await setResources(pool, buyer.planetId, { nanite: 1000 });
      buyers.push(buyer);
    }
    const results = await Promise.allSettled(buyers.map((buyer) => social.acceptPlayerTradeOffer(buyer.userId, offer.id, buyer.planetId, idemKey('acc'))));
    const winners = results.filter((result) => result.status === 'fulfilled');
    assert.equal(winners.length, 1);
    for (const result of results.filter((item) => item.status === 'rejected')) assert.equal(result.reason.code, 'TRADE_NOT_OPEN');
    let nanite = 0;
    let metal = 0;
    for (const player of [seller, ...buyers]) {
      const row = await planetRow(pool, player.planetId);
      nanite += Number(row.nanite);
      metal += Number(row.metal);
    }
    assert.equal(nanite, 5 * 1000);
    assert.equal(metal, 1000);
  });

  test('ten accounts racing for the same NPC lot never oversell its stock', async () => {
    const offers = await openNpcOffers();
    const offer = offers[0];
    const before = Number((await pool.query('SELECT stock_remaining FROM npc_market_offers WHERE id=$1', [offer.id])).rows[0].stock_remaining);
    const players = [];
    for (let index = 0; index < 10; index += 1) {
      const player = await createPlayer(pool, { prefix: `nr${index}` });
      await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 5000, data: 2000 });
      players.push(player);
    }
    const results = await Promise.allSettled(players.map((player) => acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('lot'))));
    const sold = results.filter((result) => result.status === 'fulfilled').length;
    const after = Number((await pool.query('SELECT stock_remaining FROM npc_market_offers WHERE id=$1', [offer.id])).rows[0].stock_remaining);
    assert.ok(after >= 0);
    assert.equal(before - after, sold);
    const receipts = await pool.query('SELECT count(*)::int AS count FROM npc_trade_receipts WHERE npc_offer_id=$1 AND player_empire_id=ANY($2::uuid[])', [offer.id, players.map((p) => p.empireId)]);
    assert.equal(receipts.rows[0].count, sold);
  });

  test('a research start holding its empire never deadlocks with a trade offer on the same planet', async () => {
    // Found by the mixed load test: research took the empire row FOR UPDATE and then waited for the planet,
    // while a trade offer held the planet and its insert needed a key-share lock on the same empire row.
    const player = await createPlayer(pool, { prefix: 'dl' });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 500 });
    const trade = await pool.connect();
    try {
      await trade.query('BEGIN');
      await trade.query("SET LOCAL lock_timeout='5s'");
      await trade.query('SELECT id FROM planets WHERE id=$1 FOR UPDATE', [player.planetId]);
      const research = startResearch(player.userId, player.planetId, 'alloy_science');
      await waitForLockWaiters(1);
      // The foreign-key check of an offer insert takes exactly this lock on the seller's empire.
      await trade.query('SELECT id FROM empires WHERE id=$1 FOR KEY SHARE', [player.empireId]);
      await trade.query('COMMIT');
      const { job } = await research;
      assert.equal(job.technology_key, 'alloy_science');
    } finally {
      await trade.query('ROLLBACK').catch(() => {});
      trade.release();
    }
  });

  test('thirty sign-ups at once all get a home planet, each in its own slot', async () => {
    const results = await Promise.allSettled(Array.from({ length: 30 }, (_, index) => createPlayer(pool, { prefix: `spawn${index}` })));
    const failures = results.filter((result) => result.status === 'rejected').map((result) => String(result.reason?.message || result.reason));
    assert.deepEqual(failures, []);
    const planetIds = results.map((result) => result.value.planetId);
    const rows = await pool.query('SELECT system_x,system_y,planet_slot FROM planets WHERE id = ANY($1::uuid[])', [planetIds]);
    assert.equal(rows.rowCount, 30);
    const places = new Set(rows.rows.map((row) => `${row.system_x}:${row.system_y}:${row.planet_slot}`));
    assert.equal(places.size, 30);
    for (const row of rows.rows) assert.ok(row.planet_slot >= 1 && row.planet_slot <= 15);
  });
}
