/**
 * Plan item C4 in the database: counts what happened since the player last read a return report, and marks a
 * report as read. Its own table, not the empire row, so a report never waits on an empire lock. The snapshot reads
 * it without a lock; acknowledging a report locks the planets first and then this row.
 */
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { BUILDINGS, SHIPS, TECHNOLOGIES } from './catalog.js';
import { settlePlanetsEconomy } from './game.js';
import { buildReturnReport, resourceTotals, returnVisitState } from './return-report.js';

const nameOf = (catalog, key) => catalog[key]?.name || key;

/** How often an active player's visits move the report window forward. */
const ACTIVE_VISIT_REFRESH_MS = 60_000;

async function eventsSince(client, empire, since) {
  const buildings = await client.query(
    `SELECT bj.building_key,bj.target_level FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id
      WHERE p.empire_id=$1 AND bj.status='completed' AND bj.completes_at>$2 ORDER BY bj.completes_at DESC`, [empire.id, since]
  );
  const research = await client.query(
    "SELECT technology_key,target_level FROM research_jobs WHERE empire_id=$1 AND status='completed' AND completes_at>$2 ORDER BY completes_at DESC",
    [empire.id, since]
  );
  const ships = await client.query(
    "SELECT ship_key,sum(quantity)::int AS count FROM ship_jobs WHERE empire_id=$1 AND status='completed' AND completes_at>$2 GROUP BY ship_key ORDER BY ship_key",
    [empire.id, since]
  );
  const expeditions = await client.query(
    "SELECT outcome->>'narrative' AS narrative FROM expeditions WHERE empire_id=$1 AND status='completed' AND resolved_at>$2 ORDER BY resolved_at DESC",
    [empire.id, since]
  );
  const contracts = await client.query(
    `SELECT COALESCE((outcome->>'success')::boolean, status='completed') AS success FROM npc_pve_missions
      WHERE owner_empire_id=$1 AND resolved_at>$2
     UNION ALL
     SELECT COALESCE((outcome->>'success')::boolean, status='completed') FROM pirate_raids
      WHERE owner_empire_id=$1 AND resolved_at>$2`, [empire.id, since]
  );
  const colonies = await client.query(
    "SELECT name FROM colony_missions WHERE empire_id=$1 AND status='founded' AND arrives_at>$2 ORDER BY arrives_at", [empire.id, since]
  );
  const battles = await client.query(
    `SELECT br.outcome,br.plunder,CASE WHEN br.defender_empire_id=$1 THEN 'defender' ELSE 'attacker' END AS role,
            CASE WHEN br.defender_empire_id=$1 THEN ae.name ELSE de.name END AS opponent
       FROM battle_reports br JOIN empires ae ON ae.id=br.attacker_empire_id JOIN empires de ON de.id=br.defender_empire_id
      WHERE (br.attacker_empire_id=$1 OR br.defender_empire_id=$1) AND br.created_at>$2 ORDER BY br.created_at DESC`, [empire.id, since]
  );
  return {
    buildings: buildings.rows.map((row) => ({ name: nameOf(BUILDINGS, row.building_key), level: Number(row.target_level) })),
    research: research.rows.map((row) => ({ name: nameOf(TECHNOLOGIES, row.technology_key), level: Number(row.target_level) })),
    ships: Object.fromEntries(ships.rows.map((row) => [nameOf(SHIPS, row.ship_key), row.count])),
    expeditions: expeditions.rows,
    contracts: contracts.rows,
    colonies: colonies.rows,
    battles: battles.rows
  };
}

/** Rewards that wait to be claimed, whenever they arrived. */
async function readyRewards(client, userId) {
  const result = await client.query(
    `SELECT ((SELECT count(*) FROM npc_pve_reward_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM expedition_reward_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM fleet_cargo_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM wreckage_salvage_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM pirate_raid_reward_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM trade_reward_claims WHERE user_id=$1 AND claimed_at IS NULL)
      + (SELECT count(*) FROM player_trade_refunds WHERE user_id=$1 AND remaining_amount>0))::int AS count`, [userId]
  );
  return result.rows[0].count;
}

/**
 * The report for the empire snapshot, from its already settled planets and task board. While the player is
 * active the window follows them and nothing is shown; the first visit after an absence opens the report.
 */
export async function returnReport(client, empire, planets, board) {
  const resourcesNow = resourceTotals(planets);
  const empty = () => buildReturnReport({ seenAt: null, now: new Date(), resourcesThen: resourcesNow, resourcesNow, open: false });
  // Plan item Y8: read without a lock, and write only when the visit changes the record.
  const row = await client.query(
    'SELECT seen_at,resources,last_visit_at,pending,now() AS now FROM empire_return_reports WHERE empire_id=$1', [empire.id]
  );
  if (!row.rowCount) {
    await client.query(
      'INSERT INTO empire_return_reports(empire_id,resources) VALUES($1,$2::jsonb) ON CONFLICT (empire_id) DO NOTHING',
      [empire.id, JSON.stringify(resourcesNow)]
    );
    return empty();
  }
  const { seen_at: seenAt, resources: resourcesThen, last_visit_at: lastVisitAt, pending, now } = row.rows[0];
  const state = returnVisitState({ pending, lastVisitAt, now });
  if (state === 'active') {
    // While the player is active the window follows them; moving it once a minute is plenty against a 15 minute gap.
    if (new Date(now).getTime() - new Date(lastVisitAt).getTime() >= ACTIVE_VISIT_REFRESH_MS) {
      await client.query(
        `UPDATE empire_return_reports SET seen_at=now(),resources=$2::jsonb,last_visit_at=now(),updated_at=now()
          WHERE empire_id=$1 AND pending=FALSE`,
        [empire.id, JSON.stringify(resourcesNow)]
      );
    }
    return empty();
  }
  // The first visit after an absence opens the report; it stays open (pending) until read, with nothing more to write.
  if (state === 'returned') {
    await client.query('UPDATE empire_return_reports SET pending=TRUE,last_visit_at=now(),updated_at=now() WHERE empire_id=$1 AND pending=FALSE', [empire.id]);
  }
  return buildReturnReport({
    seenAt, now, resourcesThen, resourcesNow,
    events: await eventsSince(client, empire, seenAt),
    ready: {
      rewards: await readyRewards(client, empire.user_id),
      tasks: (board?.tasks || []).filter((task) => task.ready).length,
      guideStep: Boolean(board?.guide?.current?.ready)
    }
  });
}

/** Marks the report as read: the next one starts from now and from what the planets hold now. */
export async function acknowledgeReturnReport(userId) {
  return withTransaction(async (client) => {
    const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
    if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empireId = empire.rows[0].id;
    // The planets in creation order, then the report row, as every writer of both locks them.
    const planetRows = await client.query('SELECT * FROM planets WHERE empire_id=$1 ORDER BY created_at FOR UPDATE', [empireId]);
    const planets = (await settlePlanetsEconomy(client, planetRows.rows)).map((settled) => settled.planet);
    const resources = resourceTotals(planets);
    const result = await client.query(
      `INSERT INTO empire_return_reports(empire_id,seen_at,resources,last_visit_at,pending,updated_at) VALUES($1,now(),$2::jsonb,now(),FALSE,now())
       ON CONFLICT (empire_id) DO UPDATE SET seen_at=now(),resources=EXCLUDED.resources,last_visit_at=now(),pending=FALSE,updated_at=now() RETURNING seen_at`,
      [empireId, JSON.stringify(resources)]
    );
    return { seenAt: result.rows[0].seen_at, resources };
  });
}
