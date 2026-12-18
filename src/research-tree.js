/**
 * Plan item B6: the research tree. Every technology belongs to one of five branches and each has a real effect.
 * The effects are pure functions of the empire's technology levels, so the API, the worker and the economy
 * simulator all read them the same way.
 */
import { TECHNOLOGIES } from './catalog.js';

export const RESEARCH_BRANCHES = Object.freeze({
  industry: Object.freeze({ name: 'Industry', path: 'builder' }),
  quantum: Object.freeze({ name: 'Quantum', path: 'researcher' }),
  military: Object.freeze({ name: 'Military', path: 'raider' }),
  exploration: Object.freeze({ name: 'Exploration', path: 'explorer' }),
  ai: Object.freeze({ name: 'Artificial Intelligence', path: 'idle' })
});

// Per-level step and ceiling of every effect. A ceiling keeps a long-lived empire from running away.
export const TECH_EFFECTS = Object.freeze({
  alloy_science: Object.freeze({ metalOutput: [0.02, 0.30], buildTime: [0.01, 0.50] }),
  plasma_containment: Object.freeze({ plasmaOutput: [0.02, 0.30], expeditionFuel: [0.04, 0.40] }),
  quantum_mind: Object.freeze({ researchTime: [0.05, 0.40], dataOutput: [0.02, 0.30] }),
  drydock_doctrine: Object.freeze({ shipBuildTime: [0.03, 0.45] }),
  star_atlas: Object.freeze({ expeditionTime: [0.03, 0.30] }),
  far_listening: Object.freeze({ expeditionReward: [0.04, 0.40] }),
  overseer_ai: Object.freeze({ allOutput: [0.01, 0.15] })
});

// Technologies that unlock systems rather than passive percentage bonuses still have explicit gameplay effects.
export const TECH_UNLOCKS = Object.freeze({
  energy_technology: Object.freeze({ kind: 'building', key: 'terraformer', level: 12 }),
  astrophysics: Object.freeze({ kind: 'colonies', minimumLevel: 1 }),
  hyperspace_technology: Object.freeze({ kind: 'moon_building', key: 'jump_gate', level: 7 })
});

function level(techLevels, key) {
  const value = Number(techLevels?.[key]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** The size of one effect at the empire's current levels: a share such as 0.12 for 12%. */
export function techEffect(techLevels, key, effect) {
  const spec = TECH_EFFECTS[key]?.[effect];
  if (!spec) return 0;
  const [step, ceiling] = spec;
  return Math.min(ceiling, level(techLevels, key) * step);
}

/** Production multiplier per resource from the research tree. */
export function researchOutputMultipliers(techLevels = {}) {
  const all = 1 + techEffect(techLevels, 'overseer_ai', 'allOutput');
  return {
    metal: (1 + techEffect(techLevels, 'alloy_science', 'metalOutput')) * all,
    nanite: all,
    plasma: (1 + techEffect(techLevels, 'plasma_containment', 'plasmaOutput')) * all,
    data: (1 + techEffect(techLevels, 'quantum_mind', 'dataOutput')) * all
  };
}

export function researchTimeMultiplier(techLevels = {}) {
  return 1 - techEffect(techLevels, 'quantum_mind', 'researchTime');
}

export function shipBuildTimeMultiplier(techLevels = {}) {
  return 1 - techEffect(techLevels, 'drydock_doctrine', 'shipBuildTime');
}

export function expeditionTimeMultiplier(techLevels = {}) {
  return 1 - techEffect(techLevels, 'star_atlas', 'expeditionTime');
}

export function expeditionFuelMultiplier(techLevels = {}) {
  return 1 - techEffect(techLevels, 'plasma_containment', 'expeditionFuel');
}

/** Expedition rewards grow with Far Listening; amounts stay whole numbers. */
export function scaleExpeditionReward(reward = {}, techLevels = {}) {
  const factor = 1 + techEffect(techLevels, 'far_listening', 'expeditionReward');
  return Object.fromEntries(Object.entries(reward).map(([key, value]) => [key, Math.floor(Number(value || 0) * factor)]));
}

/** Technologies grouped by branch, in catalog order, for the API snapshot and the client. */
export function researchTree() {
  return Object.entries(RESEARCH_BRANCHES).map(([branch, info]) => ({
    branch,
    name: info.name,
    path: info.path,
    technologies: Object.entries(TECHNOLOGIES).filter(([, tech]) => tech.branch === branch).map(([key]) => key)
  }));
}
