import { COMBAT_SHIPS } from './combat-engine.js';
import { DEFENSE_STRUCTURES } from './defense-catalog.js';

export function calculateWreckageFromLosses({ shipLosses = {}, defenseLosses = {} } = {}) {
  let metalValue = 0;
  let crystalValue = 0;
  for (const [key, raw] of Object.entries(shipLosses)) {
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    const costs = COMBAT_SHIPS[key]?.costs;
    if (!costs) continue;
    metalValue += costs.metal * quantity;
    crystalValue += costs.crystal * quantity;
  }
  for (const [key, raw] of Object.entries(defenseLosses)) {
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    const costs = DEFENSE_STRUCTURES[key]?.costs;
    if (!costs) continue;
    metalValue += costs.metal * quantity;
    crystalValue += costs.crystal * quantity;
  }
  return { metal: Math.floor(metalValue * 0.20), crystal: Math.floor(crystalValue * 0.20) };
}

export function planSalvageReservation({ availableMetal, availableCrystal, cargoCapacity }) {
  const capacity = Math.max(0, Math.floor(Number(cargoCapacity) || 0));
  let left = capacity;
  const metal = Math.min(Math.max(0, Math.floor(Number(availableMetal) || 0)), left);
  left -= metal;
  const crystal = Math.min(Math.max(0, Math.floor(Number(availableCrystal) || 0)), left);
  return { metal, crystal, total: metal + crystal };
}

export function distributeInteger(total, weightedBuckets) {
  const target = Math.max(0, Math.floor(Number(total) || 0));
  const buckets = weightedBuckets.map((bucket, index) => ({
    id: bucket.id,
    weight: Math.max(0, Number(bucket.weight) || 0),
    index
  }));
  const weightSum = buckets.reduce((sum, item) => sum + item.weight, 0);
  if (!target || !weightSum) return Object.fromEntries(buckets.map((item) => [item.id, 0]));
  const result = {};
  let assigned = 0;
  const fractions = buckets.map((item) => {
    const exact = target * item.weight / weightSum;
    const base = Math.floor(exact);
    result[item.id] = base;
    assigned += base;
    return { id: item.id, fraction: exact - base, index: item.index };
  });
  fractions.sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < target - assigned; i += 1) result[fractions[i % fractions.length].id] += 1;
  return result;
}

export function splitSurvivorsAcrossSources({ sourceManifests, survivors }) {
  const ids = sourceManifests.map((source) => source.id);
  const result = Object.fromEntries(ids.map((id) => [id, {}]));
  const keys = new Set(sourceManifests.flatMap((source) => Object.keys(source.ships || {})));
  for (const key of keys) {
    const contributions = sourceManifests.map((source) => ({ id: source.id, weight: Math.max(0, Number(source.ships?.[key] || 0)) }));
    const totalSurvivors = Math.max(0, Number(survivors?.[key] || 0));
    const split = distributeInteger(totalSurvivors, contributions);
    for (const id of ids) if (split[id] > 0) result[id][key] = split[id];
  }
  return result;
}
