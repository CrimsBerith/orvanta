// Plan item F5: resource sinks. From an empire's second week, ships cost plasma to keep (docked or away), every colony
// beyond the home world costs a share of each planet's output to administer, and the trade markets keep a
// commission on what a convoy sells. They slow inflation so total stock grows with production, not past it.
// Pure functions; game.js and trade.js read the empire's facts and pass them in.
import { SHIPS } from './catalog.js';

export const UPKEEP_GRACE_DAYS = 7;
/** Plasma an hour for one docked ship: its build cost (all resources) divided by this. */
export const SHIP_UPKEEP_COST_DIVISOR = 2500;
/** Share of a planet's output kept by administration for each colony beyond the home world, and its ceiling. */
export const COLONY_ADMIN_SHARE = 0.05;
export const COLONY_ADMIN_MAX_SHARE = 0.25;
/** Share of a convoy's sale proceeds that the market keeps. */
export const MARKET_COMMISSION = 0.05;

const DAY_MS = 86_400_000;

/** True once the empire is past its first week; before that no sink applies. */
export function sinksActive(empireCreatedAt, now = new Date()) {
  if (empireCreatedAt === null || empireCreatedAt === undefined) return false;
  const created = new Date(empireCreatedAt).getTime();
  if (!Number.isFinite(created)) return false;
  return new Date(now).getTime() - created >= UPKEEP_GRACE_DAYS * DAY_MS;
}

/** Plasma an hour to keep one ship of this type. */
export function shipUpkeepPerHour(shipKey) {
  const costs = SHIPS[shipKey]?.costs;
  if (!costs) return 0;
  return Object.values(costs).reduce((sum, value) => sum + Number(value || 0), 0) / SHIP_UPKEEP_COST_DIVISOR;
}

/** Plasma an hour for a planet's docked ships ({ shipKey: quantity }). */
export function fleetUpkeepPerHour(ships = {}) {
  const total = Object.entries(ships).reduce((sum, [key, quantity]) => sum + shipUpkeepPerHour(key) * Math.max(0, Number(quantity) || 0), 0);
  return Number(total.toFixed(4));
}

/** Share of each planet's output that administration keeps, for an empire with this many planets. */
export function colonyAdminShare(planetCount) {
  const extra = Math.max(0, Math.floor(Number(planetCount) || 0) - 1);
  return Math.min(COLONY_ADMIN_MAX_SHARE, Number((extra * COLONY_ADMIN_SHARE).toFixed(4)));
}

/**
 * The hourly sinks for one planet: plasma for its docked ships and an administration share of its gross output.
 * Returns zeros during the grace week.
 */
export function planetUpkeep({ grossRatesPerHour = {}, ships = {}, planetCount = 1, empireCreatedAt, now = new Date() }) {
  const upkeep = { metal: 0, nanite: 0, plasma: 0, data: 0 };
  if (!sinksActive(empireCreatedAt, now)) return { active: false, adminShare: 0, shipPlasma: 0, perHour: upkeep };
  const adminShare = colonyAdminShare(planetCount);
  for (const key of ['metal', 'nanite', 'plasma']) upkeep[key] = Math.max(0, Number(grossRatesPerHour[key]) || 0) * adminShare;
  const shipPlasma = fleetUpkeepPerHour(ships);
  upkeep.plasma += shipPlasma;
  return {
    active: true, adminShare, shipPlasma,
    perHour: Object.fromEntries(Object.entries(upkeep).map(([key, value]) => [key, Number(value.toFixed(4))]))
  };
}

/** Output an hour after the sinks. Can be negative for plasma: stock then drains to zero and stops there. */
export function netRates(grossRatesPerHour = {}, upkeepPerHour = {}) {
  return Object.fromEntries(Object.entries(grossRatesPerHour).map(([key, value]) => [key, Number((Number(value) - Number(upkeepPerHour[key] || 0)).toFixed(4))]));
}

/** What a convoy actually brings home from a sale once the market keeps its commission. */
export function afterCommission(proceeds, active) {
  return active ? Math.floor(Math.max(0, Number(proceeds) || 0) * (1 - MARKET_COMMISSION)) : Math.max(0, Math.floor(Number(proceeds) || 0));
}
