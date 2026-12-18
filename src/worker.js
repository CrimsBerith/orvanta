import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { pool } from './db.js';
import { EXPEDITION_TYPES } from './catalog.js';
import { empireTechLevels, rescheduleConstructionQueue, settlePlanetEconomy, settlePlanetsEconomy } from './game.js';
import { awardEmpireXp } from './empire-progress.js';
import { empireXpFor, empireXpForHours, expeditionHours } from './empire-level.js';
import { scaleExpeditionReward } from './research-tree.js';
import { applyResourceGrant, chooseWeightedOutcome, storageCapacity } from './economy.js';
import { processNpcMarketMaintenance } from './npc-engine.js';
import { expirePlayerTradeOffers } from './social.js';
import { processDueFleetMissions } from './combat.js';
import { processDueNpcPveMissions } from './npc-contracts.js';
import { processDuePirateRaids } from './pirate-raids.js';
import { processDueTradeConvoys } from './trade.js';
import { processDueDiplomacy } from './diplomacy.js';
import { chartNestWeakness } from './science-effects.js';
import { processDueDefenseJobs } from './defense.js';
import { processDueSalvageMissions, expireWreckageFields } from './wreckage.js';
import { processDueAllianceDefenseDeployments } from './alliance-defense.js';
import { processDueColonyMissions, processDueRoleChanges } from './colonies.js';
import { processDueChainLegs } from './discovery-chains-db.js';
import { equippedArtifactBonuses } from './artifacts-db.js';
import { increaseByBonus } from './artifacts.js';
import { productionReward } from './production-rewards.js';
import { processDueSectorOperations, processDueMegaProjects, rotateSeasonsIfDue } from './sectors.js';
import { createFailureCollector } from './savepoint.js';
import { pruneExpiredData, retentionDue } from './retention.js';
import { assertWorldInvariants, invariantChecksEnabled } from './invariants.js';
import { processDueMoonBuildingJobs, processDueMoonShipJobs, processDueMoonDefenseJobs, processDueMoonTransportMissions, processDueMoonDestruction } from './moon-game.js';

const WORKER_LOCK_NAMESPACE = 1329749590;
const WORKER_LOCK_ID = 1;

async function lockAndSettlePlanetUntil(client, planetId, until) {
  const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [planetId]);
  if (!planetResult.rowCount) return null;
  return settlePlanetEconomy(client, planetResult.rows[0], { until });
}

/** Adds up the output per hour of several settled planets. */
function totalRates(productions) {
  const total = {};
  for (const production of productions) {
    for (const [key, value] of Object.entries(production?.ratesPerHour || {})) total[key] = (total[key] || 0) + Number(value || 0);
  }
  return total;
}

/** How many times one cycle looks for due construction, so a queue that finished while the worker was down catches up. */
const CONSTRUCTION_PASSES = 4;

async function processConstruction(client, guard) {
  const failed = [];
  for (let pass = 0; pass < CONSTRUCTION_PASSES; pass += 1) {
    const due = await client.query(
      `SELECT * FROM building_jobs WHERE status='active' AND completes_at<=now() AND NOT (id = ANY($1::uuid[]))
       ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`, [failed]
    );
    if (!due.rowCount) return;
    for (const job of due.rows) {
      const result = await guard.run(client, `building_job ${job.id}`, () => completeConstructionJob(client, job));
      if (!result.ok) failed.push(job.id);
    }
  }
}

async function completeConstructionJob(client, job) {
  // Production up to the completion time is earned at the old level; the new level applies only afterwards.
  const settled = await lockAndSettlePlanetUntil(client, job.planet_id, job.completes_at);
  await client.query(
    `INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)
     ON CONFLICT(planet_id,building_key) DO UPDATE SET level=EXCLUDED.level,updated_at=now()`,
    [job.planet_id, job.building_key, job.target_level]
  );
  if (job.building_key === 'storage_sphere') {
    // Storage only ever grows; GREATEST keeps any capacity a planet already has above the formula.
    const capacity = storageCapacity(job.target_level);
    await client.query(
      `UPDATE planets SET metal_capacity=GREATEST(metal_capacity,$2), nanite_capacity=GREATEST(nanite_capacity,$3),
         plasma_capacity=GREATEST(plasma_capacity,$4), data_capacity=GREATEST(data_capacity,$5) WHERE id=$1`,
      [job.planet_id, capacity.metal_capacity, capacity.nanite_capacity, capacity.plasma_capacity, capacity.data_capacity]
    );
  }
  await client.query("UPDATE building_jobs SET status='completed' WHERE id=$1", [job.id]);
  // Build points (plan item C1): the cost in hours of this planet's output.
  if (settled) {
    await awardEmpireXp(client, {
      empireId: settled.planet.empire_id, path: 'build', sourceType: 'building_job', sourceId: job.id,
      points: empireXpFor('build', job.costs, settled.production?.ratesPerHour)
    });
  }
  // The next queued jobs start when this one finished, not when the worker noticed, so a restart loses no time.
  // The points come first: a level reached here may open the second build line at once.
  await rescheduleConstructionQueue(client, job.planet_id, { now: job.completes_at });
}

async function processResearch(client, guard) {
  const due = await client.query(
    `SELECT * FROM research_jobs WHERE status='active' AND completes_at<=now()
     ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const job of due.rows) {
    await guard.run(client, `research_job ${job.id}`, async () => {
      // Technologies change production on every planet of the empire, so settle them all at the old level first.
      const planets = await client.query('SELECT * FROM planets WHERE empire_id=$1 ORDER BY id FOR UPDATE', [job.empire_id]);
      const productions = (await settlePlanetsEconomy(client, planets.rows, { until: job.completes_at })).map((settled) => settled.production);
      await client.query(
        `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,$2,$3)
         ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level,updated_at=now()`,
        [job.empire_id, job.technology_key, job.target_level]
      );
      await client.query("UPDATE research_jobs SET status='completed' WHERE id=$1", [job.id]);
      // Plan item Y3: research is the science path, in hours of the whole empire's output, and each level charts a
      // pirate nest weakness.
      await awardEmpireXp(client, {
        empireId: job.empire_id, path: 'science', sourceType: 'research_job', sourceId: job.id,
        points: empireXpFor('science', job.costs, totalRates(productions))
      });
      await chartNestWeakness(client, job.empire_id);
    });
  }
}

async function processShips(client, guard) {
  const due = await client.query(
    `SELECT * FROM ship_jobs WHERE status='active' AND completes_at<=now()
     ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const job of due.rows) {
    await guard.run(client, `ship_job ${job.id}`, async () => {
      await client.query(
        `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
         ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
        [job.empire_id, job.planet_id, job.ship_key, job.quantity]
      );
      await client.query("UPDATE ship_jobs SET status='completed' WHERE id=$1", [job.id]);
    });
  }
}

async function processExpeditions(client, guard) {
  const due = await client.query(
    `SELECT x.*,e.user_id,e.owner_type,e.name AS empire_name FROM expeditions x JOIN empires e ON e.id=x.empire_id
      WHERE x.status='active' AND x.completes_at<=now()
      ORDER BY x.completes_at LIMIT 50 FOR UPDATE OF x SKIP LOCKED`
  );
  for (const mission of due.rows) {
    await guard.run(client, `expedition ${mission.id}`, () => resolveExpedition(client, mission));
  }
}

async function resolveExpedition(client, mission) {
  const definition = EXPEDITION_TYPES[mission.mission_type];
  if (!definition) return;
  const picked = chooseWeightedOutcome(mission.seed, definition.outcomes);
  // Settle production before adding the reward so storage caps are checked against current stock.
  const settled = await lockAndSettlePlanetUntil(client, mission.planet_id);
  const planet = settled?.planet;
  if (!planet) return;
  // Plan item D4: the outcome pays a multiple of this planet's output (without paid boosts) over the mission's time.
  // Far Listening (plan item B6) brings back more from every expedition, and an equipped Atlas Shard (D3) more again.
  const base = productionReward(picked.reward, picked.hours, settled.baseProduction.ratesPerHour, definition.seconds);
  const scaled = scaleExpeditionReward(base, await empireTechLevels(client, mission.empire_id));
  const outcome = { ...picked, reward: increaseByBonus(scaled, (await equippedArtifactBonuses(client, mission.empire_id)).expedition_reward) };
  const applied = applyResourceGrant(planet, outcome.reward);
  const overflowTotal = Object.values(applied.overflow).reduce((sum, value) => sum + value, 0);
  await client.query(
    `UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1`,
    [planet.id, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
  );
  await client.query(
    `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
     ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
    [mission.empire_id, mission.planet_id, mission.ship_key, mission.ship_count]
  );
  // Reward that does not fit in storage stays claimable for players instead of being discarded.
  let rewardClaimId = null;
  if (overflowTotal > 0 && mission.owner_type === 'player' && mission.user_id) {
    const claim = await client.query(
      `INSERT INTO expedition_reward_claims(expedition_id,user_id,preferred_planet_id,metal,nanite,plasma,data)
       VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(expedition_id) DO NOTHING RETURNING id`,
      [mission.id, mission.user_id, planet.id, applied.overflow.metal, applied.overflow.nanite, applied.overflow.plasma, applied.overflow.data]
    );
    rewardClaimId = claim.rows[0]?.id || null;
  }
  const finalOutcome = {
    key: outcome.key, narrative: outcome.narrative, reward: outcome.reward, overflow: applied.overflow, overflowTotal, rewardClaimId
  };
  await client.query(
    `UPDATE expeditions SET status='completed',outcome=$2,resolved_at=now() WHERE id=$1`,
    [mission.id, JSON.stringify(finalOutcome)]
  );
  // Quest points: the hours the expedition was out, so many short trips are worth no more than one long one.
  const hoursOut = expeditionHours((new Date(mission.completes_at) - new Date(mission.started_at)) / 1000);
  await awardEmpireXp(client, {
    empireId: mission.empire_id, path: 'quest', sourceType: 'expedition', sourceId: mission.id,
    points: empireXpForHours('quest', hoursOut)
  });
  if (mission.owner_type === 'npc') {
    await client.query(
      `INSERT INTO npc_activity_events(empire_id,event_type,headline,narrative,metadata)
       VALUES($1,'expedition_returned',$2,$3,$4::jsonb)`,
      [mission.empire_id, `${mission.empire_name} completed an expedition`, finalOutcome.narrative, JSON.stringify({ missionType: mission.mission_type, destination: mission.destination_code, outcome: finalOutcome, isNpc: true })]
    );
  } else {
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'expedition.completed','expedition',$2,$3)`,
      [mission.user_id, mission.id, JSON.stringify({ missionType: mission.mission_type, destination: mission.destination_code, outcome: finalOutcome })]
    );
  }
}

/**
 * Plan item Y9: accrual is lazy (every action and the snapshot work it out up to now), so this pass only keeps
 * planets nobody touches from drifting far behind, for example for population growth. It settles planets last
 * settled more than ECONOMY_REFRESH_MINUTES ago, oldest first, from the index on last_economy_at.
 */
export const ECONOMY_REFRESH_MINUTES = 10;

async function accruePlanets(client, guard) {
  const due = await client.query(
    `SELECT * FROM planets WHERE last_economy_at < now() - ($1 * interval '1 minute')
     ORDER BY last_economy_at LIMIT 100 FOR UPDATE SKIP LOCKED`, [ECONOMY_REFRESH_MINUTES]
  );
  for (const planet of due.rows) {
    await guard.run(client, `planet_economy ${planet.id}`, () => settlePlanetEconomy(client, planet));
  }
}

/** Fleet missions are resolved in batches until none is due or this much of the cycle is spent (plan item O11). */
export const FLEET_MISSION_BATCH = 20;
export const FLEET_MISSION_BUDGET_MS = 3_000;

/**
 * The cycle's stages in order. Each stage commits on its own; `repeat` stages run again, each time in a new
 * transaction, while they report more work and their time budget lasts. Plan item O3: planetary defenses that
 * finished and allied fleets that arrived are in place before attacks are resolved.
 */
function workerStages(guard, logger) {
  const isolated = { logger, guard };
  const failedFleetMissions = [];
  return [
    { name: 'construction', run: (client) => processConstruction(client, guard) },
    { name: 'moon_buildings', run: (client) => processDueMoonBuildingJobs(client, guard) },
    { name: 'moon_shipyard', run: (client) => processDueMoonShipJobs(client, guard) },
    { name: 'moon_defense', run: (client) => processDueMoonDefenseJobs(client, guard) },
    { name: 'research', run: (client) => processResearch(client, guard) },
    { name: 'ships', run: (client) => processShips(client, guard) },
    { name: 'defense_jobs', run: (client) => processDueDefenseJobs(client, 50, isolated) },
    { name: 'alliance_defense', run: (client) => processDueAllianceDefenseDeployments(client, 30, isolated) },
    { name: 'expeditions', run: (client) => processExpeditions(client, guard) },
    { name: 'colonies', run: (client) => processDueColonyMissions(client, guard) },
    { name: 'chain_legs', run: (client) => processDueChainLegs(client, guard) },
    { name: 'role_changes', run: (client) => processDueRoleChanges(client, guard) },
    { name: 'planet_economy', run: (client) => accruePlanets(client, guard) },
    { name: 'npc_market', run: (client) => processNpcMarketMaintenance(client) },
    { name: 'player_trade_expiry', run: (client) => expirePlayerTradeOffers(client) },
    {
      name: 'fleet_missions', repeat: true, budgetMs: FLEET_MISSION_BUDGET_MS,
      run: async (client) => {
        const due = await processDueFleetMissions(client, FLEET_MISSION_BATCH, { ...isolated, failedIds: failedFleetMissions });
        return { more: due >= FLEET_MISSION_BATCH };
      }
    },
    { name: 'moon_transports', run: (client) => processDueMoonTransportMissions(client, guard) },
    { name: 'moon_destruction', run: (client) => processDueMoonDestruction(client, guard) },
    { name: 'npc_pve_missions', run: (client) => processDueNpcPveMissions(client, 25, isolated) },
    { name: 'pirate_raids', run: (client) => processDuePirateRaids(client, 25, isolated) },
    { name: 'trade_convoys', run: (client) => processDueTradeConvoys(client, 25, isolated) },
    { name: 'diplomacy', run: (client) => processDueDiplomacy(client, 25, isolated) },
    { name: 'salvage_missions', run: (client) => processDueSalvageMissions(client, 25, { logger }) },
    { name: 'wreckage_expiry', run: (client) => expireWreckageFields(client) },
    { name: 'sector_operations', run: (client) => processDueSectorOperations(client, 30, isolated) },
    { name: 'mega_projects', run: (client) => processDueMegaProjects(client, 20, isolated) },
    { name: 'seasons', run: (client) => rotateSeasonsIfDue(client) },
    { name: 'retention', when: () => retentionDue(), run: (client) => pruneExpiredData(client) }
  ];
}

/**
 * Runs one stage in its own transaction. The stage itself runs in a savepoint, so a stage that throws is rolled
 * back and recorded while the rest of the cycle goes on. In test mode the world invariants are checked before the
 * stage commits, and a stage that broke them is rolled back and fails the cycle.
 */
async function runStage(client, guard, stage, { checkInvariants }) {
  await client.query('BEGIN');
  try {
    const result = await guard.run(client, `stage ${stage.name}`, () => stage.run(client));
    if (checkInvariants) await assertWorldInvariants(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* connection may already be gone */ }
    throw error;
  }
}

/**
 * One pass over every due job. Plan item Y9: a session advisory lock keeps two API/worker processes from running
 * the loop at the same time, and each stage commits on its own, so a long cycle never holds planet locks for its
 * whole length and a crash loses at most the stage in progress (each item is atomic, and nothing is done twice).
 */
export async function runWorkerCycle(workerId = 'orvanta-worker', { logger = console, checkInvariants = invariantChecksEnabled() } = {}) {
  const client = await pool.connect();
  let locked = false;
  let broken = false;
  try {
    const lock = await client.query('SELECT pg_try_advisory_lock($1,$2) AS acquired', [WORKER_LOCK_NAMESPACE, WORKER_LOCK_ID]);
    locked = Boolean(lock.rows[0]?.acquired);
    if (!locked) return { acquired: false };

    const cycleStartedAt = new Date();
    // Every stage, and every item inside the stages, runs in its own savepoint.
    // A failing row is rolled back and reported; the rest of the world keeps moving.
    const guard = createFailureCollector(logger);
    for (const stage of workerStages(guard, logger)) {
      if (stage.when && !stage.when()) continue;
      const started = Date.now();
      for (let run = 1; ; run += 1) {
        const result = await runStage(client, guard, stage, { checkInvariants });
        const more = stage.repeat && result.ok && result.value?.more;
        if (!more || Date.now() - started >= (stage.budgetMs ?? 0) || run >= (stage.maxRuns ?? Infinity)) break;
      }
    }

    const lastError = guard.failures.length
      ? `${guard.failures.length} item(s) failed: ${guard.failures.slice(0, 5).map((f) => `${f.scope}: ${f.message}`).join(' | ')}`.slice(0, 1000)
      : null;
    await client.query(
      `INSERT INTO service_heartbeats(service_name,instance_id,last_started_at,last_completed_at,successful_cycles,last_error,last_error_at,updated_at)
       VALUES('game-worker',$1,$2,now(),1,$3::text,CASE WHEN $3::text IS NULL THEN NULL ELSE now() END,now())
       ON CONFLICT(service_name,instance_id) DO UPDATE SET
         last_started_at=EXCLUDED.last_started_at,last_completed_at=now(),successful_cycles=service_heartbeats.successful_cycles+1,
         last_error=EXCLUDED.last_error,last_error_at=EXCLUDED.last_error_at,updated_at=now()`,
      [workerId, cycleStartedAt, lastError]
    );
    return { acquired: true, failures: guard.failures };
  } catch (error) {
    broken = true;
    throw error;
  } finally {
    if (locked) {
      try {
        await client.query('SELECT pg_advisory_unlock($1,$2)', [WORKER_LOCK_NAMESPACE, WORKER_LOCK_ID]);
      } catch {
        broken = true;
      }
    }
    // A connection that may still hold the session lock is closed, not returned to the pool, so the lock ends with it.
    client.release(broken ? true : undefined);
  }
}

async function recordWorkerFailure(workerId, error) {
  const message = String(error?.message || 'Unknown worker failure').slice(0, 1000);
  try {
    await pool.query(
      `INSERT INTO service_heartbeats(service_name,instance_id,last_started_at,last_completed_at,successful_cycles,last_error,last_error_at,updated_at)
       VALUES('game-worker',$1,now(),NULL,0,$2,now(),now())
       ON CONFLICT(service_name,instance_id) DO UPDATE SET last_error=$2,last_error_at=now(),updated_at=now()`,
      [workerId, message]
    );
  } catch (heartbeatError) {
    console.error('[worker] failed to record heartbeat error:', heartbeatError.message);
  }
}

export function startWorker({ intervalMs = 5000, logger = console, workerId = `${hostname()}:${process.pid}:${randomUUID()}` } = {}) {
  let stopped = false;
  let running = false;
  let currentTick = Promise.resolve();
  const tick = () => {
    if (stopped || running) return currentTick;
    running = true;
    currentTick = (async () => {
      try {
        await runWorkerCycle(workerId, { logger });
      } catch (error) {
        logger.error('[worker] cycle failed:', error.message);
        await recordWorkerFailure(workerId, error);
      } finally {
        running = false;
      }
    })();
    return currentTick;
  };
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref?.();
  void tick();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await currentTick;
  };
}
