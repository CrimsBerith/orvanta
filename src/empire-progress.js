/**
 * Plan item C1: writes Empire points to the database. Every award is recorded once per source (a building job,
 * a battle, a mission), so a worker cycle that runs again cannot pay twice. The rules live in empire-level.js.
 */
import { addCharterPoints } from './alliance-charter.js';
import { EMPIRE_PATHS, EVENT_HOURS, empireLevelForXp, empireProgress, empireUnlocks, empireXpForHours } from './empire-level.js';

/** Battles that pay Empire points per empire per day, so farming a weak target does not level an empire. */
export const DAILY_BATTLE_AWARDS = 10;

/**
 * Adds points to an empire and moves its level. Returns null when the source was already paid or is worth
 * nothing, otherwise the points, the new total and level, and whether the level went up.
 */
export async function awardEmpireXp(client, { empireId, path, sourceType, sourceId, points }) {
  if (!empireId || !EMPIRE_PATHS.includes(path)) return null;
  const amount = Math.max(0, Math.floor(Number(points) || 0));
  const inserted = await client.query(
    `INSERT INTO empire_xp_events(empire_id,path,source_type,source_id,points) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT (empire_id,source_type,source_id) DO NOTHING RETURNING id`,
    [empireId, path, sourceType, String(sourceId), amount]
  );
  if (!inserted.rowCount || amount === 0) return null;
  const updated = await client.query('UPDATE empires SET empire_xp=empire_xp+$2 WHERE id=$1 RETURNING empire_xp,empire_level', [empireId, amount]);
  if (!updated.rowCount) return null;
  const xp = Number(updated.rows[0].empire_xp);
  const level = empireLevelForXp(xp);
  const leveledUp = level > Number(updated.rows[0].empire_level);
  if (level !== Number(updated.rows[0].empire_level)) await client.query('UPDATE empires SET empire_level=$2 WHERE id=$1', [empireId, level]);
  // Plan item Y2: points on an alliance member's duty path also count toward the alliance charter.
  await addCharterPoints(client, { empireId, path, points: amount });
  return { points: amount, xp, level, leveledUp };
}

/** Battle awards an empire already had today (UTC); a battle pays points only while this is under the cap. */
export async function battleAwardsToday(client, empireId) {
  const result = await client.query(
    `SELECT count(*)::int AS count FROM empire_xp_events
      WHERE empire_id=$1 AND source_type='battle' AND points>0 AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [empireId]
  );
  return result.rows[0].count;
}

/**
 * Combat points for a won fight, attacking or defending. Attacks already stay inside the power band; past
 * DAILY_BATTLE_AWARDS a day a battle is still recorded but pays nothing.
 */
export async function awardBattleXp(client, { empireId, sourceId }) {
  if (!empireId) return null;
  const capped = (await battleAwardsToday(client, empireId)) >= DAILY_BATTLE_AWARDS;
  return awardEmpireXp(client, {
    empireId, path: 'combat', sourceType: 'battle', sourceId,
    points: capped ? 0 : empireXpForHours('combat', EVENT_HOURS.battle)
  });
}

/** The level of the empire that owns a planet; 1 when the planet or empire is gone. */
export async function planetEmpireLevel(client, planetId) {
  const result = await client.query('SELECT e.empire_level FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1', [planetId]);
  return Number(result.rows[0]?.empire_level || 1);
}

/** What the client shows: level, points, the span of this level, points earned per path and the unlocks. */
export async function empireProgressSummary(client, empire) {
  // Plan item O9: per-path totals kept by a trigger on empire_xp_events (migration 037), not a sum over every award.
  const byPath = await client.query('SELECT path, points FROM empire_xp_path_totals WHERE empire_id=$1', [empire.id]);
  const progress = empireProgress(empire.empire_xp);
  return {
    ...progress,
    byPath: Object.fromEntries(EMPIRE_PATHS.map((path) => [path, Number(byPath.rows.find((row) => row.path === path)?.points || 0)])),
    ...empireUnlocks(progress.level)
  };
}
