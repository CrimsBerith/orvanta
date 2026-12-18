export const PLANET_TYPES = Object.freeze({
  volcanic: { label: 'Volcanic', bonus: 'metal', multiplier: 1.10, penalty: 'habitation_cost' },
  oceanic: { label: 'Oceanic', bonus: 'data', multiplier: 1.10, penalty: 'metal', penaltyMultiplier: 0.95 },
  glacial: { label: 'Glacial', bonus: 'plasma', multiplier: 1.10, penalty: 'habitation_cost' },
  arid: { label: 'Arid', bonus: 'nanite', multiplier: 1.10, penalty: 'population_growth', penaltyMultiplier: 0.95 },
  terran: { label: 'Terran', bonus: 'population', multiplier: 1.08 },
  exotic: { label: 'Exotic', bonus: 'research', multiplier: 1.10, penalty: 'metal', penaltyMultiplier: 0.95 }
});

export const BUILDINGS = Object.freeze({
  deep_bore: { costGrowth: 1.25, name: 'Deep Bore', base: { metal: 500, nanite: 200, plasma: 0 }, baseSeconds: 90, requirements: {}, production: 'metal' },
  nanite_hive: { costGrowth: 1.25, name: 'Nanite Hive', base: { metal: 700, nanite: 350, plasma: 0 }, baseSeconds: 120, requirements: {}, production: 'nanite' },
  star_siphon: { costGrowth: 1.25, name: 'Star Siphon', base: { metal: 800, nanite: 450, plasma: 100 }, baseSeconds: 180, requirements: { deep_bore: 2 }, production: 'plasma' },
  energy_core: { costGrowth: 1.3, name: 'Energy Core', base: { metal: 400, nanite: 180, plasma: 0 }, baseSeconds: 60, requirements: {}, production: 'energy' },
  codex: { costGrowth: 2, name: 'Codex', base: { metal: 900, nanite: 600, plasma: 100 }, baseSeconds: 240, requirements: {}, production: null },
  slipway: { costGrowth: 2, name: 'Slipway', base: { metal: 1500, nanite: 900, plasma: 300 }, baseSeconds: 360, requirements: { codex: 1 }, production: null },
  memory_core: { costGrowth: 1.6, name: 'Memory Core', base: { metal: 700, nanite: 1000, plasma: 100 }, baseSeconds: 240, requirements: { codex: 1 }, production: 'data' },
  storage_sphere: { costGrowth: 1.6, name: 'Storage Sphere', base: { metal: 1000, nanite: 500, plasma: 0 }, baseSeconds: 120, requirements: {}, production: 'storage' },
  orbital_ring: { costGrowth: 2, name: 'Orbital Ring', base: { metal: 2400, nanite: 1400, plasma: 700 }, baseSeconds: 600, requirements: { slipway: 2 }, production: null },
  robotics_bay: { costGrowth: 2, name: 'Robotics Bay', base: { metal: 600, nanite: 300, plasma: 100 }, baseSeconds: 600, requirements: {}, production: null },
  nanite_foundry: { costGrowth: 2, name: 'Nanite Foundry', base: { metal: 8000, nanite: 6000, plasma: 2500, data: 1000 }, baseSeconds: 3600, requirements: { robotics_bay: 5, codex: 4 }, production: null },
  terraformer: { costGrowth: 2, name: 'Terraformer', base: { metal: 0, nanite: 40000, plasma: 20000, data: 0 }, baseSeconds: 1800, requirements: { nanite_foundry: 1, energy_technology: 12 }, production: 'terraformer' }
});

// Plan item B6: every technology sits in one of five branches (see research-tree.js for its effect).
export const TECHNOLOGIES = Object.freeze({
  alloy_science: { name: 'Alloy Science', costGrowth: 2.0, branch: 'industry', base: { metal: 800, nanite: 400, plasma: 0, data: 40 }, baseSeconds: 240, requirements: { codex: 1 } },
  plasma_containment: { name: 'Plasma Containment', costGrowth: 2.0, branch: 'industry', base: { metal: 1000, nanite: 900, plasma: 400, data: 100 }, baseSeconds: 480, requirements: { codex: 2 } },
  quantum_mind: { name: 'Quantum Mind', costGrowth: 2.0, branch: 'quantum', base: { metal: 1200, nanite: 1800, plasma: 500, data: 300 }, baseSeconds: 720, requirements: { codex: 3, alloy_science: 2 } },
  drydock_doctrine: { name: 'Drydock Doctrine', costGrowth: 2.0, branch: 'military', base: { metal: 1400, nanite: 1000, plasma: 300, data: 120 }, baseSeconds: 540, requirements: { codex: 2, slipway: 1 } },
  star_atlas: { name: 'Star Atlas', costGrowth: 2.0, branch: 'exploration', base: { metal: 500, nanite: 700, plasma: 100, data: 80 }, baseSeconds: 300, requirements: { codex: 1 } },
  far_listening: { name: 'Far Listening', costGrowth: 2.0, branch: 'exploration', base: { metal: 900, nanite: 1100, plasma: 250, data: 120 }, baseSeconds: 420, requirements: { codex: 2, star_atlas: 1 } },
  overseer_ai: { name: 'Overseer AI', costGrowth: 2.0, branch: 'ai', base: { metal: 2000, nanite: 2400, plasma: 800, data: 600 }, baseSeconds: 900, requirements: { codex: 4, quantum_mind: 2 } },
  energy_technology: { name: 'Energy Technology', costGrowth: 2.0, branch: 'industry', base: { metal: 800, nanite: 1600, plasma: 800, data: 160 }, baseSeconds: 900, requirements: { codex: 3, alloy_science: 1 } },
  astrophysics: { name: 'Astrophysics', costGrowth: 2.0, branch: 'exploration', base: { metal: 4000, nanite: 8000, plasma: 4000, data: 600 }, baseSeconds: 1800, requirements: { codex: 2 } },
  hyperspace_technology: { name: 'Hyperspace Technology', costGrowth: 2.0, branch: 'military', base: { metal: 10000, nanite: 20000, plasma: 10000, data: 2000 }, baseSeconds: 3600, requirements: { codex: 4, alloy_science: 2 } }
});

// What a new empire starts with. Resources retain migration 001 defaults; capacities use migration 039.
export const STARTING_BUILDINGS = Object.freeze({ deep_bore: 1, nanite_hive: 1, star_siphon: 1, energy_core: 2, codex: 1, memory_core: 0 });
export const STARTING_SHIPS = Object.freeze({ spark: 2 });
export const STARTING_PLANET = Object.freeze({
  resources: Object.freeze({ metal: 1200, nanite: 700, plasma: 400, data: 100 }),
  capacity: Object.freeze({ metal: 12000, nanite: 9600, plasma: 7200, data: 6000 })
});

// The one ship catalog: build costs and time, travel, cargo and combat stats. Combat, wreckage,
// contracts and the shipyard all read these entries.
export const SHIPS = Object.freeze({
  spark: Object.freeze({ name: 'Spark', costs: Object.freeze({ metal: 300, nanite: 180, plasma: 80 }), buildSeconds: 45, speed: 180, cargo: 50, fuel: 2, hull: 120, shield: 25, attack: 12 }),
  falcon: Object.freeze({ name: 'Falcon', costs: Object.freeze({ metal: 500, nanite: 250, plasma: 120 }), buildSeconds: 75, speed: 160, cargo: 20, fuel: 3, hull: 240, shield: 80, attack: 61, role: 'skirmisher', counters: Object.freeze({ lance: 1.5 }) }),
  lance: Object.freeze({ name: 'Lance', costs: Object.freeze({ metal: 650, nanite: 300, plasma: 100 }), buildSeconds: 90, speed: 120, cargo: 30, fuel: 4, hull: 270, shield: 90, attack: 72, role: 'breaker', counters: Object.freeze({ bastion: 1.5 }) }),
  bastion: Object.freeze({ name: 'Bastion', costs: Object.freeze({ metal: 1200, nanite: 600, plasma: 250 }), buildSeconds: 180, speed: 90, cargo: 100, fuel: 9, hull: 590, shield: 190, attack: 123, role: 'line', counters: Object.freeze({ falcon: 1.5 }) }),
  wayfarer: Object.freeze({ name: 'Wayfarer', costs: Object.freeze({ metal: 900, nanite: 1000, plasma: 400 }), buildSeconds: 210, speed: 100, cargo: 200, fuel: 7, hull: 230, shield: 120, attack: 15 }),
  // Founds a colony and is used up when it lands (plan item B4).
  seed_ark: Object.freeze({ name: 'Seed Ark', costs: Object.freeze({ metal: 8000, nanite: 6000, plasma: 2500 }), buildSeconds: 1500, speed: 80, cargo: 0, fuel: 20, hull: 400, shield: 100, attack: 0, civilian: true, requirements: Object.freeze({ slipway: 2 }) }),
  singularity_engine: Object.freeze({ name: 'Singularity Engine', costs: Object.freeze({ metal: 500000, nanite: 250000, plasma: 100000, data: 5000 }), buildSeconds: 86400, speed: 35, cargo: 0, fuel: 250, hull: 12000, shield: 3000, attack: 2400, role: 'siege', moonBreaker: true, requirements: Object.freeze({ slipway: 8, hyperspace_technology: 7 }) })
});

export const STORE_PRODUCTS = Object.freeze({
  industrial_reserve: { name: 'Industrial Reserve', category: 'resources', priceOrbits: 180, effect: { type: 'resources', metal: 1800, nanite: 850, plasma: 250 } },
  research_cache: { name: 'Research Cache', category: 'resources', priceOrbits: 155, effect: { type: 'resources', nanite: 800, data: 350, plasma: 100 } },
  fleet_fuel_reserve: { name: 'Fleet Fuel Reserve', category: 'resources', priceOrbits: 145, effect: { type: 'resources', metal: 900, nanite: 350, plasma: 700 } },
  construction_overdrive: { name: 'Construction Overdrive', category: 'boost', priceOrbits: 90, effect: { type: 'build_reduction', seconds: 900 } },
  quantum_research_burst: { name: 'Quantum Research Burst', category: 'boost', priceOrbits: 90, effect: { type: 'research_reduction', seconds: 900 } },
  industrial_overdrive: { name: 'Industrial Overdrive', category: 'boost', priceOrbits: 260, effect: { type: 'production_bonus', percent: 0.20, seconds: 86400 } },
  frontier_membership_7d: { name: 'Frontier Membership · 7 days', category: 'membership', priceOrbits: 550, effect: { type: 'membership', percent: 0.05, seconds: 604800 } },
  combat_protocol_charge: { name: 'Combat Protocol · +5% attack (one battle)', category: 'combat', priceOrbits: 220, effect: { type: 'combat_charge', attackBonus: 0.05, validitySeconds: 2592000 } }
});

export const TOPUP_PACKAGES = Object.freeze({
  scout: { name: 'Scout Pack', orbits: 100, priceLabel: '49.90 TRY (illustrative)', provider: 'SIMULATED' },
  frontier: { name: 'Frontier Pack', orbits: 550, priceLabel: '199.90 TRY (illustrative)', provider: 'SIMULATED' },
  dominion: { name: 'Dominion Pack', orbits: 1250, priceLabel: '399.90 TRY (illustrative)', provider: 'SIMULATED' }
});

// Plan item D4: an outcome pays `hours` (1.5 to 3) times the planet's output over the mission's seconds; `reward` sets
// the mix of resources and the least it pays (src/production-rewards.js).
export const EXPEDITION_TYPES = Object.freeze({
  resource_survey: { label: 'Resource Survey', seconds: 90, outcomes: [
    { key: 'nanite_cache', weight: 40, hours: 2, reward: { nanite: 320, data: 20 }, narrative: 'A mineral-rich asteroid cluster was mapped.' },
    { key: 'plasma_pocket', weight: 25, hours: 2, reward: { plasma: 260, data: 15 }, narrative: 'A stable plasma pocket was identified.' },
    { key: 'empty_scan', weight: 20, hours: 1.5, reward: { data: 45 }, narrative: 'No harvestable deposit, but useful sensor data was recovered.' },
    { key: 'old_probe', weight: 15, hours: 2.5, reward: { metal: 180, data: 90 }, narrative: 'An old probe was recovered with intact survey logs.' }
  ] },
  deep_space_exploration: { label: 'Deep Space Exploration', seconds: 180, outcomes: [
    { key: 'unknown_signal', weight: 35, hours: 2.5, reward: { data: 180, nanite: 120 }, narrative: 'An unknown repeating signal was recorded. A discovery chain may be available.' },
    { key: 'derelict', weight: 20, hours: 2.5, reward: { metal: 450, nanite: 180 }, narrative: 'A derelict transport was salvaged.' },
    { key: 'ancient_trace', weight: 10, hours: 3, reward: { data: 320, plasma: 120 }, narrative: 'An ancient structure was found. The archive has been updated.' },
    { key: 'hazard', weight: 15, hours: 1.5, reward: { data: 60 }, narrative: 'A radiation field forced an early return. Sensor data was preserved.' },
    { key: 'quiet_region', weight: 20, hours: 1.5, reward: { data: 100 }, narrative: 'The region was charted and marked as navigable.' }
  ] }
});
