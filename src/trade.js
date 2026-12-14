/**
 * Plan item Y1: trade routes in the database. Prices are shared by every player: a market's price row is brought
 * up to date (drift) and moved (trade) under a row lock, so two convoys never read the same stale price. A convoy
 * pays for its cargo and fuel when it leaves; the worker sells the cargo when it arrives, pays the proceeds into
 * storage (or a claim) and awards trade points. The rules live in trade-engine.js.
 */
import { MARKET_COMMISSION, UPKEEP_GRACE_DAYS, afterCommission, sinksActive } from './upkeep.js';
import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { calculateFleetTravel, validateFleetManifest } from './combat-engine.js';
import { claimResourceGrant, settlePlanetEconomy } from './game.js';
import { addShips, grantLoot, reserveFleet } from './battle-spoils.js';
import { EVENT_HOURS, empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { adjustNpcRelation, reputationByHandle } from './npc-reputation-db.js';
import { discountedAmount } from './npc-reputation.js';
import { activeTreaties, treatyMarketDiscount, treatySafeLane } from './treaties.js';
import { empireSideTechFactors } from './science-effects.js';
import { validateIdempotencyKey } from './social-utils.js';
import { withoutSecretFields } from './public-rows.js';
import { UUID_PATTERN } from './validation.js';
import { runIsolated } from './savepoint.js';
import {
  CONTRACT_BONUS, CONTRACT_REPUTATION, DOCK_SECONDS, MAX_ACTIVE_CONVOYS, MAX_CONVOY_UNITS, TRADE_GOODS, TRADE_MARKETS,
  cargoCapacity, convoyRisk, driftMultiplier, escortAttack, keBundle, legDistance, marketOffset, merchantTitle,
  openMarkets, openTradeContracts, priceTick, resolveConvoy, riskLabel, routeDistance, tradeGood, tradeMarket,
  tradeQuote, unitPrice
} from './trade-engine.js';

/** A market seen for the first time starts at its usual price, a day of drift behind, so prices differ from the start. */
const FIRST_SEEN_TICKS_BEHIND = 6;

async function playerEmpire(client, userId, lock = false) {
  const result = await client.query(
    `SELECT id,empire_level,created_at FROM empires WHERE user_id=$1 AND owner_type='player'${lock ? ' FOR NO KEY UPDATE' : ''}`, [userId]
  );
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

/** Every price multiplier as of now, without writing: rows not yet stored start at 1. */
async function currentMultipliers(client, nowMs) {
  const tick = priceTick(nowMs);
  const rows = await client.query('SELECT market_key,good_key,multiplier,price_tick FROM trade_market_prices');
  const stored = new Map(rows.rows.map((row) => [`${row.market_key}:${row.good_key}`, row]));
  const result = {};
  for (const market of Object.keys(TRADE_MARKETS)) {
    for (const good of Object.keys(TRADE_GOODS)) {
      const row = stored.get(`${market}:${good}`);
      result[`${market}:${good}`] = driftMultiplier(row ? Number(row.multiplier) : 1, row ? Number(row.price_tick) : tick - FIRST_SEEN_TICKS_BEHIND, tick, market, good);
    }
  }
  return result;
}

/** Locks one market's price row, creating it when new, and returns its multiplier drifted up to now. */
async function lockedMultiplier(client, marketKey, goodKey, nowMs) {
  const tick = priceTick(nowMs);
  await client.query(
    'INSERT INTO trade_market_prices(market_key,good_key,multiplier,price_tick) VALUES($1,$2,1,$3) ON CONFLICT DO NOTHING',
    [marketKey, goodKey, tick - FIRST_SEEN_TICKS_BEHIND]
  );
  const row = (await client.query('SELECT multiplier,price_tick FROM trade_market_prices WHERE market_key=$1 AND good_key=$2 FOR UPDATE', [marketKey, goodKey])).rows[0];
  return driftMultiplier(Number(row.multiplier), Number(row.price_tick), tick, marketKey, goodKey);
}

async function storeMultiplier(client, marketKey, goodKey, multiplier, nowMs) {
  await client.query(
    'UPDATE trade_market_prices SET multiplier=$3,price_tick=$4,updated_at=now() WHERE market_key=$1 AND good_key=$2',
    [marketKey, goodKey, multiplier, priceTick(nowMs)]
  );
}

async function tradePoints(client, empireId) {
  const result = await client.query("SELECT COALESCE(sum(points),0)::bigint AS points FROM empire_xp_events WHERE empire_id=$1 AND path='trade'", [empireId]);
  return Number(result.rows[0].points);
}

/** Extra offers a player may list on the player market from their merchant title. */
export async function merchantListingBonus(client, userId) {
  const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!empire.rowCount) return 0;
  return merchantTitle(await tradePoints(client, empire.rows[0].id)).extraListings;
}

function parseRoute(input, empireLevel) {
  const from = tradeMarket(input?.fromMarket);
  const to = tradeMarket(input?.toMarket);
  if (!from || !to) throw new HttpError(400, 'TRADE_MARKET_NOT_FOUND', 'Choose two known markets.');
  if (from.key === to.key) throw new HttpError(400, 'TRADE_ROUTE_INVALID', 'A route needs two different markets.');
  for (const market of [from, to]) {
    if ((Number(empireLevel) || 1) < market.minEmpireLevel) {
      throw new HttpError(403, 'TRADE_MARKET_LOCKED', `${market.name} opens at Empire level ${market.minEmpireLevel}.`, { minEmpireLevel: market.minEmpireLevel });
    }
  }
  const good = tradeGood(input?.goodKey);
  if (!good) throw new HttpError(400, 'TRADE_GOOD_NOT_FOUND', 'Choose a known good.');
  const quantity = Number(input?.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CONVOY_UNITS) {
    throw new HttpError(400, 'INVALID_TRADE_QUANTITY', `Quantity must be a whole number from 1 to ${MAX_CONVOY_UNITS}.`);
  }
  const { manifest } = validateFleetManifest(input?.ships);
  const capacity = cargoCapacity(manifest);
  if (capacity < quantity) throw new HttpError(409, 'CARGO_TOO_SMALL', `These ships carry ${capacity} units; the order is ${quantity}.`, { capacity });
  const contractKey = input?.contractKey == null || input.contractKey === '' ? null : String(input.contractKey).slice(0, 40);
  return { from, to, good, quantity, manifest, capacity, contractKey };
}

/**
 * Prices a route as it stands: what the cargo costs now, what it would sell for now, the trip and the risk.
 * With lock, the buying market's price row is locked and its drifted multiplier returned for the caller to store.
 */
async function planConvoy(client, empire, route, nowMs, { lock = false } = {}) {
  const multipliers = await currentMultipliers(client, nowMs);
  const buyMultiplier = lock ? await lockedMultiplier(client, route.from.key, route.good.key, nowMs) : multipliers[`${route.from.key}:${route.good.key}`];
  const treaties = await activeTreaties(client, empire.id);
  // Plan item Y2: a Tariff Concord with the buying market's NPC takes a little off the cargo.
  const tariffDiscount = treatyMarketDiscount(treaties, route.from.npcHandle);
  const listed = tradeQuote(route.from, route.good.key, buyMultiplier, 'buy', route.quantity);
  const buy = tariffDiscount ? { ...listed, total: discountedAmount(listed.total, tariffDiscount) } : listed;
  const sell = tradeQuote(route.to, route.good.key, multipliers[`${route.to.key}:${route.good.key}`], 'sell', route.quantity);
  // Plan item F5: from the empire's second week the selling market keeps a commission.
  const sellNet = afterCommission(sell.total, sinksActive(empire.created_at, nowMs));
  const distance = routeDistance(route.from, route.to);
  const travel = calculateFleetTravel(distance, route.manifest);
  const standing = route.to.npcHandle ? (await reputationByHandle(client, empire.id)).get(route.to.npcHandle) : null;
  const reputationTier = Math.max(0, (standing?.tier || 1) - 1);
  const margin = (sell.total - buy.total) / Math.max(1, buy.total);
  const safeLane = treatySafeLane(treaties, route.from.npcHandle, route.to.npcHandle);
  // Plan item Y3: Ballast Holds, when switched on, lowers the risk and lengthens the flight.
  const sideTech = await empireSideTechFactors(client, empire.id);
  const baseRisk = convoyRisk({ distance, margin, escort: escortAttack(route.manifest), cargoValue: buy.total, reputationTier, safeLane });
  const risk = Math.round(baseRisk * sideTech.convoyRisk * 10000) / 10000;
  return {
    buy, sell, sellNet, commission: sell.total - sellNet, distance, risk, reputationTier, margin, tariffDiscount, safeLane,
    durationSeconds: Math.ceil(travel.flightSeconds * sideTech.convoyTime) + 2 * DOCK_SECONDS,
    fuelCost: travel.fuelCost,
    payment: keBundle(buy.total, { roundUp: true })
  };
}

async function deliveredContractKeys(client, empireId) {
  const rows = await client.query('SELECT contract_key FROM trade_contract_deliveries WHERE empire_id=$1', [empireId]);
  return new Set(rows.rows.map((row) => row.contract_key));
}

async function activeContractKeys(client, empireId) {
  const rows = await client.query("SELECT contract->>'key' AS key FROM trade_convoys WHERE owner_empire_id=$1 AND status='active' AND contract IS NOT NULL", [empireId]);
  return new Set(rows.rows.map((row) => row.key));
}

/** The contract a convoy is meant to fill, checked against the open list, or null when it carries none. */
async function chosenContract(client, empire, route, nowMs) {
  if (!route.contractKey) return null;
  const contract = openTradeContracts(empire.id, nowMs, empire.empire_level).find((candidate) => candidate.key === route.contractKey);
  if (!contract) throw new HttpError(404, 'TRADE_CONTRACT_NOT_FOUND', 'This contract is closed or was never offered.');
  if ((await deliveredContractKeys(client, empire.id)).has(contract.key)) throw new HttpError(409, 'TRADE_CONTRACT_DELIVERED', 'This contract was already delivered.');
  if ((await activeContractKeys(client, empire.id)).has(contract.key)) throw new HttpError(409, 'TRADE_CONTRACT_IN_TRANSIT', 'A convoy is already carrying this contract.');
  if (contract.marketKey !== route.to.key || contract.goodKey !== route.good.key) {
    throw new HttpError(400, 'TRADE_CONTRACT_MISMATCH', `This contract wants ${contract.goodName} delivered to ${contract.marketName}.`);
  }
  if (route.quantity < contract.quantity) throw new HttpError(400, 'TRADE_CONTRACT_SHORT', `This contract wants ${contract.quantity} units.`, { quantity: contract.quantity });
  return contract;
}

export async function getTradeBoard(userId) {
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const nowMs = Date.now();
    const level = Number(empire.empire_level) || 1;
    const multipliers = await currentMultipliers(client, nowMs);
    const open = new Set(openMarkets(level).map((market) => market.key));
    const standing = await reputationByHandle(client, empire.id);
    const markets = Object.values(TRADE_MARKETS).map((market) => ({
      key: market.key, name: market.name, npcHandle: market.npcHandle, distance: market.distance, offset: marketOffset(market),
      open: open.has(market.key), minEmpireLevel: market.minEmpireLevel, produces: market.produces, demands: market.demands,
      standing: market.npcHandle ? standing.get(market.npcHandle)?.tierName || null : null,
      goods: Object.values(TRADE_GOODS).map((good) => ({
        key: good.key, name: good.name, basePrice: good.basePrice,
        price: unitPrice(market, good.key, multipliers[`${market.key}:${good.key}`])
      }))
    }));
    const routes = [];
    for (const from of Object.values(TRADE_MARKETS)) {
      for (const to of Object.values(TRADE_MARKETS)) {
        if (from.key !== to.key) routes.push({ from: from.key, to: to.key, leg: legDistance(from, to), distance: routeDistance(from, to), open: open.has(from.key) && open.has(to.key) });
      }
    }
    const delivered = await deliveredContractKeys(client, empire.id);
    const carried = await activeContractKeys(client, empire.id);
    const contracts = openTradeContracts(empire.id, nowMs, level).map((contract) => ({
      ...contract, delivered: delivered.has(contract.key), inTransit: carried.has(contract.key)
    }));
    const convoys = await client.query(
      `SELECT id,from_market,to_market,good_key,quantity,unit_price,buy_cost,payment,ship_manifest,fuel_cost,distance,risk,contract,
              status,started_at,completes_at,resolved_at,outcome
         FROM trade_convoys WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 20`, [userId]
    );
    const points = await tradePoints(client, empire.id);
    return {
      maxActiveConvoys: MAX_ACTIVE_CONVOYS,
      commission: { rate: MARKET_COMMISSION, active: sinksActive(empire.created_at, nowMs), graceDays: UPKEEP_GRACE_DAYS },
      activeConvoys: convoys.rows.filter((convoy) => convoy.status === 'active').length,
      merchant: { points, ...merchantTitle(points) },
      markets, routes, contracts,
      convoys: convoys.rows.map((convoy) => ({ ...convoy, riskLabel: riskLabel(Number(convoy.risk)) }))
    };
  });
}

/** What a convoy would cost, earn and risk, without sending it. */
export async function quoteTradeConvoy(userId, input) {
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const route = parseRoute(input, empire.empire_level);
    const plan = await planConvoy(client, empire, route, Date.now());
    return {
      fromMarket: route.from.key, toMarket: route.to.key, goodKey: route.good.key, quantity: route.quantity, capacity: route.capacity,
      buyUnitPrice: plan.buy.unitPrice, buyCost: plan.buy.total, payment: plan.payment,
      sellUnitPrice: plan.sell.unitPrice, sellEstimate: plan.sell.total, commission: plan.commission, profitEstimate: plan.sellNet - plan.buy.total,
      risk: plan.risk, riskLabel: riskLabel(plan.risk), distance: plan.distance, durationSeconds: plan.durationSeconds, fuelCost: plan.fuelCost,
      tariffDiscount: plan.tariffDiscount, safeLane: plan.safeLane
    };
  });
}

export async function startTradeConvoy(userId, input, idempotencyHeader) {
  const idempotencyKey = validateIdempotencyKey(idempotencyHeader);
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_PATTERN.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  const requestHash = createHash('sha256').update(JSON.stringify({
    planetId, fromMarket: String(input?.fromMarket || ''), toMarket: String(input?.toMarket || ''), goodKey: String(input?.goodKey || ''),
    quantity: Number(input?.quantity), contractKey: input?.contractKey ?? null,
    ships: Object.entries(input?.ships || {}).sort(([a], [b]) => a.localeCompare(b))
  })).digest('hex');

  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const replay = await client.query('SELECT * FROM trade_convoys WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different convoy.');
      return { replayed: true, convoy: withoutSecretFields(replay.rows[0]) };
    }
    const route = parseRoute(input, empire.empire_level);
    const active = await client.query("SELECT count(*)::int AS count FROM trade_convoys WHERE owner_empire_id=$1 AND status='active'", [empire.id]);
    if (active.rows[0].count >= MAX_ACTIVE_CONVOYS) throw new HttpError(409, 'TRADE_CONVOY_LIMIT', `You can have at most ${MAX_ACTIVE_CONVOYS} convoys under way.`);
    const nowMs = Date.now();
    const contract = await chosenContract(client, empire, route, nowMs);

    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const plan = await planConvoy(client, empire, route, nowMs, { lock: true });
    const short = ['metal', 'nanite'].filter((key) => Number(planet[key]) < plan.payment[key]);
    if (Number(planet.plasma) < plan.payment.plasma + plan.fuelCost) short.push('plasma');
    if (short.length) {
      throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources to buy this cargo and fuel the convoy.', { payment: plan.payment, fuelCost: plan.fuelCost, short });
    }
    await reserveFleet(client, { empireId: empire.id, planet, manifest: route.manifest, fuelCost: plan.fuelCost });
    await client.query('UPDATE planets SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4 WHERE id=$1', [planet.id, plan.payment.metal, plan.payment.nanite, plan.payment.plasma]);
    await storeMultiplier(client, route.from.key, route.good.key, plan.buy.multiplierAfter, nowMs);
    const convoy = await client.query(
      `INSERT INTO trade_convoys(owner_user_id,owner_empire_id,origin_planet_id,from_market,to_market,good_key,quantity,unit_price,buy_cost,
         payment,ship_manifest,fuel_cost,distance,risk,contract,seed,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15::jsonb,$16,now()+($17 * interval '1 second'),$18,$19)
       RETURNING *`,
      [userId, empire.id, planet.id, route.from.key, route.to.key, route.good.key, route.quantity, plan.buy.unitPrice, plan.buy.total,
        JSON.stringify(plan.payment), JSON.stringify(route.manifest), plan.fuelCost, plan.distance, plan.risk,
        contract ? JSON.stringify(contract) : null, randomInt(1, 2_000_000_000), plan.durationSeconds, idempotencyKey, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'trade.convoy.started','trade_convoy',$2,$3::jsonb)`,
      [userId, convoy.rows[0].id, JSON.stringify({ route: `${route.from.key}>${route.to.key}`, good: route.good.key, quantity: route.quantity, buyCost: plan.buy.total, risk: plan.risk, contract: contract?.key || null })]
    );
    return {
      replayed: false, convoy: withoutSecretFields(convoy.rows[0]), payment: plan.payment, fuelCost: plan.fuelCost,
      durationSeconds: plan.durationSeconds, risk: plan.risk, riskLabel: riskLabel(plan.risk), sellEstimate: plan.sell.total
    };
  });
}

async function npcEmpireByHandle(client, handle) {
  if (!handle) return null;
  const result = await client.query(
    `SELECT e.id,e.name FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
      WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.handle=$1`, [handle]
  );
  return result.rows[0] || null;
}

/** Pays a delivered contract once: the bonus share, standing with its NPC and Empire points. Returns the bonus. */
async function deliverContract(client, convoy, saleTotal, delivered) {
  const contract = convoy.contract;
  if (!contract || delivered < Number(contract.quantity) || Date.now() > new Date(contract.expiresAt).getTime() || convoy.to_market !== contract.marketKey) return 0;
  const inserted = await client.query(
    'INSERT INTO trade_contract_deliveries(empire_id,contract_key,convoy_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING contract_key',
    [convoy.owner_empire_id, contract.key, convoy.id]
  );
  if (!inserted.rowCount) return 0;
  const npc = await npcEmpireByHandle(client, contract.npcHandle);
  if (npc) await adjustNpcRelation(client, { playerEmpireId: convoy.owner_empire_id, npcEmpireId: npc.id, delta: CONTRACT_REPUTATION, npcName: npc.name });
  await awardEmpireXp(client, {
    empireId: convoy.owner_empire_id, path: 'trade', sourceType: 'trade_contract', sourceId: `${convoy.owner_empire_id}:${contract.key}`,
    points: empireXpForHours('trade', EVENT_HOURS.contract)
  });
  return Math.floor(saleTotal * CONTRACT_BONUS);
}

export async function processDueTradeConvoys(client, batchSize = 25, { logger = console, guard } = {}) {
  // Plan item Y3: each item below runs in its own savepoint, so one that fails is retried next cycle.
  const due = await client.query(
    `SELECT * FROM trade_convoys WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
  );
  for (const convoy of due.rows) {
    await runIsolated(client, `trade_convoy ${convoy.id}`, async () => {
      const nowMs = Date.now();
      const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [convoy.origin_planet_id]);
      const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
      const result = resolveConvoy({ quantity: Number(convoy.quantity), risk: Number(convoy.risk), seed: convoy.seed });
      const market = TRADE_MARKETS[convoy.to_market];
      const multiplier = await lockedMultiplier(client, convoy.to_market, convoy.good_key, nowMs);
      const sale = tradeQuote(market, convoy.good_key, multiplier, 'sell', result.delivered);
      await storeMultiplier(client, convoy.to_market, convoy.good_key, sale.multiplierAfter, nowMs);
      const bonus = await deliverContract(client, convoy, sale.total, result.delivered);
      const owner = await client.query('SELECT created_at FROM empires WHERE id=$1', [convoy.owner_empire_id]);
      const saleNet = afterCommission(sale.total, sinksActive(owner.rows[0]?.created_at, nowMs));
      const reward = keBundle(saleNet + bonus);
      const loot = await grantLoot(client, { planet, reward, claimTable: 'trade_reward_claims', sourceId: convoy.id, userId: convoy.owner_user_id });
      await addShips(client, convoy.owner_empire_id, convoy.origin_planet_id, convoy.ship_manifest);
      // Points for the trip as planned, so a convoy that resolves late is worth no more than one on time.
      const hours = (calculateFleetTravel(Number(convoy.distance), convoy.ship_manifest).flightSeconds + 2 * DOCK_SECONDS) / 3600;
      const award = await awardEmpireXp(client, {
        empireId: convoy.owner_empire_id, path: 'trade', sourceType: 'trade_run', sourceId: convoy.id, points: empireXpForHours('trade', hours)
      });
      const outcome = {
        raided: result.raided, delivered: result.delivered, lost: result.lost, sellUnitPrice: sale.unitPrice, saleTotal: sale.total,
        commission: sale.total - saleNet, contractBonus: bonus, contractDelivered: bonus > 0, profit: saleNet + bonus - Number(convoy.buy_cost),
        rewards: reward, overflow: loot.overflow, overflowTotal: loot.overflowTotal, rewardClaimId: loot.rewardClaimId, empirePoints: award?.points || 0
      };
      await client.query(
        "UPDATE trade_convoys SET status='completed',outcome=$2::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1 AND status='active'",
        [convoy.id, JSON.stringify(outcome)]
      );
      const good = TRADE_GOODS[convoy.good_key]?.name || convoy.good_key;
      const body = result.raided
        ? `Pirates took ${result.lost} units of ${good}. ${result.delivered} units sold at ${market.name} for ${sale.total} KE.`
        : `${result.delivered} units of ${good} sold at ${market.name} for ${sale.total} KE.`;
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,$2,$3,$4,$5::jsonb)`,
        [convoy.owner_user_id, result.raided ? 'trade_convoy_raided' : 'trade_convoy_returned',
          result.raided ? 'Convoy raided' : 'Convoy home', `${body}${bonus ? ` Contract delivered: +${bonus} KE.` : ''}`.slice(0, 500),
          JSON.stringify({ convoyId: convoy.id, outcome })]
      );
    }, { logger, guard });
  }
  return due.rowCount;
}

export async function listTradeRewardClaims(userId) {
  const result = await pool.query(
    `SELECT id,convoy_id,preferred_planet_id,metal,nanite,plasma,data,created_at
       FROM trade_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export function claimTradeReward(userId, claimId, planetId) {
  return claimResourceGrant(userId, claimId, planetId, {
    table: 'trade_reward_claims',
    notFoundCode: 'TRADE_REWARD_CLAIM_NOT_FOUND',
    notFoundMessage: 'Trade proceeds claim not found.',
    fullMessage: 'No proceeds fit in this planet storage. Upgrade the Storage Sphere or choose another planet.'
  });
}
