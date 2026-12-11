export const PLANET_TYPES = Object.freeze({
  volcanic: { label: 'Volcanic', bonus: 'metal', multiplier: 1.10, penalty: 'habitation_cost' },
  oceanic: { label: 'Oceanic', bonus: 'data', multiplier: 1.10, penalty: 'metal', penaltyMultiplier: 0.95 },
  glacial: { label: 'Glacial', bonus: 'isotope', multiplier: 1.10, penalty: 'habitation_cost' },
  arid: { label: 'Arid', bonus: 'crystal', multiplier: 1.10, penalty: 'population_growth', penaltyMultiplier: 0.95 },
  terran: { label: 'Terran', bonus: 'population', multiplier: 1.08 },
  exotic: { label: 'Exotic', bonus: 'research', multiplier: 1.10, penalty: 'metal', penaltyMultiplier: 0.95 }
});

export const BUILDINGS = Object.freeze({
  metal_extractor: { name: 'Metal Extraction Complex', base: { metal: 500, crystal: 200, isotope: 0 }, baseSeconds: 90, requirements: {}, production: 'metal' },
  crystal_synthesizer: { name: 'Crystal Synthesizer', base: { metal: 700, crystal: 350, isotope: 0 }, baseSeconds: 120, requirements: {}, production: 'crystal' },
  isotope_extractor: { name: 'Isotope Extraction Facility', base: { metal: 800, crystal: 450, isotope: 100 }, baseSeconds: 180, requirements: { metal_extractor: 2 }, production: 'isotope' },
  solar_array: { name: 'Solar Energy Array', base: { metal: 400, crystal: 180, isotope: 0 }, baseSeconds: 60, requirements: {}, production: 'energy' },
  research_lab: { name: 'Science Laboratory', base: { metal: 900, crystal: 600, isotope: 100 }, baseSeconds: 240, requirements: {}, production: null },
  shipyard: { name: 'Shipyard', base: { metal: 1500, crystal: 900, isotope: 300 }, baseSeconds: 360, requirements: { research_lab: 1 }, production: null },
  data_archive: { name: 'Data Archive', base: { metal: 700, crystal: 1000, isotope: 100 }, baseSeconds: 240, requirements: { research_lab: 1 }, production: 'data' },
  orbital_dock: { name: 'Orbital Dock', base: { metal: 2400, crystal: 1400, isotope: 700 }, baseSeconds: 600, requirements: { shipyard: 2 }, production: null }
});

export const TECHNOLOGIES = Object.freeze({
  advanced_metallurgy: { name: 'Advanced Metallurgy', base: { metal: 800, crystal: 400, isotope: 0, data: 40 }, baseSeconds: 240, requirements: { research_lab: 1 } },
  stellar_cartography: { name: 'Stellar Cartography', base: { metal: 500, crystal: 700, isotope: 100, data: 80 }, baseSeconds: 300, requirements: { research_lab: 1 } },
  deep_space_scanning: { name: 'Deep Space Scanning', base: { metal: 900, crystal: 1100, isotope: 250, data: 120 }, baseSeconds: 420, requirements: { research_lab: 2, stellar_cartography: 1 } },
  quantum_computing: { name: 'Quantum Computing', base: { metal: 1200, crystal: 1800, isotope: 500, data: 300 }, baseSeconds: 720, requirements: { research_lab: 3, advanced_metallurgy: 2 } },
  fusion_technology: { name: 'Fusion Technology', base: { metal: 1000, crystal: 900, isotope: 400, data: 100 }, baseSeconds: 480, requirements: { research_lab: 2 } }
});

export const SHIPS = Object.freeze({
  scout: { name: 'Scout', costs: { metal: 300, crystal: 180, isotope: 80 }, buildSeconds: 45, speed: 180, cargo: 50 },
  interceptor: { name: 'Interceptor', costs: { metal: 500, crystal: 250, isotope: 120 }, buildSeconds: 75, speed: 160, cargo: 20 },
  fighter: { name: 'Fighter', costs: { metal: 650, crystal: 300, isotope: 100 }, buildSeconds: 90, speed: 120, cargo: 30 },
  frigate: { name: 'Frigate', costs: { metal: 1200, crystal: 600, isotope: 250 }, buildSeconds: 180, speed: 90, cargo: 100 },
  explorer: { name: 'Explorer', costs: { metal: 900, crystal: 1000, isotope: 400 }, buildSeconds: 210, speed: 100, cargo: 200 }
});

export const STORE_PRODUCTS = Object.freeze({
  industrial_reserve: { name: 'Industrial Reserve', category: 'resources', priceOrbits: 180, effect: { type: 'resources', metal: 1800, crystal: 850, isotope: 250 } },
  research_cache: { name: 'Research Cache', category: 'resources', priceOrbits: 155, effect: { type: 'resources', crystal: 800, data: 350, isotope: 100 } },
  fleet_fuel_reserve: { name: 'Fleet Fuel Reserve', category: 'resources', priceOrbits: 145, effect: { type: 'resources', metal: 900, crystal: 350, isotope: 700 } },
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

export const EXPEDITION_TYPES = Object.freeze({
  resource_survey: { label: 'Resource Survey', seconds: 90, outcomes: [
    { key: 'crystal_cache', weight: 40, reward: { crystal: 320, data: 20 }, narrative: 'A mineral-rich asteroid cluster was mapped.' },
    { key: 'isotope_pocket', weight: 25, reward: { isotope: 260, data: 15 }, narrative: 'A stable isotope pocket was identified.' },
    { key: 'empty_scan', weight: 20, reward: { data: 45 }, narrative: 'No harvestable deposit, but useful sensor data was recovered.' },
    { key: 'old_probe', weight: 15, reward: { metal: 180, data: 90 }, narrative: 'An old probe was recovered with intact survey logs.' }
  ] },
  deep_space_exploration: { label: 'Deep Space Exploration', seconds: 180, outcomes: [
    { key: 'unknown_signal', weight: 35, reward: { data: 180, crystal: 120 }, narrative: 'An unknown repeating signal was recorded. A discovery chain may be available.' },
    { key: 'derelict', weight: 20, reward: { metal: 450, crystal: 180 }, narrative: 'A derelict transport was salvaged.' },
    { key: 'ancient_trace', weight: 10, reward: { data: 320, isotope: 120 }, narrative: 'An ancient structure was found. The archive has been updated.' },
    { key: 'hazard', weight: 15, reward: { data: 60 }, narrative: 'A radiation field forced an early return. Sensor data was preserved.' },
    { key: 'quiet_region', weight: 20, reward: { data: 100 }, narrative: 'The region was charted and marked as navigable.' }
  ] },
  anomaly_research: { label: 'Anomaly Research', seconds: 240, outcomes: [
    { key: 'stable_anomaly', weight: 20, reward: { data: 450, isotope: 180 }, narrative: 'A stable anomaly was measured. Quantum research data recovered.' },
    { key: 'unstable_anomaly', weight: 25, reward: { data: 220 }, narrative: 'The anomaly destabilized; the fleet withdrew with partial readings.' },
    { key: 'exotic_trace', weight: 10, reward: { data: 280, crystal: 100 }, narrative: 'An exotic matter trace was detected and recorded for later study.' },
    { key: 'empty_anomaly', weight: 45, reward: { data: 130 }, narrative: 'No stable phenomenon was confirmed, but the survey improved local charts.' }
  ] }
});
