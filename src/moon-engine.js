import { SHIPS } from './catalog.js';
import {
  moonCreationChancePercent, moonDiameterFromDebris,
  moonDestructionChancePercent, deathStarLossChancePercent
} from './planet-fields.js';

/** Sum the cargo hold of a validated fleet manifest, in resource units. */
export function calculateFleetCargoCapacity(manifest = {}) {
  return Object.entries(manifest).reduce((total, [shipKey, rawQuantity]) => {
    const quantity = Number(rawQuantity);
    const perShip = Number(SHIPS[shipKey]?.cargo || 0);
    if (!Number.isSafeInteger(quantity) || quantity < 0 || !perShip) return total;
    return total + perShip * quantity;
  }, 0);
}

/** Seed-derived moon formation: chance roll is 0–99 and diameter roll is 0–10. */
export function resolveMoonCreation({ metalAndNaniteDebris, seed }) {
  const debris = Math.max(0, Number(metalAndNaniteDebris) || 0);
  let value;
  try { value = BigInt(String(seed)); } catch { value = 0n; }
  if (value < 0n) value = -value;
  const chancePercent = moonCreationChancePercent(debris);
  const chanceRoll = Number(value % 100n);
  const sizeRoll = Number((value / 100n) % 11n);
  const created = chancePercent > 0 && chanceRoll < chancePercent;
  return {
    eligibleDebris: debris,
    chancePercent,
    chanceRoll,
    sizeRoll,
    created,
    diameterKm: created ? moonDiameterFromDebris(debris, sizeRoll) : null
  };
}

/** Resolve the two independent seeded rolls after a Moon Destruction battle is won. */
export function resolveMoonDestructionAttempt({ moonDiameterKm, survivingDeathStars, seed, survivorManifest = {} }) {
  let value;
  try { value = BigInt(String(seed ?? 0)); } catch { value = 0n; }
  if (value < 0n) value = -value;

  const deathStars = Math.max(0, Math.floor(Number(survivingDeathStars) || 0));
  const attempted = deathStars > 0;
  const destructionChance = attempted
    ? moonDestructionChancePercent(moonDiameterKm, deathStars)
    : 0;
  const destructionRoll = attempted ? Number(value % 100n) : null;
  const attackerFleetLossChance = attempted ? deathStarLossChancePercent(moonDiameterKm) : 0;
  const attackerFleetLossRoll = attempted ? Number((value / 100n) % 100n) : null;
  const moonDestroyed = attempted && destructionRoll < destructionChance;
  const attackerFleetDestroyed = attempted && attackerFleetLossRoll < attackerFleetLossChance;

  return {
    attempted,
    destructionChance,
    destructionRoll,
    moonDestroyed,
    attackerFleetLossChance,
    attackerFleetLossRoll,
    attackerFleetDestroyed,
    returningShips: attackerFleetDestroyed ? {} : { ...survivorManifest }
  };
}

/** A single planet can form at most one moon. The battle report id makes the origin auditable. */
export async function createMoonFromBattle(client, { planet, battleId, debris, seed }) {
  const outcome = resolveMoonCreation({ metalAndNaniteDebris: debris, seed });
  if (!outcome.created) return { ...outcome, reason: outcome.chancePercent < 1 ? 'DEBRIS_BELOW_THRESHOLD' : 'ROLL_FAILED' };

  const existing = await client.query('SELECT id FROM moons WHERE planet_id=$1', [planet.id]);
  if (existing.rowCount) return { ...outcome, created: false, diameterKm: null, reason: 'MOON_ALREADY_EXISTS' };

  const name = `${String(planet.name || 'Planet').slice(0, 25)} Moon`;
  const inserted = await client.query(
    `INSERT INTO moons(planet_id,empire_id,name,diameter_km,created_by_battle_id)
     VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(planet_id) DO NOTHING
     RETURNING id,name,diameter_km`,
    [planet.id, planet.defender_empire_id, name, outcome.diameterKm, battleId]
  );
  if (!inserted.rowCount) return { ...outcome, created: false, diameterKm: null, reason: 'MOON_ALREADY_EXISTS' };
  return { ...outcome, reason: 'FORMED', moon: inserted.rows[0] };
}


/**
 * A Sensor Phalanx only reveals movements visible from the scanned planet.
 * Deployments are destination-visible while outbound; all returning fleets
 * are visible only at their original planet. Moon-to-moon traffic has no
 * planet endpoint and is therefore never visible.
 */
export function isPhalanxMovementVisible(movement, scannedPlanetId) {
  const origin = movement.originPlanetId ?? movement.origin_planet_id ?? null;
  const target = movement.targetPlanetId ?? movement.target_planet_id ?? null;
  const type = movement.missionType ?? movement.mission_type ?? '';
  if (!scannedPlanetId) return false;
  if (type === 'deployment' && (movement.recalledAt ?? movement.recalled_at)) return false;
  if (movement.status === 'returning') return Boolean(origin && origin === scannedPlanetId);
  if (movement.status !== 'outbound') return false;
  if (type === 'deployment') return Boolean(target && target === scannedPlanetId);
  return Boolean((origin && origin === scannedPlanetId) || (target && target === scannedPlanetId));
}
