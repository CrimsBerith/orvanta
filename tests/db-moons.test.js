// PostgreSQL integration coverage for moons: transport, Phalanx visibility and Jump Gates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, setShips, planetRow, idemKey } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_moons');

if (!database) {
  test('PostgreSQL moon suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const {
    startMoonTransport,
    processDueMoonTransportMissions,
    startMoonBuilding,
    startMoonShipJob,
    startMoonDefenseJob,
    claimMoonTransportOverflow,
    scanMoonPhalanx,
    transferShipsThroughJumpGate,
    launchMoonDestruction,
    processDueMoonDestruction
  } = await import('../src/moon-game.js');

  test.after(() => database.drop(pool));

  const directGuard = { run: async (_client, _label, fn) => fn() };

  async function withClientTransaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function runMoonTransportStage() {
    return withClientTransaction((client) => processDueMoonTransportMissions(client, directGuard));
  }

  async function createMoon(player, planetId, name) {
    const result = await pool.query(
      'INSERT INTO moons(planet_id,empire_id,name,diameter_km,plasma) VALUES($1,$2,$3,4200,12000) RETURNING *',
      [planetId, player.empireId, name]
    );
    return result.rows[0];
  }

  async function unusedPlanetSlot(systemX, systemY) {
    const free = await pool.query(
      `SELECT s.slot FROM generate_series(1,15) AS s(slot)
        WHERE NOT EXISTS (
          SELECT 1 FROM planets p
           WHERE p.system_x=$1 AND p.system_y=$2 AND p.planet_slot=s.slot
        )
        ORDER BY s.slot LIMIT 1`,
      [systemX, systemY]
    );
    assert.ok(free.rowCount, 'the system should have an unused orbital position');
    return free.rows[0].slot;
  }

  async function createSecondPlanet(player) {
    const home = await planetRow(pool, player.planetId);
    const slot = await unusedPlanetSlot(home.system_x, home.system_y);
    const result = await pool.query(
      `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot)
       VALUES($1,$2,'terran',$3,$4,$5) RETURNING id`,
      [player.empireId, 'Moon Gate Colony', home.system_x, home.system_y, slot]
    );
    return result.rows[0].id;
  }

  async function prepareMoonDestructionScenario({
    attackerPrefix,
    defenderPrefix,
    moonName,
    plasma = 1_000_000,
    pendingProductionHours = 0,
    defenderShips = { singularity_engine: 1 }
  }) {
    const attacker = await createPlayer(pool, { prefix: attackerPrefix });
    const defender = await createPlayer(pool, { prefix: defenderPrefix });
    const targetMoon = await createMoon(defender, defender.planetId, moonName);
    const attackerHome = await planetRow(pool, attacker.planetId);
    const slot = await unusedPlanetSlot(attackerHome.system_x, attackerHome.system_y);
    await pool.query(
      'UPDATE planets SET system_x=$2,system_y=$3,planet_slot=$4 WHERE id=$1',
      [defender.planetId, attackerHome.system_x, attackerHome.system_y, slot]
    );
    const planetIds = [attacker.planetId, defender.planetId];
    await pool.query(
      `UPDATE planets
          SET metal=2000,nanite=2000,plasma=$2,data=100,
              metal_capacity=1000000,nanite_capacity=1000000,plasma_capacity=1000000,data_capacity=1000000,
              last_economy_at=now()
        WHERE id=ANY($1::uuid[])`,
      [planetIds, plasma]
    );
    if (pendingProductionHours > 0) {
      await pool.query(
        'UPDATE planets SET last_economy_at=now()-make_interval(hours => $2::int) WHERE id=$1',
        [attacker.planetId, pendingProductionHours]
      );
    }
    await pool.query(
      "UPDATE empires SET public_visibility=TRUE,pvp_protection_until=now()-interval '1 day',peace_since=NULL WHERE id=ANY($1::uuid[])",
      [[attacker.empireId, defender.empireId]]
    );
    await setShips(pool, attacker, { singularity_engine: 1 });
    await setShips(pool, defender, defenderShips);
    return { attacker, defender, targetMoon };
  }

  test('ship-only moon transport returns its carrier and Phalanx shows movements without cargo', async () => {
    const player = await createPlayer(pool, { prefix: 'mt' });
    const moonAttackOwner = await createPlayer(pool, { prefix: 'mdscan' });
    const originObserverMoon = await createMoon(moonAttackOwner, moonAttackOwner.planetId, 'Origin Observer');
    await pool.query(
      "INSERT INTO moon_buildings(moon_id,building_key,level) VALUES($1,'sensor_phalanx',1)",
      [originObserverMoon.id]
    );
    await pool.query(
      'UPDATE empires SET public_visibility=TRUE WHERE id=ANY($1::uuid[])',
      [[player.empireId, moonAttackOwner.empireId]]
    );
    const moon = await createMoon(player, player.planetId, 'Courier Moon');
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 5000, data: 100 });
    await setShips(pool, player, { spark: 1 });

    await assert.rejects(
      () => startMoonTransport(player.userId, {
        originPlanetId: player.planetId,
        targetMoonId: moon.id,
        ships: { spark: 1 },
        cargo: { metal: 51 }
      }, idemKey('moon-transport-invalid')),
      (error) => error.code === 'CARGO_CAPACITY_EXCEEDED'
    );

    const transportKey = idemKey('moon-transport-first');
    const [launched, replayedLaunch] = await Promise.all([
      startMoonTransport(player.userId, {
        originPlanetId: player.planetId,
        targetMoonId: moon.id,
        ships: { spark: 1 },
        cargo: {}
      }, transportKey),
      startMoonTransport(player.userId, {
        originPlanetId: player.planetId,
        targetMoonId: moon.id,
        ships: { spark: 1 },
        cargo: {}
      }, transportKey)
    ]);
    assert.equal(replayedLaunch.replayed, true);
    assert.equal(replayedLaunch.mission.id, launched.mission.id, 'concurrent retries produce one transport mission');
    assert.deepEqual(launched.mission.cargo, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    assert.equal(Number((await pool.query(
      'SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=\'spark\'',
      [player.empireId, player.planetId]
    )).rows[0].quantity), 0, 'the carrier is reserved while in flight');

    await pool.query("UPDATE moon_transport_missions SET arrives_at=now()-interval '1 second' WHERE id=$1", [launched.mission.id]);
    await runMoonTransportStage();
    let mission = (await pool.query('SELECT status FROM moon_transport_missions WHERE id=$1', [launched.mission.id])).rows[0];
    assert.equal(mission.status, 'returning');
    await pool.query("UPDATE moon_transport_missions SET returns_at=now()-interval '1 second' WHERE id=$1", [launched.mission.id]);
    await runMoonTransportStage();
    mission = (await pool.query('SELECT status FROM moon_transport_missions WHERE id=$1', [launched.mission.id])).rows[0];
    assert.equal(mission.status, 'completed');
    assert.equal(Number((await pool.query(
      'SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=\'spark\'',
      [player.empireId, player.planetId]
    )).rows[0].quantity), 1, 'the carrier returns to its origin after unloading');

    await pool.query(
      "INSERT INTO moon_buildings(moon_id,building_key,level) VALUES($1,'sensor_phalanx',1)",
      [moon.id]
    );
    await pool.query(
      "INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,'spark',1)",
      [moon.id]
    );
    await pool.query('UPDATE moons SET plasma=12000 WHERE id=$1', [moon.id]);
    const returnFlight = await startMoonTransport(player.userId, {
      originMoonId: moon.id,
      targetPlanetId: player.planetId,
      ships: { spark: 1 },
      cargo: {}
    }, idemKey('moon-transport-return'));
    const moonDestruction = await pool.query(
      `INSERT INTO moon_destruction_missions(
         owner_empire_id,owner_user_id,defender_empire_id,target_planet_id,origin_planet_id,target_moon_id,
         ship_manifest,seed,flight_seconds,fuel_cost,status,arrives_at
       ) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,123,3600,0,'outbound',now()+interval '1 hour')
       RETURNING id`,
      [moonAttackOwner.empireId, moonAttackOwner.userId, player.empireId, player.planetId,
        moonAttackOwner.planetId, moon.id, JSON.stringify({ singularity_engine: 1, lance: 2 })]
    );
    const plasmaBeforeScan = Number((await pool.query('SELECT plasma FROM moons WHERE id=$1', [moon.id])).rows[0].plasma);
    const scanKey = idemKey('moon-phalanx-scan');
    const scan = await scanMoonPhalanx(player.userId, moon.id, player.planetId, scanKey);
    const replayedScan = await scanMoonPhalanx(player.userId, moon.id, player.planetId, scanKey);
    assert.equal(replayedScan.replayed, true);
    assert.deepEqual(replayedScan.movements.map((movement) => movement.id), scan.movements.map((movement) => movement.id));
    assert.equal(scan.scanCost, 5000);
    assert.ok(scan.movements.some((movement) => movement.id === returnFlight.mission.id));
    const visible = scan.movements.find((movement) => movement.id === returnFlight.mission.id);
    assert.deepEqual(visible.ships, { spark: 1 });
    assert.equal(Object.hasOwn(visible, 'cargo'), false, 'Phalanx never exposes cargo');
    const visibleMoonAttack = scan.movements.find((movement) => movement.id === moonDestruction.rows[0].id);
    assert.ok(visibleMoonAttack, 'Phalanx reveals an outbound Moon Destruction mission targeting the scanned planet');
    assert.equal(visibleMoonAttack.type, 'moon_destruction');
    assert.equal(visibleMoonAttack.status, 'outbound');
    assert.deepEqual(visibleMoonAttack.ships, { singularity_engine: 1, lance: 2 });
    assert.equal(Object.hasOwn(visibleMoonAttack, 'seed'), false);
    assert.equal(Object.hasOwn(visibleMoonAttack, 'outcome'), false);
    assert.equal(Number((await pool.query('SELECT plasma FROM moons WHERE id=$1', [moon.id])).rows[0].plasma), plasmaBeforeScan - 5000);

    await pool.query(
      `UPDATE moon_destruction_missions
          SET status='returning',returns_at=now()+interval '1 hour',outcome=$2::jsonb
        WHERE id=$1`,
      [moonDestruction.rows[0].id, JSON.stringify({ returningShips: { singularity_engine: 1, lance: 2 } })]
    );
    const returnScan = await scanMoonPhalanx(moonAttackOwner.userId, originObserverMoon.id, moonAttackOwner.planetId, idemKey('moon-phalanx-return'));
    const visibleReturningAttack = returnScan.movements.find((movement) => movement.id === moonDestruction.rows[0].id);
    assert.ok(visibleReturningAttack, 'the returning Moon Destruction fleet is visible from its origin planet');
    assert.equal(visibleReturningAttack.type, 'moon_destruction');
    assert.equal(visibleReturningAttack.status, 'returning');
    assert.deepEqual(visibleReturningAttack.ships, { singularity_engine: 1, lance: 2 });
    assert.equal(Object.hasOwn(visibleReturningAttack, 'outcome'), false);
  });

  test('Moon Destruction launch hides its seed and shares PvP cooldowns', async () => {
    const { attacker, targetMoon } = await prepareMoonDestructionScenario({
      attackerPrefix: 'ma',
      defenderPrefix: 'md',
      moonName: 'Defender Moon'
    });
    const destructionKey = idemKey('moon-destruction-first');
    const launched = await launchMoonDestruction(attacker.userId, {
      originPlanetId: attacker.planetId,
      moonId: targetMoon.id,
      ships: { singularity_engine: 1 }
    }, destructionKey);
    const replayed = await launchMoonDestruction(attacker.userId, {
      originPlanetId: attacker.planetId,
      moonId: targetMoon.id,
      ships: { singularity_engine: 1 }
    }, destructionKey);
    assert.equal(replayed.replayed, true);
    assert.equal(replayed.mission.id, launched.mission.id);
    assert.ok(launched.mission.id);
    assert.equal(Object.hasOwn(launched.mission, 'seed'), false, 'the deterministic combat seed stays server-side');
    assert.equal(Object.hasOwn(launched.mission, 'request_hash'), false);
    assert.equal(Number((await pool.query(
      'SELECT count(*)::int AS count FROM moon_destruction_missions WHERE id=$1 AND seed IS NOT NULL',
      [launched.mission.id]
    )).rows[0].count), 1, 'the server still stores the seed for deterministic resolution');

    await assert.rejects(
      () => launchMoonDestruction(attacker.userId, {
        originPlanetId: attacker.planetId,
        moonId: targetMoon.id,
        ships: { singularity_engine: 1 }
      }, idemKey('moon-destruction-cooldown')),
      (error) => error.code === 'TARGET_COOLDOWN'
    );
  });

  test('Moon Destruction launch settles the origin planet before fuel check and fleet departure', async () => {
    const { attacker, targetMoon } = await prepareMoonDestructionScenario({
      attackerPrefix: 'mls',
      defenderPrefix: 'mld',
      moonName: 'Settlement Test Moon',
      plasma: 0,
      pendingProductionHours: 24
    });
    const launched = await launchMoonDestruction(attacker.userId, {
      originPlanetId: attacker.planetId,
      moonId: targetMoon.id,
      ships: { singularity_engine: 1 }
    }, idemKey('moon-settlement-launch'));
    assert.ok(launched.mission.id);
    const origin = await planetRow(pool, attacker.planetId);
    assert.ok(
      Date.now() - new Date(origin.last_economy_at).getTime() < 60_000,
      'the origin economy must be settled before its fleet departs'
    );
    assert.ok(Number(origin.plasma) > 0, '24 hours of Star Siphon production pays the fuel and leaves a surplus');
  });

  test('destroying a moon safely completes transports between that moon and its parent planet', async () => {
    const { attacker, defender, targetMoon: moon } = await prepareMoonDestructionScenario({
      attackerPrefix: 'mra',
      defenderPrefix: 'mrd',
      moonName: 'Endpoint Moon',
      defenderShips: { singularity_engine: 1, spark: 1 }
    });
    await pool.query(
      "UPDATE moons SET metal=1000,nanite=1000,plasma=12000 WHERE id=$1",
      [moon.id]
    );
    await pool.query(
      "INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,'spark',1)",
      [moon.id]
    );

    const parentToMoon = await startMoonTransport(defender.userId, {
      originPlanetId: defender.planetId,
      targetMoonId: moon.id,
      ships: { spark: 1 },
      cargo: { metal: 40 }
    }, idemKey('moon-parent-to-moon'));
    const moonToParent = await startMoonTransport(defender.userId, {
      originMoonId: moon.id,
      targetPlanetId: defender.planetId,
      ships: { spark: 1 },
      cargo: { nanite: 30 }
    }, idemKey('moon-to-parent'));
    const stockAfterLaunch = (await pool.query(
      'SELECT metal,nanite FROM planets WHERE id=$1', [defender.planetId]
    )).rows[0];

    const attack = await launchMoonDestruction(attacker.userId, {
      originPlanetId: attacker.planetId,
      moonId: moon.id,
      ships: { singularity_engine: 1 }
    }, idemKey('moon-destruction-transport-test'));
    await pool.query(
      "UPDATE moon_destruction_missions SET seed=9920,arrives_at=now()-interval '1 second' WHERE id=$1",
      [attack.mission.id]
    );
    await withClientTransaction((client) => processDueMoonDestruction(client, directGuard));

    assert.equal((await pool.query('SELECT id FROM moons WHERE id=$1', [moon.id])).rowCount, 0, 'the moon is removed');
    for (const missionId of [parentToMoon.mission.id, moonToParent.mission.id]) {
      const mission = (await pool.query('SELECT * FROM moon_transport_missions WHERE id=$1', [missionId])).rows[0];
      assert.ok(mission, 'the terminal transport record is retained');
      assert.equal(mission.status, 'completed');
      assert.equal(mission.origin_planet_id, defender.planetId);
      assert.equal(mission.target_planet_id, defender.planetId);
      assert.equal(mission.origin_moon_id, null);
      assert.equal(mission.target_moon_id, null);
      assert.equal(mission.outcome.reason, 'MOON_DESTROYED_PARENT_ENDPOINT');
      assert.equal(mission.outcome.carriersReturnedToParent, true);
    }
    const stockAfterDestruction = (await pool.query(
      'SELECT metal,nanite FROM planets WHERE id=$1', [defender.planetId]
    )).rows[0];
    assert.equal(Number(stockAfterDestruction.metal), Number(stockAfterLaunch.metal) + 40, 'outbound parent-to-moon cargo returns to the parent');
    assert.equal(Number(stockAfterDestruction.nanite), Number(stockAfterLaunch.nanite) + 30, 'outbound moon-to-parent cargo is delivered to the parent');
    assert.equal(Number((await pool.query(
      "SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key='spark'",
      [defender.empireId, defender.planetId]
    )).rows[0]?.quantity || 0), 2, 'both transport carriers return to the parent planet');
  });

  test('moon construction, shipyard, defenses and overflow claims replay without duplicate charges', async () => {
    const player = await createPlayer(pool, { prefix: 'idem' });
    const moon = await createMoon(player, player.planetId, 'Idempotency Moon');
    await pool.query(
      `INSERT INTO moon_buildings(moon_id,building_key,level)
       VALUES($1,'lunar_base',1),($1,'slipway',1)`,
      [moon.id]
    );
    await pool.query(
      'UPDATE moons SET metal=10000,nanite=10000,plasma=10000,data=1000 WHERE id=$1',
      [moon.id]
    );

    const buildingKey = idemKey('moon-building');
    const building = await startMoonBuilding(player.userId, moon.id, 'robotics_factory', buildingKey);
    const replayedBuilding = await startMoonBuilding(player.userId, moon.id, 'robotics_factory', buildingKey);
    assert.equal(replayedBuilding.replayed, true);
    assert.equal(replayedBuilding.job.id, building.job.id);
    assert.equal(Number((await pool.query('SELECT metal FROM moons WHERE id=$1', [moon.id])).rows[0].metal), 9600,
      'replaying a moon building request charges its cost once');

    const shipKey = idemKey('moon-shipyard');
    const shipJob = await startMoonShipJob(player.userId, moon.id, 'bastion', 1, shipKey);
    const replayedShip = await startMoonShipJob(player.userId, moon.id, 'bastion', 1, shipKey);
    assert.equal(replayedShip.replayed, true);
    assert.equal(replayedShip.job.id, shipJob.job.id);
    await assert.rejects(
      () => startMoonShipJob(player.userId, moon.id, 'bastion', 2, shipKey),
      (error) => error.code === 'IDEMPOTENCY_CONFLICT'
    );
    await assert.rejects(
      () => startMoonDefenseJob(player.userId, moon.id, 'thorn_battery', 1, shipKey),
      (error) => error.code === 'IDEMPOTENCY_CONFLICT',
      'one user cannot reuse a key from the shipyard for a different Moon action'
    );
    assert.equal(Number((await pool.query('SELECT metal FROM moons WHERE id=$1', [moon.id])).rows[0].metal), 8400,
      'replaying a moon shipyard request charges its cost once');

    const defenseKey = idemKey('moon-defense');
    const defenseJob = await startMoonDefenseJob(player.userId, moon.id, 'thorn_battery', 1, defenseKey);
    const replayedDefense = await startMoonDefenseJob(player.userId, moon.id, 'thorn_battery', 1, defenseKey);
    assert.equal(replayedDefense.replayed, true);
    assert.equal(replayedDefense.job.id, defenseJob.job.id);
    assert.equal(Number((await pool.query('SELECT metal FROM moons WHERE id=$1', [moon.id])).rows[0].metal), 7680,
      'replaying a moon defense request charges its cost once');

    await setResources(pool, player.planetId, { metal: 100, nanite: 100, plasma: 5000, data: 0 });
    await setShips(pool, player, { spark: 1 });
    const transport = await startMoonTransport(player.userId, {
      originPlanetId: player.planetId,
      targetMoonId: moon.id,
      ships: { spark: 1 },
      cargo: {}
    }, idemKey('moon-claim-source'));
    const claimResources = { metal: 50, nanite: 25, plasma: 10, data: 5 };
    const claim = await pool.query(
      'INSERT INTO moon_transport_claims(mission_id,owner_empire_id,resources) VALUES($1,$2,$3::jsonb) RETURNING id',
      [transport.mission.id, player.empireId, JSON.stringify(claimResources)]
    );
    const beforeClaim = (await pool.query('SELECT metal,nanite,plasma,data FROM planets WHERE id=$1', [player.planetId])).rows[0];
    const claimKey = idemKey('moon-transport-claim');
    const firstClaim = await claimMoonTransportOverflow(player.userId, claim.rows[0].id, player.planetId, claimKey);
    const replayedClaim = await claimMoonTransportOverflow(player.userId, claim.rows[0].id, player.planetId, claimKey);
    assert.equal(replayedClaim.replayed, true);
    assert.deepEqual(replayedClaim.claimed, claimResources);
    const afterClaim = (await pool.query('SELECT metal,nanite,plasma,data FROM planets WHERE id=$1', [player.planetId])).rows[0];
    for (const key of ['metal', 'nanite', 'plasma', 'data']) {
      const delta = Number(afterClaim[key]) - Number(beforeClaim[key]);
      assert.ok(delta >= claimResources[key], `claim credits ${key}`);
      assert.ok(delta < claimResources[key] * 2, `replaying a claim must not credit ${key} twice`);
    }
    assert.ok(firstClaim.planetId);
    assert.ok((await pool.query('SELECT claimed_at FROM moon_transport_claims WHERE id=$1', [claim.rows[0].id])).rows[0].claimed_at);
  });

  test('Jump Gate transfers stationed ships instantly and puts both gates on cooldown', async () => {
    const player = await createPlayer(pool, { prefix: 'jg' });
    const secondPlanetId = await createSecondPlanet(player);
    const origin = await createMoon(player, player.planetId, 'Origin Gate');
    const destination = await createMoon(player, secondPlanetId, 'Destination Gate');

    for (const moon of [origin, destination]) {
      await pool.query(
        `INSERT INTO moon_buildings(moon_id,building_key,level)
         VALUES($1,'lunar_base',1),($1,'jump_gate',1)`,
        [moon.id]
      );
      await pool.query("UPDATE moons SET jump_gate_ready_at=now()-interval '1 second' WHERE id=$1", [moon.id]);
    }
    await pool.query(
      `INSERT INTO technologies(empire_id,technology_key,level)
       VALUES($1,'hyperspace_technology',7)
       ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`,
      [player.empireId]
    );
    await pool.query(
      "INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,'spark',3)",
      [origin.id]
    );

    const jumpKey = idemKey('moon-jump-gate');
    const jumped = await transferShipsThroughJumpGate(player.userId, origin.id, destination.id, { spark: 2 }, jumpKey);
    const replayedJump = await transferShipsThroughJumpGate(player.userId, origin.id, destination.id, { spark: 2 }, jumpKey);
    assert.equal(replayedJump.replayed, true);
    assert.deepEqual(replayedJump.transferred, jumped.transferred);
    assert.equal(jumped.instantaneous, true);
    assert.equal(jumped.fuelCost, 0);
    assert.deepEqual(jumped.transferred, { spark: 2 });
    assert.equal(Number((await pool.query(
      "SELECT quantity FROM moon_ship_inventory WHERE moon_id=$1 AND ship_key='spark'", [origin.id]
    )).rows[0].quantity), 1);
    assert.equal(Number((await pool.query(
      "SELECT quantity FROM moon_ship_inventory WHERE moon_id=$1 AND ship_key='spark'", [destination.id]
    )).rows[0].quantity), 2);
    await assert.rejects(
      () => transferShipsThroughJumpGate(player.userId, origin.id, destination.id, { spark: 1 }, idemKey('moon-jump-cooldown')),
      (error) => error.code === 'JUMP_GATE_COOLDOWN'
    );
  });
}
