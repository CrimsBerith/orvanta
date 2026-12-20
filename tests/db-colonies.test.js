// PostgreSQL test for plan item B4: a Seed Ark founds a colony, colony rights hold, a taken slot sends the ark
// home, and a role change lands after its wait.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, quietLogger, setResources, setShips, planetRow } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_colonies');

if (!database) {
  test('PostgreSQL colonies suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot, startShipJob } = await import('../src/game.js');
  const { launchColony, setColonyRole } = await import('../src/colonies.js');
  const { colonyPlanetType, ROLE_CHANGE_SECONDS, FIRST_WEEK_FLIGHT_CAP_SECONDS } = await import('../src/colony-rules.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { assertWorldInvariants } = await import('../src/invariants.js');

  test.after(() => database.drop(pool));

  let offset = 0;
  /** A fresh, empty star system near the player's home, so every test has free slots. */
  const emptySystemNear = async (planetId) => {
    const home = await planetRow(pool, planetId);
    for (;;) {
      offset += 1;
      const x = Number(home.system_x) + 3 + (offset % 7);
      const y = Number(home.system_y) + 5 + Math.floor(offset / 7);
      const inserted = await pool.query(
        `INSERT INTO galaxy_systems(system_x,system_y,name,region) VALUES($1,$2,$3,'frontier')
         ON CONFLICT(system_x,system_y) DO NOTHING RETURNING system_x`, [x, y, `CT-${x}-${y}`]
      );
      const occupied = await pool.query('SELECT 1 FROM planets WHERE system_x=$1 AND system_y=$2', [x, y]);
      if (inserted.rowCount && !occupied.rowCount) return { x, y };
    }
  };
  const addAstrophysics = async (player, level = 1) => pool.query(
    `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,'astrophysics',$2)
     ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`,
    [player.empireId, level]
  );
  const playerWithArk = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await addAstrophysics(player, 1);
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 3000, data: 100 });
    await setShips(pool, player, { seed_ark: 1 });
    return player;
  };
  const arks = async (player) => Number((await pool.query(
    "SELECT quantity FROM ship_inventory WHERE planet_id=$1 AND ship_key='seed_ark'", [player.planetId]
  )).rows[0]?.quantity || 0);
  const arrive = (missionId) => pool.query("UPDATE colony_missions SET arrives_at=now()-interval '1 second' WHERE id=$1", [missionId]);

  test('a Seed Ark founds a colony with its role, and a second colony is over the right', async () => {
    const player = await playerWithArk('cf');
    const target = await emptySystemNear(player.planetId);
    const plasmaBefore = Number((await planetRow(pool, player.planetId)).plasma);
    const launched = await launchColony(player.userId, { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 4, name: 'Second Dawn', role: 'research' });
    assert.ok(launched.flightSeconds <= FIRST_WEEK_FLIGHT_CAP_SECONDS, 'first-week flights take at most 30 minutes');
    assert.equal(await arks(player), 0);
    assert.equal(Number((await planetRow(pool, player.planetId)).plasma), plasmaBefore - launched.fuelCost);
    assert.deepEqual(launched.rights, { used: 1, total: 1 });

    await setShips(pool, player, { seed_ark: 1 });
    await assert.rejects(
      () => launchColony(player.userId, { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 4, name: 'Third', role: 'mining' }),
      (error) => error.code === 'COLONY_LIMIT_REACHED', 'a flight in the air already uses the only right'
    );

    await arrive(launched.mission.id);
    await runWorkerCycle('colonies', { logger: quietLogger });
    const mission = (await pool.query('SELECT * FROM colony_missions WHERE id=$1', [launched.mission.id])).rows[0];
    assert.equal(mission.status, 'founded');
    const colony = await planetRow(pool, mission.planet_id);
    const home = await planetRow(pool, player.planetId);
    assert.ok(Number(home.gravity_milli_g) >= 700 && Number(home.gravity_milli_g) <= 1300);
    assert.ok(['breathable','thin','dense','corrosive','vacuum'].includes(home.atmosphere_type));
    assert.ok(Number(home.usable_area_pct) >= 40 && Number(home.usable_area_pct) <= 90);
    assert.equal(colony.colony_role, 'research');
    assert.equal(colony.planet_type, colonyPlanetType(target.x, target.y, 4));
    assert.equal(Number(colony.planet_slot), 4);
    assert.ok(Number(colony.gravity_milli_g) >= 700 && Number(colony.gravity_milli_g) <= 1300);
    assert.ok(['breathable','thin','dense','corrosive','vacuum'].includes(colony.atmosphere_type));
    assert.ok(Number(colony.toxicity_index) >= 0 && Number(colony.toxicity_index) <= 100);
    assert.ok(Number(colony.usable_area_pct) >= 40 && Number(colony.usable_area_pct) <= 90);
    for (const key of ['metal_affinity_bp','nanite_affinity_bp','plasma_affinity_bp','data_affinity_bp']) assert.ok(Number(colony[key]) >= 9700 && Number(colony[key]) <= 10300, String(key)+' within affinity band');
    const buildings = await pool.query('SELECT count(*)::int AS count FROM buildings WHERE planet_id=$1', [colony.id]);
    assert.ok(buildings.rows[0].count > 0, 'the colony starts with the starting buildings');

    const snapshot = await getEmpireSnapshot(player.userId);
    assert.equal(snapshot.planets.length, 2);
    assert.equal(snapshot.planets.find((p) => p.id === colony.id).isHome, false);
    assert.equal(snapshot.planets.find((p) => p.id === colony.id).atmosphere_type, colony.atmosphere_type);
    assert.equal(snapshot.planets.find((p) => p.id === player.planetId).isHome, true);
    assert.deepEqual(snapshot.colonyRights, { used: 1, total: 1, astrophysicsLevel: 1, astrophysicsRights: 1, empireBonusRights: 0 });
    await assertWorldInvariants(pool);
  });

  test('a launch needs a Seed Ark, a known system and a free slot', async () => {
    const player = await createPlayer(pool, { prefix: 'cn' });
    await addAstrophysics(player, 1);
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 3000, data: 100 });
    const target = await emptySystemNear(player.planetId);
    const input = { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 4, name: 'Nowhere', role: 'trade' };
    await assert.rejects(() => launchColony(player.userId, input), (error) => error.code === 'SEED_ARK_REQUIRED');
    await setShips(pool, player, { seed_ark: 1 });
    await assert.rejects(() => launchColony(player.userId, { ...input, systemX: 999_999 }), (error) => error.code === 'SYSTEM_NOT_FOUND');
    await assert.rejects(() => launchColony(player.userId, { ...input, role: 'pirate' }), (error) => error.code === 'INVALID_COLONY_ROLE');
    const home = await planetRow(pool, player.planetId);
    await addAstrophysics(player, 8);
    await assert.rejects(
      () => launchColony(player.userId, { ...input, systemX: Number(home.system_x), systemY: Number(home.system_y), slot: Number(home.planet_slot) }),
      (error) => error.code === 'SLOT_TAKEN'
    );
    assert.equal(await arks(player), 1, 'a refused launch keeps the ark');
  });

  test('a slot taken while the ark flies sends the ark home', async () => {
    const player = await playerWithArk('ct');
    const rival = await createPlayer(pool, { prefix: 'cr' });
    const target = await emptySystemNear(player.planetId);
    const launched = await launchColony(player.userId, { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 5, name: 'Too Late', role: 'mining' });
    await pool.query(
      "INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot) VALUES($1,'Squatter','arid',$2,$3,5)",
      [rival.empireId, target.x, target.y]
    );
    await arrive(launched.mission.id);
    await runWorkerCycle('colonies', { logger: quietLogger });
    const mission = (await pool.query('SELECT status,outcome FROM colony_missions WHERE id=$1', [launched.mission.id])).rows[0];
    assert.equal(mission.status, 'returned');
    assert.equal(mission.outcome.reason, 'SLOT_TAKEN');
    assert.equal(await arks(player), 1);
    await assertWorldInvariants(pool);
  });

  test('a role change waits 30 minutes in the first week, then lands; the home planet has no role', async () => {
    const player = await playerWithArk('cr');
    const target = await emptySystemNear(player.planetId);
    const launched = await launchColony(player.userId, { originPlanetId: player.planetId, systemX: target.x, systemY: target.y, slot: 4, name: 'Forge', role: 'mining' });
    await arrive(launched.mission.id);
    await runWorkerCycle('colonies', { logger: quietLogger });
    const colonyId = (await pool.query('SELECT planet_id FROM colony_missions WHERE id=$1', [launched.mission.id])).rows[0].planet_id;

    await assert.rejects(() => setColonyRole(player.userId, player.planetId, 'trade'), (error) => error.code === 'HOME_PLANET_HAS_NO_ROLE');
    await assert.rejects(() => setColonyRole(player.userId, colonyId, 'mining'), (error) => error.code === 'ROLE_UNCHANGED');
    const changed = await setColonyRole(player.userId, colonyId, 'shipyard');
    assert.equal(changed.changeSeconds, ROLE_CHANGE_SECONDS.firstWeek);
    assert.equal(changed.planet.colony_role, 'mining', 'the old role holds until the change lands');
    await assert.rejects(() => setColonyRole(player.userId, colonyId, 'trade'), (error) => error.code === 'ROLE_CHANGE_PENDING');

    await pool.query("UPDATE planets SET role_change_at=now()-interval '1 second' WHERE id=$1", [colonyId]);
    await runWorkerCycle('roles', { logger: quietLogger });
    const colony = await planetRow(pool, colonyId);
    assert.equal(colony.colony_role, 'shipyard');
    assert.equal(colony.pending_role, null);
    assert.equal(colony.role_change_at, null);
    await assertWorldInvariants(pool);
  });

  test('a Seed Ark needs Slipway level 2, and a shipyard colony builds ships faster', async () => {
    const player = await createPlayer(pool, { prefix: 'cs' });
    await setResources(pool, player.planetId, { metal: 9000, nanite: 7000, plasma: 3000, data: 100 });
    await pool.query("INSERT INTO buildings(planet_id,building_key,level) VALUES($1,'slipway',1) ON CONFLICT(planet_id,building_key) DO UPDATE SET level=1", [player.planetId]);
    await assert.rejects(() => startShipJob(player.userId, player.planetId, 'seed_ark', 1), (error) => error.code === 'PREREQUISITE_MISSING');
    await pool.query("UPDATE buildings SET level=2 WHERE planet_id=$1 AND building_key='slipway'", [player.planetId]);
    const plain = await startShipJob(player.userId, player.planetId, 'spark', 1);
    await pool.query("UPDATE planets SET colony_role='shipyard' WHERE id=$1", [player.planetId]);
    const fast = await startShipJob(player.userId, player.planetId, 'spark', 1);
    assert.ok(fast.durationSeconds < plain.durationSeconds, 'the shipyard role cuts build time');
  });
}
