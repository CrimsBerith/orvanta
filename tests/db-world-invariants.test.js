// PostgreSQL test for plan item A6: every worker cycle checks the world invariants in test mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_invariants');

if (!database) {
  test('PostgreSQL world invariant suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { checkWorldInvariants, InvariantViolationError } = await import('../src/invariants.js');

  test.after(() => database.drop(pool));

  test('the test suites run the worker with invariant checks on', () => {
    assert.equal(process.env.ORVANTA_CHECK_INVARIANTS, 'true');
  });

  test('a clean world passes every check after a cycle', async () => {
    await createPlayer(pool, { prefix: 'iok' });
    const result = await runWorkerCycle('invariant-test', { logger: quietLogger });
    assert.equal(result.acquired, true);
    assert.deepEqual(await checkWorldInvariants(pool), []);
  });

  test('a cycle that leaves the world broken fails and rolls back', async () => {
    const player = await createPlayer(pool, { prefix: 'ibad' });
    const { job } = await startBuilding(player.userId, player.planetId, 'deep_bore');
    await pool.query("UPDATE building_jobs SET completes_at=now()-interval '1 second' WHERE id=$1", [job.id]);
    // The worker never touches wallets, so this corruption survives the cycle.
    await pool.query('UPDATE wallets SET balance=balance+5 WHERE user_id=$1', [player.userId]);

    await assert.rejects(() => runWorkerCycle('invariant-test', { logger: quietLogger }), (error) => {
      assert.ok(error instanceof InvariantViolationError);
      assert.deepEqual(error.violations.map((v) => v.key), ['wallet_matches_ledger']);
      assert.deepEqual(error.violations[0].ids, [player.userId]);
      return true;
    });
    const stillActive = await pool.query('SELECT status FROM building_jobs WHERE id=$1', [job.id]);
    assert.equal(stillActive.rows[0].status, 'active', 'the failed cycle changed nothing');

    // Once the world is whole again the same cycle goes through.
    await pool.query('UPDATE wallets SET balance=balance-5 WHERE user_id=$1', [player.userId]);
    await runWorkerCycle('invariant-test', { logger: quietLogger });
    const done = await pool.query('SELECT status FROM building_jobs WHERE id=$1', [job.id]);
    assert.equal(done.rows[0].status, 'completed');

    // A planet over its storage is caught too (checked directly: the worker settles and clamps it).
    await pool.query('UPDATE planets SET metal=metal_capacity+1 WHERE id=$1', [player.planetId]);
    assert.deepEqual((await checkWorldInvariants(pool)).map((v) => v.key), ['planet_resources_within_capacity']);
    await pool.query('UPDATE planets SET metal=metal_capacity WHERE id=$1', [player.planetId]);
  });

  test('each kind of corruption is caught', async () => {
    const player = await createPlayer(pool, { prefix: 'icor' });
    const keys = async () => (await checkWorldInvariants(pool)).map((v) => v.key);

    const mission = await pool.query(
      `INSERT INTO fleet_missions(owner_empire_id,owner_user_id,origin_planet_id,mission_type,status,ship_manifest,survivor_manifest,
         distance,flight_seconds,fuel_cost,seed,idempotency_key,request_hash,next_event_at)
       VALUES($1,$2,$3,'attack','returning','{"lance":4}'::jsonb,'{"lance":5}'::jsonb,5,60,0,42,'inv-return-1',repeat('b',64),now()+interval '1 hour')
       RETURNING id`, [player.empireId, player.userId, player.planetId]
    );
    assert.deepEqual(await keys(), ['returning_fleet_not_larger_than_sent']);
    await pool.query(`UPDATE fleet_missions SET survivor_manifest='{"lance":3}'::jsonb WHERE id=$1`, [mission.rows[0].id]);
    assert.deepEqual(await keys(), []);

    await pool.query(
      `INSERT INTO battle_reports(mission_id,attacker_empire_id,defender_empire_id,target_planet_id,outcome,rounds,
         attacker_losses,defender_losses,attacker_survivors,defender_survivors,plunder,wreckage,salvaged,seed,summary)
       VALUES($1,$2,$2,$3,'attacker_won',1,'{"lance":2}'::jsonb,'{}'::jsonb,'{"lance":3}'::jsonb,'{}'::jsonb,'{}'::jsonb,'{}'::jsonb,'{}'::jsonb,1,'{}'::jsonb)`,
      [mission.rows[0].id, player.empireId, player.planetId]
    );
    assert.deepEqual(await keys(), ['battle_losses_plus_survivors_equal_sent'], '2 lost + 3 kept is not the 4 sent');
    await pool.query(`UPDATE battle_reports SET attacker_losses='{"lance":1}'::jsonb WHERE mission_id=$1`, [mission.rows[0].id]);

    await pool.query(
      `INSERT INTO fleet_cargo_claims(mission_id,user_id,preferred_planet_id,metal,nanite,plasma,data,claimed_at)
       VALUES($1,$2,$3,10,0,0,0,now())`, [mission.rows[0].id, player.userId, player.planetId]
    );
    assert.deepEqual(await keys(), ['closed_claims_are_empty']);
    await pool.query('UPDATE fleet_cargo_claims SET metal=0 WHERE mission_id=$1', [mission.rows[0].id]);
    assert.deepEqual(await keys(), []);
  });
}
