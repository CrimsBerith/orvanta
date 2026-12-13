import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIFT_WOBBLE, MAX_ACTIVE_CONVOYS, MERCHANT_TITLES, MULTIPLIER_MAX, MULTIPLIER_MIN, PRICE_CEILING, PRICE_FLOOR, RAID_CARGO_LOSS, RISK_MAX,
  TRADE_GOODS, TRADE_MARKETS, cargoCapacity, clampMultiplier, contractWindow, convoyRisk, driftMultiplier, escortAttack, keBundle,
  merchantTitle, openMarkets, openTradeContracts, priceWobble, resolveConvoy, routeDistance, tradeContracts, tradeQuote, unitPrice
} from '../src/trade-engine.js';
import { resourceValue } from '../src/empire-level.js';
import { runEconomySimulation } from '../src/economy-sim.js';

function mulberry(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

test('no price ever leaves its floor and ceiling, whatever trades and drift do to the market', () => {
  const random = mulberry(42);
  const markets = Object.values(TRADE_MARKETS);
  const goods = Object.keys(TRADE_GOODS);
  for (let run = 0; run < 400; run += 1) {
    const market = markets[Math.floor(random() * markets.length)];
    const good = goods[Math.floor(random() * goods.length)];
    let multiplier = 1;
    let tick = 1000;
    for (let step = 0; step < 60; step += 1) {
      const roll = random();
      if (roll < 0.4) multiplier = tradeQuote(market, good, multiplier, 'buy', Math.floor(random() * 50_000)).multiplierAfter;
      else if (roll < 0.8) multiplier = tradeQuote(market, good, multiplier, 'sell', Math.floor(random() * 50_000)).multiplierAfter;
      else {
        const next = tick + 1 + Math.floor(random() * 60);
        multiplier = driftMultiplier(multiplier, tick, next, market.key, good);
        tick = next;
      }
      assert.ok(multiplier >= MULTIPLIER_MIN && multiplier <= MULTIPLIER_MAX, `multiplier ${multiplier}`);
      const price = unitPrice(market, good, multiplier);
      const base = TRADE_GOODS[good].basePrice;
      assert.ok(price >= base * PRICE_FLOOR && price <= base * PRICE_CEILING, `${market.key} ${good} at ${price}`);
    }
  }
  for (const value of [-5, 0, Number.NaN, 99, 'x']) {
    for (const market of markets) for (const good of goods) {
      const price = unitPrice(market, good, value);
      assert.ok(price >= TRADE_GOODS[good].basePrice * PRICE_FLOOR && price <= TRADE_GOODS[good].basePrice * PRICE_CEILING);
    }
  }
});

test('buying raises a price, selling lowers it, and drift pulls it back toward normal', () => {
  const market = TRADE_MARKETS.helion_bazaar;
  const buy = tradeQuote(market, 'nanite_gel', 1, 'buy', 5000);
  assert.ok(buy.multiplierAfter > 1 && buy.total > 0);
  const sell = tradeQuote(market, 'nanite_gel', 1, 'sell', 5000);
  assert.ok(sell.multiplierAfter < 1);
  const settled = driftMultiplier(1.5, 0, 40, market.key, 'nanite_gel');
  assert.ok(Math.abs(settled - 1) <= DRIFT_WOBBLE * 4, `settled at ${settled}`);
  assert.equal(driftMultiplier(1.3, 5, 5, market.key, 'nanite_gel'), 1.3, 'no ticks, no drift');
  assert.equal(priceWobble('a', 'b', 7), priceWobble('a', 'b', 7), 'the wobble is the same everywhere');
  assert.equal(clampMultiplier(9), MULTIPLIER_MAX);
});

test('each market sells what it makes for less than a market that wants it pays', () => {
  for (const market of Object.values(TRADE_MARKETS)) {
    for (const good of market.produces) {
      const buyer = Object.values(TRADE_MARKETS).find((other) => other.demands.includes(good));
      assert.ok(buyer, `someone wants ${good}`);
      assert.ok(unitPrice(market, good, 1) < unitPrice(buyer, good, 1));
    }
  }
  for (const from of Object.values(TRADE_MARKETS)) for (const to of Object.values(TRADE_MARKETS)) {
    if (from !== to) assert.ok(routeDistance(from, to) >= 3 && routeDistance(from, to) <= 40);
  }
  assert.deepEqual(openMarkets(1).map((m) => m.key), ['helion_bazaar', 'asterion_foundry']);
  assert.equal(openMarkets(10).length, 4);
});

test('convoy risk grows with distance and profit, falls with escort and standing, and never passes the cap', () => {
  const near = convoyRisk({ distance: 8, margin: 0.2, cargoValue: 5000 });
  const far = convoyRisk({ distance: 26, margin: 0.2, cargoValue: 5000 });
  assert.ok(far > near);
  assert.ok(convoyRisk({ distance: 26, margin: 0.6, cargoValue: 5000 }) > far);
  assert.ok(convoyRisk({ distance: 26, margin: 0.2, cargoValue: 5000, escort: 500 }) < far);
  assert.ok(convoyRisk({ distance: 26, margin: 0.2, cargoValue: 5000, reputationTier: 3 }) < far);
  assert.equal(convoyRisk({ distance: 400, margin: 50, cargoValue: 1 }), RISK_MAX);
  assert.equal(cargoCapacity({ wayfarer: 2, spark: 1 }), 450);
  assert.equal(escortAttack({ lance: 2 }), 144);
});

test('a raided convoy loses part of its cargo and the outcome follows the seed', () => {
  const safe = resolveConvoy({ quantity: 1000, risk: 0, seed: 7 });
  assert.deepEqual(safe, { raided: false, lost: 0, delivered: 1000 });
  const caught = resolveConvoy({ quantity: 1000, risk: 1, seed: 7 });
  assert.deepEqual(caught, { raided: true, lost: 1000 * RAID_CARGO_LOSS, delivered: 1000 * (1 - RAID_CARGO_LOSS) });
  assert.deepEqual(resolveConvoy({ quantity: 300, risk: 0.2, seed: 99 }), resolveConvoy({ quantity: 300, risk: 0.2, seed: 99 }));
});

test('trade contracts are the same for the same empire and window, want what their market lacks and run two windows', () => {
  const a = tradeContracts('empire-1', 500, 5);
  assert.deepEqual(a, tradeContracts('empire-1', 500, 5));
  assert.notDeepEqual(a, tradeContracts('empire-2', 500, 5));
  for (const contract of a) {
    const market = TRADE_MARKETS[contract.marketKey];
    assert.ok(market.npcHandle, 'contracts come from NPCs');
    assert.ok(market.demands.includes(contract.goodKey));
    assert.ok(contract.quantity >= 10 && contract.quantity % 10 === 0);
  }
  const now = Date.UTC(2026, 5, 1, 3);
  const open = openTradeContracts('empire-1', now, 1);
  assert.ok(open.length >= 3 && open.length <= 6);
  assert.ok(open.every((contract) => new Date(contract.expiresAt).getTime() > now));
  assert.ok(open.every((contract) => ['helion_bazaar', 'asterion_foundry'].includes(contract.marketKey)), 'only open markets');
  assert.ok(contractWindow(now) > 0);
});

test('payments are split across metal, nanite and plasma at the plan’s values', () => {
  const bundle = keBundle(10_000);
  assert.deepEqual(bundle, { metal: 5000, nanite: 2000, plasma: 1000, data: 0 });
  assert.ok(Math.abs(resourceValue(bundle) - 10_000) <= 3);
  assert.ok(resourceValue(keBundle(333, { roundUp: true })) >= 333);
});

test('merchant titles climb with trade points and the factor lists one more offer', () => {
  assert.equal(merchantTitle(0).key, 'peddler');
  assert.equal(merchantTitle(200).key, 'factor');
  assert.equal(merchantTitle(200).extraListings, 1);
  assert.equal(merchantTitle(99_999).key, 'magnate');
  assert.equal(merchantTitle(99_999).nextTitle, null);
  assert.ok(MERCHANT_TITLES.every((title, index) => index === 0 || title.points > MERCHANT_TITLES[index - 1].points));
  assert.equal(MAX_ACTIVE_CONVOYS, 2);
});

test('the trader bot reaches every Empire unlock within 14 days', () => {
  const report = runEconomySimulation({ days: 14, seed: 1 });
  const unlocks = report.checks.find((check) => check.key === 'path_unlocks');
  assert.ok(unlocks.value.trader !== null && unlocks.value.trader <= 14, JSON.stringify(unlocks.value));
  const trader = report.results.find((result) => result.profile === 'trader');
  assert.ok(trader.totals.convoys > 0 && trader.days.at(-1).xp.trade > 0, 'the trader levels by trading');
});
