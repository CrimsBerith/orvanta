// PostgreSQL happy-path suite: the main game loops run end to end through the real services and the
// real worker, and a set of whole-database invariants holds afterwards.
// Sign-up and sign-in live in the HTTP server and are covered by the staging smoke run in CI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { ageAccount, createPlayer, idemKey, quietLogger, setResources, setShips, shipInventory, planetRow } from './helpers/fixtures.js';

process.env.PAYMENT_MODE = 'simulated';
process.env.ALLOW_SIMULATED_PAYMENTS = 'true';
const database = await createThrowawayDatabase('orvanta_flows');

if (!database) {
  test('core flow suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding, startShipJob } = await import('../src/game.js');
  const { launchAttack, listBattleReports } = await import('../src/combat.js');
  const { createAlliance, createPlayerTradeOffer, acceptPlayerTradeOffer } = await import('../src/social.js');
  const { simulateTopup, purchaseStoreProduct } = await import('../src/store.js');
  const { startSectorOperation } = await import('../src/sectors.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { STORE_PRODUCTS } = await import('../src/catalog.js');

  test.after(() => database.drop(pool));

  const cycle = () => runWorkerCycle('core-flows', { logger: quietLogger });
  const fundedPlayer = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 2000, data: 500 });
    return player;
  };

  /** Whole-database checks that every flow must leave true. */
  async function assertWorldInvariants() {
    const negativeStock = await pool.query('SELECT id FROM planets WHERE LEAST(metal,nanite,plasma,data)<0');
    assert.equal(negativeStock.rowCount, 0, 'no planet holds a negative resource');
    const negativeShips = await pool.query('SELECT empire_id FROM ship_inventory WHERE quantity<0');
    assert.equal(negativeShips.rowCount, 0, 'no ship count is negative');
    const wallets = await pool.query(
      `SELECT w.user_id FROM wallets w
         LEFT JOIN (SELECT user_id,sum(delta)::bigint AS total FROM wallet_ledger GROUP BY user_id) l ON l.user_id=w.user_id
        WHERE w.balance<>COALESCE(l.total,0)`
    );
    assert.equal(wallets.rowCount, 0, 'every wallet balance equals the sum of its ledger');
    const overdue = await pool.query(
      `SELECT 'building' AS kind FROM building_jobs WHERE status='active' AND completes_at<=now()
       UNION ALL SELECT 'research' FROM research_jobs WHERE status='active' AND completes_at<=now()
       UNION ALL SELECT 'ship' FROM ship_jobs WHERE status='active' AND completes_at<=now()
       UNION ALL SELECT 'fleet' FROM fleet_missions WHERE status IN ('outbound','returning') AND next_event_at<=now()
       UNION ALL SELECT 'sector' FROM sector_operations WHERE status='active' AND completes_at<=now()`
    );
    assert.deepEqual(overdue.rows, [], 'the worker leaves no due work behind');
  }

  test('a building and a ship order finish through the worker', async () => {
    const player = await fundedPlayer('cf');
    const building = await startBuilding(player.userId, player.planetId, 'deep_bore');
    await pool.query("UPDATE planets SET metal=5000,nanite=5000 WHERE id=$1", [player.planetId]);
    await pool.query("INSERT INTO buildings(planet_id,building_key,level) VALUES($1,'slipway',2) ON CONFLICT(planet_id,building_key) DO UPDATE SET level=2", [player.planetId]);
    const before = (await shipInventory(pool, player)).lance || 0;
    const ships = await startShipJob(player.userId, player.planetId, 'lance', 2);
    await pool.query("UPDATE building_jobs SET completes_at=now()-interval '1 second' WHERE id=$1", [building.job.id]);
    await pool.query("UPDATE ship_jobs SET completes_at=now()-interval '1 second' WHERE id=$1", [ships.job.id]);
    await cycle();
    const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='deep_bore'", [player.planetId]);
    assert.equal(Number(level.rows[0].level), Number(building.job.target_level));
    assert.equal((await shipInventory(pool, player)).lance, before + 2);
    await assertWorldInvariants();
  });

  test('an attack flies out, fights, returns, and never creates ships', async () => {
    const attacker = await fundedPlayer('ca');
    const defender = await fundedPlayer('cd');
    await pool.query('UPDATE empires SET pvp_protection_until=now()-interval \'1 second\' WHERE id=ANY($1)', [[attacker.empireId, defender.empireId]]);
    await setShips(pool, attacker, { lance: 12 });
    await setShips(pool, defender, { lance: 2 });
    const { mission } = await launchAttack(attacker.userId, {
      originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships: { lance: 8 }
    }, idemKey('attack'));
    const launched = await pool.query('SELECT attack_bonus,combat_entitlement_id FROM fleet_missions WHERE id=$1', [mission.id]);
    assert.equal(Number(launched.rows[0].attack_bonus), 0, 'new PvP missions use a neutral legacy attack bonus');
    assert.equal(launched.rows[0].combat_entitlement_id, null, 'new PvP missions never reference paid entitlements');
    assert.equal((await shipInventory(pool, attacker)).lance, 4, 'the launched ships leave the planet');

    for (let step = 0; step < 4; step += 1) {
      await pool.query("UPDATE fleet_missions SET next_event_at=now()-interval '1 second' WHERE id=$1 AND status IN ('outbound','returning')", [mission.id]);
      await cycle();
    }
    const finished = await pool.query('SELECT status FROM fleet_missions WHERE id=$1', [mission.id]);
    assert.equal(finished.rows[0].status, 'completed');
    assert.ok((await listBattleReports(attacker.userId)).length >= 1, 'the attacker gets a battle report');
    assert.ok((await listBattleReports(defender.userId)).length >= 1, 'the defender gets a battle report');
    const received = await pool.query("SELECT metadata FROM game_events WHERE user_id=$1 AND event_type='pvp.attack.received'", [defender.userId]);
    assert.equal(received.rowCount, 1, 'the defender gets one attack-received metric event');
    assert.ok(received.rows[0].metadata.protectionUntil, 'the event keeps when protection ended');
    const home = (await shipInventory(pool, attacker)).lance || 0;
    assert.ok(home >= 4 && home <= 12, `fighters at home after the raid: ${home}`);
    assert.ok(((await shipInventory(pool, defender)).lance || 0) <= 2);
    await assertWorldInvariants();
  });

  test('a trade offer is accepted and both sides are paid', async () => {
    const seller = await fundedPlayer('ts');
    const buyer = await fundedPlayer('tb');
    await ageAccount(pool, seller.userId);
    await ageAccount(pool, buyer.userId);
    const { offer } = await createPlayerTradeOffer(seller.userId, {
      planetId: seller.planetId, giveResource: 'metal', giveAmount: 400, wantResource: 'nanite', wantAmount: 300
    }, idemKey('offer'));
    const buyerBefore = await planetRow(pool, buyer.planetId);
    const sellerBefore = await planetRow(pool, seller.planetId);
    const { receipt } = await acceptPlayerTradeOffer(buyer.userId, offer.id, buyer.planetId, idemKey('accept'));
    assert.ok(receipt);
    const buyerAfter = await planetRow(pool, buyer.planetId);
    const sellerAfter = await planetRow(pool, seller.planetId);
    assert.ok(Number(buyerAfter.metal) - Number(buyerBefore.metal) >= 400, 'the buyer receives the metal');
    assert.ok(Number(buyerBefore.nanite) - Number(buyerAfter.nanite) <= 300, 'the buyer pays at most the asked nanite');
    assert.ok(Number(sellerAfter.nanite) - Number(sellerBefore.nanite) >= 300, 'the seller receives the nanite');
    const status = await pool.query('SELECT status FROM player_trade_offers WHERE id=$1', [offer.id]);
    assert.notEqual(status.rows[0].status, 'open');
    await assertWorldInvariants();
  });

  test('a demo top-up and a store purchase move Orbits through the ledger', async () => {
    const player = await fundedPlayer('st');
    await setResources(pool, player.planetId, { metal: 100, nanite: 100, plasma: 100, data: 100 });
    const walletBefore = Number((await pool.query('SELECT balance FROM wallets WHERE user_id=$1', [player.userId])).rows[0].balance);
    const topup = await simulateTopup(player.userId, 'scout', idemKey('topup'));
    const product = STORE_PRODUCTS.industrial_reserve;
    await purchaseStoreProduct(player.userId, { productId: 'industrial_reserve', planetId: player.planetId, idempotencyKey: idemKey('buy') });
    const walletAfter = Number((await pool.query('SELECT balance FROM wallets WHERE user_id=$1', [player.userId])).rows[0].balance);
    assert.equal(walletAfter, walletBefore + topup.credited - product.priceOrbits);
    assert.ok(Number((await planetRow(pool, player.planetId)).metal) >= 100 + product.effect.metal);
    await assertWorldInvariants();
  });

  test('an alliance patrol in a sector returns its fleet and records influence', async () => {
    const player = await fundedPlayer('sp');
    await createAlliance(player.userId, { name: `Patrol ${player.tag}`.slice(0, 32), tag: 'PTL', description: '' });
    await setShips(pool, player, { lance: 6 });
    const sector = await pool.query(
      `SELECT sd.sector_key FROM planets p JOIN sector_definitions sd
          ON p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y WHERE p.id=$1`, [player.planetId]
    );
    const { operation } = await startSectorOperation(player.userId, {
      originPlanetId: player.planetId, sectorKey: sector.rows[0].sector_key, operationType: 'patrol', ships: { lance: 6 }
    }, idemKey('patrol'));
    assert.equal((await shipInventory(pool, player)).lance || 0, 0);
    await pool.query("UPDATE sector_operations SET completes_at=now()-interval '1 second' WHERE id=$1", [operation.id]);
    await cycle();
    const done = await pool.query('SELECT status FROM sector_operations WHERE id=$1', [operation.id]);
    assert.notEqual(done.rows[0].status, 'active');
    assert.equal((await shipInventory(pool, player)).lance, 6, 'the patrol fleet comes home');
    const influence = await pool.query(
      'SELECT influence_points FROM sector_influence si JOIN alliance_members am ON am.alliance_id=si.alliance_id WHERE si.sector_key=$1 AND am.user_id=$2',
      [sector.rows[0].sector_key, player.userId]
    );
    assert.ok(Number(influence.rows[0]?.influence_points) > 0, 'the patrol earns sector influence for the alliance');
    await assertWorldInvariants();
  });
}
