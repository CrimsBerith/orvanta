// Peace mode endpoints (plan item E6). The rules live in peace-mode.js.
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { PEACE_MESSAGES, PEACE_REENTRY_HOURS, inPeace, peaceEntryCheck } from './peace-mode.js';

const EMPIRE_COLUMNS = 'id,user_id,peace_since,peace_left_at,pvp_protection_until,empire_power_score(id) AS power_score';

async function playerEmpire(client, userId, lock = '') {
  const result = await client.query(
    `SELECT ${EMPIRE_COLUMNS} FROM empires WHERE user_id=$1 AND owner_type='player' ${lock}`, [userId]
  );
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

function entryCheck(empire) {
  return peaceEntryCheck({
    peaceSince: empire.peace_since, peaceLeftAt: empire.peace_left_at, protectionUntil: empire.pvp_protection_until,
    powerScore: Number(empire.power_score || 0)
  });
}

function status(empire) {
  const check = entryCheck(empire);
  return {
    inPeace: inPeace(empire.peace_since),
    peaceSince: empire.peace_since,
    canEnter: check.allowed,
    blockedReason: check.reason,
    availableAt: check.availableAt,
    reentryHours: PEACE_REENTRY_HOURS
  };
}

export async function getPeaceStatus(userId) {
  return status(await playerEmpire(pool, userId));
}

export async function enterPeace(userId) {
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, 'FOR NO KEY UPDATE');
    const check = entryCheck(empire);
    if (!check.allowed) throw new HttpError(409, check.reason, PEACE_MESSAGES[check.reason]);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('pvp-target:' || $1::text, 0))", [empire.id]);
    // Nobody steps out of a fight already under way: no attack of yours in flight and none heading for you.
    const fleets = await client.query(
      `SELECT 1 FROM fleet_missions fm WHERE fm.status='outbound'
          AND (fm.owner_empire_id=$1 OR fm.target_planet_id IN (SELECT id FROM planets WHERE empire_id=$1)) LIMIT 1`, [empire.id]
    );
    if (fleets.rowCount) throw new HttpError(409, 'FLEETS_IN_FLIGHT', PEACE_MESSAGES.FLEETS_IN_FLIGHT);
    const operations = await client.query("SELECT 1 FROM sector_operations WHERE owner_empire_id=$1 AND status='active' LIMIT 1", [empire.id]);
    if (operations.rowCount) throw new HttpError(409, 'SECTOR_OPERATIONS_ACTIVE', PEACE_MESSAGES.SECTOR_OPERATIONS_ACTIVE);
    const updated = await client.query(`UPDATE empires SET peace_since=now() WHERE id=$1 RETURNING ${EMPIRE_COLUMNS}`, [empire.id]);
    return status(updated.rows[0]);
  });
}

export async function leavePeace(userId) {
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, 'FOR NO KEY UPDATE');
    if (!inPeace(empire.peace_since)) throw new HttpError(409, 'NOT_IN_PEACE', PEACE_MESSAGES.NOT_IN_PEACE);
    const updated = await client.query(
      `UPDATE empires SET peace_since=NULL,peace_left_at=now() WHERE id=$1 RETURNING ${EMPIRE_COLUMNS}`, [empire.id]
    );
    return status(updated.rows[0]);
  });
}
