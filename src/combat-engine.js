import { HttpError } from './errors.js';
import { DEFENSE_STRUCTURES, validateDefenseManifest } from './defense-catalog.js';
import { SHIPS } from './catalog.js';
import { calculateWreckageFromLosses, planSalvageReservation } from './wreckage-engine.js';
import { PLUNDER_RATE, isProtected } from './protection.js';

// v0.6 combat values are server-owned balance data, not client input.
// Combat reads the single ship catalog; this name stays for the modules that import it.
export const COMBAT_SHIPS = SHIPS;

const MAX_SHIPS_PER_TYPE = 500;
const MAX_FLEET_SIZE = 1000;
const MAX_ROUNDS = 6;

export function validateFleetManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'INVALID_FLEET', 'Ships must be an object keyed by ship type.');
  }
  const manifest = {};
  let total = 0;
  let totalAttack = 0;
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.hasOwn(COMBAT_SHIPS, key)) throw new HttpError(400, 'UNKNOWN_SHIP', `Unknown ship type: ${key}.`);
    if (COMBAT_SHIPS[key].civilian) throw new HttpError(400, 'CIVILIAN_SHIP', `${COMBAT_SHIPS[key].name} cannot join a fleet.`);
    if (!Number.isSafeInteger(raw) || raw < 0 || raw > MAX_SHIPS_PER_TYPE) {
      throw new HttpError(400, 'INVALID_SHIP_COUNT', `Ship count for ${key} must be an integer between 0 and ${MAX_SHIPS_PER_TYPE}.`);
    }
    if (raw > 0) {
      manifest[key] = raw;
      total += raw;
      totalAttack += raw * COMBAT_SHIPS[key].attack;
    }
  }
  if (total < 1 || total > MAX_FLEET_SIZE) {
    throw new HttpError(400, 'INVALID_FLEET_SIZE', `Fleet must contain 1–${MAX_FLEET_SIZE} ships.`);
  }
  if (totalAttack <= 0) throw new HttpError(400, 'NO_COMBAT_SHIPS', 'Include at least one combat-capable ship.');
  return { manifest, total, totalAttack };
}

export function selectDefenderFleet(manifest) {
  const engaged = {};
  const reserve = {};
  const entries = Object.entries(manifest || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([key]) => Object.hasOwn(COMBAT_SHIPS, key) && !COMBAT_SHIPS[key].civilian)
    .map(([key, raw]) => [key, Math.max(0, Math.floor(Number(raw) || 0))]);

  // Deploy proportionally by round-robin instead of letting the alphabetically
  // first ship class consume the whole 1,000-ship defender cap.
  let remaining = MAX_FLEET_SIZE;
  let cursor = 0;
  while (remaining > 0 && entries.length > 0) {
    let checked = 0;
    let deployed = false;
    while (checked < entries.length) {
      const index = cursor;
      cursor = (cursor + 1) % entries.length;
      checked += 1;
      const [key, quantity] = entries[index];
      const current = engaged[key] || 0;
      if (current >= Math.min(quantity, MAX_SHIPS_PER_TYPE)) continue;
      engaged[key] = current + 1;
      remaining -= 1;
      deployed = true;
      break;
    }
    if (!deployed) break;
  }

  for (const [key, raw] of Object.entries(manifest || {})) {
    if (!Object.hasOwn(COMBAT_SHIPS, key)) {
      reserve[key] = Math.max(0, Math.floor(Number(raw) || 0));
      continue;
    }
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    const take = engaged[key] || 0;
    if (quantity > take) reserve[key] = quantity - take;
  }
  return { engaged, reserve };
}

export function calculateFleetTravel(distance, manifest) {
  const rawDistance = Number(distance);
  const safeDistance = Math.max(1, rawDistance);
  if (!Number.isFinite(rawDistance) || rawDistance < 0 || safeDistance > 40) {
    throw new HttpError(400, 'TARGET_OUT_OF_RANGE', 'Target must be between 1 and 40 coordinate steps away.');
  }
  const ships = Object.entries(manifest).filter(([, quantity]) => quantity > 0);
  const slowestSpeed = Math.min(...ships.map(([key]) => COMBAT_SHIPS[key].speed));
  const fuelPerDistance = ships.reduce((sum, [key, quantity]) => sum + quantity * COMBAT_SHIPS[key].fuel, 0);
  const flightSeconds = Math.max(90, Math.ceil(90 + safeDistance * 5400 / slowestSpeed));
  const fuelCost = Math.max(1, Math.ceil(safeDistance * fuelPerDistance));
  return { distance: safeDistance, slowestSpeed, flightSeconds, fuelCost };
}

function createRandom(seed) {
  let state = (Number(seed) >>> 0) || 0x6d2b79f5;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0x100000000;
  };
}

function createUnits(manifest, definitions = COMBAT_SHIPS) {
  const units = [];
  for (const [key, quantity] of Object.entries(manifest || {})) {
    const stats = definitions[key];
    if (!stats || !Number.isInteger(quantity) || quantity <= 0) continue;
    for (let i = 0; i < quantity; i += 1) units.push({ shipKey: key, hp: stats.hull, shield: stats.shield });
  }
  return units;
}

function countUnits(units) {
  const result = {};
  for (const unit of units) result[unit.shipKey] = (result[unit.shipKey] || 0) + 1;
  return result;
}

function totalStrength(units) {
  return units.reduce((sum, unit) => sum + unit.hp + unit.shield, 0);
}

function applyDamage(target, damage) {
  const shieldDamage = Math.min(target.shield, damage);
  target.shield -= shieldDamage;
  target.hp = Math.max(0, target.hp - (damage - shieldDamage));
}

/** Role triangle: a ship hits the role it is built to hunt harder. Structures have no counters. */
export function counterMultiplier(shooterKey, targetKey) {
  return Number(COMBAT_SHIPS[shooterKey]?.counters?.[targetKey]) || 1;
}

function assignRoundDamage(shooters, startOfRoundTargets, rng, attackBonus) {
  const damageByTarget = new Map();
  if (!startOfRoundTargets.length) return damageByTarget;
  for (const shooter of shooters) {
    // Every unit alive at round start fires, even if it is destroyed by the
    // opposing volley. Targets are also selected from the round-start snapshot.
    const target = startOfRoundTargets[Math.floor(rng() * startOfRoundTargets.length)];
    const shooterStats = COMBAT_SHIPS[shooter.shipKey] || DEFENSE_STRUCTURES[shooter.shipKey];
    const base = Number(shooterStats?.attack || 0);
    if (base <= 0) continue;
    const variance = 0.90 + rng() * 0.20;
    const damage = Math.max(1, Math.round(base * counterMultiplier(shooter.shipKey, target.shipKey) * (1 + attackBonus) * variance));
    damageByTarget.set(target, (damageByTarget.get(target) || 0) + damage);
  }
  return damageByTarget;
}

function applyRoundDamage(targets, damageByTarget) {
  for (const target of targets) {
    const damage = damageByTarget.get(target) || 0;
    if (damage > 0) applyDamage(target, damage);
  }
}

export function simulateBattle({ attackerShips, defenderShips, defenderStructures = {}, seed, attackerBonus = 0 }) {
  const attackerManifest = validateFleetManifest(attackerShips).manifest;
  const defenderManifest = defenderShips && Object.keys(defenderShips).length
    ? validateFleetManifest(defenderShips).manifest
    : {};
  let structureManifest;
  try { structureManifest = validateDefenseManifest(defenderStructures, { maxTotal: 2000 }); }
  catch (error) { throw new HttpError(400, 'INVALID_DEFENSE_MANIFEST', error.message); }
  const bonus = Math.max(0, Math.min(0.05, Number(attackerBonus) || 0));
  const attacker = createUnits(attackerManifest);
  const defender = [...createUnits(defenderManifest), ...createUnits(structureManifest, DEFENSE_STRUCTURES)];
  const rng = createRandom(seed);
  let rounds = 0;

  while (rounds < MAX_ROUNDS && attacker.some((u) => u.hp > 0) && defender.some((u) => u.hp > 0)) {
    rounds += 1;
    const attackerSnapshot = attacker.filter((u) => u.hp > 0);
    const defenderSnapshot = defender.filter((u) => u.hp > 0);
    // Both sides fire from one round-start snapshot; volleys are applied simultaneously.
    const attackerDamage = assignRoundDamage(attackerSnapshot, defenderSnapshot, rng, bonus);
    const defenderDamage = assignRoundDamage(defenderSnapshot, attackerSnapshot, rng, 0);
    applyRoundDamage(defenderSnapshot, attackerDamage);
    applyRoundDamage(attackerSnapshot, defenderDamage);
    for (const unit of attacker) if (unit.hp > 0) { const maxShield = COMBAT_SHIPS[unit.shipKey].shield; unit.shield = Math.min(maxShield, unit.shield + Math.floor(maxShield * 0.05)); }
    for (const unit of defender) if (unit.hp > 0) { const maxShield = (COMBAT_SHIPS[unit.shipKey] || DEFENSE_STRUCTURES[unit.shipKey]).shield; unit.shield = Math.min(maxShield, unit.shield + Math.floor(maxShield * 0.05)); }
  }

  const attackerSurvivors = attacker.filter((u) => u.hp > 0);
  const defenderSurvivors = defender.filter((u) => u.hp > 0);
  const attackerLeft = countUnits(attackerSurvivors);
  const defenderLeftAll = countUnits(defenderSurvivors);
  const defenderLeft = Object.fromEntries(Object.entries(defenderLeftAll).filter(([key]) => Object.hasOwn(COMBAT_SHIPS, key)));
  const defenderStructuresLeft = Object.fromEntries(Object.entries(defenderLeftAll).filter(([key]) => Object.hasOwn(DEFENSE_STRUCTURES, key)));
  const attackerLosses = {};
  const defenderLosses = {};
  const defenderStructureLosses = {};
  for (const [key, quantity] of Object.entries(attackerManifest)) attackerLosses[key] = quantity - (attackerLeft[key] || 0);
  for (const [key, quantity] of Object.entries(defenderManifest)) defenderLosses[key] = quantity - (defenderLeft[key] || 0);
  for (const [key, quantity] of Object.entries(structureManifest)) defenderStructureLosses[key] = quantity - (defenderStructuresLeft[key] || 0);

  let outcome;
  if (!defenderSurvivors.length && attackerSurvivors.length) outcome = 'attacker_won';
  else if (!attackerSurvivors.length && defenderSurvivors.length) outcome = 'defender_won';
  else if (!attackerSurvivors.length && !defenderSurvivors.length) outcome = 'mutual_destruction';
  else {
    const a = totalStrength(attackerSurvivors);
    const d = totalStrength(defenderSurvivors);
    const relative = Math.abs(a - d) / Math.max(1, a + d);
    outcome = relative < 0.05 ? 'draw' : a > d ? 'attacker_won' : 'defender_won';
  }

  return {
    outcome, rounds,
    attackerSurvivors: attackerLeft,
    defenderSurvivors: defenderLeft,
    defenderStructuresSurvivors: defenderStructuresLeft,
    attackerLosses,
    defenderLosses,
    defenderStructureLosses,
    attackerSurvivorCount: attackerSurvivors.length,
    defenderSurvivorCount: defenderSurvivors.length,
    attackerStrengthRemaining: totalStrength(attackerSurvivors),
    defenderStrengthRemaining: totalStrength(defenderSurvivors),
    attackerBonus: bonus
  };
}

export function calculateBattleCargo({ defenderResources, attackerSurvivors, attackerLosses, defenderLosses, plunderShare = PLUNDER_RATE }) {
  const survivors = attackerSurvivors || {};
  let cargoCapacity = Object.entries(survivors).reduce((sum, [key, count]) => sum + (COMBAT_SHIPS[key]?.cargo || 0) * count, 0);
  const cargo = { metal: 0, nanite: 0, plasma: 0, data: 0 };
  const plunder = { metal: 0, nanite: 0, plasma: 0, data: 0 };

  // At most 10% of each stored resource can be plundered, 5% in the defender's soft period. Cargo space is also required.
  const share = Math.max(0, Math.min(PLUNDER_RATE, Number(plunderShare) || 0));
  for (const resource of ['metal', 'nanite', 'plasma', 'data']) {
    const stored = Math.max(0, Number(defenderResources?.[resource] || 0));
    const available = Math.floor(stored * share);
    const amount = Math.min(available, cargoCapacity);
    plunder[resource] = amount;
    cargo[resource] += amount;
    cargoCapacity -= amount;
  }

  const destroyed = { ...attackerLosses };
  for (const [key, count] of Object.entries(defenderLosses || {})) destroyed[key] = (destroyed[key] || 0) + count;
  const wreckage = calculateWreckageFromLosses({ shipLosses: destroyed });
  const wayfarerCount = Number(survivors.wayfarer || 0);
  const salvageCapacity = wayfarerCount > 0 ? Math.min(cargoCapacity, wayfarerCount * 200) : 0;
  const reserved = planSalvageReservation({
    availableMetal: wreckage.metal, availableNanite: wreckage.nanite, availablePlasma: wreckage.plasma, cargoCapacity: salvageCapacity
  });
  const salvaged = { metal: reserved.metal, nanite: reserved.nanite, plasma: reserved.plasma };
  cargo.metal += salvaged.metal;
  cargo.nanite += salvaged.nanite;
  cargo.plasma += salvaged.plasma;
  return { cargo, plunder, wreckage, salvaged, cargoCapacityUsed: Object.values(cargo).reduce((sum, value) => sum + value, 0) };
}

export function calculatePvpEligibility({ attackerScore, defenderScore, defenderProtectionUntil, now = new Date(), sameAlliance = false, attackerInPeace = false, defenderInPeace = false }) {
  const attacker = Math.max(1, Number(attackerScore) || 1);
  const defender = Math.max(1, Number(defenderScore) || 1);
  if (sameAlliance) return { allowed: false, reason: 'ALLIED_TARGET' };
  // Peace mode (plan item E6): an empire in peace neither attacks nor is attacked.
  if (attackerInPeace) return { allowed: false, reason: 'ATTACKER_IN_PEACE' };
  if (defenderInPeace) return { allowed: false, reason: 'TARGET_IN_PEACE' };
  // Protection ends at 7 days or once the defender outgrows it (plan item E3).
  if (isProtected({ protectionUntil: defenderProtectionUntil, powerScore: defender, now })) return { allowed: false, reason: 'NEW_PLAYER_PROTECTION' };
  if (attacker > defender * 3) return { allowed: false, reason: 'TARGET_TOO_WEAK' };
  if (defender > attacker * 3) return { allowed: false, reason: 'TARGET_TOO_STRONG' };
  return { allowed: true, reason: null };
}
