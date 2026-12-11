export const DEFENSE_STRUCTURES = Object.freeze({
  missile_battery: Object.freeze({
    key: 'missile_battery', name: 'Missile Battery', hull: 620, shield: 90, attack: 115,
    costs: Object.freeze({ metal: 720, crystal: 280, isotope: 50 }), buildSeconds: 180, maxPerPlanet: 250
  }),
  orbital_turret: Object.freeze({
    key: 'orbital_turret', name: 'Orbital Turret', hull: 1450, shield: 360, attack: 235,
    costs: Object.freeze({ metal: 1550, crystal: 680, isotope: 160 }), buildSeconds: 420, maxPerPlanet: 100
  }),
  shield_generator: Object.freeze({
    key: 'shield_generator', name: 'Planetary Shield Generator', hull: 2500, shield: 3400, attack: 0,
    costs: Object.freeze({ metal: 2100, crystal: 1450, isotope: 520 }), buildSeconds: 600, maxPerPlanet: 20
  }),
  drone_swarm: Object.freeze({
    key: 'drone_swarm', name: 'Automated Defense Drones', hull: 240, shield: 70, attack: 58,
    costs: Object.freeze({ metal: 460, crystal: 230, isotope: 45 }), buildSeconds: 135, maxPerPlanet: 500
  })
});

export function defenseBuildCost(defenseKey, quantity) {
  const def = DEFENSE_STRUCTURES[defenseKey];
  if (!def) throw new Error('Unknown defense structure.');
  const q = Math.max(1, Math.min(def.maxPerPlanet, Math.floor(Number(quantity) || 0)));
  const scale = 1 + (q - 1) * 0.025;
  return Object.fromEntries(Object.entries(def.costs).map(([key, value]) => [key, Math.ceil(value * q * scale)]));
}

export function defenseBuildDuration(defenseKey, quantity) {
  const def = DEFENSE_STRUCTURES[defenseKey];
  if (!def) throw new Error('Unknown defense structure.');
  return Math.max(60, Math.ceil(def.buildSeconds * Math.max(1, quantity) * (1 + Math.max(0, quantity - 1) * 0.01)));
}

export function validateDefenseManifest(input, { maxTotal = 1000 } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Defense manifest must be an object.');
  const manifest = {};
  let total = 0;
  for (const [key, value] of Object.entries(input)) {
    const def = DEFENSE_STRUCTURES[key];
    if (!def) throw new TypeError(`Unknown defense structure: ${key}`);
    if (!Number.isSafeInteger(value) || value < 0 || value > def.maxPerPlanet) throw new TypeError(`Invalid quantity for ${key}.`);
    if (value > 0) { manifest[key] = value; total += value; }
  }
  if (total > maxTotal) throw new TypeError(`Defense manifest exceeds ${maxTotal} units.`);
  return manifest;
}
