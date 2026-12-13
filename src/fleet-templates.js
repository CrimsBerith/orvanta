// Fleet templates (plan item E5): saved fleet compositions that fill the attack form in one tap.
// How many an empire may keep depends on its commander rank; a template carries no combat bonus.
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { validateFleetManifest } from './combat-engine.js';
import { commanderRank, TEMPLATE_NAME_MAX } from './commander-rank.js';
import { stringField, UUID_PATTERN } from './validation.js';

async function combatPoints(client, empireId) {
  const result = await client.query("SELECT COALESCE(sum(points),0)::bigint AS points FROM empire_xp_events WHERE empire_id=$1 AND path='combat'", [empireId]);
  return Number(result.rows[0].points);
}

async function playerEmpire(client, userId, lock = '') {
  const result = await client.query(`SELECT id FROM empires WHERE user_id=$1 AND owner_type='player' ${lock}`, [userId]);
  if (!result.rowCount) throw new HttpError(404, 'EMPIRE_NOT_FOUND', 'Create an empire first.');
  return result.rows[0];
}

async function templatesOf(client, empireId) {
  const result = await client.query('SELECT id,name,ships,updated_at FROM fleet_templates WHERE empire_id=$1 ORDER BY name', [empireId]);
  return result.rows;
}

/** The commander rank and the saved templates. */
export async function listFleetTemplates(userId) {
  const empire = await playerEmpire(pool, userId);
  return { rank: commanderRank(await combatPoints(pool, empire.id)), templates: await templatesOf(pool, empire.id) };
}

/** Saves a template; a template with the same name is replaced and does not take a new slot. */
export async function saveFleetTemplate(userId, input) {
  const name = stringField(input?.name, 'name', { min: 1, max: TEMPLATE_NAME_MAX, pattern: /^[\p{L}\p{N} _.'-]+$/u });
  const { manifest } = validateFleetManifest(input?.ships);
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, 'FOR NO KEY UPDATE');
    const rank = commanderRank(await combatPoints(client, empire.id));
    const existing = await templatesOf(client, empire.id);
    const replacing = existing.some((template) => template.name === name);
    if (!replacing && existing.length >= rank.templateSlots) {
      throw new HttpError(409, 'TEMPLATE_SLOTS_FULL', `${rank.title} rank holds ${rank.templateSlots} fleet templates. Delete one or rise in rank.`);
    }
    await client.query(
      `INSERT INTO fleet_templates(empire_id,name,ships) VALUES($1,$2,$3::jsonb)
       ON CONFLICT(empire_id,name) DO UPDATE SET ships=EXCLUDED.ships,updated_at=now()`,
      [empire.id, name, JSON.stringify(manifest)]
    );
    return { rank, templates: await templatesOf(client, empire.id) };
  });
}

export async function deleteFleetTemplate(userId, templateId) {
  if (!UUID_PATTERN.test(String(templateId))) throw new HttpError(400, 'INVALID_FIELD', 'templateId is invalid.');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, 'FOR NO KEY UPDATE');
    const removed = await client.query('DELETE FROM fleet_templates WHERE id=$1 AND empire_id=$2', [templateId, empire.id]);
    if (!removed.rowCount) throw new HttpError(404, 'TEMPLATE_NOT_FOUND', 'Fleet template not found.');
    return { rank: commanderRank(await combatPoints(client, empire.id)), templates: await templatesOf(client, empire.id) };
  });
}
