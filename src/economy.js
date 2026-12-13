import { PLANET_TYPES } from './catalog.js';

export const RESOURCE_KEYS = ['metal', 'nanite', 'plasma', 'data'];
export const RESOURCE_CAPACITY_KEYS = Object.freeze({ metal: 'metal_capacity', nanite: 'nanite_capacity', plasma: 'plasma_capacity', data: 'data_capacity' });

export function buildingCost(base, targetLevel) {
  if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > 100) throw new Error('Invalid target level');
  const scale = Math.pow(1.48, targetLevel - 1);
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, Math.ceil(value * scale)]));
}

export function buildingDuration(baseSeconds, currentLevel, reduction = 0) {
  const raw = Math.ceil(baseSeconds * Math.pow(1.3, Math.max(0, currentLevel)));
  return Math.max(15, Math.ceil(raw * (1 - Math.min(0.75, Math.max(0, reduction)))));
}

export function researchCost(base, targetLevel) {
  if (!Number.isInteger(targetLevel) || targetLevel < 1 || targetLevel > 100) throw new Error('Invalid target level');
  const scale = Math.pow(1.55, targetLevel - 1);
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, Math.ceil(value * scale)]));
}

// Build-time reduction from Alloy Science: 1% per level, at most 50%.
export function buildingTimeReduction(techLevels = {}) {
  return Math.min(0.50, (Number(techLevels.alloy_science) || 0) * 0.01);
}

// Research time shrinks 10% per Codex level and grows 40% per technology level.
export function researchDuration(baseSeconds, currentLevel, codexLevel = 0) {
  return Math.max(30, Math.ceil(baseSeconds * Math.pow(1.4, currentLevel) / (1 + codexLevel * 0.10)));
}

// A requirement names a building or a technology and the level it needs.
export function missingRequirement(requirements, buildingLevels = {}, techLevels = {}) {
  for (const [key, needed] of Object.entries(requirements || {})) {
    const actual = key in buildingLevels ? buildingLevels[key] : (techLevels[key] || 0);
    if (actual < needed) return { key, required: needed, actual };
  }
  return null;
}

// Expedition fuel is paid in plasma: 40 per ship, doubled for anomaly research.
export function expeditionFuel(missionType, shipCount) {
  return 40 * shipCount * (missionType === 'anomaly_research' ? 2 : 1);
}

// Wayfarers fly 10% faster and a group of two or more ships 5% faster.
export function expeditionDuration(missionSeconds, shipKey, shipCount) {
  return Math.ceil(missionSeconds * (shipKey === 'wayfarer' ? 0.9 : 1) * (shipCount > 1 ? 0.95 : 1));
}

// Picks one weighted outcome from a seed, the same way for expeditions everywhere.
export function chooseWeightedOutcome(seed, outcomes) {
  const total = outcomes.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.abs(Number(seed)) % total;
  for (const item of outcomes) {
    if (cursor < item.weight) return item;
    cursor -= item.weight;
  }
  return outcomes[outcomes.length - 1];
}

export function calcProductionRates({ buildings, planetType, techLevels = {}, activeBonuses = [] }) {
  const type = PLANET_TYPES[planetType];
  if (!type) throw new Error('Unknown planet type');
  const levels = Object.fromEntries(buildings.map((b) => [b.building_key, Number(b.level)]));
  const metalLevel = levels.deep_bore || 0;
  const naniteLevel = levels.nanite_hive || 0;
  const plasmaLevel = levels.star_siphon || 0;
  const energyCoreLevel = levels.energy_core || 0;
  const dataLevel = levels.memory_core || 0;

  const energyProduction = Math.floor(20 * energyCoreLevel * Math.pow(1.12, Math.max(0, energyCoreLevel - 1)));
  const energyDemand = metalLevel * 4 + naniteLevel * 5 + plasmaLevel * 3 + dataLevel * 2;
  const energyEfficiency = energyDemand === 0 ? 1 : Math.max(0.25, Math.min(1, energyProduction / energyDemand));
  const techBonus = 1 + Math.min(0.30, (techLevels.alloy_science || 0) * 0.02);
  const bonusPercent = activeBonuses.reduce((sum, bonus) => sum + Number(bonus.percent || 0), 0);
  const paidBonus = 1 + Math.min(0.50, bonusPercent);

  const rate = (base, level, multiplier = 1) => level > 0 ? base * level * Math.pow(1.09, level - 1) * multiplier * energyEfficiency * paidBonus : 0;
  const rates = {
    metal: rate(20, metalLevel, (type.bonus === 'metal' ? type.multiplier : 1) * techBonus),
    nanite: rate(12, naniteLevel, type.bonus === 'nanite' ? type.multiplier : 1),
    plasma: rate(7, plasmaLevel, type.bonus === 'plasma' ? type.multiplier : 1),
    data: rate(3, dataLevel, type.bonus === 'data' ? type.multiplier : 1) + (type.bonus === 'research' ? dataLevel * 0.3 : 0)
  };
  return { ratesPerHour: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, Number(v.toFixed(4))])), energyProduction, energyDemand, energyEfficiency };
}

export function accrueResources(planet, production, now = new Date()) {
  const last = new Date(planet.last_economy_at).getTime();
  const current = new Date(now).getTime();
  const elapsedSeconds = Math.max(0, Math.min(60 * 60 * 24 * 365, (current - last) / 1000));
  const next = {};
  const remainders = { ...(planet.production_remainders || {}) };
  for (const key of RESOURCE_KEYS) {
    const capacity = Number(planet[RESOURCE_CAPACITY_KEYS[key]]);
    const currentAmount = Number(planet[key]);
    const previousRemainder = Math.max(0, Number(remainders[key] || 0));
    const produced = (production.ratesPerHour[key] || 0) * elapsedSeconds / 3600;
    const exactAmount = currentAmount + previousRemainder + produced;
    const wholeAmount = Math.max(0, Math.floor(exactAmount + 1e-9));
    next[key] = Math.min(capacity, wholeAmount);
    // Preserve sub-unit production between short worker ticks; discard it only when storage is full.
    remainders[key] = next[key] >= capacity ? 0 : Math.max(0, exactAmount - wholeAmount);
  }
  next.production_remainders = remainders;
  next.energy_balance = production.energyProduction - production.energyDemand;
  next.last_economy_at = new Date(now).toISOString();
  return { ...planet, ...next };
}

export function canAfford(resources, costs) {
  return Object.entries(costs).every(([key, value]) => Number(resources[key] ?? 0) >= Number(value));
}

export function applyResourceGrant(planet, grant) {
  const result = {};
  for (const key of RESOURCE_KEYS) {
    const capacityKey = RESOURCE_CAPACITY_KEYS[key];
    const amount = Number(planet[key] || 0) + Number(grant[key] || 0);
    result[key] = Math.min(Number(planet[capacityKey]), amount);
  }
  const overflow = {};
  for (const key of RESOURCE_KEYS) {
    const raw = Number(planet[key] || 0) + Number(grant[key] || 0);
    overflow[key] = Math.max(0, raw - result[key]);
  }
  return { resources: result, overflow };
}

/** Accrues production across entitlement boundaries so newly purchased boosts never apply retroactively. */
export function accrueResourcesWithBonusWindows(planet, baseProduction, bonusWindows = [], now = new Date()) {
  const startMs = new Date(planet.last_economy_at).getTime();
  const endMs = new Date(now).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ...planet, last_economy_at: new Date(Math.max(startMs || endMs, endMs)).toISOString() };
  }
  const boundaries = new Set([startMs, endMs]);
  for (const window of bonusWindows) {
    const starts = new Date(window.starts_at).getTime();
    const expires = window.expires_at ? new Date(window.expires_at).getTime() : endMs;
    if (starts > startMs && starts < endMs) boundaries.add(starts);
    if (expires > startMs && expires < endMs) boundaries.add(expires);
  }
  const points = [...boundaries].sort((a, b) => a - b);
  let current = { ...planet };
  for (let i = 0; i < points.length - 1; i += 1) {
    const segmentStart = points[i];
    const segmentEnd = points[i + 1];
    if (segmentEnd <= segmentStart) continue;
    const activePercent = bonusWindows.reduce((sum, window) => {
      const starts = new Date(window.starts_at).getTime();
      const expires = window.expires_at ? new Date(window.expires_at).getTime() : Number.POSITIVE_INFINITY;
      return starts <= segmentStart && expires > segmentStart ? sum + Number(window.percent || 0) : sum;
    }, 0);
    const factor = 1 + Math.min(0.50, activePercent);
    const production = {
      ...baseProduction,
      ratesPerHour: Object.fromEntries(Object.entries(baseProduction.ratesPerHour).map(([key, value]) => [key, value * factor]))
    };
    current = accrueResources(current, production, new Date(segmentEnd));
  }
  return current;
}
