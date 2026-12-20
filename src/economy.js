import { PLANET_TYPES, STARTING_PLANET } from './catalog.js';
import { resourceValue } from './empire-level.js';
import { HttpError } from './errors.js';
import { roleProductionMultiplier } from './colony-rules.js';
import { plasmaTemperatureMultiplier as coldPlanetPlasmaMultiplier, planetEnvironmentFactors, planetSlotBonuses, resourceAffinityMultiplier } from './planet-fields.js';
import { expeditionFuelMultiplier, expeditionTimeMultiplier, researchOutputMultipliers, researchTimeMultiplier, techEffect } from './research-tree.js';

export const RESOURCE_KEYS = ['metal', 'nanite', 'plasma', 'data'];
export const RESOURCE_CAPACITY_KEYS = Object.freeze({ metal: 'metal_capacity', nanite: 'nanite_capacity', plasma: 'plasma_capacity', data: 'data_capacity' });

/**
 * OGame-inspired geometric upgrade costs. Every item declares its own growth factor in catalog.js;
 * there is no level-12 breakpoint or hidden late-game multiplier.
 */
export const BUILDING_COST_GROWTH = 1.5;
export const RESEARCH_COST_GROWTH = 2.0;
export const EARLY_LEVELS = 12;
export const EARLY_TIMER_GROWTH = 1.35;
export const EARLY_TIMER_CAP_SECONDS = 30 * 60;

function geometricCostScale(targetLevel, growth) {
  if (!Number.isFinite(growth) || growth < 1) throw new Error('Catalog cost growth must be a finite value of at least 1.');
  return Math.pow(growth, targetLevel - 1);
}

function twoStageTimer(baseSeconds, currentLevel, lateGrowth) {
  const level = Math.max(0, currentLevel);
  const early = Math.min(level, EARLY_LEVELS - 1);
  const earlySeconds = Math.min(EARLY_TIMER_CAP_SECONDS, baseSeconds * Math.pow(EARLY_TIMER_GROWTH, early));
  return earlySeconds * Math.pow(lateGrowth, Math.max(0, level - early));
}

/** Levels stop at 100. Reaching for 101 is a refusal the player can see (409 MAX_LEVEL), not a server error (D7). */
function assertTargetLevel(targetLevel) {
  if (!Number.isInteger(targetLevel) || targetLevel < 1) throw new HttpError(400, 'INVALID_LEVEL', 'Invalid target level.');
  if (targetLevel > 100) throw new HttpError(409, 'MAX_LEVEL', 'This is already at the highest level (100).', { maxLevel: 100 });
}

export function buildingCost(base, targetLevel, growth = BUILDING_COST_GROWTH) {
  assertTargetLevel(targetLevel);
  const scale = geometricCostScale(targetLevel, growth);
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, Math.ceil(value * scale)]));
}

// Build-time reduction from Alloy Science: 1% per level, capped by the research-tree rule.
export function buildingTimeReduction(techLevels = {}) {
  return techEffect(techLevels, 'alloy_science', 'buildTime');
}

/**
 * OGame-style durations are calculated from the KE value of the exact bundle paid, then accelerated by
 * the facilities that do that work. Rates are KE per hour; all modifiers are applied once after the base.
 */
export const BUILD_RATE_KE_PER_HOUR = 2500;
export const RESEARCH_RATE_KE_PER_HOUR = 2500;
export const SHIPYARD_RATE_KE_PER_HOUR = 2500;
/** A single, visible universe-speed setting calibrates action time without changing cost or production math. */
export const UNIVERSE_SPEED = 10;

function durationFromCost(costs, ratePerHour, infrastructureFactor, multiplier = 1) {
  const value = resourceValue(costs);
  const factor = Math.max(1, Number(infrastructureFactor) || 1);
  const safeMultiplier = Math.max(0.01, Number(multiplier) || 1);
  return Math.max(15, Math.ceil((value / (ratePerHour * factor * UNIVERSE_SPEED)) * 3600 * safeMultiplier));
}

export function buildingDurationFromCost(costs, roboticsLevel = 0, naniteLevel = 0, reduction = 0, otherMultiplier = 1) {
  const robotics = 1 + Math.max(0, Math.floor(Number(roboticsLevel) || 0));
  const nanite = Math.pow(2, Math.max(0, Math.floor(Number(naniteLevel) || 0)));
  const techFactor = 1 - Math.min(0.75, Math.max(0, Number(reduction) || 0));
  return durationFromCost(costs, BUILD_RATE_KE_PER_HOUR, robotics * nanite, techFactor * otherMultiplier);
}

export function researchDurationFromCost(costs, codexLevel = 0, techLevels = {}, otherMultiplier = 1) {
  const lab = 1 + Math.max(0, Math.floor(Number(codexLevel) || 0));
  return durationFromCost(costs, RESEARCH_RATE_KE_PER_HOUR, lab, researchTimeMultiplier(techLevels) * otherMultiplier);
}

export function shipProductionDuration(costs, slipwayLevel = 0, naniteLevel = 0, otherMultiplier = 1) {
  const yard = 1 + Math.max(0, Math.floor(Number(slipwayLevel) || 0));
  const nanite = Math.pow(2, Math.max(0, Math.floor(Number(naniteLevel) || 0)));
  return durationFromCost(costs, SHIPYARD_RATE_KE_PER_HOUR, yard * nanite, otherMultiplier);
}

export function buildingDuration(baseSeconds, currentLevel, reduction = 0) {
  const raw = Math.ceil(twoStageTimer(baseSeconds, currentLevel, 1.3));
  return Math.max(15, Math.ceil(raw * (1 - Math.min(0.75, Math.max(0, reduction)))));
}

export function researchCost(base, targetLevel, growth = RESEARCH_COST_GROWTH) {
  assertTargetLevel(targetLevel);
  const scale = geometricCostScale(targetLevel, growth);
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, Math.ceil(value * scale)]));
}

/** Research time shrinks 10% per Codex level and with Quantum Mind; the timer curve is a separate model step. */
export function researchDuration(baseSeconds, currentLevel, codexLevel = 0, techLevels = {}) {
  const seconds = twoStageTimer(baseSeconds, currentLevel, 1.4) / (1 + codexLevel * 0.10) * researchTimeMultiplier(techLevels);
  return Math.max(30, Math.ceil(seconds));
}

// A requirement names a building or a technology and the level it needs.
export function missingRequirement(requirements, buildingLevels = {}, techLevels = {}) {
  for (const [key, needed] of Object.entries(requirements || {})) {
    const actual = key in buildingLevels ? buildingLevels[key] : (techLevels[key] || 0);
    if (actual < needed) return { key, required: needed, actual };
  }
  return null;
}

// Expedition fuel is paid in plasma: 40 per ship; Plasma Containment saves some (B6).
export function expeditionFuel(shipCount, techLevels = {}) {
  return Math.ceil(40 * shipCount * expeditionFuelMultiplier(techLevels));
}

// Wayfarers fly 10% faster and a group of two or more ships 5% faster.
// Star Atlas (plan item B6) shortens every expedition.
export function expeditionDuration(missionSeconds, shipKey, shipCount, techLevels = {}) {
  return Math.ceil(missionSeconds * (shipKey === 'wayfarer' ? 0.9 : 1) * (shipCount > 1 ? 0.95 : 1) * expeditionTimeMultiplier(techLevels));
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

/** Each Storage Sphere level multiplies every resource's storage by this factor (plan item B2). */
export const STORAGE_GROWTH = 1.6;
/** Storage should hold at least this many hours of production, so a night offline loses nothing. */
export const STORAGE_TARGET_HOURS = 16;

/** Storage capacity of each resource at a Storage Sphere level; level 0 is the starting planet's storage. */
export function storageCapacity(level) {
  const scale = Math.pow(STORAGE_GROWTH, Math.max(0, Math.floor(Number(level) || 0)));
  return Object.fromEntries(RESOURCE_KEYS.map((key) => [RESOURCE_CAPACITY_KEYS[key], Math.floor(STARTING_PLANET.capacity[key] * scale)]));
}

/** Hours until each produced resource fills its storage from empty; Infinity for a resource with no output. */
export function storageHours(planet, ratesPerHour) {
  return Object.fromEntries(RESOURCE_KEYS.map((key) => {
    const rate = Number(ratesPerHour?.[key] || 0);
    return [key, rate > 0 ? Number(planet[RESOURCE_CAPACITY_KEYS[key]]) / rate : Infinity];
  }));
}

/**
 * Base energy demand per level. Each powered facility scales with the same 1.09 mine curve used by production.
 * Priority is an explicit ORVANTA policy: earlier facilities receive full power first; the marginal facility
 * receives a proportional share rather than switching off abruptly.
 */
export const ENERGY_CONSUMERS = Object.freeze({ deep_bore: 4, nanite_hive: 5, star_siphon: 6, memory_core: 2 });
export const DEFAULT_ENERGY_PRIORITY = Object.freeze(['deep_bore', 'nanite_hive', 'star_siphon', 'memory_core']);
export const STAR_CLASS_PLASMA = Object.freeze({ O: 1.4, B: 1.3, A: 1.2, F: 1.1, G: 1.0, K: 0.85, M: 0.7 });
export const NANITE_GROWTH_PER_HOUR = 0.04;
export const HIVE_CAPACITY_HOURS = 80;
export function normalizeEnergyPriority(order) {
  const seen = new Set();
  const result = [];
  for (const key of Array.isArray(order) ? order : []) {
    if (Object.hasOwn(ENERGY_CONSUMERS, key) && !seen.has(key)) { seen.add(key); result.push(key); }
  }
  for (const key of DEFAULT_ENERGY_PRIORITY) if (!seen.has(key)) result.push(key);
  return result;
}

/** Cold orbital temperatures increase Plasma output; star class is an additional universe modifier. */
export function plasmaLocationMultiplier(temperatureC = 30, starClass = 'G') {
  const temperatureMultiplier = coldPlanetPlasmaMultiplier(temperatureC);
  const star = STAR_CLASS_PLASMA[String(starClass || 'G').toUpperCase()] ?? 1;
  return Number((temperatureMultiplier * star).toFixed(4));
}

function energyDraw(base, level) {
  const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
  return safeLevel > 0 ? base * safeLevel * Math.pow(1.10, safeLevel - 1) : 0;
}

/**
 * Allocates energy in the saved priority order. The last facility may run at a partial percentage.
 * This avoids the old all-or-nothing production cliffs while preserving player control over critical output.
 */
export function allocateEnergy(levels, energyProduction, priority) {
  const order = normalizeEnergyPriority(priority);
  const requested = Object.fromEntries(order.map((key) => [key, energyDraw(ENERGY_CONSUMERS[key], levels[key])]));
  const energyDemand = Object.values(requested).reduce((sum, value) => sum + value, 0);
  let remaining = Math.max(0, Number(energyProduction) || 0);
  let energyUsed = 0;
  const energyEfficiencyByBuilding = {};
  const stoppedBuildings = [];
  const partialBuildings = [];
  for (const key of order) {
    const draw = requested[key];
    if (draw <= 0) { energyEfficiencyByBuilding[key] = 1; continue; }
    const supplied = Math.min(draw, remaining);
    const efficiency = supplied / draw;
    energyEfficiencyByBuilding[key] = Number(efficiency.toFixed(6));
    energyUsed += supplied;
    remaining -= supplied;
    if (efficiency <= 0) stoppedBuildings.push(key);
    else if (efficiency < 1) partialBuildings.push(key);
  }
  return {
    energyPriority: order,
    energyDemand: Number(energyDemand.toFixed(4)),
    energyUsed: Number(energyUsed.toFixed(4)),
    energyEfficiencyByBuilding,
    stoppedBuildings,
    partialBuildings
  };
}

/** Hourly output of a level-1 producer before bonuses (plan item B1 raised these for a faster first week). */
export const PRODUCTION_BASE = Object.freeze({ metal: 320, nanite: 320, plasma: 80 });

/**
 * Plan item B5: population. It grows toward a cap set by the planet's buildings and type, and a planet near its cap
 * works up to 6% faster. Terran planets house 8% more people; volcanic and glacial planets cost more to live on and
 * house 8% fewer; arid planets grow 5% slower.
 */
export const POPULATION_BASE_CAP = 1000;
export const POPULATION_PER_BUILDING_LEVEL = 150;
export const POPULATION_GROWTH_PER_HOUR = 0.04;
export const WORKFORCE_BONUS = 0.06;
export const STARTING_POPULATION = 1000;

export function populationCap(levels, planetType, planetEnvironment = null) {
  const type = PLANET_TYPES[planetType] || {};
  const totalLevels = Object.values(levels).reduce((sum, level) => sum + Math.max(0, Number(level) || 0), 0);
  let multiplier = 1;
  if (type.bonus === 'population') multiplier *= type.multiplier;
  if (type.penalty === 'habitation_cost') multiplier *= 0.92;
  multiplier *= planetEnvironmentFactors(planetEnvironment).habitabilityMultiplier;
  return Math.floor((POPULATION_BASE_CAP + POPULATION_PER_BUILDING_LEVEL * totalLevels) * multiplier);
}

export function populationGrowthPerHour(planetType, planetEnvironment = null) {
  const type = PLANET_TYPES[planetType] || {};
  return POPULATION_GROWTH_PER_HOUR * (type.penalty === 'population_growth' ? type.penaltyMultiplier : 1)
    * planetEnvironmentFactors(planetEnvironment).populationGrowthMultiplier;
}

/** Population after `hours`: it closes a fixed share of the gap to the cap each hour, up or down. */
export function growPopulation(population, cap, growthPerHour, hours) {
  if (!(hours > 0)) return Math.max(0, Math.round(population));
  return Math.max(0, Math.round(cap - (cap - population) * Math.exp(-growthPerHour * hours)));
}

export function workforceMultiplier(population, cap) {
  if (!(cap > 0) || !Number.isFinite(Number(population))) return 1;
  return 1 + WORKFORCE_BONUS * Math.min(1, Math.max(0, Number(population)) / cap);
}

export function calcProductionRates({ buildings, planetType, techLevels = {}, activeBonuses = [], planetSlot = 4, starClass = 'G', temperatureC = 30, energyPriority = [], colonyRole = null, population = null, planetEnvironment = null }) {
  const type = PLANET_TYPES[planetType];
  if (!type) throw new Error('Unknown planet type');
  const levels = Object.fromEntries(buildings.map((b) => [b.building_key, Number(b.level)]));
  const energyCoreLevel = levels.energy_core || 0;
  const energyProduction = Math.floor(20 * energyCoreLevel * Math.pow(1.10, Math.max(0, energyCoreLevel - 1)));
  const grid = allocateEnergy(levels, energyProduction, energyPriority);
  const efficiency = (key) => Number(grid.energyEfficiencyByBuilding?.[key] ?? 1);
  const metalLevel = levels.deep_bore || 0;
  const naniteLevel = levels.nanite_hive || 0;
  const plasmaLevel = levels.star_siphon || 0;
  const dataLevel = levels.memory_core || 0;

  // Plan item B6: the research tree raises output (Alloy Science, Plasma Containment, Quantum Mind, Overseer AI).
  const research = researchOutputMultipliers(techLevels);
  const bonusPercent = activeBonuses.reduce((sum, bonus) => sum + Number(bonus.percent || 0), 0);
  const paidBonus = 1 + Math.min(0.50, bonusPercent);
  // A colony's role (plan item B4) steers its output; the home planet has none.
  const popCap = populationCap(levels, planetType, planetEnvironment);
  const workforce = population === null || population === undefined ? 1 : workforceMultiplier(population, popCap);
  // Plan item B5: oceanic and exotic planets give up 5% metal.
  const penalty = (resource) => (type.penalty === resource ? type.penaltyMultiplier : 1);
  const typeMultiplier = (resource) => (type.bonus === resource ? type.multiplier : 1) * penalty(resource)
    * roleProductionMultiplier(colonyRole, resource) * workforce * research[resource] * resourceAffinityMultiplier(planetEnvironment, resource);
  const curve = (base, level, multiplier = 1) => (level > 0 ? base * level * Math.pow(1.10, level - 1) * multiplier : 0);
  const plasmaMultiplier = plasmaLocationMultiplier(temperatureC, starClass);
  const slotBonuses = planetSlotBonuses(planetSlot);
  const naniteBase = curve(PRODUCTION_BASE.nanite, naniteLevel, typeMultiplier('nanite') * slotBonuses.nanite) * efficiency('nanite_hive');

  const rates = {
    metal: curve(PRODUCTION_BASE.metal, metalLevel, typeMultiplier('metal') * slotBonuses.metal) * efficiency('deep_bore') * paidBonus,
    nanite: naniteBase * paidBonus,
    plasma: curve(PRODUCTION_BASE.plasma, plasmaLevel, typeMultiplier('plasma') * plasmaMultiplier) * efficiency('star_siphon') * paidBonus,
    // The Memory Core gives only a small, linear base; battles, exploration and missions are the real data source.
    data: (2 * dataLevel * typeMultiplier('data') + (type.bonus === 'research' ? dataLevel * 0.3 : 0)) * efficiency('memory_core') * paidBonus
  };
  const naniteGrowth = naniteLevel > 0 && naniteBase > 0
    ? { ratePerHour: NANITE_GROWTH_PER_HOUR, hiveCapacity: Math.floor(naniteBase * HIVE_CAPACITY_HOURS) }
    : null;
  return {
    ratesPerHour: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, Number(v.toFixed(4))])),
    naniteGrowth,
    energyProduction,
    energyDemand: grid.energyDemand,
    energyUsed: grid.energyUsed,
    energyPriority: grid.energyPriority,
    energyEfficiencyByBuilding: grid.energyEfficiencyByBuilding,
    partialBuildings: grid.partialBuildings,
    stoppedBuildings: grid.stoppedBuildings,
    plasmaMultiplier,
    population: { cap: popCap, growthPerHour: populationGrowthPerHour(planetType, planetEnvironment), workforce: Number(workforce.toFixed(4)) }
  };
}

/**
 * Integrates nanite stock over `hours`: base output always runs, and logistic growth adds
 * rate x stock x (1 - stock / hiveCapacity), which can never carry stock past hive capacity.
 * Stock never exceeds storage. Uses steps of at most ten minutes, and at most 2000 of them.
 */
export function integrateNaniteStock(amount, basePerHour, growth, hours, storage = Number.POSITIVE_INFINITY) {
  if (!(hours > 0)) return Math.min(storage, amount);
  if (!growth || !(growth.hiveCapacity > 0)) return Math.min(storage, amount + basePerHour * hours);
  const steps = Math.min(2000, Math.max(1, Math.ceil(hours * 6)));
  const dt = hours / steps;
  const capacity = growth.hiveCapacity;
  let stock = amount;
  for (let i = 0; i < steps; i += 1) {
    const room = Math.max(0, capacity - stock);
    const grown = Math.min(room, growth.ratePerHour * Math.max(0, stock) * (room / capacity) * dt);
    stock = Math.min(storage, stock + basePerHour * dt + grown);
  }
  return stock;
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
    // Plan item F5: upkeep comes off the output; a negative plasma rate drains stock to zero and stops there.
    const rate = (production.ratesPerHour[key] || 0) - (production.upkeepPerHour?.[key] || 0);
    const start = currentAmount + previousRemainder;
    const exactAmount = key === 'nanite' && production.naniteGrowth && start < capacity
      ? integrateNaniteStock(start, rate, production.naniteGrowth, elapsedSeconds / 3600)
      : start + rate * elapsedSeconds / 3600;
    const wholeAmount = Math.max(0, Math.floor(exactAmount + 1e-9));
    next[key] = Math.min(capacity, wholeAmount);
    // Preserve sub-unit production between short worker ticks; discard it only when storage is full.
    remainders[key] = next[key] >= capacity ? 0 : Math.max(0, exactAmount - wholeAmount);
  }
  next.production_remainders = remainders;
  if (production.population && planet.population !== undefined && planet.population !== null) {
    next.population = growPopulation(Number(planet.population), production.population.cap, production.population.growthPerHour, elapsedSeconds / 3600);
  }
  next.energy_balance = production.energyProduction - production.energyDemand;
  next.last_economy_at = new Date(now).toISOString();
  return { ...planet, ...next };
}

export function canAfford(resources, costs) {
  return Object.entries(costs).every(([key, value]) => Number(resources[key] ?? 0) >= Number(value));
}

export function applyResourceGrant(planet, grant) {
  // Overflow is only what the grant cannot fit (finding D13): stock already above capacity is neither cut back
  // nor turned into a claim, so min(grant, max(0, capacity - stock)) goes in and the rest of the grant overflows.
  const result = {};
  const overflow = {};
  for (const key of RESOURCE_KEYS) {
    const stock = Number(planet[key] || 0);
    const amount = Math.max(0, Number(grant[key] || 0));
    const room = Math.max(0, Number(planet[RESOURCE_CAPACITY_KEYS[key]]) - stock);
    const added = Math.min(amount, room);
    result[key] = stock + added;
    overflow[key] = amount - added;
  }
  return { resources: result, overflow };
}

/**
 * Accrues production across entitlement boundaries so newly purchased boosts never apply retroactively.
 * `upkeepFromMs` (plan item F5) is when the empire's grace week ends: `baseProduction.upkeepPerHour` applies
 * only after it. Boosts raise output, never upkeep.
 */
export function accrueResourcesWithBonusWindows(planet, baseProduction, bonusWindows = [], now = new Date(), { upkeepFromMs = Number.POSITIVE_INFINITY } = {}) {
  const startMs = new Date(planet.last_economy_at).getTime();
  const endMs = new Date(now).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ...planet, last_economy_at: new Date(Math.max(startMs || endMs, endMs)).toISOString() };
  }
  const boundaries = new Set([startMs, endMs]);
  if (upkeepFromMs > startMs && upkeepFromMs < endMs) boundaries.add(upkeepFromMs);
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
      ratesPerHour: Object.fromEntries(Object.entries(baseProduction.ratesPerHour).map(([key, value]) => [key, value * factor])),
      upkeepPerHour: segmentStart >= upkeepFromMs ? baseProduction.upkeepPerHour : undefined
    };
    current = accrueResources(current, production, new Date(segmentEnd));
  }
  return current;
}
