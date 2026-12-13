// PostgreSQL test for plan item E4: after a PvP battle the defender keeps part of the wreckage and earns
// combat points for attackers it destroyed, and the battle report carries a summary for the side that lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_aftermath');

if (!database) {
  test('PostgreSQL battle aftermath suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { launchAttack, getBattleReport } = await import('../src/combat.js');
  const { runWorkerCycle } = await import('../src/worker.js');

  test.after(() => database.drop(pool));

  const player = async (prefix, ships) => {
    const empire = await createPlayer(pool, { prefix });
    await pool.query("UPDATE empires SET pvp_protection_until=now()-interval '20 days' WHERE id=$1", [empire.empireId]);
    await setResources(pool, empire.planetId, { metal: 1000, nanite: 1000, plasma: 3000, data: 100 });
    await setShips(pool, empire, ships);
    return empire;
  };
  const fight = async (attacker, defender, ships) => {
    const { mission } = await launchAttack(attacker.userId, { originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships }, idemKey('pvp'));
    await pool.query("UPDATE fleet_missions SET next_event_at=now()-interval '1 second' WHERE id=$1", [mission.id]);
    await runWorkerCycle('aftermath', { logger: quietLogger });
    const reportId = (await pool.query('SELECT battle_report_id FROM fleet_missions WHERE id=$1', [mission.id])).rows[0].battle_report_id;
    assert.ok(reportId, 'the battle resolved');
    return getBattleReport(defender.userId, reportId);
  };
  const planetMetal = async (empire) => Number((await pool.query('SELECT metal FROM planets WHERE id=$1', [empire.planetId])).rows[0].metal);
  const combatPoints = async (empire, reportId) => (await pool.query(
    "SELECT count(*)::int AS n FROM empire_xp_events WHERE empire_id=$1 AND path='combat' AND source_id=$2", [empire.empireId, String(reportId)]
  )).rows[0].n;

  test('a defender that wins keeps part of the wreckage, earns points, and the attacker gets a defeat summary', async () => {
    const attacker = await player('af1a', { lance: 2 });
    const defender = await player('af1d', { falcon: 6, lance: 4 });
    const metalBefore = await planetMetal(defender);
    const report = await fight(attacker, defender, { lance: 2 });
    assert.equal(report.outcome, 'defender_won');
    const kept = report.summary.defenderShare;
    assert.ok(kept.metal > 0, 'the defender kept wreckage');
    assert.ok(await planetMetal(defender) >= metalBefore + kept.metal, 'the share reached the defended planet');
    const field = (await pool.query("SELECT metal_remaining FROM wreckage_fields WHERE source_type='pvp_battle' AND source_id=$1", [report.id])).rows[0];
    assert.ok(Number(field.metal_remaining) > kept.metal, 'most of the wreckage still drifts as a field');
    assert.equal(report.summary.defeat.side, 'attacker');
    assert.equal(report.summary.defeat.lostUnits, 2);
    assert.ok(report.summary.defeat.advice.length > 10);
    assert.equal(await combatPoints(defender, report.id), 1);
    const note = (await pool.query("SELECT body FROM player_notifications WHERE user_id=$1 AND notification_type='battle_report'", [attacker.userId])).rows[0];
    assert.match(note.body, /You lost 2 units\./);
  });

  test('a defender that loses still keeps a wreckage share and points for the attackers it destroyed', async () => {
    const attacker = await player('af2a', { bastion: 6 });
    const defender = await player('af2d', { falcon: 3 });
    const report = await fight(attacker, defender, { bastion: 6 });
    assert.equal(report.outcome, 'attacker_won');
    assert.equal(report.summary.defeat.side, 'defender');
    assert.ok(report.summary.defeat.lostUnits >= 1);
    assert.equal(typeof report.summary.defeat.plunderLost, 'number');
    assert.equal(report.summary.defeat.wreckageKept, report.summary.defenderShare.metal + report.summary.defenderShare.nanite + report.summary.defenderShare.plasma);
    const attackerLost = Object.values(report.attacker_losses).some((count) => Number(count) > 0);
    assert.equal(await combatPoints(defender, report.id), attackerLost ? 1 : 0);
    const note = (await pool.query("SELECT body FROM player_notifications WHERE user_id=$1 AND notification_type='battle_report'", [defender.userId])).rows[0];
    assert.match(note.body, /You lost \d+ units\./);
  });
}
