/**
 * Plan item D3: artifacts. Finishing a discovery chain (D1) finds its artifact, a small passive bonus.
 * Up to three can be equipped at once; only equipped artifacts count.
 *
 * No database access: the API, the worker and the tests share these rules.
 */
import { DISCOVERY_CHAINS } from './discovery-chains.js';

export const MAX_EQUIPPED_ARTIFACTS = 3;

/** Every bonus an artifact can give. Time and fuel bonuses shorten or cheapen; the rest add or discount. */
export const ARTIFACT_BONUS_TYPES = Object.freeze([
  'building_time', 'research_time', 'expedition_time', 'expedition_fuel', 'expedition_reward', 'market_price'
]);

/** No stack of bonuses ever takes more than half off a timer or a price. */
export const MAX_ARTIFACT_BONUS = 0.5;

export const ARTIFACTS = Object.freeze(DISCOVERY_CHAINS.map((chain) => Object.freeze({
  key: chain.artifact.key,
  name: chain.artifact.name,
  effect: chain.artifact.effect,
  bonus: Object.freeze({ ...chain.artifact.bonus }),
  chainKey: chain.key,
  chainTitle: chain.title,
  npc: chain.npc
})));

export const ARTIFACT_BY_KEY = Object.freeze(Object.fromEntries(ARTIFACTS.map((artifact) => [artifact.key, artifact])));

/** Sums the bonuses of the equipped artifacts by type, ignoring unknown keys and capping each type. */
export function artifactBonuses(equippedKeys = []) {
  const totals = Object.fromEntries(ARTIFACT_BONUS_TYPES.map((type) => [type, 0]));
  for (const key of new Set(equippedKeys)) {
    const bonus = ARTIFACT_BY_KEY[key]?.bonus;
    if (bonus && bonus.type in totals) totals[bonus.type] += Number(bonus.value) || 0;
  }
  for (const type of ARTIFACT_BONUS_TYPES) totals[type] = Math.min(MAX_ARTIFACT_BONUS, Math.max(0, totals[type]));
  return totals;
}

/** A timer or a cost made smaller by a bonus share; never below one when it started at one or more. */
export function reduceByBonus(amount, share) {
  const value = Number(amount) || 0;
  if (value <= 0 || !share) return value;
  return Math.max(1, Math.ceil(value * (1 - Math.min(MAX_ARTIFACT_BONUS, share))));
}

/** A reward made larger by a bonus share, rounded down per resource. */
export function increaseByBonus(reward, share) {
  if (!share) return { ...reward };
  return Object.fromEntries(Object.entries(reward || {}).map(([key, value]) => [key, Math.floor((Number(value) || 0) * (1 + share))]));
}

/** The artifact list a player sees: every artifact, whether they found it, and whether it is equipped. */
export function artifactsView(foundRows = []) {
  const found = new Map(foundRows.map((row) => [row.artifact_key, row]));
  const equippedKeys = foundRows.filter((row) => row.equipped_at).map((row) => row.artifact_key);
  return {
    maxEquipped: MAX_EQUIPPED_ARTIFACTS,
    equippedCount: equippedKeys.length,
    bonuses: artifactBonuses(equippedKeys),
    artifacts: ARTIFACTS.map((artifact) => {
      const row = found.get(artifact.key);
      return { ...artifact, bonus: { ...artifact.bonus }, found: Boolean(row), equipped: Boolean(row?.equipped_at), foundAt: row?.completed_at || null };
    })
  };
}
