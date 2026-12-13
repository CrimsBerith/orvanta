// PostgreSQL tests for the NPC market and expedition economy fixes (plan item 1.2: Y1, Y2, O11, O12).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, setResources, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_npc_econ');

if (!database) {
  test('PostgreSQL NPC and expedition economy suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { acceptNpcMarketOffer, processNpcMarketMaintenance } = await import('../src/npc-engine.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { listExpeditionRewardClaims, claimExpeditionReward } = await import('../src/game.js');
  const { processDueNpcPveMissions, claimNpcReward, listNpcRewardClaims } = await import('../src/npc-contracts.js');

  test.after(() => database.drop(pool));

  async function firstOffer() {
    const offer = await pool.query(
      `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id
        WHERE o.active=TRUE AND np.enabled=TRUE AND np.is_starter_npc=TRUE ORDER BY o.id LIMIT 1`
    );
    assert.equal(offer.rowCount, 1, 'the seed data publishes at least one NPC offer');
    return offer.rows[0];
  }

  test('a full NPC store keeps the market open and never exceeds its capacity', async () => {
    const buyer = await createPlayer(pool, { prefix: 'npcbuy' });
    const offer = await firstOffer();
    const payKey = offer.want_resource;
    const giveKey = offer.give_resource;
    // Plenty of stock and escrow so only the storage rule can block the trades.
    await pool.query('UPDATE npc_market_offers SET stock_remaining=1000,escrow_remaining=$2,expires_at=now()+interval \'1 day\' WHERE id=$1',
      [offer.id, 1000 * Number(offer.give_amount)]);
    await pool.query(`UPDATE planets SET ${payKey}=${payKey}_capacity-1 WHERE id=$1`, [offer.planet_id]);
    for (let trade = 0; trade < 25; trade += 1) {
      await setResources(pool, buyer.planetId, { [payKey]: Number(offer.want_amount) * 5, [giveKey]: 0 });
      const result = await acceptNpcMarketOffer(buyer.userId, offer.id, 1, idemKey(`npc-full-${trade}`));
      assert.equal(result.replayed, false);
    }
    const seller = await planetRow(pool, offer.planet_id);
    assert.equal(Number(seller[payKey]), Number(seller[`${payKey}_capacity`]), 'the NPC store is full but not over capacity');
    const remaining = await pool.query('SELECT stock_remaining FROM npc_market_offers WHERE id=$1', [offer.id]);
    assert.equal(Number(remaining.rows[0].stock_remaining), 975);
  });

  test('restocking adds to escrow that is still waiting for a refund', async () => {
    const offer = await firstOffer();
    const waiting = 3 * Number(offer.give_amount);
    await pool.query(
      `UPDATE npc_market_offers SET active=TRUE,stock_remaining=0,escrow_remaining=$2,restock_at=now()-interval '1 second',
         expires_at=now()+interval '1 day' WHERE id=$1`, [offer.id, waiting]
    );
    await pool.query(`UPDATE planets SET ${offer.give_resource}=$2,last_economy_at=now() WHERE id=$1`,
      [offer.planet_id, Number(offer.stock_initial) * Number(offer.give_amount)]);
    await withTransaction((client) => processNpcMarketMaintenance(client));
    const after = (await pool.query('SELECT stock_remaining,escrow_remaining FROM npc_market_offers WHERE id=$1', [offer.id])).rows[0];
    const lots = Number(after.stock_remaining);
    assert.ok(lots >= 1, 'the offer was restocked');
    assert.equal(Number(after.escrow_remaining), waiting + lots * Number(offer.give_amount));
  });

  test('expedition reward that does not fit in storage becomes a claim the player can collect later', async () => {
    const player = await createPlayer(pool, { prefix: 'expclaim' });
    const planet = await planetRow(pool, player.planetId);
    await pool.query(
      `UPDATE planets SET metal=metal_capacity,crystal=crystal_capacity,isotope=isotope_capacity,data=data_capacity,
         last_economy_at=now() WHERE id=$1`, [player.planetId]
    );
    // Every resource_survey outcome grants something, so a full store always overflows.
    const expedition = await pool.query(
      `INSERT INTO expeditions(empire_id,planet_id,mission_type,destination_code,ship_key,ship_count,seed,status,completes_at)
       VALUES($1,$2,'resource_survey','SECTOR-07','scout',1,7,'active',now()-interval '1 second') RETURNING id`,
      [player.empireId, player.planetId]
    );
    await runWorkerCycle('npc-econ-worker', { logger: quietLogger });
    const resolved = (await pool.query('SELECT status,outcome FROM expeditions WHERE id=$1', [expedition.rows[0].id])).rows[0];
    assert.equal(resolved.status, 'completed');
    assert.ok(resolved.outcome.overflowTotal > 0);
    const claims = await listExpeditionRewardClaims(player.userId);
    assert.equal(claims.length, 1);
    assert.equal(claims[0].id, resolved.outcome.rewardClaimId);
    const claimedTotal = ['metal', 'crystal', 'isotope', 'data'].reduce((sum, key) => sum + Number(claims[0][key]), 0);
    assert.equal(claimedTotal, resolved.outcome.overflowTotal, 'nothing is lost between the outcome and the claim');

    await assert.rejects(claimExpeditionReward(player.userId, claims[0].id, player.planetId), { code: 'STORAGE_FULL' });
    await setResources(pool, player.planetId, {});
    const result = await claimExpeditionReward(player.userId, claims[0].id, player.planetId);
    assert.equal(result.completed, true);
    const after = await planetRow(pool, player.planetId);
    const collected = ['metal', 'crystal', 'isotope', 'data'].reduce((sum, key) => sum + Number(after[key]), 0);
    assert.ok(collected >= claimedTotal);
    assert.equal((await listExpeditionRewardClaims(player.userId)).length, 0);
    assert.equal(Number(planet.metal_capacity) > 0, true);
  });

  test('another player cannot collect an expedition claim', async () => {
    const owner = await createPlayer(pool, { prefix: 'expown' });
    const thief = await createPlayer(pool, { prefix: 'expthief' });
    const expedition = await pool.query(
      `INSERT INTO expeditions(empire_id,planet_id,mission_type,destination_code,ship_key,ship_count,seed,status,completes_at)
       VALUES($1,$2,'resource_survey','SECTOR-07','scout',1,3,'completed',now()) RETURNING id`,
      [owner.empireId, owner.planetId]
    );
    const claim = await pool.query(
      `INSERT INTO expedition_reward_claims(expedition_id,user_id,preferred_planet_id,metal) VALUES($1,$2,$3,100) RETURNING id`,
      [expedition.rows[0].id, owner.userId, owner.planetId]
    );
    await assert.rejects(claimExpeditionReward(thief.userId, claim.rows[0].id, thief.planetId), { code: 'EXPEDITION_REWARD_CLAIM_NOT_FOUND' });
    await assert.rejects(claimExpeditionReward(owner.userId, claim.rows[0].id, thief.planetId), { code: 'PLANET_NOT_FOUND' });
  });

  test('PvE wreckage lands in an existing system and never adds systems to the map', async () => {
    const player = await createPlayer(pool, { prefix: 'salvage' });
    // Put the origin in the map's south-west corner so the battle point (seed 5 → west) falls off the map.
    const corner = (await pool.query('SELECT min(system_x) AS x,min(system_y) AS y FROM galaxy_systems')).rows[0];
    await pool.query('UPDATE planets SET system_x=$2,system_y=$3,planet_slot=15 WHERE id=$1', [player.planetId, corner.x, corner.y]);
    const npc = await pool.query("SELECT e.id FROM empires e JOIN npc_profiles np ON np.empire_id=e.id WHERE np.handle='asterion_compact'");
    const systemsBefore = Number((await pool.query('SELECT count(*) FROM galaxy_systems')).rows[0].count);
    await pool.query(
      `INSERT INTO npc_pve_missions(owner_user_id,owner_empire_id,npc_empire_id,npc_handle,origin_planet_id,contract_key,contract_title,
         mission_type,ship_manifest,enemy_manifest,reward_manifest,distance,flight_seconds,seed,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,'asterion_compact',$4,'asterion_pirate_checkpoint','Pirate Checkpoint','combat','{"fighter":2}'::jsonb,
         '{"scout":2,"fighter":1}'::jsonb,'{"metal":620}'::jsonb,10,60,5,now()-interval '1 second',$5,repeat('d',64))`,
      [player.userId, player.empireId, npc.rows[0].id, player.planetId, idemKey('pve')]
    );
    await withTransaction((client) => processDueNpcPveMissions(client));
    const outcome = (await pool.query('SELECT outcome FROM npc_pve_missions WHERE owner_user_id=$1', [player.userId])).rows[0].outcome;
    assert.ok(outcome.wreckageFieldId, 'the battle left wreckage');
    const field = (await pool.query('SELECT system_x,system_y FROM wreckage_fields WHERE id=$1', [outcome.wreckageFieldId])).rows[0];
    const system = await pool.query('SELECT name FROM galaxy_systems WHERE system_x=$1 AND system_y=$2', [field.system_x, field.system_y]);
    assert.equal(system.rowCount, 1, 'the wreckage system is charted');
    assert.doesNotMatch(system.rows[0].name, /^SALVAGE-/);
    assert.equal(Number((await pool.query('SELECT count(*) FROM galaxy_systems')).rows[0].count), systemsBefore);
  });

  test('a reward claim that fits in one go is collected in full', async () => {
    const player = await createPlayer(pool, { prefix: 'pveclaim' });
    const npc = await pool.query("SELECT e.id FROM empires e JOIN npc_profiles np ON np.empire_id=e.id WHERE np.handle='helion_exchange'");
    const mission = await pool.query(
      `INSERT INTO npc_pve_missions(owner_user_id,owner_empire_id,npc_empire_id,npc_handle,origin_planet_id,contract_key,contract_title,
         mission_type,ship_manifest,distance,flight_seconds,seed,status,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,'helion_exchange',$4,'helion_lost_cargo','Lost Cargo Recovery','recovery','{"scout":1}'::jsonb,1,60,1,
         'completed',now(),$5,repeat('e',64)) RETURNING id`,
      [player.userId, player.empireId, npc.rows[0].id, player.planetId, idemKey('pve')]
    );
    const claim = await pool.query(
      'INSERT INTO npc_pve_reward_claims(mission_id,user_id,preferred_planet_id,metal,crystal) VALUES($1,$2,$3,120,80) RETURNING id',
      [mission.rows[0].id, player.userId, player.planetId]
    );
    await setResources(pool, player.planetId, {});
    const result = await claimNpcReward(player.userId, claim.rows[0].id, player.planetId);
    assert.equal(result.completed, true);
    assert.equal((await listNpcRewardClaims(player.userId)).length, 0);
    const planet = await planetRow(pool, player.planetId);
    assert.ok(Number(planet.metal) >= 120 && Number(planet.crystal) >= 80);
    // The same rule now holds on every claim table: only an open claim must hold something.
    const checks = await pool.query(
      `SELECT conrelid::regclass::text AS tbl,pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE contype='c' AND conname LIKE '%open_nonempty'`
    );
    assert.deepEqual(checks.rows.map((row) => row.tbl).sort(),
      ['expedition_reward_claims', 'fleet_cargo_claims', 'npc_pve_reward_claims', 'wreckage_salvage_claims']);
    for (const row of checks.rows) assert.match(row.def, /claimed_at IS NOT NULL/);
  });
}
