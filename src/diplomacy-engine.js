/**
 * Plan item Y2: the diplomacy and alliance path. Pure rules only; src/diplomacy.js writes them.
 *
 * A player sends an envoy to one of the starter NPCs. A goodwill envoy carries a gift and comes back with standing.
 * A treaty envoy comes back with the NPC's counter-offer: a tribute for one of three treaty types. The player signs
 * it, bargains (at most twice; each round may lower the tribute or harden it a little) or lets it lapse. A signed
 * treaty runs for a set number of days. Breaking it costs a fixed, limited amount of standing, the tribute already
 * paid, and a written cooldown before the next treaty with that NPC. None of this needs an alliance.
 *
 * Alliance members pick a duty. Empire points a member earns on the path that matches the duty also count toward
 * the alliance charter, a shared project whose stages raise a banner. The charter adds a shared goal only: it gives
 * no member points of its own, so a solo player loses nothing.
 */
import { createHash } from 'node:crypto';
import { TRADE_MARKETS } from './trade-engine.js';

/** The three NPCs an envoy can visit, at the distance of their home market. */
export const ENVOY_TARGETS = Object.freeze(Object.fromEntries(
  Object.values(TRADE_MARKETS).filter((market) => market.npcHandle).map((market) => [market.npcHandle, Object.freeze({
    handle: market.npcHandle, marketKey: market.key, distance: market.distance
  })])
));

/** An envoy's round trip: out, talks, back. Never over 30 minutes (plan rule for the first week). */
export const ENVOY_BASE_SECONDS = 300;
export const ENVOY_SECONDS_PER_DISTANCE = 100;
export const MAX_ACTIVE_ENVOYS = 2;

export function envoySeconds(handle) {
  const target = ENVOY_TARGETS[handle];
  if (!target) throw new Error(`Unknown envoy target: ${handle}`);
  return 2 * (ENVOY_BASE_SECONDS + ENVOY_SECONDS_PER_DISTANCE * target.distance);
}

/** A goodwill envoy's gift (KE) and the standing it brings back. */
export const GOODWILL_GIFT_KE = 600;
export const GOODWILL_REPUTATION = 2;

/**
 * The three treaty types. Each one pays into another path (plan: safe route to trade, market discount to
 * building, standing to quests) and none adds combat power.
 */
export const TREATY_TYPES = Object.freeze({
  quiet_lanes: Object.freeze({
    key: 'quiet_lanes', name: 'Quiet Lanes Accord', kind: 'non_aggression', minTier: 1, baseTributeKe: 2400,
    summary: 'The NPC keeps its lanes clear: convoys to or from its market face half the raid risk.'
  }),
  tariff_concord: Object.freeze({
    key: 'tariff_concord', name: 'Tariff Concord', kind: 'trade', minTier: 2, baseTributeKe: 3000,
    summary: 'Its market sells to you 5% cheaper: NPC market lots and trade cargo bought there.'
  }),
  shared_survey: Object.freeze({
    key: 'shared_survey', name: 'Shared Survey Compact', kind: 'research', minTier: 2, baseTributeKe: 2000,
    summary: 'Its surveyors share their findings: standing grows each day the compact holds.'
  })
});

export const TARIFF_DISCOUNT = 0.05;
export const SURVEY_REPUTATION_PER_DAY = 1;
export const SIGNING_REPUTATION = 2;

/** Treaty lengths on offer, in days, and the tribute factor of each (a longer treaty is a little cheaper per day). */
export const TREATY_DAYS = Object.freeze({ 3: 1, 7: 1.8 });

/** Bargaining: at most two rounds. Success takes 15% off; failure adds 5% and costs one point of standing. */
export const MAX_BARGAIN_ROUNDS = 2;
export const BARGAIN_SUCCESS_BASE = 0.6;
export const BARGAIN_SUCCESS_STEP = 0.15;
export const BARGAIN_SUCCESS_PER_TIER = 0.05;
export const BARGAIN_DISCOUNT = 0.15;
export const BARGAIN_HARDEN = 0.05;
export const BARGAIN_REPUTATION_LOSS = 1;

/** An offer waits this long after the envoy is home. */
export const OFFER_HOURS = 24;

/** Breaking a treaty: the whole loss, written down before signing. */
export const BREAK_REPUTATION_LOSS = 8;
export const BREAK_COOLDOWN_HOURS = 24;

/** Envoy titles by treaties signed. Each title opens treaty slots; the last one adds a banner. Cosmetic otherwise. */
export const ENVOY_TITLES = Object.freeze([
  Object.freeze({ key: 'attache', name: 'Attaché', minSigned: 0, treatySlots: 1 }),
  Object.freeze({ key: 'envoy', name: 'Envoy', minSigned: 3, treatySlots: 2 }),
  Object.freeze({ key: 'ambassador', name: 'Ambassador', minSigned: 8, treatySlots: 3 }),
  Object.freeze({ key: 'plenipotentiary', name: 'Plenipotentiary', minSigned: 15, treatySlots: 3, banner: 'laurel_seal' })
]);

/** Alliance duties and the Empire path each one feeds into the charter. */
export const ALLIANCE_DUTIES = Object.freeze({
  commander: Object.freeze({ key: 'commander', name: 'Commander', path: 'combat' }),
  merchant: Object.freeze({ key: 'merchant', name: 'Merchant', path: 'trade' }),
  architect: Object.freeze({ key: 'architect', name: 'Architect', path: 'build' }),
  explorer: Object.freeze({ key: 'explorer', name: 'Explorer', path: 'quest' })
});
export const DUTY_CHANGE_HOURS = 24;

/** The alliance charter's stages: total duty points needed, and the banner each one raises. */
export const CHARTER_STAGES = Object.freeze([
  Object.freeze({ stage: 1, points: 400, banner: 'founding_pennant', name: 'Founding Pennant' }),
  Object.freeze({ stage: 2, points: 1200, banner: 'twin_star_standard', name: 'Twin Star Standard' }),
  Object.freeze({ stage: 3, points: 3000, banner: 'gilded_meridian', name: 'Gilded Meridian' }),
  Object.freeze({ stage: 4, points: 6000, banner: 'crown_of_lanes', name: 'Crown of Lanes' })
]);

const round4 = (value) => Math.round(value * 10_000) / 10_000;

export function treatyType(key) {
  return Object.hasOwn(TREATY_TYPES, String(key)) ? TREATY_TYPES[key] : null;
}

export function allianceDuty(key) {
  return Object.hasOwn(ALLIANCE_DUTIES, String(key)) ? ALLIANCE_DUTIES[key] : null;
}

export function dutyForPath(path) {
  return Object.values(ALLIANCE_DUTIES).find((duty) => duty.path === path) || null;
}

function unitRoll(label) {
  return createHash('sha256').update(label).digest().readUInt32BE(0) / 0x100000000;
}

const TEMPER_MIN = 0.9;
const TEMPER_SPAN = 0.25;

/** How the NPC values a treaty, from the offer seed: 0.9 to 1.15 of the base. */
export function npcTemper(seed) {
  return round4(TEMPER_MIN + TEMPER_SPAN * unitRoll(`temper:${seed}`));
}

/** Better standing asks less: 8% off per tier above Stranger. */
function standingFactor(tier) {
  return 1 - 0.08 * Math.max(0, Math.min(4, (Number(tier) || 1) - 1));
}

/** The tribute an NPC asks first, in KE. */
export function openingTribute({ type, days, tier, seed }) {
  const treaty = treatyType(type);
  const factor = TREATY_DAYS[days];
  if (!treaty || !factor) throw new Error('Unknown treaty terms');
  return Math.max(100, Math.round(treaty.baseTributeKe * factor * standingFactor(tier) * npcTemper(seed)));
}

/** The range an opening tribute can fall in, before the NPC's temper is known. */
export function tributeRange({ type, days, tier }) {
  const treaty = treatyType(type);
  const factor = TREATY_DAYS[days];
  if (!treaty || !factor) throw new Error('Unknown treaty terms');
  const base = treaty.baseTributeKe * factor * standingFactor(tier);
  return { low: Math.max(100, Math.round(base * TEMPER_MIN)), high: Math.max(100, Math.round(base * (TEMPER_MIN + TEMPER_SPAN))) };
}

export function bargainChance(round, tier) {
  const value = BARGAIN_SUCCESS_BASE - BARGAIN_SUCCESS_STEP * (Math.max(1, round) - 1) + BARGAIN_SUCCESS_PER_TIER * Math.max(0, (Number(tier) || 1) - 1);
  return round4(Math.max(0.05, Math.min(0.95, value)));
}

/** One bargaining round, from the offer seed and round number: the new tribute and whether the NPC gave way. */
export function bargainRound({ tribute, round, tier, seed }) {
  if (round < 1 || round > MAX_BARGAIN_ROUNDS) throw new Error('No bargaining rounds left');
  const success = unitRoll(`bargain:${seed}:${round}`) < bargainChance(round, tier);
  const next = Math.max(100, Math.round(Number(tribute) * (success ? 1 - BARGAIN_DISCOUNT : 1 + BARGAIN_HARDEN)));
  return { success, tribute: next, reputationLoss: success ? 0 : BARGAIN_REPUTATION_LOSS };
}

/** What breaking a treaty costs: always the same, whatever the treaty or the time left. */
export function breakPenalty() {
  return { reputationLoss: BREAK_REPUTATION_LOSS, cooldownHours: BREAK_COOLDOWN_HOURS, tributeRefunded: false };
}

/** Standing a Shared Survey Compact paid by the time it ended: one point per full day held. */
export function surveyReputation(signedAtMs, endedAtMs) {
  return Math.max(0, Math.floor((Number(endedAtMs) - Number(signedAtMs)) / 86_400_000)) * SURVEY_REPUTATION_PER_DAY;
}

export function envoyTitle(signed) {
  const count = Math.max(0, Number(signed) || 0);
  let current = ENVOY_TITLES[0];
  for (const title of ENVOY_TITLES) if (count >= title.minSigned) current = title;
  const next = ENVOY_TITLES.find((title) => title.minSigned > count) || null;
  return { ...current, signed: count, next: next ? { key: next.key, name: next.name, minSigned: next.minSigned } : null };
}

/** Where a charter stands for a point total: stages done, the banner flown, and the next target. */
export function charterProgress(points) {
  const total = Math.max(0, Math.floor(Number(points) || 0));
  const done = CHARTER_STAGES.filter((stage) => total >= stage.points);
  const next = CHARTER_STAGES.find((stage) => total < stage.points) || null;
  return {
    points: total,
    stage: done.length,
    banner: done.length ? done.at(-1).banner : null,
    bannerName: done.length ? done.at(-1).name : null,
    next: next ? { stage: next.stage, points: next.points, name: next.name } : null
  };
}
