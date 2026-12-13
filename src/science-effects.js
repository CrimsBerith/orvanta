/**
 * Plan item Y3: what the science path changes elsewhere. The build, expedition, trade, pirate-raid and discovery
 * chain code read it here, so none of them imports the science path itself.
 */
import { sideTechFactors } from './science-engine.js';

export async function activeSideTechKeys(client, empireId) {
  const result = await client.query('SELECT tech_key FROM science_side_techs WHERE empire_id=$1 AND active=TRUE', [empireId]);
  return result.rows.map((row) => row.tech_key);
}

/** One factor per stat for the side technologies an empire has switched on (1 where none applies). */
export async function empireSideTechFactors(client, empireId) {
  return sideTechFactors(await activeSideTechKeys(client, empireId));
}

/** Whether an empire has opened the science discovery chain. */
export async function scienceChainOpen(client, empireId) {
  const result = await client.query('SELECT science_chain_open FROM empire_science WHERE empire_id=$1', [empireId]);
  return Boolean(result.rows[0]?.science_chain_open);
}

/** Takes one charted nest weakness, if the empire has one. Returns whether it did. */
export async function useNestWeakness(client, empireId) {
  const result = await client.query(
    'UPDATE empire_science SET weakness_charges=weakness_charges-1,updated_at=now() WHERE empire_id=$1 AND weakness_charges>0', [empireId]
  );
  return result.rowCount > 0;
}
