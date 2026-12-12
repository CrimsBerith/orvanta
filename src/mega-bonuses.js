// Megastructure bonuses. A finished project helps only while its alliance still controls the sector:
// when control passes to another alliance, the old owner's bonus stops at once.
import { MEGA_PROJECTS } from './sector-engine.js';

const CONTROLLED_OPERATIONAL = `
  JOIN sector_control sc ON sc.sector_key=mp.sector_key AND sc.controller_alliance_id=mp.alliance_id
 WHERE mp.project_type=$1 AND mp.status='operational'`;

/** True when the planet lies in a sector whose controlling alliance (the user's) runs this project. */
export async function hasPlanetMegaBonus(client, userId, planetId, projectType) {
  const result = await client.query(
    `SELECT 1 FROM mega_projects mp
       JOIN sector_definitions sd ON sd.sector_key=mp.sector_key
       JOIN planets p ON p.id=$3 AND p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y
       JOIN alliance_members am ON am.alliance_id=mp.alliance_id AND am.user_id=$2
       ${CONTROLLED_OPERATIONAL} LIMIT 1`, [projectType, userId, planetId]
  );
  return result.rowCount > 0;
}

/** True when the alliance controls the sector and runs this project there. */
export async function hasSectorMegaBonus(client, sectorKey, allianceId, projectType) {
  if (!allianceId) return false;
  const result = await client.query(
    `SELECT 1 FROM mega_projects mp ${CONTROLLED_OPERATIONAL} AND mp.sector_key=$2 AND mp.alliance_id=$3 LIMIT 1`,
    [projectType, sectorKey, allianceId]
  );
  return result.rowCount > 0;
}

/** Shorten a duration by the project's effect value (10% for shipyard and research array, 20% for the gate). */
export function applyMegaSpeedup(seconds, projectType, minimumSeconds) {
  const value = MEGA_PROJECTS[projectType]?.effect?.value || 0;
  return Math.max(minimumSeconds, Math.ceil(seconds * (1 - value)));
}
