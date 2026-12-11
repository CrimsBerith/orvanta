export const RESOURCE_KEYS = Object.freeze(['metal', 'crystal', 'isotope', 'data']);

export const MEGA_PROJECTS = Object.freeze({
  galactic_gate: {
    name: 'Galactic Gate',
    description: 'A stabilized transit corridor that accelerates allied sector operations.',
    requirements: { metal: 250000, crystal: 180000, isotope: 90000, data: 4000 },
    buildSeconds: 48 * 60 * 60,
    effect: { key: 'sector_travel_speed', label: '20% faster sector operations', value: 0.20 }
  },
  orbital_shipyard: {
    name: 'Orbital Shipyard',
    description: 'An alliance shipbuilding complex that improves production in the controlled sector.',
    requirements: { metal: 180000, crystal: 100000, isotope: 60000, data: 2500 },
    buildSeconds: 24 * 60 * 60,
    effect: { key: 'ship_build_speed', label: '10% faster ship production in sector', value: 0.10 }
  },
  research_array: {
    name: 'Research Array',
    description: 'A distributed science network that accelerates allied research in the sector.',
    requirements: { metal: 120000, crystal: 180000, isotope: 35000, data: 6000 },
    buildSeconds: 36 * 60 * 60,
    effect: { key: 'research_speed', label: '10% faster research in sector', value: 0.10 }
  }
});

const SECTOR_KEYS = new Set([
  'haven-nw', 'haven-n', 'haven-ne', 'haven-w', 'haven-core', 'haven-e', 'haven-sw', 'haven-s', 'haven-se'
]);

export function isValidSectorKey(key) {
  return typeof key === 'string' && SECTOR_KEYS.has(key);
}

export function calculateSectorInfluence(operationType, manifest, shipDefinitions) {
  const entries = Object.entries(manifest || {}).filter(([, count]) => Number(count) > 0);
  const shipCount = entries.reduce((sum, [, count]) => sum + Number(count), 0);
  const totalAttack = entries.reduce((sum, [key, count]) => sum + Number(shipDefinitions[key]?.attack || 0) * Number(count), 0);
  const explorers = Number(manifest?.explorer || 0);
  const scouts = Number(manifest?.scout || 0);
  if (operationType === 'patrol') return Math.min(240, 45 + Math.floor(totalAttack / 12) + shipCount * 2);
  if (operationType === 'survey') return Math.min(180, 55 + explorers * 24 + scouts * 8 + Math.floor(shipCount / 2));
  return 0;
}

export function mergeFunding(current, addition) {
  const next = {};
  for (const key of RESOURCE_KEYS) {
    const before = Math.max(0, Math.floor(Number(current?.[key]) || 0));
    const add = Math.max(0, Math.floor(Number(addition?.[key]) || 0));
    next[key] = before + add;
  }
  return next;
}

export function projectReadiness(funded, requirements) {
  return RESOURCE_KEYS.every((key) => Number(funded?.[key] || 0) >= Number(requirements?.[key] || 0));
}

export function capProjectContribution(funded, requirements, requested) {
  const result = {};
  for (const key of RESOURCE_KEYS) {
    const amount = Number(requested?.[key] || 0);
    if (!Number.isSafeInteger(amount) || amount < 0) return { ok: false, code: 'INVALID_CONTRIBUTION' };
    const remaining = Math.max(0, Number(requirements?.[key] || 0) - Number(funded?.[key] || 0));
    if (amount > remaining) return { ok: false, code: 'CONTRIBUTION_EXCEEDS_REMAINING', resource: key, remaining };
    result[key] = amount;
  }
  if (Object.values(result).every((value) => value === 0)) return { ok: false, code: 'EMPTY_CONTRIBUTION' };
  return { ok: true, resources: result };
}

export function selectSectorController(ranks, threshold, nowMs = Date.now(), currentControllerId = null, lockUntilMs = 0) {
  if (!Array.isArray(ranks) || ranks.length === 0) return { controllerId: currentControllerId, changed: false, reason: 'no_influence' };
  const ordered = [...ranks].sort((a, b) => Number(b.influence_points) - Number(a.influence_points));
  const top = ordered[0];
  const second = Number(ordered[1]?.influence_points || 0);
  const topScore = Number(top.influence_points || 0);
  if (topScore < Number(threshold)) return { controllerId: currentControllerId, changed: false, reason: 'below_threshold' };
  if (topScore < Math.max(Number(threshold), Math.ceil(second * 1.2))) return { controllerId: currentControllerId, changed: false, reason: 'lead_too_small' };
  if (currentControllerId && currentControllerId !== top.alliance_id && Number(lockUntilMs) > nowMs) {
    return { controllerId: currentControllerId, changed: false, reason: 'control_locked' };
  }
  if (currentControllerId === top.alliance_id) return { controllerId: currentControllerId, changed: false, reason: 'already_controller' };
  return { controllerId: top.alliance_id, changed: true, reason: 'captured' };
}
