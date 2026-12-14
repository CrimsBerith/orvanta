/**
 * Plan item Y3: what the science path changes elsewhere. The build, expedition, trade, pirate-raid, research and
 * discovery chain code read it here, so none of them imports the science path itself.
 */
import { MAX_WEAKNESS_CHARGES, WEAKNESS_PER_RESEARCH, scienceChainUnlocked, sideTechFactors } from './science-engine.js';

/** The empire's research levels, one per technology. */
export async function researchLevels(client, empireId) {
  const rows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [empireId]);
  return Object.fromEntries(rows.rows.map((row) => [row.technology_key, Number(row.level)]));
}

export async function activeSideTechKeys(client, empireId) {
  const result = await client.query('SELECT tech_key FROM science_side_techs WHERE empire_id=$1 AND active=TRUE', [empireId]);
  return result.rows.map((row) => row.tech_key);
}

/** One factor per stat for the side technologies an empire has switched on (1 where none applies). */
export async function empireSideTechFactors(client, empireId) {
  return sideTechFactors(await activeSideTechKeys(client, empireId));
}

/** Whether the empire's research has opened the science discovery chain. */
export async function scienceChainOpen(client, empireId) {
  return scienceChainUnlocked(await researchLevels(client, empireId));
}

/** A finished research level charts one pirate nest weakness, up to the most an empire can hold. */
export async function chartNestWeakness(client, empireId) {
  await client.query(
    `INSERT INTO empire_science(empire_id,weakness_charges) VALUES($1,LEAST($2::int,$3::int))
     ON CONFLICT(empire_id) DO UPDATE SET weakness_charges=LEAST($2::int,empire_science.weakness_charges+$3::int),updated_at=now()`,
    [empireId, MAX_WEAKNESS_CHARGES, WEAKNESS_PER_RESEARCH]
  );
}

/** Takes one charted nest weakness, if the empire has one. Returns whether it did. */
export async function useNestWeakness(client, empireId) {
  const result = await client.query(
    'UPDATE empire_science SET weakness_charges=weakness_charges-1,updated_at=now() WHERE empire_id=$1 AND weakness_charges>0', [empireId]
  );
  return result.rowCount > 0;
}
