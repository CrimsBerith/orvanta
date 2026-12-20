// PostgreSQL regression tests for the five critical review fixes.
// They run only when ORVANTA_TEST_DATABASE_URL points at a server where the user may create databases;
// each run migrates a throwaway database and drops it afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';

const database = await createThrowawayDatabase('orvanta_regress');

if (!database) {
  test('PostgreSQL regression suite for critical fixes (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { createEmpire, startExpedition, startBuilding } = await import('../src/game.js');
  const { processDueFleetMissions } = await import('../src/combat.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { calcProductionRates, growPopulation } = await import('../src/economy.js');
  const { recordFailedLogin, clearFailedLogins, isLoginLocked, loginLockState, LOGIN_MAX_FAILURES } = await import('../src/security.js');
  const quiet = { error() {} };

  test.after(() => database.drop(pool));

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
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,'lance',5),($1,$2,'bastion',4)`,
      [player.empireId, player.planetId]
    );
    await pool.query(
      `INSERT INTO fleet_missions(owner_empire_id,owner_user_id,origin_planet_id,mission_type,status,ship_manifest,survivor_manifest,
         distance,flight_seconds,fuel_cost,seed,idempotency_key,request_hash,next_event_at)
       VALUES($1,$2,$3,'attack','returning','{"lance":4}'::jsonb,'{"lance":3}'::jsonb,5,60,0,42,'regress-return-1',repeat('a',64),now()-interval '1 second')`,
      [player.empireId, player.userId, player.planetId]
    );
    await withTransaction((client) => processDueFleetMissions(client, 20, { logger: quiet }));
    assert.deepEqual(await inventory(player.empireId, player.planetId), { spark: 2, lance: 8, bastion: 4 });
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
           VALUES($1,'deep_bore',2,'{}'::jsonb,now()-interval '1 second')`, [player.planetId]
        );
      }
      const result = await runWorkerCycle('regress-worker', { logger: quiet });
      assert.equal(result.acquired, true);
      const jobs = await pool.query('SELECT planet_id,status FROM building_jobs WHERE planet_id = ANY($1::uuid[])', [[good.planetId, bad.planetId]]);
      const status = Object.fromEntries(jobs.rows.map((row) => [row.planet_id, row.status]));
      assert.equal(status[good.planetId], 'completed');
      assert.equal(status[bad.planetId], 'active');
      const level = await pool.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='deep_bore'", [good.planetId]);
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
    await pool.query('UPDATE planets SET plasma=500 WHERE id=$1', [player.planetId]);
    const result = await startExpedition(player.userId, player.planetId, 'resource_survey', 'SECTOR-07', 'spark', 1);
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
       VALUES($1,'deep_bore',5,'{}'::jsonb,now()-interval '30 minutes') RETURNING completes_at`, [player.planetId]
    );
    const before = await pool.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [player.planetId]);
    const planetRow = await pool.query(
      `SELECT planet_type,planet_slot,last_economy_at,population,gravity_milli_g,atmosphere_type,
              toxicity_index,usable_area_pct,metal_affinity_bp,nanite_affinity_bp,plasma_affinity_bp,data_affinity_bp
         FROM planets WHERE id=$1`, [player.planetId]
    );
    const start = new Date(planetRow.rows[0].last_economy_at).getTime();
    await runWorkerCycle('regress-worker-economy', { logger: quiet });
    const after = await pool.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [player.planetId]);
    const planet = (await pool.query('SELECT metal,last_economy_at FROM planets WHERE id=$1', [player.planetId])).rows[0];
    const completes = new Date(job.rows[0].completes_at).getTime();
    const end = new Date(planet.last_economy_at).getTime();
    const location = { planetType: planetRow.rows[0].planet_type, planetSlot: planetRow.rows[0].planet_slot };
    const environment = {
      gravityMilliG: Number(planetRow.rows[0].gravity_milli_g ?? 1000),
      atmosphereType: planetRow.rows[0].atmosphere_type ?? 'breathable',
      toxicityIndex: Number(planetRow.rows[0].toxicity_index ?? 0),
      usableAreaPercent: Number(planetRow.rows[0].usable_area_pct ?? 100),
      resourceAffinityBp: {
        metal: Number(planetRow.rows[0].metal_affinity_bp ?? 10000),
        nanite: Number(planetRow.rows[0].nanite_affinity_bp ?? 10000),
        plasma: Number(planetRow.rows[0].plasma_affinity_bp ?? 10000),
        data: Number(planetRow.rows[0].data_affinity_bp ?? 10000)
      }
    };
    // Use the persisted environment for both sides of the comparison, just like the live settlement path.
    // Production uses the population at the start of each settled stretch (plan item B5), so follow it the same way.
    const productionContext = { ...location, planetEnvironment: environment };
    const startPopulation = Number(planetRow.rows[0].population);
    const oldProduction = calcProductionRates({ buildings: before.rows, ...productionContext, population: startPopulation });
    const populationAtUpgrade = growPopulation(startPopulation, oldProduction.population.cap, oldProduction.population.growthPerHour, (completes - start) / 3_600_000);
    const oldRate = oldProduction.ratesPerHour.metal;
    const newRate = calcProductionRates({ buildings: after.rows, ...productionContext, population: populationAtUpgrade }).ratesPerHour.metal;
    assert.ok(newRate > oldRate * 3, 'the upgrade materially raises production');
    const expected = oldRate * (completes - start) / 3_600_000 + newRate * (end - completes) / 3_600_000;
    const retroactive = newRate * (end - start) / 3_600_000;
    assert.ok(Math.abs(Number(planet.metal) - expected) <= 2, `metal ${planet.metal} should be about ${expected.toFixed(1)}, not ${retroactive.toFixed(1)}`);
  });

  test('building costs are checked against production earned since the last settlement', async () => {
    const player = await createPlayer();
    // Empty stores, but 48 hours of uncollected production: easily enough for a level-2 extractor.
    await pool.query(
      `UPDATE planets SET metal=0,nanite=0,plasma=0,data=0,last_economy_at=now()-interval '48 hours' WHERE id=$1`, [player.planetId]
    );
    const result = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.equal(result.job.target_level, 2);
    const planet = (await pool.query('SELECT metal,last_economy_at FROM planets WHERE id=$1', [player.planetId])).rows[0];
    assert.ok(Date.now() - new Date(planet.last_economy_at).getTime() < 60_000, 'the planet was settled before spending');
    assert.ok(Number(planet.metal) >= 0);
  });

  test('sign-in locks per email and client address, and unlocks after a success', async () => {
    const email = `lock-${randomBytes(4).toString('hex')}@example.test`;
    let state;
    for (let attempt = 1; attempt <= LOGIN_MAX_FAILURES; attempt += 1) state = await recordFailedLogin(pool, email, '198.51.100.7');
    assert.equal(state.locked, true);
    assert.equal(isLoginLocked(await loginLockState(pool, email, '198.51.100.7')), true);
    // Finding O4: another address can still sign in, so nobody can lock a player out from elsewhere.
    assert.equal(isLoginLocked(await loginLockState(pool, email, '203.0.113.9')), false);
    // An unknown email locks the same way, so the lock reveals nothing about which emails exist.
    for (let attempt = 1; attempt <= LOGIN_MAX_FAILURES; attempt += 1) await recordFailedLogin(pool, 'nobody-here@example.test', '198.51.100.7');
    assert.equal(isLoginLocked(await loginLockState(pool, 'nobody-here@example.test', '198.51.100.7')), true);
    await clearFailedLogins(pool, email, '198.51.100.7');
    const cleared = await loginLockState(pool, email, '198.51.100.7');
    assert.equal(isLoginLocked(cleared), false);
    assert.equal(cleared.failed_login_count, 0);
  });
}
