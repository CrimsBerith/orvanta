/**
 * Plan item E1: pirate nests, the combat path's own targets. Each empire has five nests, one per tier, that
 * it can raid while still under PvP protection. A nest grows with the empire's fleet (more slowly than the
 * fleet), comes back some hours after it is cleared, and shows a risk label from simulated battles.
 *
 * No database access: the API, the worker and the tests share these rules.
 */
import { COMBAT_SHIPS, simulateBattle } from './combat-engine.js';
import { RESOURCE_KEYS } from './economy.js';

export const MAX_ACTIVE_RAIDS = 3;
export const MIN_NEST_SCALE = 1;
export const MAX_NEST_SCALE = 2.5;
const NEST_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const RISK_SAMPLES = 12;

export const PIRATE_NEST_TIERS = Object.freeze([
  { tier: 1, name: 'Scrap Den', minEmpireLevel: 1, distance: 1, operationSeconds: 120, respawnSeconds: 2 * 3600,
    enemyShips: { spark: 3 }, rewards: { metal: 300, nanite: 120, plasma: 40, data: 20 }, rewardHours: 1.5 },
  { tier: 2, name: 'Raider Outpost', minEmpireLevel: 1, distance: 2, operationSeconds: 180, respawnSeconds: 4 * 3600,
    enemyShips: { spark: 4, falcon: 2 }, rewards: { metal: 500, nanite: 250, plasma: 90, data: 40 }, rewardHours: 2 },
  { tier: 3, name: 'Corsair Hold', minEmpireLevel: 3, distance: 3, operationSeconds: 240, respawnSeconds: 6 * 3600,
    enemyShips: { spark: 4, falcon: 3, lance: 2 }, rewards: { metal: 900, nanite: 450, plasma: 160, data: 70 }, rewardHours: 2.5 },
  { tier: 4, name: 'Black Fleet Bastion', minEmpireLevel: 5, distance: 4, operationSeconds: 300, respawnSeconds: 8 * 3600,
    enemyShips: { falcon: 4, lance: 4, bastion: 1 }, rewards: { metal: 1600, nanite: 800, plasma: 280, data: 120 }, rewardHours: 2.5 },
  { tier: 5, name: 'Dread Citadel', minEmpireLevel: 8, distance: 5, operationSeconds: 360, respawnSeconds: 12 * 3600,
    enemyShips: { falcon: 6, lance: 6, bastion: 3 }, rewards: { metal: 2800, nanite: 1400, plasma: 500, data: 220 }, rewardHours: 3 }
].map((tier) => Object.freeze(tier)));

export function nestTier(tier) {
  return PIRATE_NEST_TIERS[Number(tier) - 1] || null;
}

/** One number for a fleet's fighting weight: attack plus a quarter of what it takes to destroy. */
export function fleetStrength(manifest = {}) {
  return Object.entries(manifest).reduce((sum, [key, quantity]) => {
    const ship = COMBAT_SHIPS[key];
    if (!ship || ship.civilian) return sum;
    return sum + Math.max(0, Number(quantity) || 0) * (ship.attack + (ship.hull + ship.shield) / 4);
  }, 0);
}

/**
 * How much bigger a nest is than its base: the square root of the player's fleet over one and a half times the
 * nest's base, between 1 and 2.5. A fleet that doubles makes the nest about 40% bigger, so growing still pays.
 */
export function nestScale(definition, playerStrength) {
  const reference = 1.5 * fleetStrength(definition.enemyShips);
  const raw = Math.sqrt(Math.max(0, Number(playerStrength) || 0) / reference);
  const bounded = Math.min(MAX_NEST_SCALE, Math.max(MIN_NEST_SCALE, raw));
  return Math.round(bounded * 100) / 100;
}

export function scaleManifest(manifest, scale) {
  return Object.fromEntries(Object.entries(manifest).map(([key, quantity]) => [key, Math.max(1, Math.round(quantity * scale))]));
}

export function scaleRewardShape(rewards, scale) {
  return Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.floor((Number(rewards[key]) || 0) * scale)]));
}

/** The nest a tier spawns for an empire whose fleet has this strength. */
export function spawnNest(definition, playerStrength) {
  const scale = nestScale(definition, playerStrength);
  return { scale, enemyShips: scaleManifest(definition.enemyShips, scale) };
}

/** Where a nest sits: its tier's distance from home, in one of four directions drawn from the empire and tier. */
export function nestPosition(home, empireId, tier, generation = 1) {
  let hash = 2166136261;
  for (const char of `${empireId}:${tier}:${generation}`) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  const distance = nestTier(tier).distance;
  const [dx, dy] = NEST_DIRECTIONS[hash % NEST_DIRECTIONS.length];
  return {
    systemX: Number(home.system_x) + dx * distance,
    systemY: Number(home.system_y) + dy * distance
  };
}

/** Share of simulated battles the player's fleet wins against the nest, from fixed seeds so the label is stable. */
export function raidWinChance(playerShips, enemyShips) {
  if (fleetStrength(playerShips) <= 0) return 0;
  let wins = 0;
  for (let sample = 1; sample <= RISK_SAMPLES; sample += 1) {
    const battle = simulateBattle({ attackerShips: playerShips, defenderShips: enemyShips, seed: sample * 7919 });
    if (battle.outcome === 'attacker_won') wins += 1;
  }
  return wins / RISK_SAMPLES;
}

export function riskLabel(winChance) {
  if (winChance >= 0.8) return 'low';
  if (winChance >= 0.5) return 'medium';
  if (winChance >= 0.2) return 'high';
  return 'extreme';
}

const RAID_RESULTS = {
  attacker_won: { factor: 1, title: 'Nest cleared', narrative: 'The pirates broke and scattered. The nest is empty for now.' },
  draw: { factor: 0.5, title: 'Nest damaged', narrative: 'Both sides pulled back. The nest is weaker, and its survivors are still there.' },
  defender_won: { factor: 0, title: 'Raid repelled', narrative: 'The pirates held the nest. Your surviving ships are returning without loot.' }
};

/** The raid's result: a win pays in full and clears the nest, a draw pays half and leaves the survivors. */
export function evaluateRaid({ ships, enemyShips, seed }) {
  const battle = simulateBattle({ attackerShips: ships, defenderShips: enemyShips, seed: (Math.abs(Number(seed)) >>> 0) || 0x6d2b79f5 });
  const enemyLeft = Object.fromEntries(Object.entries(battle.defenderSurvivors || {}).filter(([, quantity]) => Number(quantity) > 0));
  // A nest with no pirates left is cleared, and pays as a win, even when the raiders were lost with it (finding D12).
  const cleared = battle.outcome === 'attacker_won' || Object.keys(enemyLeft).length === 0;
  const result = cleared ? RAID_RESULTS.attacker_won : RAID_RESULTS[battle.outcome] || RAID_RESULTS.defender_won;
  const factor = result.factor;
  return {
    success: factor > 0,
    cleared,
    rewardFactor: factor,
    battleOutcome: battle.outcome,
    rounds: battle.rounds,
    survivors: battle.attackerSurvivors,
    losses: battle.attackerLosses,
    enemyLosses: battle.defenderLosses,
    enemyLeft,
    title: result.title,
    narrative: result.narrative
  };
}
