import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { pool, withTransaction } from './db.js';
import { EXPEDITION_TYPES } from './catalog.js';
import { settlePlanetEconomy } from './game.js';
import { applyResourceGrant } from './economy.js';
import { processNpcMarketMaintenance } from './npc-engine.js';
import { expirePlayerTradeOffers } from './social.js';
import { processDueFleetMissions } from './combat.js';
import { processDueNpcPveMissions } from './npc-contracts.js';
import { processDueDefenseJobs } from './defense.js';
import { processDueSalvageMissions, expireWreckageFields } from './wreckage.js';
import { processDueAllianceDefenseDeployments } from './alliance-defense.js';
import { processDueSectorOperations, processDueMegaProjects, rotateSeasonsIfDue } from './sectors.js';

const WORKER_LOCK_NAMESPACE = 1329749590;
const WORKER_LOCK_ID = 1;

function chooseOutcome(seed, outcomes) {
  const total = outcomes.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.abs(Number(seed)) % total;
  for (const item of outcomes) {
    if (cursor < item.weight) return item;
    cursor -= item.weight;
  }
  return outcomes[outcomes.length - 1];
}

async function processConstruction(client) {
  const due = await client.query(
    `SELECT * FROM building_jobs WHERE status='active' AND completes_at<=now()
     ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const job of due.rows) {
    await client.query(
      `INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)
       ON CONFLICT(planet_id,building_key) DO UPDATE SET level=EXCLUDED.level,updated_at=now()`,
      [job.planet_id, job.building_key, job.target_level]
    );
    await client.query("UPDATE building_jobs SET status='completed' WHERE id=$1", [job.id]);
  }
}

async function processResearch(client) {
  const due = await client.query(
    `SELECT * FROM research_jobs WHERE status='active' AND completes_at<=now()
     ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const job of due.rows) {
    await client.query(
      `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,$2,$3)
       ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level,updated_at=now()`,
      [job.empire_id, job.technology_key, job.target_level]
    );
    await client.query("UPDATE research_jobs SET status='completed' WHERE id=$1", [job.id]);
  }
}

async function processShips(client) {
  const due = await client.query(
    `SELECT * FROM ship_jobs WHERE status='active' AND completes_at<=now()
     ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const job of due.rows) {
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [job.empire_id, job.planet_id, job.ship_key, job.quantity]
    );
    await client.query("UPDATE ship_jobs SET status='completed' WHERE id=$1", [job.id]);
  }
}

async function processExpeditions(client) {
  const due = await client.query(
    `SELECT x.*,e.user_id,e.owner_type,e.name AS empire_name FROM expeditions x JOIN empires e ON e.id=x.empire_id
      WHERE x.status='active' AND x.completes_at<=now()
      ORDER BY x.completes_at LIMIT 50 FOR UPDATE OF x SKIP LOCKED`
  );
  for (const mission of due.rows) {
    const definition = EXPEDITION_TYPES[mission.mission_type];
    if (!definition) continue;
    const outcome = chooseOutcome(mission.seed, definition.outcomes);
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [mission.planet_id]);
    if (!planetResult.rowCount) continue;
    const planet = planetResult.rows[0];
    const applied = applyResourceGrant(planet, outcome.reward);
    const overflowTotal = Object.values(applied.overflow).reduce((sum, value) => sum + value, 0);
    await client.query(
      `UPDATE planets SET metal=$2,crystal=$3,isotope=$4,data=$5 WHERE id=$1`,
      [planet.id, applied.resources.metal, applied.resources.crystal, applied.resources.isotope, applied.resources.data]
    );
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [mission.empire_id, mission.planet_id, mission.ship_key, mission.ship_count]
    );
    const finalOutcome = { key: outcome.key, narrative: outcome.narrative, reward: outcome.reward, overflow: applied.overflow, overflowTotal };
    await client.query(
      `UPDATE expeditions SET status='completed',outcome=$2,resolved_at=now() WHERE id=$1`,
      [mission.id, JSON.stringify(finalOutcome)]
    );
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
}

async function accruePlanets(client) {
  const due = await client.query(
    `SELECT * FROM planets WHERE last_economy_at < now() - interval '5 seconds'
     ORDER BY last_economy_at LIMIT 100 FOR UPDATE SKIP LOCKED`
  );
  for (const planet of due.rows) await settlePlanetEconomy(client, planet);
}

export async function runWorkerCycle(workerId = 'orvanta-worker') {
  return withTransaction(async (client) => {
    // A transaction-scoped advisory lock prevents two API/worker processes from
    // resolving the same global event loop at the same time.
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1,$2) AS acquired', [WORKER_LOCK_NAMESPACE, WORKER_LOCK_ID]);
    if (!lock.rows[0]?.acquired) return { acquired: false };

    const cycleStartedAt = new Date();
    await processConstruction(client);
    await processResearch(client);
    await processShips(client);
    await processExpeditions(client);
    await accruePlanets(client);
    await processNpcMarketMaintenance(client);
    await expirePlayerTradeOffers(client);
    await processDueFleetMissions(client);
    await processDueNpcPveMissions(client);
    await processDueDefenseJobs(client);
    await processDueSalvageMissions(client);
    await expireWreckageFields(client);
    await processDueAllianceDefenseDeployments(client);
    await processDueSectorOperations(client);
    await processDueMegaProjects(client);
    await rotateSeasonsIfDue(client);
    await client.query(
      `INSERT INTO service_heartbeats(service_name,instance_id,last_started_at,last_completed_at,successful_cycles,last_error,last_error_at,updated_at)
       VALUES('game-worker',$1,$2,now(),1,NULL,NULL,now())
       ON CONFLICT(service_name,instance_id) DO UPDATE SET
         last_started_at=EXCLUDED.last_started_at,last_completed_at=now(),successful_cycles=service_heartbeats.successful_cycles+1,
         last_error=NULL,last_error_at=NULL,updated_at=now()`,
      [workerId, cycleStartedAt]
    );
    return { acquired: true };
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
        await runWorkerCycle(workerId);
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
