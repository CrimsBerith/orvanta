// PostgreSQL test: actions follow the planet the client has selected. An NPC market trade is paid from and
// delivered to the chosen planet (the homeworld when none is given), and the pirate board prices loot, win
// chances and round trips from the chosen origin planet. A planet of another empire is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_selected_planet');

if (!database) {
  test('PostgreSQL selected-planet suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { launchColony } = await import('../src/colonies.js');
  const { acceptNpcMarketOffer } = await import('../src/npc-engine.js');
  const { getPirateBoard } = await import('../src/pirate-raids.js');

  test.after(() => database.drop(pool));

  let offset = 0;
  /** A fresh, empty star system near the player's home, so the colony has a free slot. */
  const emptySystemNear = async (planetId) => {
    const home = await planetRow(pool, planetId);
    for (;;) {
      offset += 1;
      const x = Number(home.system_x) + 4 + (offset % 7);
      const y = Number(home.system_y) + 6 + Math.floor(offset / 7);
      const inserted = await pool.query(
        `INSERT INTO galaxy_systems(system_x,system_y,name,region) VALUES($1,$2,$3,'frontier')
         ON CONFLICT(system_x,system_y) DO NOTHING RETURNING system_x`, [x, y, `SP-${x}-${y}`]
      );
      const occupied = await pool.query('SELECT 1 FROM planets WHERE system_x=$1 AND system_y=$2', [x, y]);
      if (inserted.rowCount && !occupied.rowCount) return { x, y };
    }
  };

  /** A player with a homeworld and one founded colony. */
  const playerWithColony = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    // This helper colonises orbital slot 2, which requires Astrophysics level 6 (positions 2–14).
    await pool.query(
      `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,'astrophysics',6)
       ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`,
      [player.empireId]
    );
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 3000, data: 100 });
    await setShips(pool, player, { seed_ark: 1 });
    const target = await emptySystemNear(player.planetId);
    const launched = await launchColony(player.userId, { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 2, name: 'Second Dawn', role: 'trade' });
    await pool.query("UPDATE colony_missions SET arrives_at=now()-interval '1 second' WHERE id=$1", [launched.mission.id]);
    await runWorkerCycle('colonies', { logger: quietLogger });
    const mission = (await pool.query('SELECT planet_id,status FROM colony_missions WHERE id=$1', [launched.mission.id])).rows[0];
    assert.ok(mission.planet_id, 'the colony was founded');
    return { ...player, colonyId: mission.planet_id };
  };

  async function openOffer() {
    const offer = (await pool.query(
      `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id
        WHERE o.active=TRUE AND np.enabled=TRUE AND np.is_starter_npc=TRUE ORDER BY o.id LIMIT 1`
    )).rows[0];
    assert.ok(offer, 'the seed data publishes at least one NPC offer');
    await pool.query("UPDATE npc_market_offers SET stock_remaining=1000,escrow_remaining=$2,expires_at=now()+interval '1 day' WHERE id=$1",
      [offer.id, 1000 * Number(offer.give_amount)]);
    return offer;
  }

  test('an NPC market trade is paid from and delivered to the selected planet', async () => {
    const player = await playerWithColony('spmkt');
    const offer = await openOffer();
    const payKey = offer.want_resource;
    const giveKey = offer.give_resource;
    const price = Number(offer.want_amount) * 10;
    await setResources(pool, player.planetId, { [payKey]: price });
    await setResources(pool, player.colonyId, { [payKey]: price });

    const atColony = await acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('sp-colony'), { planetId: player.colonyId });
    assert.equal(atColony.replayed, false);
    assert.equal(atColony.planetId, player.colonyId);
    const colony = await planetRow(pool, player.colonyId);
    const homeAfterColonyTrade = await planetRow(pool, player.planetId);
    assert.ok(Number(colony[payKey]) < price, 'the colony paid');
    assert.ok(Number(colony[giveKey]) >= Number(offer.give_amount), 'the colony received the goods');
    assert.ok(Number(homeAfterColonyTrade[payKey]) >= price, 'the homeworld paid nothing');

    const atHome = await acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('sp-home'));
    assert.equal(atHome.planetId, player.planetId, 'without a planet the homeworld trades');
    assert.ok(Number((await planetRow(pool, player.planetId))[payKey]) < price);
  });

  test('an NPC market trade refuses a planet the player does not own, or an invalid id', async () => {
    const player = await playerWithColony('spmkt2');
    const stranger = await createPlayer(pool, { prefix: 'spmkt3' });
    const offer = await openOffer();
    await assert.rejects(
      acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('sp-foreign'), { planetId: stranger.planetId }),
      (error) => error.code === 'PLANET_NOT_FOUND' && error.status === 404
    );
    await assert.rejects(
      acceptNpcMarketOffer(player.userId, offer.id, 1, idemKey('sp-bad'), { planetId: 'not-a-uuid' }),
      (error) => error.code === 'INVALID_PLANET' && error.status === 400
    );
    const receipts = await pool.query('SELECT count(*)::int AS count FROM npc_trade_receipts WHERE player_empire_id=$1', [player.empireId]);
    assert.equal(receipts.rows[0].count, 0, 'a refused trade leaves no receipt');
  });

  test('the pirate board is worked out from the selected origin planet', async () => {
    const player = await playerWithColony('sppir');
    // The fleet waits at the colony; the homeworld has no warships.
    await pool.query('DELETE FROM ship_inventory WHERE empire_id=$1', [player.empireId]);
    await setShips(pool, { ...player, planetId: player.colonyId }, { bastion: 12 });

    const fromHome = await getPirateBoard(player.userId);
    const fromColony = await getPirateBoard(player.userId, { originPlanetId: player.colonyId });
    assert.equal(fromHome.originPlanetId, player.planetId, 'without an origin the homeworld is used');
    assert.equal(fromColony.originPlanetId, player.colonyId);
    assert.equal(fromColony.nests[0].risk, 'low', 'the colony fleet wins the first nest easily');
    assert.notEqual(fromHome.nests[0].risk, 'low', 'the empty homeworld does not');
    assert.ok(fromColony.nests[0].winChance > fromHome.nests[0].winChance);
    assert.ok(fromColony.nests.every((nest) => nest.rewards.metal > 0), 'loot is priced on the colony output');
  });

  test('the pirate board refuses another empire\'s planet or an invalid id', async () => {
    const player = await createPlayer(pool, { prefix: 'sppir2' });
    const stranger = await createPlayer(pool, { prefix: 'sppir3' });
    await assert.rejects(getPirateBoard(player.userId, { originPlanetId: stranger.planetId }), (error) => error.code === 'PLANET_NOT_FOUND');
    await assert.rejects(getPirateBoard(player.userId, { originPlanetId: 'nope' }), (error) => error.code === 'INVALID_PLANET');
  });
}
