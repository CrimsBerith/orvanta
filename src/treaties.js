/**
 * Plan item Y2: what a player's running treaties change elsewhere. Kept apart from src/diplomacy.js so the trade
 * and market code can read treaties without loading the envoy code.
 */
import { TARIFF_DISCOUNT } from './diplomacy-engine.js';

/** The running treaty type with each NPC, keyed by NPC handle. */
export async function activeTreaties(client, empireId) {
  if (!empireId) return new Map();
  const rows = await client.query(
    "SELECT npc_handle,treaty_type FROM diplomacy_treaties WHERE empire_id=$1 AND status='active' AND ends_at>now()", [empireId]
  );
  return new Map(rows.rows.map((row) => [row.npc_handle, row.treaty_type]));
}

/** The extra market discount a Tariff Concord with this NPC gives, or 0. */
export function treatyMarketDiscount(treaties, handle) {
  return handle && treaties.get(handle) === 'tariff_concord' ? TARIFF_DISCOUNT : 0;
}

/** Whether a Quiet Lanes Accord covers a route that touches one of these NPCs' markets. */
export function treatySafeLane(treaties, ...handles) {
  return handles.some((handle) => handle && treaties.get(handle) === 'quiet_lanes');
}
