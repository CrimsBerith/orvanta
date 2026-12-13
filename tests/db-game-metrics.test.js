// PostgreSQL test for plan item A5: the game event log and the balance metrics read from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, createUser, setResources } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_metrics');

if (!database) {
  test('PostgreSQL game metrics suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { recordSessionStart, getBalanceMetrics, formatMetricsReport } = await import('../src/metrics.js');
  const { recordGameEvent } = await import('../src/game-events.js');

  test.after(() => database.drop(pool));

  const events = (userId, type) => pool.query(
    'SELECT metadata FROM game_events WHERE user_id=$1 AND event_type=$2 ORDER BY id', [userId, type]
  ).then((result) => result.rows.map((row) => row.metadata));

  async function backdatedEvent(userId, type, at, metadata = {}) {
    await pool.query('INSERT INTO game_events(user_id,event_type,metadata,created_at) VALUES($1,$2,$3::jsonb,$4)',
      [userId, type, JSON.stringify(metadata), at]);
  }

  test('a sign-in is logged with whether the player had anything to do', async () => {
    const player = await createPlayer(pool, { prefix: 'mlog' });
    await recordSessionStart(pool, player.userId);
    await setResources(pool, player.planetId, {});
    await recordSessionStart(pool, player.userId);
    assert.deepEqual(await events(player.userId, 'session.login'), [{ idle: false }, { idle: true }]);

    const newcomer = await createUser(pool, 'mnew');
    await recordSessionStart(pool, newcomer.userId);
    assert.deepEqual(await events(newcomer.userId, 'session.login'), [{}], 'no empire yet, so no idle flag');

    await assert.rejects(() => recordGameEvent(pool, player.userId, 'session.logout'), /Unknown game event type/);
    await assert.rejects(
      () => pool.query("INSERT INTO game_events(user_id,event_type) VALUES($1,'session.logout')", [player.userId]),
      /game_events_event_type_check/
    );
  });

  test('balance metrics are computed from the event log', async () => {
    const now = new Date();
    const daysAgo = (days) => new Date(now.getTime() - days * 86_400_000);

    // Two players joined 10 days ago; one came back on day 1 and day 7.
    const loyal = await createUser(pool, 'mret');
    const gone = await createUser(pool, 'mgone');
    await pool.query('UPDATE users SET created_at=$2 WHERE id=ANY($1)', [[loyal.userId, gone.userId], daysAgo(10)]);
    await backdatedEvent(loyal.userId, 'session.login', daysAgo(8.5));
    await backdatedEvent(loyal.userId, 'session.login', daysAgo(2.5));

    // One player started the guide and finished it, another only started it.
    await backdatedEvent(loyal.userId, 'tutorial.step', daysAgo(9.9), { step: 'start' });
    await backdatedEvent(loyal.userId, 'tutorial.step', daysAgo(9.8), { step: 'complete' });
    await backdatedEvent(gone.userId, 'tutorial.step', daysAgo(9.9), { step: 'start' });

    // Protection ended 3 days ago; three attacks landed on one day after it, one before it.
    const target = await createPlayer(pool, { prefix: 'matk' });
    await pool.query('UPDATE empires SET pvp_protection_until=$2 WHERE id=$1', [target.empireId, daysAgo(3)]);
    const noon = new Date(Date.UTC(daysAgo(2).getUTCFullYear(), daysAgo(2).getUTCMonth(), daysAgo(2).getUTCDate(), 12));
    const attackDay = noon < daysAgo(3) ? new Date(noon.getTime() + 86_400_000) : noon;
    for (let i = 0; i < 3; i += 1) await backdatedEvent(target.userId, 'pvp.attack.received', new Date(attackDay.getTime() + i * 60_000));
    await backdatedEvent(target.userId, 'pvp.attack.received', daysAgo(4));

    const metrics = await getBalanceMetrics(pool, { since: daysAgo(30), until: now });

    assert.deepEqual([metrics.day1Retention.cohort, metrics.day1Retention.returned, metrics.day1Retention.value], [2, 1, 0.5]);
    assert.deepEqual([metrics.day7Retention.cohort, metrics.day7Retention.returned, metrics.day7Retention.value], [2, 1, 0.5]);
    assert.deepEqual([metrics.tutorialCompletion.started, metrics.tutorialCompletion.completed, metrics.tutorialCompletion.value], [2, 1, 0.5]);
    // From the first test: one busy sign-in and one idle sign-in; the newcomer and backdated logins have no flag.
    assert.deepEqual([metrics.idleShare.sessions, metrics.idleShare.idle, metrics.idleShare.value], [2, 1, 0.5]);
    assert.equal(metrics.firstWeekAttacksPerDay.attacks, 3);
    assert.ok(Math.abs(metrics.firstWeekAttacksPerDay.playerDays - 3) < 0.01, `player days: ${metrics.firstWeekAttacksPerDay.playerDays}`);
    assert.ok(Math.abs(metrics.firstWeekAttacksPerDay.value - 1) < 0.01);
    assert.equal(metrics.firstWeekAttacksPerDay.worstDay, 3);

    const players = Number((await pool.query(
      "SELECT count(*) FROM empires e JOIN users u ON u.id=e.user_id WHERE e.owner_type='player' AND u.status='active'"
    )).rows[0].count);
    assert.equal(metrics.powerTop10Share.players, players);
    assert.equal(metrics.powerTop10Share.topPlayers, Math.max(1, Math.ceil(players * 0.1)));
    assert.ok(metrics.powerTop10Share.value > 0 && metrics.powerTop10Share.value <= 1);

    const report = formatMetricsReport(metrics);
    assert.match(report, /Came back the next day \| 50\.0% \| ≥ 50% \| PASS/);
    assert.match(report, /Sign-ins with nothing to do \| 50\.0% \| < 10% \| MISS/);

    await assert.rejects(() => getBalanceMetrics(pool, { since: now, until: daysAgo(1) }), /since must be before until/);
  });
}
