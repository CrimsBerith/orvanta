// PostgreSQL test for plan item E6: peace mode. An attack on an empire in peace mode is refused, an empire in
// peace cannot attack or run sector operations, leaving is instant and entering again waits 24 hours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_peace');

if (!database) {
  test('PostgreSQL peace mode suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { launchAttack, getCombatTargets } = await import('../src/combat.js');
  const { enterPeace, getPeaceStatus, leavePeace } = await import('../src/peace.js');
  const { startSectorOperation } = await import('../src/sectors.js');
  const { runWorkerCycle } = await import('../src/worker.js');

  test.after(() => database.drop(pool));

  const code = async (promise) => { try { await promise; return null; } catch (error) { return error.code; } };
  const veteran = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await pool.query("UPDATE empires SET pvp_protection_until=now()-interval '20 days' WHERE id=$1", [player.empireId]);
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 4000, data: 500 });
    await setShips(pool, player, { lance: 6 });
    return player;
  };
  const attack = (attacker, defender) => launchAttack(attacker.userId, {
    originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships: { lance: 2 }
  }, idemKey('pvp'));

  test('an attack on an empire in peace mode is refused, and the peaceful empire cannot attack', async () => {
    const attacker = await veteran('pe1a');
    const defender = await veteran('pe1d');
    const status = await enterPeace(defender.userId);
    assert.equal(status.inPeace, true);
    assert.equal(await code(attack(attacker, defender)), 'TARGET_IN_PEACE');
    // The empire in peace mode tries to attack the other one.
    const [peacefulSide, otherSide] = [defender, attacker];
    assert.equal(await code(attack(peacefulSide, otherSide)), 'ATTACKER_IN_PEACE');
    const row = (await getCombatTargets(attacker.userId)).find((target) => target.planetId === defender.planetId);
    if (row) {
      assert.equal(row.inPeace, true);
      assert.equal(row.canAttack, false);
      assert.equal(row.reason, 'TARGET_IN_PEACE');
    }
  });

  test('a protected empire cannot enter, leaving is instant and entering again waits 24 hours', async () => {
    const fresh = await createPlayer(pool, { prefix: 'pe2f' });
    assert.equal(await code(enterPeace(fresh.userId)), 'STILL_PROTECTED');
    assert.equal((await getPeaceStatus(fresh.userId)).blockedReason, 'STILL_PROTECTED');

    const player = await veteran('pe2v');
    await enterPeace(player.userId);
    assert.equal(await code(enterPeace(player.userId)), 'ALREADY_IN_PEACE');
    const left = await leavePeace(player.userId);
    assert.equal(left.inPeace, false);
    assert.equal(left.blockedReason, 'PEACE_COOLDOWN');
    assert.equal(await code(enterPeace(player.userId)), 'PEACE_COOLDOWN');
    assert.equal(await code(leavePeace(player.userId)), 'NOT_IN_PEACE');
    await pool.query("UPDATE empires SET peace_left_at=now()-interval '25 hours' WHERE id=$1", [player.empireId]);
    assert.equal((await enterPeace(player.userId)).inPeace, true);
  });

  test('nobody enters peace with an attack in flight, and a peaceful empire runs no sector operations', async () => {
    const attacker = await veteran('pe3a');
    const defender = await veteran('pe3d');
    const { mission } = await attack(attacker, defender);
    assert.equal(await code(enterPeace(defender.userId)), 'FLEETS_IN_FLIGHT');
    assert.equal(await code(enterPeace(attacker.userId)), 'FLEETS_IN_FLIGHT');
    await pool.query("UPDATE fleet_missions SET next_event_at=now()-interval '1 second' WHERE id=$1", [mission.id]);
    await runWorkerCycle('peace', { logger: quietLogger });
    assert.equal((await enterPeace(defender.userId)).inPeace, true, 'the attack has landed, so peace opens');

    const sector = await pool.query(
      `SELECT sd.sector_key FROM planets p JOIN sector_definitions sd
          ON p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y WHERE p.id=$1`, [defender.planetId]
    );
    if (sector.rowCount) {
      assert.equal(await code(startSectorOperation(defender.userId, {
        originPlanetId: defender.planetId, sectorKey: sector.rows[0].sector_key, operationType: 'patrol', ships: { lance: 2 }
      }, idemKey('patrol'))), 'PEACE_MODE');
    }
  });
}
