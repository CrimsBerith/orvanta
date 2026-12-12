// PostgreSQL regression tests for the five critical review fixes.
// They run only when ORVANTA_TEST_DATABASE_URL points at a server where the user may create databases;
// each run migrates a throwaway database and drops it afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const adminUrl = process.env.ORVANTA_TEST_DATABASE_URL;

if (!adminUrl) {
  test('PostgreSQL regression suite for critical fixes (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const dbName = `orvanta_regress_${process.pid}_${randomBytes(3).toString('hex')}`;
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${dbName}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const root = fileURLToPath(new URL('..', import.meta.url));
  const migrated = spawnSync(process.execPath, ['src/migrate.js'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: testUrl.href, NODE_ENV: 'test' }
  });
  assert.equal(migrated.status, 0, migrated.stderr || migrated.stdout);

  process.env.DATABASE_URL = testUrl.href;
  process.env.NODE_ENV = 'test';
  const { pool, withTransaction } = await import('../src/db.js');
  const { createEmpire, startExpedition, startBuilding } = await import('../src/game.js');
  const { processDueFleetMissions } = await import('../src/combat.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { calcProductionRates } = await import('../src/economy.js');
  const { recordFailedLogin, clearFailedLogins, isLoginLocked, LOGIN_MAX_FAILURES } = await import('../src/security.js');
  const quiet = { error() {} };

  test.after(async () => {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin.end();
  });

  let counter = 0;
  async function createPlayer() {
    counter += 1;
    const tag = `${randomBytes(3).toString('hex')}${counter}`;
    const user = await pool.query(
      "INSERT INTO users(email,username,password_hash) VALUES($1,$2,'unused') RETURNING id", [`p${tag}@example.test`, `p${tag}`]
    );
    const { empire, planet } = await createEmpire(user.rows[0].id, { name: `Emp${tag}`, planetType: 'terran' });
    return { userId: user.rows[0].id, empireId: empire.id, planetId: planet.id };
  }

  async function inventory(empireId, planetId) {
    const rows = await pool.query('SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2', [empireId, planetId]);
    return Object.fromEntries(rows.rows.map((row) => [row.ship_key, Number(row.quantity)]));
  }

  test('a returning fleet adds its survivors and leaves the ships that stayed home', async () => {
    const player = await createPlayer();
    await pool.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,'fighter',5),($1,$2,'frigate',4)`,
      [player.empireId, player.planetId]
    );
    await pool.query(
      `INSERT INTO fleet_missions(owner_empire_id,owner_user_id,origin_planet_id,mission_type,status,ship_manifest,survivor_manifest,
         distance,flight_seconds,fuel_cost,seed,idempotency_key,request_hash,next_event_at)
       VALUES($1,$2,$3,'attack','returning','{"fighter":4}'::jsonb,'{"fighter":3}'::jsonb,5,60,0,42,'regress-return-1',repeat('a',64),now()-interval '1 second')`,
      [player.empireId, player.userId, player.planetId]
    );
    await withTransaction((client) => processDueFleetMissions(client, 20, { logger: quiet }));
    assert.deepEqual(await inventory(player.empireId, player.planetId), { scout: 2, fighter: 8, frigate: 4 });
  });

  test('one failing job does not stop the worker from finishing the others', async () => {
    const good = await createPlayer();
    const bad = await createPlayer();
    await pool.query(`
      CREATE OR REPLACE FUNCTION regress_poison_building() RETURNS trigger AS $$
      BEGIN
        IF NEW.planet_id = '${bad.planetId}'::uuid THEN RAISE EXCEPTION 'poison row for regression test'; END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await pool.query('CREATE TRIGGER regress_poison_building BEFORE INSERT OR UPDATE ON buildings FOR EACH ROW EXECUTE FUNCTION regress_poison_building()');
    try {
      for (const player of [bad, good]) {
        await pool.query(
          `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,completes_at)
           VALUES($1,'metal_extractor',2,'{}'::jsonb,now()-interval '1 second')`, [player.planetId]
        );
      }
      const result = await runWorkerCycle('regress-worker', { logger: quiet });
      assert.equal(result.acquired, true);
      const jobs = await pool.query('SELECT planet_id,status FROM building_jobs WHERE planet_id = ANY($1::uuid[])', [[good.planetId, bad.planetId]]);
      const status = Object.fromEntries(jobs.rows.map((row) => [row.planet_id, row.status]));
      assert.equal(status[good.planetId], 'completed');
      assert.equal(status[bad.planetId], 'active');
      const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='metal_extractor'", [good.planetId]);
      assert.equal(Number(level.rows[0].level), 2);
      const heartbeat = await pool.query("SELECT last_completed_at,last_error FROM service_heartbeats WHERE instance_id='regress-worker'");
      assert.ok(heartbeat.rows[0].last_completed_at);
      assert.match(heartbeat.rows[0].last_error, /building_job .*poison row/);
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS regress_poison_building ON buildings');
      await pool.query("UPDATE building_jobs SET status='completed' WHERE status='active'");
    }
  });

  test('an expedition launch response does not reveal its seed', async () => {
    const player = await createPlayer();
    await pool.query('UPDATE planets SET isotope=500 WHERE id=$1', [player.planetId]);
    const result = await startExpedition(player.userId, player.planetId, 'resource_survey', 'SECTOR-07', 'scout', 1);
    assert.ok(result.expedition.id);
    assert.equal('seed' in result.expedition, false);
    const stored = await pool.query('SELECT seed FROM expeditions WHERE id=$1', [result.expedition.id]);
    assert.ok(Number(stored.rows[0].seed) > 0, 'the seed is still stored server-side');
  });

  test('a finished upgrade does not apply its new production rate retroactively', async () => {
    const player = await createPlayer();
    await pool.query(
      `UPDATE planets SET metal=0,production_remainders='{}'::jsonb,last_economy_at=now()-interval '1 hour' WHERE id=$1`, [player.planetId]
    );
    const job = await pool.query(
      `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,completes_at)
       VALUES($1,'metal_extractor',5,'{}'::jsonb,now()-interval '30 minutes') RETURNING completes_at`, [player.planetId]
    );
    const before = await pool.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [player.planetId]);
    const planetRow = await pool.query('SELECT planet_type,last_economy_at FROM planets WHERE id=$1', [player.planetId]);
    const start = new Date(planetRow.rows[0].last_economy_at).getTime();
    await runWorkerCycle('regress-worker-economy', { logger: quiet });
    const after = await pool.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [player.planetId]);
    const planet = (await pool.query('SELECT metal,last_economy_at FROM planets WHERE id=$1', [player.planetId])).rows[0];
    const completes = new Date(job.rows[0].completes_at).getTime();
    const end = new Date(planet.last_economy_at).getTime();
    const oldRate = calcProductionRates({ buildings: before.rows, planetType: planetRow.rows[0].planet_type }).ratesPerHour.metal;
    const newRate = calcProductionRates({ buildings: after.rows, planetType: planetRow.rows[0].planet_type }).ratesPerHour.metal;
    assert.ok(newRate > oldRate * 3, 'the upgrade materially raises production');
    const expected = oldRate * (completes - start) / 3_600_000 + newRate * (end - completes) / 3_600_000;
    const retroactive = newRate * (end - start) / 3_600_000;
    assert.ok(Math.abs(Number(planet.metal) - expected) <= 2, `metal ${planet.metal} should be about ${expected.toFixed(1)}, not ${retroactive.toFixed(1)}`);
  });

  test('building costs are checked against production earned since the last settlement', async () => {
    const player = await createPlayer();
    // Empty stores, but 48 hours of uncollected production: easily enough for a level-2 extractor.
    await pool.query(
      `UPDATE planets SET metal=0,crystal=0,isotope=0,data=0,last_economy_at=now()-interval '48 hours' WHERE id=$1`, [player.planetId]
    );
    const result = await startBuilding(player.userId, player.planetId, 'metal_extractor');
    assert.equal(result.job.target_level, 2);
    const planet = (await pool.query('SELECT metal,last_economy_at FROM planets WHERE id=$1', [player.planetId])).rows[0];
    assert.ok(Date.now() - new Date(planet.last_economy_at).getTime() < 60_000, 'the planet was settled before spending');
    assert.ok(Number(planet.metal) >= 0);
  });

  test('an account locks after repeated failed sign-ins and unlocks after a success', async () => {
    const player = await createPlayer();
    let state;
    for (let attempt = 1; attempt <= LOGIN_MAX_FAILURES; attempt += 1) state = await recordFailedLogin(pool, player.userId);
    assert.equal(state.locked, true);
    let user = (await pool.query('SELECT failed_login_count,login_locked_until FROM users WHERE id=$1', [player.userId])).rows[0];
    assert.equal(isLoginLocked(user), true);
    await clearFailedLogins(pool, player.userId);
    user = (await pool.query('SELECT failed_login_count,login_locked_until FROM users WHERE id=$1', [player.userId])).rows[0];
    assert.equal(isLoginLocked(user), false);
    assert.equal(Number(user.failed_login_count), 0);
  });
}
