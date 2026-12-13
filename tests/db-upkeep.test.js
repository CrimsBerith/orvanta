// PostgreSQL test for plan item F5: after the first week docked ships cost plasma and the selling market keeps a
// commission; in the first week neither applies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, setShips, shipInventory } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_upkeep');

if (!database) {
  test('PostgreSQL upkeep suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { settlePlanetEconomy } = await import('../src/game.js');
  const { quoteTradeConvoy } = await import('../src/trade.js');
  const { MARKET_COMMISSION, fleetUpkeepPerHour } = await import('../src/upkeep.js');

  test.after(() => database.drop(pool));

  const ageDays = (player, days) => pool.query(`UPDATE empires SET created_at=now()-($2::int * interval '1 day') WHERE id=$1`, [player.empireId, days]);
  /** Settles one hour of output and returns the plasma it added, with the production it reported. */
  const oneHour = async (player) => {
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 1000, data: 0 });
    await pool.query("UPDATE planets SET last_economy_at=now()-interval '1 hour' WHERE id=$1", [player.planetId]);
    const row = (await pool.query('SELECT * FROM planets WHERE id=$1', [player.planetId])).rows[0];
    const settled = await settlePlanetEconomy(pool, row);
    return { gained: Number(settled.planet.plasma) - 1000, production: settled.production };
  };

  test('docked ships cost plasma only after the first week', async () => {
    const fleet = { lance: 100 };
    const young = await createPlayer(pool, { prefix: 'up1y' });
    const veteran = await createPlayer(pool, { prefix: 'up1v' });
    for (const player of [young, veteran]) await setShips(pool, player, fleet);
    await ageDays(young, 3);
    await ageDays(veteran, 10);

    const fresh = await oneHour(young);
    assert.equal(fresh.production.upkeep.active, false);
    const old = await oneHour(veteran);
    assert.equal(old.production.upkeep.active, true);
    // Every docked ship pays, the starting ships included.
    const docked = await shipInventory(pool, veteran);
    const upkeep = fleetUpkeepPerHour(docked);
    assert.ok(Math.abs(old.production.upkeep.shipPlasma - upkeep) < 1e-9, `${old.production.upkeep.shipPlasma} vs ${upkeep}`);
    assert.ok(upkeep >= fleetUpkeepPerHour(fleet));
    assert.equal(old.production.upkeep.adminShare, 0, 'a single planet pays no administration');
    // An hour of output, less the fleet's upkeep once the week is over (give or take rounding).
    assert.ok(Math.abs(fresh.gained - fresh.production.ratesPerHour.plasma) <= 2, `${fresh.gained} vs ${fresh.production.ratesPerHour.plasma}`);
    assert.ok(Math.abs(old.gained - (old.production.ratesPerHour.plasma - upkeep)) <= 2, `${old.gained} vs ${old.production.ratesPerHour.plasma}`);
    assert.ok(old.production.netRatesPerHour.plasma < old.production.ratesPerHour.plasma);
  });

  test('the selling market keeps its commission after the first week', async () => {
    const route = (player) => ({ fromMarket: 'helion_bazaar', toMarket: 'asterion_foundry', goodKey: 'nanite_gel', quantity: 200, ships: { wayfarer: 1 }, originPlanetId: player.planetId });
    const young = await createPlayer(pool, { prefix: 'up2y' });
    const veteran = await createPlayer(pool, { prefix: 'up2v' });
    for (const player of [young, veteran]) await setShips(pool, player, { wayfarer: 1 });
    await ageDays(veteran, 10);
    const free = await quoteTradeConvoy(young.userId, route(young));
    assert.equal(free.commission, 0);
    const charged = await quoteTradeConvoy(veteran.userId, route(veteran));
    assert.equal(charged.commission, charged.sellEstimate - Math.floor(charged.sellEstimate * (1 - MARKET_COMMISSION)));
    assert.equal(charged.profitEstimate, charged.sellEstimate - charged.commission - charged.buyCost);
  });
}
