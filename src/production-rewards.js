/**
 * Plan item D4: expedition and contract rewards are tied to production. A trip pays 1.5 to 3 times what the planet
 * makes in the time the work takes (an expedition's flight, a contract's time at the site), in the mix of resources
 * its fixed reward has. The fixed amount stays as the floor, so a new planet is paid no less than before, and the
 * reward keeps its meaning late in the game.
 *
 * No database access: the API, the worker, the simulation and the tests share these rules.
 */
import { PRODUCTION_BASE, RESOURCE_KEYS } from './economy.js';
import { RESOURCE_VALUE, resourceValue } from './empire-level.js';

export const REWARD_MULTIPLIER_MIN = 1.5;
export const REWARD_MULTIPLIER_MAX = 3;

/** A new planet's output, used when a planet makes less (a fresh colony, or one with its producers switched off). */
export const REWARD_FLOOR_RATES = Object.freeze({ metal: PRODUCTION_BASE.metal, nanite: PRODUCTION_BASE.nanite, plasma: PRODUCTION_BASE.plasma, data: 0 });

export function clampRewardMultiplier(multiplier) {
  const value = Number(multiplier);
  if (!Number.isFinite(value)) return REWARD_MULTIPLIER_MIN;
  return Math.min(REWARD_MULTIPLIER_MAX, Math.max(REWARD_MULTIPLIER_MIN, value));
}

/** The value (in metal) of one hour of a planet's output, never below a new planet's. */
export function hourlyOutputValue(ratesPerHour = {}) {
  return RESOURCE_KEYS.reduce(
    (sum, key) => sum + Math.max(Number(ratesPerHour[key]) || 0, REWARD_FLOOR_RATES[key]) * RESOURCE_VALUE[key], 0
  );
}

/**
 * The reward for `seconds` of work at `multiplier` times the planet's output, split across resources as `shape` is.
 * The whole shape grows by one factor, so its mix stays the same; it never shrinks below the shape itself.
 */
export function productionReward(shape = {}, multiplier, ratesPerHour = {}, seconds = 0) {
  const shapeValue = resourceValue(shape);
  if (shapeValue <= 0) return Object.fromEntries(RESOURCE_KEYS.map((key) => [key, 0]));
  const earned = clampRewardMultiplier(multiplier) * hourlyOutputValue(ratesPerHour) * Math.max(0, Number(seconds) || 0) / 3600;
  const scale = Math.max(1, earned / shapeValue);
  return Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.floor(scale * Math.max(0, Number(shape[key]) || 0))]));
}
