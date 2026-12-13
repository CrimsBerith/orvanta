/**
 * Plan item D3 in the database: which artifacts an empire has found and equipped, and equipping them.
 * An artifact is found when its discovery chain is done; equipping locks the empire row so two requests
 * cannot both take the last slot.
 */
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { ARTIFACT_BY_KEY, MAX_EQUIPPED_ARTIFACTS, artifactBonuses, artifactsView } from './artifacts.js';

const FOUND_SQL = `SELECT artifact_key,equipped_at,completed_at FROM empire_discovery_chains
  WHERE empire_id=$1 AND status='done' AND artifact_key IS NOT NULL`;

/** The summed bonuses of an empire's equipped artifacts; every type is zero when none are equipped. */
export async function equippedArtifactBonuses(client, empireId) {
  const result = await client.query(`${FOUND_SQL} AND equipped_at IS NOT NULL`, [empireId]);
  return artifactBonuses(result.rows.map((row) => row.artifact_key));
}

/** Bonuses for the empire that owns a user account; zero for a user with no empire. */
export async function equippedArtifactBonusesForUser(client, userId) {
  const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  return empire.rowCount ? equippedArtifactBonuses(client, empire.rows[0].id) : artifactBonuses([]);
}

async function foundArtifacts(client, empireId) {
  return (await client.query(`${FOUND_SQL} ORDER BY completed_at`, [empireId])).rows;
}

export async function listArtifacts(userId) {
  const empire = await pool.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return artifactsView(await foundArtifacts(pool, empire.rows[0].id));
}

/** Equips or takes off one found artifact. Equipping a fourth is refused until one comes off. */
export async function setArtifactEquipped(userId, artifactKey, equip) {
  const artifact = ARTIFACT_BY_KEY[String(artifactKey || '')];
  if (!artifact) throw new HttpError(404, 'ARTIFACT_NOT_FOUND', 'Unknown artifact.');
  return withTransaction(async (client) => {
    const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player' FOR UPDATE", [userId]);
    if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empireId = empire.rows[0].id;
    const rows = await foundArtifacts(client, empireId);
    const row = rows.find((found) => found.artifact_key === artifact.key);
    if (!row) throw new HttpError(409, 'ARTIFACT_NOT_FOUND_YET', `Finish ${artifact.chainTitle} to find ${artifact.name}.`);
    if (equip && !row.equipped_at) {
      const equipped = rows.filter((found) => found.equipped_at).length;
      if (equipped >= MAX_EQUIPPED_ARTIFACTS) {
        throw new HttpError(409, 'ARTIFACT_SLOTS_FULL', `Only ${MAX_EQUIPPED_ARTIFACTS} artifacts can be equipped. Take one off first.`, { maxEquipped: MAX_EQUIPPED_ARTIFACTS });
      }
    }
    if (Boolean(row.equipped_at) !== Boolean(equip)) {
      await client.query(
        `UPDATE empire_discovery_chains SET equipped_at=CASE WHEN $3::boolean THEN now() END,updated_at=now()
          WHERE empire_id=$1 AND artifact_key=$2 AND status='done'`, [empireId, artifact.key, Boolean(equip)]
      );
    }
    return artifactsView(await foundArtifacts(client, empireId));
  });
}
