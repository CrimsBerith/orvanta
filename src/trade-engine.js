/**
 * Plan item Y1: the trade path. A player buys a good at one NPC market, carries it to another and sells it there.
 * Prices slide with supply and demand: each trade moves the market, and every four hours the price drifts back
 * toward its usual level with a small seeded wobble. Every price stays between a floor and a ceiling. Long,
 * profitable routes draw pirates; an escort or good standing with the buying NPC lowers that risk. No database
 * access: the API, the worker, the simulator and the tests share these rules.
 */
import { createHash } from 'node:crypto';
import { COMBAT_SHIPS } from './combat-engine.js';

/** Goods and their usual price in resource equivalent (KE) per unit. One unit takes one unit of cargo space. */
export const TRADE_GOODS = Object.freeze({
  ore_concentrate: Object.freeze({ key: 'ore_concentrate', name: 'Ore Concentrate', basePrice: 4 }),
  nanite_gel: Object.freeze({ key: 'nanite_gel', name: 'Nanite Gel', basePrice: 7 }),
  plasma_cells: Object.freeze({ key: 'plasma_cells', name: 'Plasma Cells', basePrice: 10 }),
  data_cores: Object.freeze({ key: 'data_cores', name: 'Data Cores', basePrice: 14 }),
  void_silk: Object.freeze({ key: 'void_silk', name: 'Void Silk', basePrice: 20 })
});

/**
 * The four NPC markets, placed around each player's home system by distance (systems) and bearing (degrees).
 * A market sells what it makes cheaply and pays well for what it lacks. The three starter NPCs run a market each;
 * the free port answers to no one, so trading there builds no standing.
 */
export const TRADE_MARKETS = Object.freeze({
  helion_bazaar: Object.freeze({
    key: 'helion_bazaar', name: 'Helion Bazaar', npcHandle: 'helion_exchange', distance: 3, bearing: 0, minEmpireLevel: 1,
    produces: Object.freeze(['nanite_gel']), demands: Object.freeze(['data_cores'])
  }),
  asterion_foundry: Object.freeze({
    key: 'asterion_foundry', name: 'Asterion Foundry Ring', npcHandle: 'asterion_compact', distance: 4, bearing: 110, minEmpireLevel: 1,
    produces: Object.freeze(['ore_concentrate']), demands: Object.freeze(['plasma_cells', 'nanite_gel'])
  }),
  veyra_outpost: Object.freeze({
    key: 'veyra_outpost', name: 'Veyra Survey Outpost', npcHandle: 'veyra_survey_union', distance: 6, bearing: 220, minEmpireLevel: 2,
    produces: Object.freeze(['data_cores']), demands: Object.freeze(['void_silk', 'ore_concentrate'])
  }),
  drift_free_port: Object.freeze({
    key: 'drift_free_port', name: 'Drift Free Port', npcHandle: null, distance: 9, bearing: 300, minEmpireLevel: 4,
    produces: Object.freeze(['void_silk', 'plasma_cells']), demands: Object.freeze(['nanite_gel', 'data_cores'])
  })
});

/** Price limits as shares of a good's usual price. No trade, drift or market can pass them. */
export const PRICE_FLOOR = 0.5;
export const PRICE_CEILING = 2;
/** Limits on a market's supply-and-demand multiplier, before the market's own bias. */
export const MULTIPLIER_MIN = 0.6;
export const MULTIPLIER_MAX = 1.6;
export const PRODUCED_BIAS = 0.8;
export const DEMANDED_BIAS = 1.3;
/** Prices drift every PRICE_TICK_HOURS: a quarter of the way back to normal, plus a wobble of up to ±0.06. */
export const PRICE_TICK_HOURS = 4;
export const DRIFT_PULL = 0.25;
export const DRIFT_WOBBLE = 0.06;
/** A trade worth MARKET_DEPTH_KE moves the multiplier by 1; a 10,000 KE order moves it by 0.2. */
export const MARKET_DEPTH_KE = 50_000;
const MAX_DRIFT_TICKS = 42; // a week of ticks; after that the price has long since settled

/** Convoy rules. */
export const MAX_ACTIVE_CONVOYS = 2;
export const MAX_CONVOY_UNITS = 20_000;
export const DOCK_SECONDS = 600;
export const RISK_BASE = 0.03;
export const RISK_PER_DISTANCE = 0.008;
export const RISK_PER_MARGIN = 0.2;
export const RISK_MAX = 0.35;
/** An escort covers ESCORT_KE_PER_ATTACK of cargo value per point of attack; full cover takes 60% off the risk. */
export const ESCORT_KE_PER_ATTACK = 40;
export const ESCORT_RELIEF = 0.6;
/** Each standing tier above Stranger with the buying NPC takes 8% off the risk, up to 40%. */
export const REPUTATION_RELIEF_PER_TIER = 0.08;
export const REPUTATION_RELIEF_MAX = 0.4;
/** Pirates who catch a convoy take this share of its cargo; the ships get away. */
export const RAID_CARGO_LOSS = 0.4;
export const SAFE_LANE_FACTOR = 0.5;

/** Trade contracts: three new ones every CONTRACT_WINDOW_HOURS, each open for two windows. */
export const CONTRACT_WINDOW_HOURS = 8;
export const CONTRACTS_PER_WINDOW = 3;
export const CONTRACT_BONUS = 0.3;
export const CONTRACT_REPUTATION = 3;

/** How sale proceeds and purchase costs are paid, by share of value: half metal, three tenths nanite, a fifth plasma. */
export const PAYMENT_SHARES = Object.freeze({ metal: 0.5, nanite: 0.3, plasma: 0.2 });
const PAYMENT_WEIGHT = Object.freeze({ metal: 1, nanite: 1.5, plasma: 2 });

/** Merchant guild titles from trade points. The factor and the magnate list more offers on the player market. */
export const MERCHANT_TITLES = Object.freeze([
  Object.freeze({ key: 'peddler', name: 'Peddler', points: 0, extraListings: 0 }),
  Object.freeze({ key: 'chandler', name: 'Chandler', points: 60, extraListings: 0 }),
  Object.freeze({ key: 'factor', name: 'Guild Factor', points: 200, extraListings: 1 }),
  Object.freeze({ key: 'consul', name: 'Trade Consul', points: 500, extraListings: 1 }),
  Object.freeze({ key: 'magnate', name: 'Merchant Magnate', points: 1200, extraListings: 2 })
]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round2 = (value) => Math.round(value * 100) / 100;
const round4 = (value) => Math.round(value * 10_000) / 10_000;

export function tradeMarket(key) {
  return Object.hasOwn(TRADE_MARKETS, String(key)) ? TRADE_MARKETS[key] : null;
}

export function tradeGood(key) {
  return Object.hasOwn(TRADE_GOODS, String(key)) ? TRADE_GOODS[key] : null;
}

export function openMarkets(empireLevel) {
  const level = Number(empireLevel) || 1;
  return Object.values(TRADE_MARKETS).filter((market) => level >= market.minEmpireLevel);
}

/** A market's position relative to the player's home system. */
export function marketOffset(market) {
  const radians = market.bearing * Math.PI / 180;
  return { x: Math.round(market.distance * Math.cos(radians)), y: Math.round(market.distance * Math.sin(radians)) };
}

export function legDistance(fromMarket, toMarket) {
  const a = marketOffset(fromMarket);
  const b = marketOffset(toMarket);
  return Math.max(1, Math.round(Math.hypot(a.x - b.x, a.y - b.y)));
}

/** Home to the buying market, on to the selling market, and home again. */
export function routeDistance(fromMarket, toMarket) {
  return fromMarket.distance + legDistance(fromMarket, toMarket) + toMarket.distance;
}

export function marketBias(market, goodKey) {
  if (market.produces.includes(goodKey)) return PRODUCED_BIAS;
  if (market.demands.includes(goodKey)) return DEMANDED_BIAS;
  return 1;
}

export function clampMultiplier(multiplier) {
  const value = Number(multiplier);
  return round4(clamp(Number.isFinite(value) ? value : 1, MULTIPLIER_MIN, MULTIPLIER_MAX));
}

/** Price per unit at a market, always within the good's floor and ceiling. */
export function unitPrice(market, goodKey, multiplier) {
  const good = TRADE_GOODS[goodKey];
  const raw = good.basePrice * marketBias(market, goodKey) * clampMultiplier(multiplier);
  return round2(clamp(raw, good.basePrice * PRICE_FLOOR, good.basePrice * PRICE_CEILING));
}

export function priceTick(atMs) {
  return Math.floor(Number(atMs) / (PRICE_TICK_HOURS * 3_600_000));
}

/** A number in [-1, 1] drawn from the market, the good and the tick, the same everywhere. */
export function priceWobble(marketKey, goodKey, tick) {
  const digest = createHash('sha256').update(`${marketKey}:${goodKey}:${tick}`).digest();
  return digest.readUInt32BE(0) / 0xffffffff * 2 - 1;
}

/** The multiplier after the drift ticks between fromTick and toTick. */
export function driftMultiplier(multiplier, fromTick, toTick, marketKey, goodKey) {
  let value = clampMultiplier(multiplier);
  const end = Math.floor(Number(toTick));
  const start = Math.max(Math.floor(Number(fromTick)), end - MAX_DRIFT_TICKS);
  for (let tick = start + 1; tick <= end; tick += 1) {
    value = clampMultiplier(value + (1 - value) * DRIFT_PULL + DRIFT_WOBBLE * priceWobble(marketKey, goodKey, tick));
  }
  return value;
}

/** A trade's effect on the market: buying raises the price, selling lowers it. */
export function tradeImpact(goodKey, quantity) {
  return Math.max(0, Number(quantity) || 0) * TRADE_GOODS[goodKey].basePrice / MARKET_DEPTH_KE;
}

/**
 * What buying or selling `quantity` units costs or pays, priced at the middle of the move the trade makes,
 * and the market's multiplier afterwards.
 */
export function tradeQuote(market, goodKey, multiplier, side, quantity) {
  const before = clampMultiplier(multiplier);
  const shift = tradeImpact(goodKey, quantity) * (side === 'buy' ? 1 : -1);
  const after = clampMultiplier(before + shift);
  const price = unitPrice(market, goodKey, (before + after) / 2);
  const units = Math.max(0, Math.floor(Number(quantity) || 0));
  const total = side === 'buy' ? Math.ceil(units * price) : Math.floor(units * price);
  return { unitPrice: price, total, multiplierBefore: before, multiplierAfter: after };
}

/** A value in KE as resources: half metal, three tenths nanite, a fifth plasma. */
export function keBundle(value, { roundUp = false } = {}) {
  const round = roundUp ? Math.ceil : Math.floor;
  const ke = Math.max(0, Number(value) || 0);
  return {
    metal: round(ke * PAYMENT_SHARES.metal / PAYMENT_WEIGHT.metal),
    nanite: round(ke * PAYMENT_SHARES.nanite / PAYMENT_WEIGHT.nanite),
    plasma: round(ke * PAYMENT_SHARES.plasma / PAYMENT_WEIGHT.plasma),
    data: 0
  };
}

export function cargoCapacity(manifest) {
  return Object.entries(manifest || {}).reduce((sum, [key, count]) => sum + (COMBAT_SHIPS[key]?.cargo || 0) * Math.max(0, Number(count) || 0), 0);
}

export function escortAttack(manifest) {
  return Object.entries(manifest || {}).reduce((sum, [key, count]) => sum + (COMBAT_SHIPS[key]?.attack || 0) * Math.max(0, Number(count) || 0), 0);
}

/** The chance that pirates catch a convoy: higher for long and profitable runs, lower with an escort or standing. */
/** safeLane: a Quiet Lanes Accord (plan item Y2) with an NPC whose market is on the route halves the risk. */
export function convoyRisk({ distance, margin = 0, escort = 0, cargoValue = 0, reputationTier = 0, safeLane = false }) {
  const raw = RISK_BASE + RISK_PER_DISTANCE * Math.max(0, Number(distance) || 0) + RISK_PER_MARGIN * Math.max(0, Number(margin) || 0);
  const value = Math.max(0, Number(cargoValue) || 0);
  const cover = value > 0 ? Math.min(1, Math.max(0, Number(escort) || 0) * ESCORT_KE_PER_ATTACK / value) : 1;
  const standing = Math.min(REPUTATION_RELIEF_MAX, REPUTATION_RELIEF_PER_TIER * Math.max(0, Number(reputationTier) || 0));
  const lane = safeLane ? SAFE_LANE_FACTOR : 1;
  return Math.round(clamp(raw * (1 - ESCORT_RELIEF * cover) * (1 - standing) * lane, 0, RISK_MAX) * 1000) / 1000;
}

export function riskLabel(risk) {
  if (risk < 0.08) return 'low';
  if (risk < 0.16) return 'medium';
  if (risk < 0.25) return 'high';
  return 'extreme';
}

/** Whether pirates caught the convoy, from its seed, and how much cargo arrives. */
export function resolveConvoy({ quantity, risk, seed }) {
  const roll = createHash('sha256').update(`convoy:${seed}`).digest().readUInt32BE(0) / 0x100000000;
  const raided = roll < Number(risk);
  const lost = raided ? Math.floor(Number(quantity) * RAID_CARGO_LOSS) : 0;
  return { raided, lost, delivered: Number(quantity) - lost };
}

export function contractWindow(atMs) {
  return Math.floor(Number(atMs) / (CONTRACT_WINDOW_HOURS * 3_600_000));
}

/**
 * The contracts an empire is offered in one window: a market that wants a good, a quantity, a deadline two
 * windows on. The same for the same empire, window and open markets, so nothing has to be stored until delivery.
 */
export function tradeContracts(empireId, window, empireLevel) {
  const markets = openMarkets(empireLevel).filter((market) => market.npcHandle);
  const level = Math.max(1, Number(empireLevel) || 1);
  const contracts = [];
  for (let index = 0; index < CONTRACTS_PER_WINDOW; index += 1) {
    const digest = createHash('sha256').update(`trade-contract:${empireId}:${window}:${index}`).digest();
    const market = markets[digest[0] % markets.length];
    const goodKey = market.demands[digest[1] % market.demands.length];
    const good = TRADE_GOODS[goodKey];
    const quantity = Math.max(10, Math.round((1500 + 500 * level) * (0.8 + (digest[2] % 41) / 100) / good.basePrice / 10) * 10);
    contracts.push({
      key: `${window}:${index}`, marketKey: market.key, marketName: market.name, npcHandle: market.npcHandle,
      goodKey, goodName: good.name, quantity,
      expiresAt: new Date((window + 2) * CONTRACT_WINDOW_HOURS * 3_600_000).toISOString()
    });
  }
  return contracts;
}

/** The contracts open at a moment: this window's and the last one's, which still have a window to run. */
export function openTradeContracts(empireId, atMs, empireLevel) {
  const window = contractWindow(atMs);
  return [...tradeContracts(empireId, window - 1, empireLevel), ...tradeContracts(empireId, window, empireLevel)]
    .filter((contract) => new Date(contract.expiresAt).getTime() > Number(atMs));
}

export function merchantTitle(points) {
  const value = Math.max(0, Number(points) || 0);
  let title = MERCHANT_TITLES[0];
  for (const candidate of MERCHANT_TITLES) if (value >= candidate.points) title = candidate;
  const next = MERCHANT_TITLES.find((candidate) => candidate.points > value) || null;
  return { ...title, nextTitle: next?.name || null, nextPoints: next?.points ?? null };
}
