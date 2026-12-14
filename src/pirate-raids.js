/**
 * Plan item E1: pirate nests in the database. Nests are created and respawned when the player looks at them or
 * raids one; a raid reserves ships and plasma, and the worker fights it with the shared battle engine. Raiding
 * a nest is PvE: it works during PvP protection and does not end it.
 */
import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { COMBAT_SHIPS, calculateFleetTravel, validateFleetManifest } from './combat-engine.js';
import { claimResourceGrant, planetBaseRates, settlePlanetEconomy } from './game.js';
import { productionReward } from './production-rewards.js';
import { addShips, dropBattleWreckage, grantLoot, reserveFleet, scaledRewards } from './battle-spoils.js';
import { awardBattleXp } from './empire-progress.js';
import { validateIdempotencyKey } from './social-utils.js';
import { withoutSecretFields } from './public-rows.js';
import { UUID_PATTERN } from './validation.js';
import { runIsolated } from './savepoint.js';
import {
  MAX_ACTIVE_RAIDS, PIRATE_NEST_TIERS, evaluateRaid, fleetStrength, nestPosition, nestTier,
  raidWinChance, riskLabel, scaleManifest, scaleRewardShape, spawnNest
} from './pirate-nests.js';
import { useNestWeakness } from './science-effects.js';
import { NEST_WEAKNESS_FACTOR } from './science-engine.js';

async function empireFleet(client, empireId, planetId = null) {
  const result = await client.query(
    `SELECT ship_key,sum(quantity)::bigint AS quantity FROM ship_inventory
      WHERE empire_id=$1 AND ($2::uuid IS NULL OR planet_id=$2) AND quantity>0 GROUP BY ship_key`,
    [empireId, planetId]
  );
  return Object.fromEntries(result.rows
    .filter((row) => COMBAT_SHIPS[row.ship_key] && !COMBAT_SHIPS[row.ship_key].civilian)
    .map((row) => [row.ship_key, Number(row.quantity)]));
}

/** Creates an empire's missing nests and respawns the cleared ones whose time has come. */
async function ensureNests(client, empire) {
  const existing = await client.query('SELECT tier,generation,status,respawns_at FROM pirate_nests WHERE empire_id=$1', [empire.id]);
  const byTier = new Map(existing.rows.map((row) => [Number(row.tier), row]));
  const due = PIRATE_NEST_TIERS.filter((definition) => {
    const row = byTier.get(definition.tier);
    return !row || (row.status === 'cleared' && new Date(row.respawns_at).getTime() <= Date.now());
  });
  if (!due.length) return;
  const strength = fleetStrength(await empireFleet(client, empire.id));
  for (const definition of due) {
    const spawn = spawnNest(definition, strength);
    const generation = Number(byTier.get(definition.tier)?.generation || 0) + 1;
    const position = nestPosition(empire, empire.id, definition.tier, generation);
    await client.query(
      `INSERT INTO pirate_nests(empire_id,tier,system_x,system_y,scale,enemy_manifest)
       VALUES($1,$2,$3,$4,$5,$6::jsonb)
       ON CONFLICT(empire_id,tier) DO UPDATE
         SET generation=pirate_nests.generation+1,system_x=EXCLUDED.system_x,system_y=EXCLUDED.system_y,
             scale=EXCLUDED.scale,enemy_manifest=EXCLUDED.enemy_manifest,status='active',respawns_at=NULL,updated_at=now()
         WHERE pirate_nests.status='cleared' AND pirate_nests.respawns_at<=now()`,
      [empire.id, definition.tier, position.systemX, position.systemY, spawn.scale, JSON.stringify(spawn.enemyShips)]
    );
  }
}

async function playerEmpire(client, userId, lock = false) {
  const result = await client.query(
    `SELECT e.id,e.empire_level,e.home_planet_id,p.system_x,p.system_y FROM empires e
       JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'${lock ? ' FOR NO KEY UPDATE OF e' : ''}`, [userId]
  );
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

function nestRewards(definition, nest, ratesPerHour) {
  return productionReward(scaleRewardShape(definition.rewards, Number(nest.scale)), definition.rewardHours, ratesPerHour, definition.operationSeconds);
}

function raidDuration(definition, manifest) {
  const travel = calculateFleetTravel(definition.distance, manifest);
  return { travel, durationSeconds: travel.flightSeconds * 2 + definition.operationSeconds, fuelCost: travel.fuelCost * 2 };
}

/**
 * The nests as seen from one of the player's planets: loot, win chance and round trip are worked out from
 * originPlanetId (the planet the client has selected), or from the homeworld when none is given.
 */
export async function getPirateBoard(userId, { originPlanetId = null } = {}) {
  if (originPlanetId != null && (typeof originPlanetId !== 'string' || !UUID_PATTERN.test(originPlanetId))) {
    throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  }
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    await ensureNests(client, empire);
    const nests = await client.query('SELECT * FROM pirate_nests WHERE empire_id=$1 ORDER BY tier', [empire.id]);
    const origin = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2', [originPlanetId || empire.home_planet_id, empire.id]);
    if (!origin.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const rates = await planetBaseRates(client, origin.rows[0]);
    const homeFleet = await empireFleet(client, empire.id, origin.rows[0].id);
    const raids = await client.query(
      `SELECT id,nest_id,tier,ship_manifest,enemy_manifest,reward_manifest,fuel_cost,status,started_at,completes_at,resolved_at,outcome,weakened
         FROM pirate_raids WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 20`, [userId]
    );
    const level = Number(empire.empire_level) || 1;
    const travelFleet = Object.keys(homeFleet).length ? homeFleet : { spark: 1 };
    const science = await client.query('SELECT weakness_charges FROM empire_science WHERE empire_id=$1', [empire.id]);
    return {
      originPlanetId: origin.rows[0].id,
      maxActiveRaids: MAX_ACTIVE_RAIDS,
      weaknessCharges: Number(science.rows[0]?.weakness_charges || 0),
      nestWeaknessFactor: NEST_WEAKNESS_FACTOR,
      activeRaids: raids.rows.filter((raid) => raid.status === 'active').length,
      nests: nests.rows.map((nest) => {
        const definition = nestTier(nest.tier);
        const winChance = nest.status === 'active' ? raidWinChance(homeFleet, nest.enemy_manifest) : null;
        return {
          id: nest.id, tier: Number(nest.tier), name: definition.name, status: nest.status,
          locked: level < definition.minEmpireLevel, minEmpireLevel: definition.minEmpireLevel,
          distance: definition.distance, systemX: nest.system_x, systemY: nest.system_y,
          scale: Number(nest.scale), enemyShips: nest.enemy_manifest, rewards: nestRewards(definition, nest, rates),
          respawnsAt: nest.respawns_at, clearedCount: Number(nest.cleared_count),
          winChance, risk: winChance === null ? null : riskLabel(winChance),
          estimatedDurationSeconds: raidDuration(definition, travelFleet).durationSeconds
        };
      }),
      raids: raids.rows
    };
  });
}

export async function startPirateRaid(userId, tier, input, idempotencyHeader) {
  const definition = nestTier(tier);
  if (!definition) throw new HttpError(404, 'PIRATE_NEST_NOT_FOUND', 'Pirate nest not found.');
  const idempotencyKey = validateIdempotencyKey(idempotencyHeader);
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_PATTERN.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  const { manifest } = validateFleetManifest(input?.ships);
  const useWeakness = input?.useWeakness === true;
  const requestHash = createHash('sha256').update(JSON.stringify({
    tier: definition.tier, planetId, ships: Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)), ...(useWeakness ? { useWeakness } : {})
  })).digest('hex');
  const { travel, durationSeconds, fuelCost } = raidDuration(definition, manifest);

  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const replay = await client.query('SELECT * FROM pirate_raids WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different raid.');
      return { replayed: true, raid: withoutSecretFields(replay.rows[0]), durationSeconds, fuelCost, rewards: replay.rows[0].reward_manifest };
    }
    if ((Number(empire.empire_level) || 1) < definition.minEmpireLevel) {
      throw new HttpError(403, 'PIRATE_NEST_LOCKED', `${definition.name} opens at Empire level ${definition.minEmpireLevel}.`, { minEmpireLevel: definition.minEmpireLevel });
    }
    await ensureNests(client, empire);
    const nestResult = await client.query('SELECT * FROM pirate_nests WHERE empire_id=$1 AND tier=$2 FOR UPDATE', [empire.id, definition.tier]);
    const nest = nestResult.rows[0];
    if (nest.status !== 'active') throw new HttpError(409, 'PIRATE_NEST_UNAVAILABLE', nest.status === 'engaged' ? 'A raid is already on its way to this nest.' : 'This nest is empty until it respawns.', { respawnsAt: nest.respawns_at });
    const active = await client.query("SELECT count(*)::int AS count FROM pirate_raids WHERE owner_empire_id=$1 AND status='active'", [empire.id]);
    if (active.rows[0].count >= MAX_ACTIVE_RAIDS) throw new HttpError(409, 'PIRATE_RAID_LIMIT', `You can have at most ${MAX_ACTIVE_RAIDS} raids under way.`);

    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    await reserveFleet(client, { empireId: empire.id, planet: settled.planet, manifest, fuelCost });
    // Plan item Y3: a weakness charted by research (the science path) shrinks the nest's fleet for this raid only.
    if (useWeakness && !(await useNestWeakness(client, empire.id))) {
      throw new HttpError(409, 'NO_NEST_WEAKNESS', 'Finish a research level to chart a pirate weakness first.');
    }
    const enemyShips = useWeakness ? scaleManifest(nest.enemy_manifest, NEST_WEAKNESS_FACTOR) : nest.enemy_manifest;
    // The loot is priced on the origin planet's output when the fleet leaves, as contracts are (plan item D4).
    const rewards = nestRewards(definition, nest, settled.baseProduction.ratesPerHour);
    const raid = await client.query(
      `INSERT INTO pirate_raids(owner_user_id,owner_empire_id,nest_id,tier,nest_generation,origin_planet_id,ship_manifest,enemy_manifest,
         reward_manifest,fuel_cost,distance,flight_seconds,seed,completes_at,idempotency_key,request_hash,weakened)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12,$13,now()+($14 * interval '1 second'),$15,$16,$17)
       RETURNING *`,
      [userId, empire.id, nest.id, definition.tier, nest.generation, planetId, JSON.stringify(manifest), JSON.stringify(enemyShips),
        JSON.stringify(rewards), fuelCost, definition.distance, travel.flightSeconds, randomInt(1, 2_000_000_000), durationSeconds, idempotencyKey, requestHash, useWeakness]
    );
    await client.query("UPDATE pirate_nests SET status='engaged',updated_at=now() WHERE id=$1", [nest.id]);
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'pirate.raid.started','pirate_raid',$2,$3::jsonb)`,
      [userId, raid.rows[0].id, JSON.stringify({ tier: definition.tier, ships: manifest, fuelCost, durationSeconds, weakened: useWeakness })]
    );
    return { replayed: false, raid: withoutSecretFields(raid.rows[0]), durationSeconds, fuelCost, rewards };
  });
}

async function updateNestAfterRaid(client, raid, evaluation) {
  if (evaluation.cleared) {
    const definition = nestTier(raid.tier);
    await client.query(
      `UPDATE pirate_nests SET status='cleared',cleared_count=cleared_count+1,respawns_at=now()+($2 * interval '1 second'),updated_at=now()
        WHERE id=$1 AND generation=$3`,
      [raid.nest_id, definition.respawnSeconds, raid.nest_generation]
    );
    return;
  }
  let enemyLeft = evaluation.enemyLeft;
  if (raid.weakened) {
    // A charted weakness shrank the nest for this raid only (finding D12): the nest keeps the same share of each ship
    // type that survived the weakened fight, of its own full fleet, never more than it had.
    const nest = await client.query('SELECT enemy_manifest FROM pirate_nests WHERE id=$1 AND generation=$2', [raid.nest_id, raid.nest_generation]);
    const full = nest.rows[0]?.enemy_manifest || {};
    const fought = raid.enemy_manifest || {};
    enemyLeft = Object.fromEntries(Object.entries(evaluation.enemyLeft)
      .map(([key, left]) => {
        const original = Number(full[key] || 0);
        const share = Number(fought[key]) > 0 ? Number(left) / Number(fought[key]) : 0;
        return [key, Math.min(original, Math.max(1, Math.round(original * share)))];
      })
      .filter(([, quantity]) => quantity > 0));
  }
  await client.query(
    "UPDATE pirate_nests SET status='active',enemy_manifest=$2::jsonb,updated_at=now() WHERE id=$1 AND generation=$3",
    [raid.nest_id, JSON.stringify(enemyLeft), raid.nest_generation]
  );
}

export async function processDuePirateRaids(client, batchSize = 25, { logger = console, guard } = {}) {
  // Plan item Y3: each raid runs in its own savepoint, so one that fails is retried next cycle.
  const due = await client.query(
    `SELECT * FROM pirate_raids WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
  );
  for (const raid of due.rows) {
    await runIsolated(client, `pirate_raid ${raid.id}`, async () => {
      const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [raid.origin_planet_id]);
      const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
      const evaluation = evaluateRaid({ ships: raid.ship_manifest, enemyShips: raid.enemy_manifest, seed: raid.seed });
      const reward = scaledRewards(raid.reward_manifest, evaluation.rewardFactor);
      const loot = await grantLoot(client, { planet, reward, claimTable: 'pirate_raid_reward_claims', sourceId: raid.id, userId: raid.owner_user_id });
      await addShips(client, raid.owner_empire_id, raid.origin_planet_id, evaluation.survivors);
      const spoils = await dropBattleWreckage(client, {
        sourceType: 'pirate_raid', sourceId: raid.id, planet, distance: raid.distance, seed: raid.seed,
        losses: evaluation.losses, enemyLosses: evaluation.enemyLosses
      });
      await updateNestAfterRaid(client, raid, evaluation);
      const empireXp = evaluation.cleared ? await awardBattleXp(client, { empireId: raid.owner_empire_id, sourceId: `pirate:${raid.id}` }) : null;
      const outcome = {
        title: evaluation.title, narrative: evaluation.narrative, success: evaluation.success, cleared: evaluation.cleared,
        battleOutcome: evaluation.battleOutcome, rounds: evaluation.rounds, enemyShips: raid.enemy_manifest, enemyLeft: evaluation.enemyLeft,
        shipSurvivors: evaluation.survivors, shipLosses: evaluation.losses, enemyLosses: evaluation.enemyLosses,
        rewards: reward, overflow: loot.overflow, overflowTotal: loot.overflowTotal, rewardClaimId: loot.rewardClaimId,
        wreckage: spoils.wreckage, wreckageFieldId: spoils.wreckageFieldId, empirePoints: empireXp?.points || 0
      };
      await client.query(
        "UPDATE pirate_raids SET status=$2,outcome=$3::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1 AND status='active'",
        [raid.id, evaluation.success ? 'completed' : 'failed', JSON.stringify(outcome)]
      );
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,$2,$3,$4,$5::jsonb)`,
        [raid.owner_user_id, evaluation.success ? 'pirate_raid_won' : 'pirate_raid_lost', `${nestTier(raid.tier).name}: ${evaluation.title}`,
          evaluation.narrative, JSON.stringify({ raidId: raid.id, tier: raid.tier, outcome })]
      );
    }, { guard, logger });
  }
  return due.rowCount;
}

export async function listPirateRewardClaims(userId) {
  const result = await pool.query(
    `SELECT id,raid_id,preferred_planet_id,metal,nanite,plasma,data,created_at
       FROM pirate_raid_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export function claimPirateReward(userId, claimId, planetId) {
  return claimResourceGrant(userId, claimId, planetId, {
    table: 'pirate_raid_reward_claims',
    notFoundCode: 'PIRATE_REWARD_CLAIM_NOT_FOUND',
    notFoundMessage: 'Pirate loot claim not found.',
    fullMessage: 'No loot fits in this planet storage. Upgrade the Storage Sphere or choose another planet.'
  });
}
