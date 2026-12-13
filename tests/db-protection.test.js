// PostgreSQL test for plan item E3: newcomer protection. New empires get 7 days, a protected player's launch
// ends their own protection only with consent, an outgrown defender loses protection when the fleet lands,
// and a defender in the soft period takes at most 6 attack launches a day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_protection');

if (!database) {
  test('PostgreSQL protection suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { launchAttack } = await import('../src/combat.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { PROTECTION_POWER_THRESHOLD, SOFT_DAILY_INCOMING_LIMIT } = await import('../src/protection.js');

  test.after(() => database.drop(pool));

  const DAY_MS = 86_400_000;
  const protectionOf = async (player) => (await pool.query('SELECT pvp_protection_until FROM empires WHERE id=$1', [player.empireId])).rows[0].pvp_protection_until;
  const setProtection = (player, interval) => pool.query(`UPDATE empires SET pvp_protection_until=now()+$2::interval WHERE id=$1`, [player.empireId, interval]);
  const armed = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 4000, data: 500 });
    await setShips(pool, player, { lance: 6 });
    return player;
  };
  const attack = (attacker, defender, extra = {}) => launchAttack(attacker.userId, {
    originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships: { lance: 2 }, ...extra
  }, idemKey('pvp'));
  const notificationsOf = async (player, type) => (await pool.query(
    "SELECT metadata->>'reason' AS reason FROM player_notifications WHERE user_id=$1 AND notification_type=$2", [player.userId, type]
  )).rows;

  test('a new empire is protected for 7 days', async () => {
    const player = await createPlayer(pool, { prefix: 'pr1' });
    const left = new Date(await protectionOf(player)).getTime() - Date.now();
    assert.ok(left > 6.9 * DAY_MS && left <= 7 * DAY_MS, `protection left: ${left / DAY_MS} days`);
  });

  test('a protected attacker must confirm, and launching ends their protection', async () => {
    const attacker = await armed('pr2a');
    const defender = await armed('pr2d');
    await setProtection(defender, '-8 days');
    await assert.rejects(attack(attacker, defender), { code: 'ATTACKER_PROTECTED' });
    assert.ok(new Date(await protectionOf(attacker)) > new Date(), 'a refused launch keeps protection');
    await assert.rejects(attack(attacker, defender, { endProtection: 'yes' }), { code: 'INVALID_FIELD' });
    const { mission } = await attack(attacker, defender, { endProtection: true });
    assert.ok(mission.id);
    assert.ok(new Date(await protectionOf(attacker)) <= new Date(), 'protection ended at launch');
    const notes = await notificationsOf(attacker, 'protection_ended');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].reason, 'pvp_attack');
  });

  test('a defender who outgrew protection can be attacked and loses it when the fleet lands', async () => {
    const attacker = await armed('pr3a');
    const defender = await armed('pr3d');
    await setProtection(attacker, '-8 days');
    await pool.query('UPDATE empires SET prestige_points=$2 WHERE id=ANY($1)', [[attacker.empireId, defender.empireId], PROTECTION_POWER_THRESHOLD]);
    const { mission } = await attack(attacker, defender);
    assert.ok(new Date(await protectionOf(defender)) > new Date(), 'the record still shows the old window before landing');
    await pool.query("UPDATE fleet_missions SET next_event_at=now()-interval '1 second' WHERE id=$1", [mission.id]);
    await runWorkerCycle('protection', { logger: quietLogger });
    assert.ok(new Date(await protectionOf(defender)) <= new Date(), 'protection written back as ended');
    const notes = await notificationsOf(defender, 'protection_ended');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].reason, 'outgrown');
  });

  test('a defender in the soft period takes at most 6 attack launches a day', async () => {
    const defender = await armed('pr4d');
    await setProtection(defender, '-1 day');
    for (let index = 0; index < SOFT_DAILY_INCOMING_LIMIT; index += 1) {
      const attacker = await armed(`pr4a${index}`);
      await setProtection(attacker, '-8 days');
      await attack(attacker, defender);
    }
    const extra = await armed('pr4x');
    await setProtection(extra, '-8 days');
    await assert.rejects(attack(extra, defender), { code: 'DEFENDER_DAILY_LIMIT' });
  });
}
