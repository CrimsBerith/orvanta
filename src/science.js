/**
 * Plan item Y3: the science path in the database. The science board shows what the empire's research has given it:
 * its science title, charted pirate nest weaknesses, the science discovery chain and side-technology plans. Side
 * technology factors are read through science-effects.js.
 */
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { activeSideTechKeys, researchLevels } from './science-effects.js';
import {
  MAX_WEAKNESS_CHARGES, NEST_WEAKNESS_FACTOR, SCIENCE_CHAIN_KEY, SCIENCE_CHAIN_REQUIREMENT, SIDE_TECHS, WEAKNESS_PER_RESEARCH,
  researchLevelTotal, scienceChainUnlocked, scienceTitle, sideTech, sideTechUnlocked
} from './science-engine.js';

async function playerEmpire(client, userId) {
  const result = await client.query("SELECT id,name,empire_level FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

async function sideTechView(client, empireId, techLevels) {
  const rows = await client.query('SELECT tech_key,active FROM science_side_techs WHERE empire_id=$1', [empireId]);
  const byKey = new Map(rows.rows.map((row) => [row.tech_key, row]));
  return Object.values(SIDE_TECHS).map((tech) => ({
    key: tech.key, name: tech.name, effect: tech.effect, factors: tech.factors, requires: tech.requires,
    unlocked: sideTechUnlocked(tech.key, techLevels), active: byKey.get(tech.key)?.active || false
  }));
}

async function scienceState(client, empire) {
  const techLevels = await researchLevels(client, empire.id);
  const row = await client.query('SELECT weakness_charges FROM empire_science WHERE empire_id=$1', [empire.id]);
  return {
    title: scienceTitle(researchLevelTotal(techLevels)),
    weaknessCharges: Number(row.rows[0]?.weakness_charges || 0),
    maxWeaknessCharges: MAX_WEAKNESS_CHARGES,
    weaknessPerResearch: WEAKNESS_PER_RESEARCH,
    nestWeaknessFactor: NEST_WEAKNESS_FACTOR,
    scienceChain: { key: SCIENCE_CHAIN_KEY, requires: SCIENCE_CHAIN_REQUIREMENT, open: scienceChainUnlocked(techLevels) },
    sideTechs: await sideTechView(client, empire.id, techLevels)
  };
}

export async function getScienceBoard(userId) {
  return withTransaction(async (client) => scienceState(client, await playerEmpire(client, userId)));
}

export async function setSideTech(userId, key, input) {
  const tech = sideTech(key);
  if (!tech) throw new HttpError(404, 'SIDE_TECH_NOT_FOUND', 'Side technology not found.');
  if (typeof input?.active !== 'boolean') throw new HttpError(400, 'INVALID_SIDE_TECH_STATE', 'Send { "active": true } or { "active": false }.');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const techLevels = await researchLevels(client, empire.id);
    if (!sideTechUnlocked(tech.key, techLevels)) {
      throw new HttpError(409, 'SIDE_TECH_LOCKED', `Research ${tech.requires.technology} to level ${tech.requires.level} first.`, { requires: tech.requires });
    }
    await client.query(
      `INSERT INTO science_side_techs(empire_id,tech_key,active) VALUES($1,$2,$3)
       ON CONFLICT(empire_id,tech_key) DO UPDATE SET active=EXCLUDED.active,changed_at=now()`, [empire.id, tech.key, input.active]
    );
    return { sideTechs: await sideTechView(client, empire.id, techLevels), active: await activeSideTechKeys(client, empire.id) };
  });
}
