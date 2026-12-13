/**
 * Plan item Y3: the science path. Anomalies (from a station scan or an anomaly-research expedition) are studied in
 * a two-stage experiment that spends data: calibration, then the player picks a protocol, then the result. What the
 * experiment finds is drawn from its hidden seed when it resolves; the seed never leaves the server. A finding goes
 * into the galaxy atlas under its finder's name and yields one cross reward: a new discovery chain (quests), a pirate
 * nest weakness (combat) or a side-technology plan (building). Side technologies give options, not power: each one
 * trades one figure for another, and no trade comes out ahead.
 *
 * No database access: the API, the worker and the tests share these rules.
 */
import { createHash } from 'node:crypto';

/** What an anomaly of each class costs to study and how long each experiment stage runs (never over 30 minutes). */
export const ANOMALY_CLASSES = Object.freeze({
  faint: Object.freeze({ key: 'faint', name: 'Faint signal', dataCost: 80, stageSeconds: 600 }),
  stable: Object.freeze({ key: 'stable', name: 'Stable anomaly', dataCost: 160, stageSeconds: 900 }),
  volatile: Object.freeze({ key: 'volatile', name: 'Volatile anomaly', dataCost: 240, stageSeconds: 1200 })
});

/** A station scan costs a little data, runs a quarter of an hour and finds one anomaly. */
export const SCAN_DATA_COST = 60;
export const SCAN_SECONDS = 900;
/** The station holds at most this many unstudied anomalies, runs one experiment and one scan at a time. */
export const MAX_STORED_ANOMALIES = 3;
export const MAX_ACTIVE_EXPERIMENTS = 1;

/** How a scan's anomaly class is weighted. */
const SCAN_WEIGHTS = Object.freeze([['faint', 50], ['stable', 35], ['volatile', 15]]);

/** Anomaly-research expedition outcomes that bring an anomaly home, and its class. */
export const EXPEDITION_ANOMALIES = Object.freeze({ unstable_anomaly: 'faint', stable_anomaly: 'stable', exotic_trace: 'volatile' });

/** The two protocols offered at the decision point: a steady one rarely fails, a pushed one finds more, or nothing. */
export const PROTOCOLS = Object.freeze({
  steady: Object.freeze({ key: 'steady', name: 'Steady protocol', weights: Object.freeze({ failed: 0, minor: 60, major: 35, breakthrough: 5 }) }),
  push: Object.freeze({ key: 'push', name: 'Push the field', weights: Object.freeze({ failed: 25, minor: 20, major: 35, breakthrough: 20 }) })
});
export const QUALITIES = Object.freeze(['failed', 'minor', 'major', 'breakthrough']);

/** Science hours (Empire points) per result; a new atlas entry adds NEW_ENTRY_HOURS. */
export const QUALITY_HOURS = Object.freeze({ failed: 0.4, minor: 1, major: 1.6, breakthrough: 2.4 });
export const NEW_ENTRY_HOURS = 0.6;
export const SCAN_HOURS = 0.25;

/** A charted weakness shrinks the next nest a player raids (by choice) to this share of its fleet. */
export const NEST_WEAKNESS_FACTOR = 0.8;
export const MAX_WEAKNESS_CHARGES = 3;

/**
 * Side technologies. Each pairs two "lower is better" figures; the product of the two factors is at least 1, so none
 * of them is a straight gain. They change how an empire plays, not how strong it is.
 */
export const SIDE_TECHS = Object.freeze({
  ember_drive: Object.freeze({
    key: 'ember_drive', name: 'Ember Drive', effect: 'Expeditions burn 20% less plasma but take 25% longer',
    factors: Object.freeze({ expeditionFuel: 0.8, expeditionTime: 1.25 })
  }),
  patient_foundry: Object.freeze({
    key: 'patient_foundry', name: 'Patient Foundry', effect: 'Buildings cost 10% less but take 12% longer',
    factors: Object.freeze({ buildingCost: 0.9, buildingTime: 1.12 })
  }),
  ballast_holds: Object.freeze({
    key: 'ballast_holds', name: 'Ballast Holds', effect: 'Convoys draw 20% less pirate risk but fly 25% longer',
    factors: Object.freeze({ convoyRisk: 0.8, convoyTime: 1.25 })
  })
});
export const SIDE_TECH_STATS = Object.freeze(['expeditionFuel', 'expeditionTime', 'buildingCost', 'buildingTime', 'convoyRisk', 'convoyTime']);

/** Twelve phenomena, four per class. Each yields one kind of cross reward; a plan names its side technology. */
export const PHENOMENA = Object.freeze([
  ['glass_choir', 'Glass Choir', 'faint', 'chain'],
  ['amber_wake', 'Amber Wake', 'faint', 'weakness'],
  ['still_tide', 'Still Tide', 'faint', 'plan', 'patient_foundry'],
  ['hollow_lantern', 'Hollow Lantern', 'faint', 'weakness'],
  ['braided_rift', 'Braided Rift', 'stable', 'chain'],
  ['cinder_halo', 'Cinder Halo', 'stable', 'plan', 'ember_drive'],
  ['quiet_furnace', 'Quiet Furnace', 'stable', 'weakness'],
  ['orrery_bloom', 'Orrery Bloom', 'stable', 'weakness'],
  ['saltwind_vortex', 'Saltwind Vortex', 'volatile', 'plan', 'ballast_holds'],
  ['iron_aurora', 'Iron Aurora', 'volatile', 'weakness'],
  ['mourning_pulsar', 'Mourning Pulsar', 'volatile', 'chain'],
  ['velvet_singularity', 'Velvet Singularity', 'volatile', 'weakness']
].map(([key, name, anomalyClass, yieldKind, techKey = null]) => Object.freeze({ key, name, anomalyClass, yield: yieldKind, techKey })));
export const PHENOMENON_BY_KEY = Object.freeze(Object.fromEntries(PHENOMENA.map((entry) => [entry.key, entry])));

/** The discovery chain a 'chain' finding opens. */
export const SCIENCE_CHAIN_KEY = 'hollow_star';

/** Science titles by atlas entries. */
export const SCIENCE_TITLES = Object.freeze([
  Object.freeze({ key: 'surveyor', name: 'Surveyor', minEntries: 0 }),
  Object.freeze({ key: 'observer', name: 'Observer', minEntries: 2 }),
  Object.freeze({ key: 'archivist', name: 'Archivist', minEntries: 5 }),
  Object.freeze({ key: 'luminary', name: 'Luminary', minEntries: 9 })
]);

/** A repeatable number in [0, 1) from a seed and a label. */
export function scienceRoll(seed, label) {
  return createHash('sha256').update(`${label}:${seed}`).digest().readUInt32BE(0) / 0x100000000;
}

function weightedPick(entries, roll) {
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let cursor = roll * total;
  for (const [key, weight] of entries) {
    if (weight <= 0) continue;
    if (cursor < weight) return key;
    cursor -= weight;
  }
  return entries.findLast(([, weight]) => weight > 0)[0];
}

export function anomalyClass(key) {
  return ANOMALY_CLASSES[String(key)] || null;
}

export function protocol(key) {
  return Object.hasOwn(PROTOCOLS, String(key)) ? PROTOCOLS[String(key)] : null;
}

export function sideTech(key) {
  return Object.hasOwn(SIDE_TECHS, String(key)) ? SIDE_TECHS[String(key)] : null;
}

/** The class a station scan finds, from the scan's seed. */
export function scanClass(seed) {
  return weightedPick(SCAN_WEIGHTS, scienceRoll(seed, 'scan'));
}

/** An experiment's result: its quality from the protocol's weights and, unless it failed, the phenomenon found. */
export function experimentResult({ anomalyClass: classKey, protocol: protocolKey, seed }) {
  const chosen = protocol(protocolKey);
  if (!chosen || !anomalyClass(classKey)) throw new Error('Unknown anomaly class or protocol');
  const quality = weightedPick(QUALITIES.map((key) => [key, chosen.weights[key]]), scienceRoll(seed, `quality:${protocolKey}`));
  if (quality === 'failed') return { quality, phenomenon: null };
  const pool = PHENOMENA.filter((entry) => entry.anomalyClass === classKey);
  const phenomenon = pool[Math.floor(scienceRoll(seed, 'phenomenon') * pool.length)];
  return { quality, phenomenon: phenomenon.key };
}

/** Chance of each quality under a protocol, for the decision screen. */
export function protocolOdds(protocolKey) {
  const chosen = protocol(protocolKey);
  const total = QUALITIES.reduce((sum, key) => sum + chosen.weights[key], 0);
  return Object.fromEntries(QUALITIES.map((key) => [key, Math.round((chosen.weights[key] / total) * 100) / 100]));
}

export function scienceTitle(entries) {
  const count = Math.max(0, Number(entries) || 0);
  let current = SCIENCE_TITLES[0];
  for (const title of SCIENCE_TITLES) if (count >= title.minEntries) current = title;
  const next = SCIENCE_TITLES.find((title) => title.minEntries > count) || null;
  return { ...current, entries: count, next: next ? { key: next.key, name: next.name, minEntries: next.minEntries } : null };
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

/**
 * An experiment as a player sees it. The seed is never part of it; the result shows only once it is complete.
 */
export function publicExperiment(row, now = new Date()) {
  const base = {
    id: row.id, anomalyId: row.anomaly_id, anomalyClass: row.anomaly_class, phase: row.phase, protocol: row.protocol || null,
    dataCost: Number(row.data_cost), startedAt: row.started_at
  };
  if (row.phase === 'complete') return { ...base, result: row.result };
  if (row.phase === 'deciding') {
    return { ...base, protocols: Object.values(PROTOCOLS).map((entry) => ({ key: entry.key, name: entry.name, odds: protocolOdds(entry.key) })) };
  }
  const completesAt = new Date(row.stage_completes_at);
  return { ...base, completesAt: completesAt.toISOString(), secondsLeft: Math.max(0, Math.ceil((completesAt - now) / 1000)) };
}
