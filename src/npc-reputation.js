/**
 * Plan item D2: NPC reputation. Each starter NPC keeps one relation score per player (-100..100, the existing
 * empire_relations row). The score maps to five tiers. Every tier opens something with that NPC: a market
 * discount, a higher contract tier, one more daily run, and at the top a ship-module plan.
 * Pure rules only; src/npc-reputation-db.js writes them.
 */

export const REPUTATION_TIERS = Object.freeze([
  Object.freeze({ tier: 1, key: 'stranger', name: 'Stranger', minScore: -100, marketDiscount: 0, extraDailyRuns: 0 }),
  Object.freeze({ tier: 2, key: 'contact', name: 'Contact', minScore: 10, marketDiscount: 0.03, extraDailyRuns: 0 }),
  Object.freeze({ tier: 3, key: 'partner', name: 'Partner', minScore: 35, marketDiscount: 0.06, extraDailyRuns: 0 }),
  Object.freeze({ tier: 4, key: 'trusted', name: 'Trusted', minScore: 60, marketDiscount: 0.09, extraDailyRuns: 1 }),
  Object.freeze({ tier: 5, key: 'sworn', name: 'Sworn ally', minScore: 85, marketDiscount: 0.12, extraDailyRuns: 1 })
]);

export const MAX_REPUTATION_TIER = REPUTATION_TIERS.length;
export const MODULE_PLAN_TIER = 5;

/** Empire points (quest path) for reaching a tier for the first time, in hours of output. */
export const TIER_REWARD_HOURS = 1.5;

/** Reputation a discovery chain gives the NPC it belongs to (plan item D1 chains, D2 reputation). */
export const CHAIN_STEP_REPUTATION = 2;
export const CHAIN_FINALE_REPUTATION = 6;

/** The plan each NPC hands over at the top tier. Building the module itself is not part of this stage. */
export const NPC_MODULE_PLANS = Object.freeze({
  asterion_compact: Object.freeze({ key: 'bulwark_plating', name: 'Bulwark Plating', summary: 'Layered hull plating from the Asterion yards.' }),
  helion_exchange: Object.freeze({ key: 'cargo_lattice', name: 'Cargo Lattice', summary: 'A folding hold frame Helion uses on its long freight runs.' }),
  veyra_survey_union: Object.freeze({ key: 'deep_sounder', name: 'Deep Sounder', summary: 'The long-range sensor mast of the Veyra survey ships.' })
});

function clampScore(score) {
  const value = Math.trunc(Number(score) || 0);
  return Math.max(-100, Math.min(100, value));
}

export function tierForScore(score) {
  const value = clampScore(score);
  let current = REPUTATION_TIERS[0];
  for (const tier of REPUTATION_TIERS) if (value >= tier.minScore) current = tier;
  return current;
}

/** Tiers crossed upward when a score moves from `before` to `after`; empty when it stays or falls. */
export function tiersGained(before, after) {
  const from = tierForScore(before).tier;
  const to = tierForScore(after).tier;
  return REPUTATION_TIERS.filter((tier) => tier.tier > from && tier.tier <= to).map((tier) => tier.tier);
}

/** A price after the tier's discount, rounded up so a trade never becomes free. */
export function discountedAmount(amount, discount) {
  const base = Math.max(0, Math.floor(Number(amount) || 0));
  if (base === 0) return 0;
  const rate = Math.max(0, Math.min(0.5, Number(discount) || 0));
  return Math.max(1, Math.ceil(base * (1 - rate)));
}

/** What the client shows for one NPC: the tier, how far to the next, and what the tier gives. */
export function reputationView(handle, score, { planEarned = false } = {}) {
  const value = clampScore(score);
  const current = tierForScore(value);
  const next = REPUTATION_TIERS.find((tier) => tier.tier === current.tier + 1) || null;
  const span = next ? next.minScore - Math.max(current.minScore, 0) : 0;
  const progress = next ? Math.max(0, Math.min(1, (value - Math.max(current.minScore, 0)) / span)) : 1;
  const plan = NPC_MODULE_PLANS[handle] || null;
  return {
    handle,
    score: value,
    tier: current.tier,
    tierKey: current.key,
    tierName: current.name,
    maxTier: MAX_REPUTATION_TIER,
    nextTier: next ? { tier: next.tier, name: next.name, minScore: next.minScore } : null,
    progress: Math.round(progress * 100) / 100,
    marketDiscount: current.marketDiscount,
    extraDailyRuns: current.extraDailyRuns,
    modulePlan: plan ? { ...plan, unlockTier: MODULE_PLAN_TIER, unlocked: Boolean(planEarned) || current.tier >= MODULE_PLAN_TIER } : null
  };
}
