/**
 * What a resolved PvE battle leaves behind, shared by NPC contracts and pirate raids: surviving ships go home,
 * loot goes into storage with any overflow kept as a claim, and destroyed ships leave a wreckage field.
 */
import { HttpError } from './errors.js';
import { COMBAT_SHIPS } from './combat-engine.js';
import { applyResourceGrant, RESOURCE_KEYS } from './economy.js';
import { calculateWreckageFromLosses } from './wreckage-engine.js';
import { createWreckageField } from './wreckage.js';

const CLAIM_SOURCES = Object.freeze({
  npc_pve_reward_claims: 'mission_id',
  pirate_raid_reward_claims: 'raid_id',
  trade_reward_claims: 'convoy_id'
});

/** Wreckage drifts one way from the battle: east, west, north or south. */
const DRIFT_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function scaledRewards(rewards, factor) {
  return Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.max(0, Math.floor(Number(rewards?.[key] || 0) * factor))]));
}

/** Takes the fleet and its plasma off a settled, locked planet before a PvE launch, or explains what is missing. */
export async function reserveFleet(client, { empireId, planet, manifest, fuelCost }) {
  const inventory = await client.query(
    `SELECT ship_key,quantity FROM ship_inventory
      WHERE empire_id=$1 AND planet_id=$2 AND ship_key=ANY($3::text[]) FOR UPDATE`,
    [empireId, planet.id, Object.keys(manifest)]
  );
  const counts = Object.fromEntries(inventory.rows.map((row) => [row.ship_key, Number(row.quantity)]));
  for (const [shipKey, quantity] of Object.entries(manifest)) {
    if ((counts[shipKey] || 0) < quantity) {
      throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${COMBAT_SHIPS[shipKey].name} ships at this planet.`, { shipKey, available: counts[shipKey] || 0, requested: quantity });
    }
  }
  if (Number(planet.plasma) < fuelCost) {
    throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for the outbound and return journey.', { fuelCost });
  }
  for (const [shipKey, quantity] of Object.entries(manifest)) {
    await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [empireId, planet.id, shipKey, quantity]);
  }
  await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [planet.id, fuelCost]);
}

export async function addShips(client, empireId, planetId, manifest) {
  for (const [shipKey, quantity] of Object.entries(manifest || {})) {
    const amount = Math.max(0, Math.floor(Number(quantity) || 0));
    if (!amount) continue;
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, shipKey, amount]
    );
  }
}

/** Puts loot on a settled planet; what does not fit becomes one claim for the source. */
export async function grantLoot(client, { planet, reward, claimTable, sourceId, userId }) {
  const sourceColumn = CLAIM_SOURCES[claimTable];
  if (!sourceColumn) throw new TypeError(`Unsupported claim table: ${claimTable}`);
  const granted = applyResourceGrant(planet, reward);
  const overflowTotal = Object.values(granted.overflow).reduce((sum, value) => sum + Number(value), 0);
  await client.query(
    'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
    [planet.id, granted.resources.metal, granted.resources.nanite, granted.resources.plasma, granted.resources.data]
  );
  let rewardClaimId = null;
  if (overflowTotal > 0) {
    const claim = await client.query(
      `INSERT INTO ${claimTable}(${sourceColumn},user_id,preferred_planet_id,metal,nanite,plasma,data)
       VALUES($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT(${sourceColumn}) DO NOTHING RETURNING id`,
      [sourceId, userId, planet.id, granted.overflow.metal, granted.overflow.nanite, granted.overflow.plasma, granted.overflow.data]
    );
    rewardClaimId = claim.rows[0]?.id || null;
  }
  return { overflow: granted.overflow, overflowTotal, rewardClaimId };
}

/**
 * Leaves the ships both sides lost as wreckage in the charted system nearest the battle point, `distance`
 * systems from the planet in a direction drawn from the seed. It never adds systems to the map.
 */
export async function dropBattleWreckage(client, { sourceType, sourceId, planet, distance, seed, losses, enemyLosses }) {
  const combinedLosses = {};
  for (const side of [losses, enemyLosses]) {
    for (const [key, value] of Object.entries(side || {})) combinedLosses[key] = (combinedLosses[key] || 0) + Number(value || 0);
  }
  const wreckage = calculateWreckageFromLosses({ shipLosses: combinedLosses });
  if (wreckage.metal + wreckage.nanite + wreckage.plasma <= 0) return { wreckage, wreckageFieldId: null };
  const offset = Math.max(1, Number(distance) || 1);
  const [dx, dy] = DRIFT_DIRECTIONS[Math.abs(Number(seed) || 0) % DRIFT_DIRECTIONS.length];
  const targetX = Number(planet.system_x) + dx * offset;
  const targetY = Number(planet.system_y) + dy * offset;
  const nearest = await client.query(
    `SELECT system_x,system_y FROM galaxy_systems
      ORDER BY abs(system_x-$1)+abs(system_y-$2),system_x,system_y LIMIT 1`,
    [targetX, targetY]
  );
  const field = await createWreckageField(client, {
    sourceType, sourceId, planetId: null,
    systemX: nearest.rowCount ? Number(nearest.rows[0].system_x) : Number(planet.system_x),
    systemY: nearest.rowCount ? Number(nearest.rows[0].system_y) : Number(planet.system_y),
    metal: wreckage.metal, nanite: wreckage.nanite, plasma: wreckage.plasma
  });
  return { wreckage, wreckageFieldId: field?.id || null };
}
