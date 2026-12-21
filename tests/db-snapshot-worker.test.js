// PostgreSQL tests for plan items Y3, Y8, Y9, O9 and D16: the empire snapshot only reads, with a fixed number of
// queries however many planets there are; worker stages commit on their own and isolate each item; old data is
// pruned in batches; rankings are kept for a minute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, planetRow, quietLogger } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_snapshot');

if (!database) {
  test('PostgreSQL snapshot and worker suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { pruneExpiredData } = await import('../src/retention.js');
  const { getRankings } = await import('../src/social.js');

  test.after(() => database.drop(pool));

  /** Runs fn while recording every statement sent through the pool. */
  async function recordQueries(fn) {
    const statements = [];
    const connect = pool.connect.bind(pool);
    pool.connect = async (...args) => {
      if (args.length) return connect(...args);
      const client = await connect();
      if (!client.recordingQuery) {
        const query = client.query.bind(client);
        client.recordingQuery = true;
        client.query = (text, ...rest) => {
          if (pool.recording) pool.recording.push(typeof text === 'string' ? text : text.text);
          return query(text, ...rest);
        };
      }
      return client;
    };
    pool.recording = statements;
    try {
      await fn();
    } finally {
      pool.recording = null;
      pool.connect = connect;
    }
    return statements;
  }

  const writes = (statements) => statements.filter((sql) => /\b(INSERT|UPDATE|DELETE)\b|FOR UPDATE|advisory/i.test(sql));

  async function addColony(player, name) {
    const free = await pool.query(
      `SELECT gs.system_x,gs.system_y FROM galaxy_systems gs
        WHERE NOT EXISTS (SELECT 1 FROM planets p WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y AND p.planet_slot=8)
        ORDER BY gs.system_x DESC,gs.system_y DESC LIMIT 1`
    );
    const planet = await pool.query(
      `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot) VALUES($1,$2,'terran',$3,$4,8) RETURNING id`,
      [player.empireId, name, free.rows[0].system_x, free.rows[0].system_y]
    );
    await pool.query("INSERT INTO buildings(planet_id,building_key,level) VALUES($1,'deep_bore',2)", [planet.rows[0].id]);
    return planet.rows[0].id;
  }

  test('the snapshot works out stock in memory, writes nothing, and costs the same queries for one or three planets', async () => {
    const single = await createPlayer(pool, { prefix: 'snap1' });
    const triple = await createPlayer(pool, { prefix: 'snap3' });
    await addColony(triple, 'Second');
    await addColony(triple, 'Third');
    for (const player of [single, triple]) {
      await pool.query("UPDATE planets SET last_economy_at=now()-interval '1 hour' WHERE empire_id=$1", [player.empireId]);
      await getEmpireSnapshot(player.userId); // the first visit starts the board and the return report
    }

    const before = await planetRow(pool, single.planetId);
    let snapshot;
    const singleQueries = await recordQueries(async () => { snapshot = await getEmpireSnapshot(single.userId); });
    const after = await planetRow(pool, single.planetId);
    assert.deepEqual(writes(singleQueries), [], 'a poll locks and writes nothing');
    assert.equal(new Date(after.last_economy_at).getTime(), new Date(before.last_economy_at).getTime(), 'the planet row is untouched');
    assert.ok(Number(snapshot.planets[0].metal) > Number(before.metal), 'an hour of production shows in the snapshot');
    assert.equal(typeof snapshot.planets[0].metal, 'string', 'stock keeps the shape of a database row');

    const tripleQueries = await recordQueries(async () => { snapshot = await getEmpireSnapshot(triple.userId); });
    assert.equal(snapshot.planets.length, 3);
    assert.ok(snapshot.planets.every((planet) => planet.buildings.length > 0 && Array.isArray(planet.ships) && planet.production));
    assert.equal(tripleQueries.length, singleQueries.length, 'more planets cost no more queries');
    // 24 in steady play; the building cards' next-level costs add one query, and while a new account's first-steps
    // guide is open (its first 30 minutes) checking the guide's one shortened build adds up to three more.
    assert.ok(singleQueries.length <= 28, `${singleQueries.length} queries per snapshot`);
  });

  test('the snapshot shows what settling would store', async () => {
    const player = await createPlayer(pool, { prefix: 'snapeq' });
    await pool.query("UPDATE planets SET last_economy_at=now()-interval '3 hours',population=1000 WHERE id=$1", [player.planetId]);
    const shown = (await getEmpireSnapshot(player.userId)).planets[0];
    await runWorkerCycle('snapshot-test', { logger: quietLogger });
    const stored = await planetRow(pool, player.planetId);
    for (const key of ['metal', 'nanite', 'plasma', 'data', 'population']) {
      // The worker settles a moment later, so it can only hold as much or a little more.
      assert.ok(Number(stored[key]) >= Number(shown[key]), `${key}: stored ${stored[key]} >= shown ${shown[key]}`);
      assert.ok(Number(stored[key]) - Number(shown[key]) <= Math.max(5, Number(shown[key]) * 0.01), `${key} matches`);
    }
  });

  test('a failing item rolls back alone, its stage and the next stages still commit, and the heartbeat records it', async () => {
    const player = await createPlayer(pool, { prefix: 'iso' });
    // One active defense job per planet is allowed, so the second goes on a colony.
    const colonyId = await addColony(player, 'Bastion');
    const jobs = [];
    for (const [planetId, quantity] of [[player.planetId, 2], [colonyId, 3]]) {
      jobs.push(await pool.query(
        `INSERT INTO planetary_defense_jobs(owner_user_id,empire_id,planet_id,defense_key,quantity,costs,completes_at,status)
         VALUES($1,$2,$3,'thorn_battery',$4,'{}'::jsonb,now()-interval '1 minute','active') RETURNING id`,
        [player.userId, player.empireId, planetId, quantity]
      ));
    }
    const [good, bad] = jobs.map((job) => job.rows[0].id);
    await pool.query(
      `INSERT INTO ship_jobs(empire_id,planet_id,ship_key,quantity,costs,completes_at) VALUES($1,$2,'lance',1,'{}'::jsonb,now()-interval '1 minute')`,
      [player.empireId, player.planetId]
    );
    // Fault injection: completing the second job raises an error inside its savepoint.
    await pool.query(`CREATE OR REPLACE FUNCTION test_fail_defense_job() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected failure'; END $$`);
    await pool.query(`CREATE TRIGGER test_fail_defense_job BEFORE UPDATE ON planetary_defense_jobs
      FOR EACH ROW WHEN (OLD.id = '${bad}'::uuid) EXECUTE FUNCTION test_fail_defense_job()`);
    try {
      const result = await runWorkerCycle('isolation-test', { logger: quietLogger });
      assert.equal(result.acquired, true);
      assert.ok(result.failures.some((failure) => failure.scope === `defense_job ${bad}`), JSON.stringify(result.failures));
    } finally {
      await pool.query('DROP TRIGGER test_fail_defense_job ON planetary_defense_jobs');
      await pool.query('DROP FUNCTION test_fail_defense_job()');
    }
    const status = async (id) => (await pool.query('SELECT status FROM planetary_defense_jobs WHERE id=$1', [id])).rows[0].status;
    assert.equal(await status(good), 'completed', 'the other job in the stage went through');
    assert.equal(await status(bad), 'active', 'the failed job is left for the next cycle');
    const ships = await pool.query("SELECT status FROM ship_jobs WHERE empire_id=$1", [player.empireId]);
    assert.deepEqual(ships.rows.map((row) => row.status), ['completed'], 'earlier stages committed');
    const heartbeat = await pool.query("SELECT last_error FROM service_heartbeats WHERE service_name='game-worker' AND instance_id='isolation-test'");
    assert.match(heartbeat.rows[0].last_error, /defense_job/);

    // Next cycle the job completes, and the session lock was released: a second runner can take it.
    await runWorkerCycle('isolation-test', { logger: quietLogger });
    assert.equal(await status(bad), 'completed');
    const free = await pool.query('SELECT pg_try_advisory_lock(1329749590,1) AS ok');
    assert.equal(free.rows[0].ok, true, 'the worker lock is free between cycles');
    await pool.query('SELECT pg_advisory_unlock(1329749590,1)');
  });

  test('a second runner skips the cycle while the lock is held', async () => {
    const holder = await pool.connect();
    try {
      await holder.query('SELECT pg_advisory_lock(1329749590,1)');
      assert.deepEqual(await runWorkerCycle('blocked-test', { logger: quietLogger }), { acquired: false });
    } finally {
      await holder.query('SELECT pg_advisory_unlock(1329749590,1)');
      holder.release();
    }
  });

  test('retention deletes old events, expired sessions and stale heartbeats in batches and keeps the rest', async () => {
    const player = await createPlayer(pool, { prefix: 'ret' });
    for (let index = 0; index < 5; index += 1) {
      await pool.query("INSERT INTO game_events(user_id,event_type,metadata,created_at) VALUES($1,'session.login','{}',now()-interval '100 days')", [player.userId]);
    }
    await pool.query("INSERT INTO game_events(user_id,event_type,metadata,created_at) VALUES($1,'session.login','{}',now()-interval '10 days')", [player.userId]);
    await pool.query("INSERT INTO npc_activity_events(empire_id,event_type,headline,narrative,metadata,created_at) VALUES($1,'test','old','old','{}',now()-interval '91 days')", [player.empireId]);
    await pool.query("INSERT INTO player_notifications(user_id,notification_type,title,body,metadata,created_at) VALUES($1,'test','old','old','{}',now()-interval '120 days'),($1,'test','new','new','{}',now())", [player.userId]);
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,'expired-hash',now()-interval '1 day'),($1,'live-hash',now()+interval '1 day')", [player.userId]);
    await pool.query(`INSERT INTO service_heartbeats(service_name,instance_id,last_started_at,last_completed_at,successful_cycles,updated_at)
      VALUES('game-worker','gone-worker',now()-interval '9 days',now()-interval '9 days',1,now()-interval '9 days')`);

    const removed = await pruneExpiredData(pool, { batch: 2, maxBatches: 10 });
    assert.equal(removed.game_events, 5, 'three batches of two cover five rows');
    const left = async (sql, params) => (await pool.query(sql, params)).rows[0].n;
    assert.equal(await left("SELECT count(*)::int AS n FROM game_events WHERE user_id=$1", [player.userId]), 1);
    assert.equal(await left("SELECT count(*)::int AS n FROM npc_activity_events WHERE empire_id=$1 AND headline='old'", [player.empireId]), 0);
    assert.equal(await left("SELECT count(*)::int AS n FROM player_notifications WHERE user_id=$1", [player.userId]), 1);
    assert.equal(await left("SELECT count(*)::int AS n FROM sessions WHERE user_id=$1", [player.userId]), 1);
    assert.equal(await left("SELECT count(*)::int AS n FROM service_heartbeats WHERE instance_id='gone-worker'"), 0);
  });

  test('Empire points per path come from totals the database keeps', async () => {
    const player = await createPlayer(pool, { prefix: 'xpt' });
    await pool.query(
      "INSERT INTO empire_xp_events(empire_id,path,source_type,source_id,points) VALUES($1,'trade','test','a',40),($1,'trade','test','b',2),($1,'combat','test','c',7)",
      [player.empireId]
    );
    const progress = (await getEmpireSnapshot(player.userId)).empireProgress;
    assert.equal(progress.byPath.trade, 42);
    assert.equal(progress.byPath.combat, 7);
    await pool.query("DELETE FROM empire_xp_events WHERE empire_id=$1 AND source_id='b'", [player.empireId]);
    assert.equal((await getEmpireSnapshot(player.userId)).empireProgress.byPath.trade, 40);
  });

  test('rankings are kept for a minute', async () => {
    const first = await getRankings('colonies', 100, { now: 1_000_000 });
    const player = await createPlayer(pool, { prefix: 'rank' });
    const cached = await getRankings('colonies', 100, { now: 1_030_000 });
    assert.equal(cached, first, 'within a minute the same board is returned');
    assert.ok(!cached.rankings.some((row) => row.empire_id === player.empireId));
    const fresh = await getRankings('colonies', 100, { now: 1_061_000 });
    assert.ok(fresh.rankings.some((row) => row.empire_id === player.empireId), 'after a minute the board is read again');
  });
}
