/**
 * OGame-inspired planetary fields, orbital positions and moon rules.
 *
 * Mechanics sources:
 * - Official OGame US forum colonisation guide (position ranges, size/field formula, temperatures).
 * - OGame Formula Thread v3 (Terraformer and Lunar Base field formulas, sensor range, moon destruction).
 * - OGame community Moon Guide (moon chance, moon-size roll, moon facilities, phalanx and gate behaviour).
 *
 * Values are server-side rules. UI must display these results, never calculate them independently.
 */

export const SYSTEM_SLOTS = 15;
export const PLANET_SIZE_RANGES = Object.freeze({
  1: Object.freeze({ fieldsMin: 96, fieldsMax: 172, tempMin: 220, tempMax: 260 }),
  2: Object.freeze({ fieldsMin: 104, fieldsMax: 176, tempMin: 170, tempMax: 210 }),
  3: Object.freeze({ fieldsMin: 112, fieldsMax: 182, tempMin: 120, tempMax: 160 }),
  4: Object.freeze({ fieldsMin: 118, fieldsMax: 208, tempMin: 70, tempMax: 110 }),
  5: Object.freeze({ fieldsMin: 133, fieldsMax: 232, tempMin: 60, tempMax: 100 }),
  6: Object.freeze({ fieldsMin: 146, fieldsMax: 242, tempMin: 50, tempMax: 90 }),
  7: Object.freeze({ fieldsMin: 152, fieldsMax: 248, tempMin: 40, tempMax: 80 }),
  8: Object.freeze({ fieldsMin: 156, fieldsMax: 252, tempMin: 30, tempMax: 70 }),
  9: Object.freeze({ fieldsMin: 150, fieldsMax: 246, tempMin: 20, tempMax: 60 }),
  10: Object.freeze({ fieldsMin: 142, fieldsMax: 232, tempMin: 10, tempMax: 50 }),
  11: Object.freeze({ fieldsMin: 136, fieldsMax: 210, tempMin: 0, tempMax: 40 }),
  12: Object.freeze({ fieldsMin: 125, fieldsMax: 186, tempMin: -10, tempMax: 30 }),
  13: Object.freeze({ fieldsMin: 114, fieldsMax: 172, tempMin: -50, tempMax: -10 }),
  14: Object.freeze({ fieldsMin: 100, fieldsMax: 168, tempMin: -90, tempMax: -50 }),
  15: Object.freeze({ fieldsMin: 90, fieldsMax: 164, tempMin: -130, tempMax: -90 })
});

function coordinateHash(systemX, systemY, slot, salt = 0) {
  let hash = 2166136261;
  for (const value of [systemX, systemY, slot, salt]) {
    const number = Math.floor(Number(value) || 0);
    hash ^= number & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= (number >>> 16) & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function rangeValue(hash, min, max) {
  return min + (hash % (max - min + 1));
}

const ATMOSPHERE_OPTIONS = Object.freeze({
  volcanic: Object.freeze(['corrosive', 'dense', 'thin']),
  oceanic: Object.freeze(['breathable', 'dense', 'thin']),
  glacial: Object.freeze(['thin', 'vacuum', 'breathable']),
  arid: Object.freeze(['thin', 'breathable', 'dense']),
  terran: Object.freeze(['breathable', 'thin', 'dense']),
  exotic: Object.freeze(['corrosive', 'vacuum', 'dense'])
});
const ATMOSPHERE_TOXICITY_RANGES = Object.freeze({
  breathable: Object.freeze([0, 15]), thin: Object.freeze([5, 35]),
  dense: Object.freeze([10, 40]), corrosive: Object.freeze([45, 80]), vacuum: Object.freeze([0, 5])
});
function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

/** Deterministic environmental profile; affinity uses basis points (10,000 = neutral). */
export function generatePlanetEnvironment(systemX, systemY, slot, { seed = 0, planetType = 'terran' } = {}) {
  const position = assertSystemSlot(slot);
  const type = Object.hasOwn(ATMOSPHERE_OPTIONS, planetType) ? planetType : 'terran';
  const atmospheres = ATMOSPHERE_OPTIONS[type];
  const atmosphereType = atmospheres[coordinateHash(systemX, systemY, position, seed + 2) % atmospheres.length];
  const toxicityRange = ATMOSPHERE_TOXICITY_RANGES[atmosphereType];
  const affinity = (salt) => rangeValue(coordinateHash(systemX, systemY, position, seed + salt), 9700, 10300);
  return {
    gravityMilliG: rangeValue(coordinateHash(systemX, systemY, position, seed + 3), 700, 1300),
    atmosphereType,
    toxicityIndex: rangeValue(coordinateHash(systemX, systemY, position, seed + 4), toxicityRange[0], toxicityRange[1]),
    usableAreaPercent: rangeValue(coordinateHash(systemX, systemY, position, seed + 5), 40, 90),
    resourceAffinityBp: { metal: affinity(6), nanite: affinity(7), plasma: affinity(8), data: affinity(9) }
  };
}

/** Environmental effects are intentionally bounded; missing/legacy data remains neutral. */
export function planetEnvironmentFactors(environment) {
  if (!environment || typeof environment !== 'object') return { habitabilityMultiplier: 1, populationGrowthMultiplier: 1 };
  const gravity = Math.max(500, Math.min(2000, finiteOr(environment.gravityMilliG, 1000)));
  const toxicity = Math.max(0, Math.min(100, finiteOr(environment.toxicityIndex, 0)));
  const area = Math.max(20, Math.min(100, finiteOr(environment.usableAreaPercent, 100)));
  const atmosphereFactors = { breathable: 1, thin: 0.99, dense: 0.985, corrosive: 0.95, vacuum: 0.95 };
  const atmosphere = atmosphereFactors[environment.atmosphereType] ?? 1;
  const gravityFactor = 1 - Math.min(500, Math.abs(gravity - 1000)) / 500 * 0.015;
  const areaFactor = 0.985 + ((area - 20) / 80) * 0.015;
  const toxicityFactor = 1 - toxicity * 0.0003;
  const habitability = Math.max(0.85, Math.min(1, gravityFactor * areaFactor * atmosphere * toxicityFactor));
  const value = Number(habitability.toFixed(4));
  return { habitabilityMultiplier: value, populationGrowthMultiplier: value };
}

/** Bounded resource affinity in basis points; malformed profiles remain neutral. */
export function resourceAffinityMultiplier(environment, resource) {
  if (!environment || typeof environment !== 'object') return 1;
  const value = finiteOr(environment.resourceAffinityBp?.[resource], 10000);
  return Math.max(0.95, Math.min(1.05, value / 10000));
}

export function assertSystemSlot(slot) {
  const value = Number(slot);
  if (!Number.isInteger(value) || value < 1 || value > SYSTEM_SLOTS) {
    throw new RangeError(`Planet slot must be an integer from 1 to ${SYSTEM_SLOTS}.`);
  }
  return value;
}

/** Generates a stable planet profile from coordinates, so previews and server creation agree. */
export function generatePlanetProfile(systemX, systemY, slot, { diameterMultiplier = 1, seed = 0, planetType = 'terran' } = {}) {
  const position = assertSystemSlot(slot);
  const range = PLANET_SIZE_RANGES[position];
  const fields = rangeValue(coordinateHash(systemX, systemY, position, seed), range.fieldsMin, range.fieldsMax);
  // Pick the largest whole-kilometre diameter whose derived field count is exactly the rolled field count.
  const baseDiameterKm = Math.ceil(Math.sqrt(fields + 1) * 1000) - 1;
  const diameterKm = Math.max(1, Math.floor(baseDiameterKm * Number(diameterMultiplier || 1)));
  const temperature = rangeValue(coordinateHash(systemX, systemY, position, seed + 1), range.tempMin, range.tempMax);
  const environment = generatePlanetEnvironment(systemX, systemY, position, { seed, planetType });
  return {
    slot: position,
    diameterKm,
    baseFields: planetFieldsFromDiameter(diameterKm),
    temperature,
    slotBonuses: planetSlotBonuses(position),
    plasmaTemperatureMultiplier: plasmaTemperatureMultiplier(temperature),
    environment
  };
}

/** OGame Deuterium-synthesizer analogue: cold planets have higher Plasma output. */
export function plasmaTemperatureMultiplier(maxTemperatureC) {
  const temperature = Number(maxTemperatureC);
  if (!Number.isFinite(temperature)) return 1.2;
  return Number(Math.max(0.1, 1.36 - 0.004 * temperature).toFixed(4));
}

/** Official OGame orbital specialisation: inner slots favour Nanite; positions 6–10 favour Metal. */
export function planetSlotBonuses(slot) {
  const position = assertSystemSlot(slot);
  const nanite = ({ 1: 1.40, 2: 1.30, 3: 1.20 })[position] || 1;
  const metal = ({ 6: 1.17, 7: 1.23, 8: 1.35, 9: 1.23, 10: 1.17 })[position] || 1;
  return { metal, nanite };
}

/** OGame's field formula: floor((diameter in km / 1000)^2). */
export function planetFieldsFromDiameter(diameterKm) {
  const diameter = Number(diameterKm);
  if (!Number.isFinite(diameter) || diameter <= 0) return 0;
  return Math.floor(Math.pow(diameter / 1000, 2));
}

/** Each Terraformer level grants 5 fields plus one additional field every second level. */
export function terraformerFieldBonus(level) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  return safeLevel * 5 + Math.floor(safeLevel / 2);
}

export function planetFieldCapacity({ diameterKm, terraformerLevel = 0, bonusFields = 0 }) {
  return planetFieldsFromDiameter(diameterKm) + terraformerFieldBonus(terraformerLevel) + Math.max(0, Math.floor(Number(bonusFields) || 0));
}

export function buildingFieldsUsed(levels = {}) {
  return Object.values(levels).reduce((total, value) => total + Math.max(0, Math.floor(Number(value) || 0)), 0);
}

/**
 * Validates queued construction in order. Each building level reserves one field immediately;
 * Terraformer fields become available only after that Terraformer job completes.
 */
export function validatePlanetBuildFields({ diameterKm, levels = {}, queue = [], buildingKey, targetLevel, bonusFields = 0 }) {
  const current = { ...levels };
  let used = buildingFieldsUsed(current);
  let capacity = planetFieldCapacity({ diameterKm, terraformerLevel: current.terraformer || 0, bonusFields });
  const reservations = [];
  for (const job of queue) {
    if (used + 1 > capacity) {
      return { ok: false, reason: 'existing_queue_overcommits_fields', capacity, used, reservations };
    }
    used += 1;
    current[job.building_key] = Number(job.target_level);
    if (job.building_key === 'terraformer') {
      capacity = planetFieldCapacity({ diameterKm, terraformerLevel: current.terraformer, bonusFields });
    }
    reservations.push({ key: job.building_key, targetLevel: Number(job.target_level), capacity, used });
  }
  if (used + 1 > capacity) {
    return { ok: false, reason: 'planet_fields_full', capacity, used, required: used + 1, reservations };
  }
  return { ok: true, capacity, used, required: used + 1, availableAfterBuild: capacity - used - 1, reservations };
}

/** Position access opens progressively with Astrophysics: 4–12, 3–13, 2–14, then 1–15. */
export function astrophysicsSlotRange(level) {
  const value = Math.max(0, Math.floor(Number(level) || 0));
  if (value >= 8) return { min: 1, max: 15 };
  if (value >= 6) return { min: 2, max: 14 };
  if (value >= 4) return { min: 3, max: 13 };
  if (value >= 1) return { min: 4, max: 12 };
  return { min: null, max: null };
}

export function canColonizeSlot(slot, astrophysicsLevel) {
  const position = Number(slot);
  if (!Number.isInteger(position) || position < 1 || position > SYSTEM_SLOTS) return false;
  const range = astrophysicsSlotRange(astrophysicsLevel);
  return range.min !== null && position >= range.min && position <= range.max;
}

/** Astrophysics level 1 opens the first colony; every two further levels open another. */
export function astrophysicsColonyRights(level) {
  const value = Math.max(0, Math.floor(Number(level) || 0));
  return value < 1 ? 0 : Math.floor((value + 1) / 2);
}

/** OGame moon chance from a battle: 1% per complete 100,000 metal+Nanite debris, capped at 20%. */
export function moonCreationChancePercent(metalAndNaniteDebris) {
  const debris = Math.max(0, Number(metalAndNaniteDebris) || 0);
  return Math.min(20, Math.floor(debris / 100_000));
}

/**
 * OGame community-tested size roll:
 * diameter = floor(1000 * sqrt(10 + X + 300*p0)), X uniformly 0..10,
 * p0 = min(debris / 100,000, 20) / 100.
 */
export function moonDiameterFromDebris(metalAndNaniteDebris, sizeRoll = 5) {
  const debris = Math.max(0, Number(metalAndNaniteDebris) || 0);
  const roll = Math.max(0, Math.min(10, Math.floor(Number(sizeRoll) || 0)));
  const p0 = Math.min(debris / 100_000, 20) / 100;
  if (p0 < 0.01) return 0;
  return Math.floor(1000 * Math.sqrt(10 + roll + 300 * p0));
}

/** Moon fields are opened only by Lunar Base; moon diameter does not impose a field ceiling. */
export function moonFieldCapacity(_diameterKm, lunarBaseLevel) {
  // OGame moons have no diameter-derived field ceiling. Lunar Base alone opens 3 fields per level.
  return 1 + 3 * Math.max(0, Math.floor(Number(lunarBaseLevel) || 0));
}

export function moonDestructionChancePercent(diameterKm, deathStarCount) {
  const diameter = Math.max(0, Number(diameterKm) || 0);
  const ships = Math.max(0, Number(deathStarCount) || 0);
  if (!diameter || !ships) return 0;
  return Math.max(0, Math.min(100, (100 - Math.sqrt(diameter)) * Math.sqrt(ships)));
}

export function deathStarLossChancePercent(diameterKm) {
  const diameter = Math.max(0, Number(diameterKm) || 0);
  return diameter ? Math.max(0, Math.min(100, Math.sqrt(diameter) / 2)) : 0;
}

/** Level 1 scans within the same solar system; range is level² - 1 systems in each direction. */
export function sensorPhalanxRange(level) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  return safeLevel < 1 ? 0 : safeLevel * safeLevel - 1;
}

/** Both ends recharge according to the published level table; level 1 is 60 minutes and level 5 is 36 minutes. */
export function jumpGateCooldownSeconds(level, fleetSpeed = 1) {
  const safeLevel = Math.max(1, Math.min(15, Math.floor(Number(level) || 1)));
  const speed = Math.max(1, Number(fleetSpeed) || 1);
  // Published/observed OGame recharge table at fleet speed 1. Level 15 is the 10-minute floor.
  const cooldownByLevel = [3600, 3180, 2820, 2460, 2160, 1860, 1620, 1380, 1140, 1020, 840, 780, 720, 660, 600];
  return Math.max(1, Math.ceil(cooldownByLevel[safeLevel - 1] / speed));
}
