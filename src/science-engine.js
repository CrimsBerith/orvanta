/**
 * Plan item Y3: the science path. Science is the research tree: every finished research level writes science
 * points to the Empire Level, charts one pirate nest weakness (combat) and moves the empire toward its science
 * title. Research milestones also open the science discovery chain (quests) and side-technology plans (building).
 * Side technologies give options, not power: each one trades one figure for another, and no trade comes out ahead.
 *
 * No database access: the API, the worker and the tests share these rules.
 */

/** A charted weakness shrinks the next nest a player raids (by choice) to this share of its fleet. */
export const NEST_WEAKNESS_FACTOR = 0.8;
export const MAX_WEAKNESS_CHARGES = 3;
/** Each finished research level charts this many nest weaknesses, up to MAX_WEAKNESS_CHARGES held at once. */
export const WEAKNESS_PER_RESEARCH = 1;

/**
 * Side technologies. Each pairs two "lower is better" figures; the product of the two factors is at least 1, so none
 * of them is a straight gain. They change how an empire plays, not how strong it is. Each plan opens at a research
 * level.
 */
export const SIDE_TECHS = Object.freeze({
  ember_drive: Object.freeze({
    key: 'ember_drive', name: 'Ember Drive', effect: 'Expeditions burn 20% less plasma but take 25% longer',
    factors: Object.freeze({ expeditionFuel: 0.8, expeditionTime: 1.25 }),
    requires: Object.freeze({ technology: 'plasma_containment', level: 2 })
  }),
  patient_foundry: Object.freeze({
    key: 'patient_foundry', name: 'Patient Foundry', effect: 'Buildings cost 10% less but take 12% longer',
    factors: Object.freeze({ buildingCost: 0.9, buildingTime: 1.12 }),
    requires: Object.freeze({ technology: 'alloy_science', level: 3 })
  }),
  ballast_holds: Object.freeze({
    key: 'ballast_holds', name: 'Ballast Holds', effect: 'Convoys draw 20% less pirate risk but fly 25% longer',
    factors: Object.freeze({ convoyRisk: 0.8, convoyTime: 1.25 }),
    requires: Object.freeze({ technology: 'far_listening', level: 1 })
  })
});
export const SIDE_TECH_STATS = Object.freeze(['expeditionFuel', 'expeditionTime', 'buildingCost', 'buildingTime', 'convoyRisk', 'convoyTime']);

/** The discovery chain the science path opens, and the research level that opens it. */
export const SCIENCE_CHAIN_KEY = 'hollow_star';
export const SCIENCE_CHAIN_REQUIREMENT = Object.freeze({ technology: 'star_atlas', level: 2 });

/** Science titles by research levels finished across the whole tree. */
export const SCIENCE_TITLES = Object.freeze([
  Object.freeze({ key: 'surveyor', name: 'Surveyor', minLevels: 0 }),
  Object.freeze({ key: 'observer', name: 'Observer', minLevels: 4 }),
  Object.freeze({ key: 'archivist', name: 'Archivist', minLevels: 10 }),
  Object.freeze({ key: 'luminary', name: 'Luminary', minLevels: 18 })
]);

export function sideTech(key) {
  return Object.hasOwn(SIDE_TECHS, String(key)) ? SIDE_TECHS[String(key)] : null;
}

/** Whether the empire's research levels meet a { technology, level } requirement. */
export function meetsResearch(requirement, techLevels = {}) {
  return Number(techLevels?.[requirement.technology] || 0) >= requirement.level;
}

export function sideTechUnlocked(key, techLevels = {}) {
  const tech = sideTech(key);
  return Boolean(tech) && meetsResearch(tech.requires, techLevels);
}

export function scienceChainUnlocked(techLevels = {}) {
  return meetsResearch(SCIENCE_CHAIN_REQUIREMENT, techLevels);
}

/** Research levels finished across the whole tree. */
export function researchLevelTotal(techLevels = {}) {
  return Object.values(techLevels || {}).reduce((sum, level) => sum + Math.max(0, Number(level) || 0), 0);
}

export function scienceTitle(researchLevels) {
  const count = Math.max(0, Number(researchLevels) || 0);
  let current = SCIENCE_TITLES[0];
  for (const title of SCIENCE_TITLES) if (count >= title.minLevels) current = title;
  const next = SCIENCE_TITLES.find((title) => title.minLevels > count) || null;
  return { ...current, researchLevels: count, next: next ? { key: next.key, name: next.name, minLevels: next.minLevels } : null };
}

/** The factors of every active side technology, one per stat (1 where none applies). */
export function sideTechFactors(activeKeys = []) {
  const factors = Object.fromEntries(SIDE_TECH_STATS.map((stat) => [stat, 1]));
  for (const key of new Set(activeKeys)) {
    const tech = sideTech(key);
    if (!tech) continue;
    for (const [stat, factor] of Object.entries(tech.factors)) factors[stat] *= factor;
  }
  return factors;
}

/** Product of a side technology's two factors: 1 or more means it is a trade, not a gain. */
export function sideTechTradeOff(key) {
  return Object.values(sideTech(key).factors).reduce((product, factor) => product * factor, 1);
}

/** Amounts after a factor: costs and fuel round up, so a cut never rounds into a bigger gain. */
export function scaleCost(costs, factor) {
  return Object.fromEntries(Object.entries(costs).map(([key, value]) => [key, Math.ceil(Number(value) * factor)]));
}
