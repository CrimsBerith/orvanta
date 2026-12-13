import { SHIPS } from './catalog.js';
import { DEFENSE_STRUCTURES } from './defense-catalog.js';

const WRECKAGE_RESOURCES = Object.freeze(['metal', 'nanite', 'plasma']);
const WRECKAGE_SHARE = 0.20;

// A fifth of what the lost ships and defenses cost stays in the field: metal, nanite and plasma.
export function calculateWreckageFromLosses({ shipLosses = {}, defenseLosses = {} } = {}) {
  const value = { metal: 0, nanite: 0, plasma: 0 };
  const add = (catalog, losses) => {
    for (const [key, raw] of Object.entries(losses)) {
      const quantity = Math.max(0, Math.floor(Number(raw) || 0));
      const costs = catalog[key]?.costs;
      if (!costs) continue;
      for (const resource of WRECKAGE_RESOURCES) value[resource] += (costs[resource] || 0) * quantity;
    }
  };
  add(SHIPS, shipLosses);
  add(DEFENSE_STRUCTURES, defenseLosses);
  return Object.fromEntries(WRECKAGE_RESOURCES.map((resource) => [resource, Math.floor(value[resource] * WRECKAGE_SHARE)]));
}

// Cargo fills with metal first, then nanite, then plasma.
export function planSalvageReservation({ availableMetal, availableNanite, availablePlasma = 0, cargoCapacity }) {
  let left = Math.max(0, Math.floor(Number(cargoCapacity) || 0));
  const take = (available) => {
    const amount = Math.min(Math.max(0, Math.floor(Number(available) || 0)), left);
    left -= amount;
    return amount;
  };
  const metal = take(availableMetal);
  const nanite = take(availableNanite);
  const plasma = take(availablePlasma);
  return { metal, nanite, plasma, total: metal + nanite + plasma };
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
