// Balance metrics from the in-game event log (plan step A5). Each metric answers one row of the
// plan's metrics table; a metric with no data yet comes back as null rather than as zero.
import { getEmpireSnapshot } from './game.js';
import { empirePowerScore } from './combat.js';
import { recordGameEvent } from './game-events.js';
import { isIdleSnapshot } from './metrics-core.js';

export { METRIC_TARGETS, isIdleSnapshot, judgeMetric, formatMetricsReport } from './metrics-core.js';

const DAY_MS = 86_400_000;

async function fleetsBusy(client, userId) {
  const result = await client.query(
    `SELECT (EXISTS (SELECT 1 FROM fleet_missions WHERE owner_user_id=$1 AND status IN ('outbound','returning'))
          OR EXISTS (SELECT 1 FROM npc_pve_missions WHERE owner_user_id=$1 AND status='active')
          OR EXISTS (SELECT 1 FROM pirate_raids WHERE owner_user_id=$1 AND status='active')) AS busy`, [userId]
  );
  return Boolean(result.rows[0]?.busy);
}

// Logs a sign-in with its idle flag. Metrics must never block a sign-in, so callers catch errors.
export async function recordSessionStart(client, userId) {
  const snapshot = await getEmpireSnapshot(userId);
  const idle = snapshot ? isIdleSnapshot(snapshot, { fleetsBusy: await fleetsBusy(client, userId) }) : null;
  await recordGameEvent(client, userId, 'session.login', idle === null ? {} : { idle });
  return { idle };
}

function ratio(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null;
}

async function retention(client, since, until, offsetDays) {
  const result = await client.query(
    `SELECT count(*)::int AS cohort,
            count(*) FILTER (WHERE EXISTS (
              SELECT 1 FROM game_events g WHERE g.user_id=u.id AND g.event_type='session.login'
                AND g.created_at >= u.created_at + ($3::int * interval '1 day')
                AND g.created_at <  u.created_at + (($3::int + 1) * interval '1 day')))::int AS returned
       FROM users u
      WHERE u.created_at >= $1::timestamptz AND u.created_at < $2::timestamptz - (($3::int + 1) * interval '1 day')`,
    [since, until, offsetDays]
  );
  const row = result.rows[0];
  return { value: ratio(row.returned, row.cohort), cohort: row.cohort, returned: row.returned };
}

export async function getBalanceMetrics(client, { since, until = new Date() } = {}) {
  const end = new Date(until);
  const start = since ? new Date(since) : new Date(end.getTime() - 7 * DAY_MS);
  if (!(start < end)) throw new Error('since must be before until.');

  const tutorial = (await client.query(
    `SELECT count(DISTINCT user_id)::int AS started,
            count(DISTINCT user_id) FILTER (WHERE metadata->>'step'='complete')::int AS completed
       FROM game_events WHERE event_type='tutorial.step' AND created_at >= $1::timestamptz AND created_at < $2::timestamptz`, [start, end]
  )).rows[0];

  const idle = (await client.query(
    `SELECT count(*) FILTER (WHERE metadata ? 'idle')::int AS assessed,
            count(*) FILTER (WHERE (metadata->>'idle')::boolean)::int AS idle
       FROM game_events WHERE event_type='session.login' AND created_at >= $1::timestamptz AND created_at < $2::timestamptz`, [start, end]
  )).rows[0];

  const attacks = (await client.query(
    `WITH first_week AS (
       SELECT e.user_id, e.pvp_protection_until AS starts, e.pvp_protection_until + interval '7 days' AS ends
         FROM empires e
        WHERE e.owner_type='player' AND e.user_id IS NOT NULL AND e.pvp_protection_until IS NOT NULL
          AND e.pvp_protection_until < $2::timestamptz AND e.pvp_protection_until + interval '7 days' > $1::timestamptz),
     received AS (
       SELECT g.user_id, date_trunc('day', g.created_at) AS day
         FROM game_events g JOIN first_week w ON w.user_id=g.user_id
        WHERE g.event_type='pvp.attack.received' AND g.created_at >= $1::timestamptz AND g.created_at < $2::timestamptz
          AND g.created_at >= w.starts AND g.created_at < w.ends)
     SELECT (SELECT COALESCE(sum(EXTRACT(EPOCH FROM (LEAST($2::timestamptz, ends) - GREATEST($1::timestamptz, starts))) / 86400), 0)
               FROM first_week)::float8 AS player_days,
            (SELECT count(*) FROM received)::int AS attacks,
            (SELECT COALESCE(max(n), 0) FROM (SELECT count(*) AS n FROM received GROUP BY user_id, day) d)::int AS worst_day`,
    [start, end]
  )).rows[0];

  const empires = (await client.query(
    `SELECT e.id FROM empires e JOIN users u ON u.id=e.user_id
      WHERE e.owner_type='player' AND u.status='active'`
  )).rows;
  const scores = [];
  for (const empire of empires) scores.push(await empirePowerScore(client, empire.id));
  scores.sort((a, b) => b - a);
  const total = scores.reduce((sum, score) => sum + score, 0);
  const topCount = Math.max(1, Math.ceil(scores.length * 0.1));
  const top = scores.slice(0, topCount).reduce((sum, score) => sum + score, 0);

  return {
    since: start.toISOString(),
    until: end.toISOString(),
    tutorialCompletion: { value: ratio(tutorial.completed, tutorial.started), started: tutorial.started, completed: tutorial.completed },
    day1Retention: await retention(client, start, end, 1),
    day7Retention: await retention(client, start, end, 7),
    idleShare: { value: ratio(idle.idle, idle.assessed), sessions: idle.assessed, idle: idle.idle },
    firstWeekAttacksPerDay: { value: ratio(attacks.attacks, attacks.player_days), attacks: attacks.attacks, playerDays: attacks.player_days, worstDay: attacks.worst_day },
    powerTop10Share: { value: scores.length ? ratio(top, total) : null, players: scores.length, topPlayers: scores.length ? topCount : 0 }
  };
}
