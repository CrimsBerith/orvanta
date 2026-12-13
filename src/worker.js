import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { pool, withTransaction } from './db.js';
import { EXPEDITION_TYPES } from './catalog.js';
import { empireTechLevels, rescheduleConstructionQueue, settlePlanetEconomy } from './game.js';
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
import { addAnomaly, processDueScience } from './science.js';
import { EXPEDITION_ANOMALIES } from './science-engine.js';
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
import { assertWorldInvariants, invariantChecksEnabled } from './invariants.js';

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
      const productions = [];
      for (const planet of planets.rows) productions.push((await settlePlanetEconomy(client, planet, { until: job.completes_at })).production);
      await client.query(
        `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,$2,$3)
         ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level,updated_at=now()`,
        [job.empire_id, job.technology_key, job.target_level]
      );
      await client.query("UPDATE research_jobs SET status='completed' WHERE id=$1", [job.id]);
      // Research counts for the build path, in hours of the whole empire's output.
      await awardEmpireXp(client, {
        empireId: job.empire_id, path: 'build', sourceType: 'research_job', sourceId: job.id,
        points: empireXpFor('build', job.costs, totalRates(productions))
      });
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

/**
 * Plan item Y3: an anomaly-research find comes home to the science station if it has room. The outcome says which
 * class came home, or null when the station was full; outcomes that find no anomaly say nothing.
 */
async function stationFind(client, mission, outcomeKey) {
  const anomalyClass = mission.owner_type === 'player' ? EXPEDITION_ANOMALIES[outcomeKey] : null;
  if (!anomalyClass) return {};
  const anomaly = await addAnomaly(client, { empireId: mission.empire_id, anomalyClass, source: 'expedition', sourceId: mission.id });
  return { anomaly: anomaly ? anomalyClass : null };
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
    key: outcome.key, narrative: outcome.narrative, reward: outcome.reward, overflow: applied.overflow, overflowTotal, rewardClaimId,
    ...(await stationFind(client, mission, outcome.key))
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

async function accruePlanets(client, guard) {
  const due = await client.query(
    `SELECT * FROM planets WHERE last_economy_at < now() - interval '5 seconds'
     ORDER BY last_economy_at LIMIT 100 FOR UPDATE SKIP LOCKED`
  );
  for (const planet of due.rows) {
    await guard.run(client, `planet_economy ${planet.id}`, () => settlePlanetEconomy(client, planet));
  }
}

export async function runWorkerCycle(workerId = 'orvanta-worker', { logger = console, checkInvariants = invariantChecksEnabled() } = {}) {
  return withTransaction(async (client) => {
    // A transaction-scoped advisory lock prevents two API/worker processes from
    // resolving the same global event loop at the same time.
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1,$2) AS acquired', [WORKER_LOCK_NAMESPACE, WORKER_LOCK_ID]);
    if (!lock.rows[0]?.acquired) return { acquired: false };

    const cycleStartedAt = new Date();
    // Every stage, and every item inside the stages that loop here, runs in its own savepoint.
    // A failing row is rolled back and reported; the rest of the world keeps moving.
    const guard = createFailureCollector(logger);
    const stages = [
      ['construction', () => processConstruction(client, guard)],
      ['research', () => processResearch(client, guard)],
      ['ships', () => processShips(client, guard)],
      ['expeditions', () => processExpeditions(client, guard)],
      ['colonies', () => processDueColonyMissions(client, guard)],
      ['chain_legs', () => processDueChainLegs(client, guard)],
      ['role_changes', () => processDueRoleChanges(client, guard)],
      ['planet_economy', () => accruePlanets(client, guard)],
      ['npc_market', () => processNpcMarketMaintenance(client)],
      ['player_trade_expiry', () => expirePlayerTradeOffers(client)],
      ['fleet_missions', async () => { await processDueFleetMissions(client); }],
      ['npc_pve_missions', async () => { await processDueNpcPveMissions(client); }],
      ['pirate_raids', async () => { await processDuePirateRaids(client); }],
      ['trade_convoys', async () => { await processDueTradeConvoys(client); }],
      ['diplomacy', async () => { await processDueDiplomacy(client); }],
      ['science', async () => { await processDueScience(client); }],
      ['defense_jobs', () => processDueDefenseJobs(client)],
      ['salvage_missions', () => processDueSalvageMissions(client)],
      ['wreckage_expiry', () => expireWreckageFields(client)],
      ['alliance_defense', () => processDueAllianceDefenseDeployments(client)],
      ['sector_operations', () => processDueSectorOperations(client)],
      ['mega_projects', () => processDueMegaProjects(client)],
      ['seasons', () => rotateSeasonsIfDue(client)]
    ];
    for (const [name, run] of stages) await guard.run(client, `stage ${name}`, run);
    // Test mode: a cycle that leaves the world broken fails and rolls back, so the test that caused it fails.
    if (checkInvariants) await assertWorldInvariants(client);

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
  });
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
