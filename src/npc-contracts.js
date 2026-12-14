import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { calculateFleetTravel } from './combat-engine.js';
import { NPC_CONTRACTS, contractMinTier, contractSeconds, evaluateNpcContract, getNpcContractDefinitions, validateContractFleet } from './npc-contract-catalog.js';
import { productionReward } from './production-rewards.js';
import { addShips, dropBattleWreckage, grantLoot, reserveFleet, scaledRewards } from './battle-spoils.js';
import { adjustNpcRelation, npcTier, reputationByHandle } from './npc-reputation-db.js';
import { REPUTATION_TIERS } from './npc-reputation.js';
import { claimResourceGrant, planetBaseRates, settlePlanetEconomy } from './game.js';
import { withoutSecretFields } from './public-rows.js';
import { runIsolated } from './savepoint.js';
import { EVENT_HOURS, contractPath, empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { guideTimerCap } from './guide-progress.js';
import { applyGuideCap } from './guide.js';

const NPC_HANDLES = Object.freeze(['asterion_compact', 'helion_exchange', 'veyra_survey_union']);
const MAX_ACTIVE_CONTRACTS = 2;
const DAILY_CONTRACT_LIMIT = 3;
const IDEMPOTENCY_RE = /^[a-zA-Z0-9._:-]{8,120}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function canonicalManifest(manifest) {
  return Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
}

function makeRequestHash(contractKey, planetId, manifest) {
  return createHash('sha256').update(JSON.stringify({ contractKey, planetId, ships: canonicalManifest(manifest) })).digest('hex');
}

function validateIdempotency(value) {
  const key = String(value || '').trim();
  if (!IDEMPOTENCY_RE.test(key)) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key header (8–120 characters).');
  return key;
}

export async function getNpcContractBoard(userId) {
  const empire = await pool.query(
    `SELECT e.id AS empire_id,e.home_planet_id,p.id AS planet_id,p.system_x,p.system_y
       FROM empires e JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'`, [userId]
  );
  if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  const current = empire.rows[0];
  const npcs = await pool.query(
    `SELECT e.id AS npc_empire_id,e.name,np.handle,np.tagline
       FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
      WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND np.handle=ANY($1::text[])
      ORDER BY array_position($1::text[],np.handle)`, [NPC_HANDLES]
  );
  const usage = await pool.query(
    `SELECT contract_key,count(*)::int AS used
       FROM npc_pve_missions WHERE owner_empire_id=$1 AND created_at>now()-interval '24 hours'
      GROUP BY contract_key`, [current.empire_id]
  );
  const active = await pool.query(
    `SELECT id,contract_key,npc_handle,contract_title,mission_type,ship_manifest,status,started_at,completes_at,resolved_at,outcome
       FROM npc_pve_missions WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 30`, [userId]
  );
  const npcMap = new Map(npcs.rows.map((npc) => [npc.handle, npc]));
  const reputation = await reputationByHandle(pool, current.empire_id);
  // Plan item D4: each contract shows what it would pay from the home planet now; the price is set at launch.
  const homePlanet = await pool.query('SELECT * FROM planets WHERE id=$1', [current.planet_id]);
  const homeRates = await planetBaseRates(pool, homePlanet.rows[0]);
  const usageMap = new Map(usage.rows.map((row) => [row.contract_key, Number(row.used)]));
  const activeCount = active.rows.filter((row) => row.status === 'active').length;
  const definitions = getNpcContractDefinitions().map((contract) => {
    const npc = npcMap.get(contract.npcHandle);
    const used = usageMap.get(contract.key) || 0;
    const standing = reputation.get(contract.npcHandle);
    const tier = standing?.tier || 1;
    const dailyLimit = DAILY_CONTRACT_LIMIT + (standing?.extraDailyRuns || 0);
    const tierLocked = tier < contract.minTier;
    return {
      ...contract,
      rewards: productionReward(contract.rewards, contract.rewardHours, homeRates, contractSeconds(contract)),
      estimatedDurationSeconds: (() => { const travel = calculateFleetTravel(contract.distance, contract.minimumShips); return travel.flightSeconds * 2 + contract.operationSeconds; })(),
      npcEmpireId: npc?.npc_empire_id || null,
      npcTagline: npc?.tagline || '',
      enabled: Boolean(npc),
      dailyLimit,
      usedToday: used,
      remainingToday: Math.max(0, dailyLimit - used),
      reputationTier: tier,
      tierLocked,
      requiredTierName: REPUTATION_TIERS[contract.minTier - 1].name,
      canLaunch: Boolean(npc) && !tierLocked && activeCount < MAX_ACTIVE_CONTRACTS && used < dailyLimit,
      activeLimitReached: activeCount >= MAX_ACTIVE_CONTRACTS
    };
  });
  return {
    sector: 'Haven Reach',
    npcMode: 'scripted',
    externalAiConnected: false,
    activeLimit: MAX_ACTIVE_CONTRACTS,
    activeCount,
    contracts: definitions,
    reputation: [...reputation.values()],
    missions: active.rows
  };
}

export async function startNpcContract(userId, contractKey, input, idempotencyHeader) {
  const contract = Object.hasOwn(NPC_CONTRACTS, String(contractKey)) ? NPC_CONTRACTS[contractKey] : null;
  if (!contract) throw new HttpError(404, 'NPC_CONTRACT_NOT_FOUND', 'NPC contract not found.');
  const idempotencyKey = validateIdempotency(idempotencyHeader);
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_RE.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  const validated = validateContractFleet(contract, input?.ships);
  const requestHash = makeRequestHash(contractKey, planetId, validated.manifest);
  const travel = calculateFleetTravel(contract.distance, validated.manifest);
  const fuelCost = travel.fuelCost * 2;
  let durationSeconds = travel.flightSeconds * 2 + contract.operationSeconds;

  return withTransaction(async (client) => {
    const empireResult = await client.query(
      `SELECT id,home_planet_id FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE`, [userId]
    );
    if (!empireResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empire = empireResult.rows[0];
    const replay = await client.query('SELECT * FROM npc_pve_missions WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      const row = replay.rows[0];
      if (row.request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different contract request.');
      const replayedSeconds = Math.max(0, Math.round((new Date(row.completes_at) - new Date(row.started_at)) / 1000));
      return { replayed: true, mission: withoutSecretFields(row), durationSeconds: replayedSeconds, fuelCost, shipsReserved: validated.manifest };
    }
    // The first-ten-minutes guide (plan item C3) shortens the contracts its open step asks for.
    durationSeconds = applyGuideCap(durationSeconds, await guideTimerCap(client, empire.id, 'contract', contract.category));

    const active = await client.query("SELECT count(*)::int AS count FROM npc_pve_missions WHERE owner_empire_id=$1 AND status='active'", [empire.id]);
    if (Number(active.rows[0].count) >= MAX_ACTIVE_CONTRACTS) throw new HttpError(409, 'NPC_CONTRACT_LIMIT', `You can have at most ${MAX_ACTIVE_CONTRACTS} active NPC contracts.`);
    const npcResult = await client.query(
      `SELECT e.id AS npc_empire_id,e.name,np.handle FROM empires e
         JOIN npc_profiles np ON np.empire_id=e.id
        WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND np.handle=$1`, [contract.npcHandle]
    );
    if (!npcResult.rowCount) throw new HttpError(503, 'NPC_CONTRACT_UNAVAILABLE', 'This scripted NPC contract provider is currently unavailable.');
    // Plan item D2: higher contracts open with reputation, and the fourth tier adds one daily run.
    const standing = await npcTier(client, empire.id, npcResult.rows[0].npc_empire_id);
    const minTier = contractMinTier(contract);
    if (standing.tier < minTier) {
      throw new HttpError(403, 'NPC_TIER_LOCKED', `${contract.npcName} offers this contract from the ${REPUTATION_TIERS[minTier - 1].name} tier.`, { requiredTier: minTier, tier: standing.tier });
    }
    const dailyLimit = DAILY_CONTRACT_LIMIT + standing.extraDailyRuns;
    const daily = await client.query(
      `SELECT count(*)::int AS count FROM npc_pve_missions
        WHERE owner_empire_id=$1 AND contract_key=$2 AND created_at>now()-interval '24 hours'`, [empire.id, contractKey]
    );
    if (Number(daily.rows[0].count) >= dailyLimit) throw new HttpError(429, 'NPC_CONTRACT_DAILY_LIMIT', 'This contract has reached its rolling 24-hour limit.');

    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND p.empire_id=$2 FOR UPDATE OF p`, [planetId, empire.id]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    const planet = settled.planet;
    // Plan item D4: the reward is priced on this planet's output when the fleet leaves, and kept with the mission.
    const rewards = productionReward(contract.rewards, contract.rewardHours, settled.baseProduction.ratesPerHour, contractSeconds(contract));
    await reserveFleet(client, { empireId: empire.id, planet, manifest: validated.manifest, fuelCost });
    const seed = randomInt(1, 2_000_000_000);
    const mission = await client.query(
      `INSERT INTO npc_pve_missions(
        owner_user_id,owner_empire_id,npc_empire_id,npc_handle,origin_planet_id,contract_key,contract_title,mission_type,
        ship_manifest,enemy_manifest,reward_manifest,fuel_cost,distance,flight_seconds,seed,completes_at,idempotency_key,request_hash
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15,now()+($16 * interval '1 second'),$17,$18)
      RETURNING *`,
      [userId, empire.id, npcResult.rows[0].npc_empire_id, contract.npcHandle, planetId, contract.key, contract.title, contract.category,
        JSON.stringify(validated.manifest), JSON.stringify(contract.enemyShips), JSON.stringify(rewards), fuelCost,
        contract.distance, travel.flightSeconds, seed, durationSeconds, idempotencyKey, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'npc.contract.started','npc_pve_mission',$2,$3::jsonb)`,
      [userId, mission.rows[0].id, JSON.stringify({ contractKey, npcHandle: contract.npcHandle, ships: validated.manifest, fuelCost, durationSeconds })]
    );
    return { replayed: false, mission: withoutSecretFields(mission.rows[0]), durationSeconds, fuelCost, rewards, shipsReserved: validated.manifest };
  });
}

export async function listNpcContractMissions(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT id,npc_handle,contract_key,contract_title,mission_type,ship_manifest,enemy_manifest,fuel_cost,status,
            started_at,completes_at,resolved_at,outcome,created_at
       FROM npc_pve_missions WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function getNpcContractMission(userId, missionId) {
  if (!UUID_RE.test(String(missionId || ''))) throw new HttpError(400, 'INVALID_MISSION_ID', 'Mission ID is invalid.');
  const result = await pool.query(
    `SELECT id,npc_handle,contract_key,contract_title,mission_type,ship_manifest,enemy_manifest,fuel_cost,status,
            started_at,completes_at,resolved_at,outcome,created_at
       FROM npc_pve_missions WHERE owner_user_id=$1 AND id=$2`, [userId, missionId]
  );
  if (!result.rowCount) throw new HttpError(404, 'NPC_MISSION_NOT_FOUND', 'NPC contract mission not found.');
  return result.rows[0];
}

export async function processDueNpcPveMissions(client, batchSize = 25, { logger = console, guard } = {}) {
  const due = await client.query(
    `SELECT m.*,e.name AS empire_name,np.handle,np.archetype
       FROM npc_pve_missions m
       JOIN empires e ON e.id=m.npc_empire_id
       JOIN npc_profiles np ON np.empire_id=e.id
      WHERE m.status='active' AND m.completes_at<=now()
      ORDER BY m.completes_at LIMIT $1 FOR UPDATE OF m SKIP LOCKED`, [batchSize]
  );
  let processed = 0;
  // Plan item Y3: each mission in its own savepoint, so one that fails is retried next cycle and the others go through.
  for (const mission of due.rows) {
    await runIsolated(client, `npc_pve_mission ${mission.id}`, async () => {
      const contract = Object.hasOwn(NPC_CONTRACTS, mission.contract_key) ? NPC_CONTRACTS[mission.contract_key] : null;
      if (!contract) {
        // A contract removed from the catalog cannot be resolved; the mission fails and its ships come home, instead of
        // the mission staying active forever (finding O7).
        const origin = await client.query('SELECT id FROM planets WHERE id=$1 AND empire_id=$2', [mission.origin_planet_id, mission.owner_empire_id]);
        if (origin.rowCount) await addShips(client, mission.owner_empire_id, mission.origin_planet_id, mission.ship_manifest);
        await client.query(
          "UPDATE npc_pve_missions SET status='failed',resolved_at=now(),outcome=$2::jsonb,updated_at=now() WHERE id=$1 AND status='active'",
          [mission.id, JSON.stringify({ resultKey: 'contract_withdrawn', narrative: 'The contract was withdrawn. Your fleet returned home.', shipSurvivors: mission.ship_manifest })]
        );
        processed += 1;
        return;
      }
      const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [mission.origin_planet_id]);
      if (!planetResult.rowCount) {
        await client.query("UPDATE npc_pve_missions SET status='failed',resolved_at=now(),outcome=$2::jsonb,updated_at=now() WHERE id=$1", [mission.id, JSON.stringify({ resultKey: 'origin_planet_missing', narrative: 'The origin colony no longer exists.' })]);
        processed += 1;
        return;
      }
      const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
      const evaluation = evaluateNpcContract(mission.contract_key, { ships: mission.ship_manifest, seed: mission.seed });
      const reward = scaledRewards(mission.reward_manifest, evaluation.rewardFactor);
      const loot = await grantLoot(client, { planet, reward, claimTable: 'npc_pve_reward_claims', sourceId: mission.id, userId: mission.owner_user_id });
      await addShips(client, mission.owner_empire_id, mission.origin_planet_id, evaluation.survivors);
      const { wreckage, wreckageFieldId } = await dropBattleWreckage(client, {
        sourceType: 'npc_pve', sourceId: mission.id, planet, distance: mission.distance, seed: mission.seed,
        losses: evaluation.losses, enemyLosses: evaluation.enemyLosses
      });
      const relationDelta = evaluation.success ? contract.relationGain : -1;
      const relation = await adjustNpcRelation(client, { playerEmpireId: mission.owner_empire_id, npcEmpireId: mission.npc_empire_id, delta: relationDelta, npcName: mission.empire_name });
      const relationScore = relation.score;
      const status = evaluation.success ? 'completed' : 'failed';
      const outcome = {
        resultKey: evaluation.resultKey,
        title: evaluation.title,
        narrative: evaluation.narrative,
        success: evaluation.success,
        battleOutcome: evaluation.battleOutcome,
        rounds: evaluation.rounds,
        enemyShips: mission.enemy_manifest,
        shipSurvivors: evaluation.survivors,
        shipLosses: evaluation.losses,
        enemyLosses: evaluation.enemyLosses,
        rewards: reward,
        overflow: loot.overflow,
        overflowTotal: loot.overflowTotal,
        rewardClaimId: loot.rewardClaimId,
        wreckageFieldId,
        wreckage,
        relationDelta,
        relationScore,
        reputationTier: relation.tier,
        tiersReached: relation.tiersReached
      };
      await client.query(
        `UPDATE npc_pve_missions SET status=$2,outcome=$3::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1 AND status='active'`,
        [mission.id, status, JSON.stringify(outcome)]
      );
      // A won contract pays Empire points: combat contracts on the combat path, the rest on the quest path (plan item C1).
      if (evaluation.success) {
        const path = contractPath(contract?.category);
        await awardEmpireXp(client, {
          empireId: mission.owner_empire_id, path, sourceType: 'npc_contract', sourceId: mission.id,
          points: empireXpForHours(path, EVENT_HOURS.contract)
        });
      }
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         VALUES($1,$2,$3,$4,$5::jsonb)`,
        [mission.owner_user_id, evaluation.success ? 'npc_contract_completed' : 'npc_contract_failed', `${mission.empire_name}: ${mission.contract_title}`, evaluation.narrative,
          JSON.stringify({ missionId: mission.id, contractKey: mission.contract_key, npcHandle: mission.npc_handle, outcome })]
      );
      await client.query(
        `INSERT INTO npc_activity_events(empire_id,event_type,headline,narrative,metadata)
         VALUES($1,'contract_resolved',$2,$3,$4::jsonb)`,
        [mission.npc_empire_id, `${mission.empire_name} resolved a fleet contract`, evaluation.narrative,
          JSON.stringify({ missionId: mission.id, playerEmpireId: mission.owner_empire_id, contractKey: mission.contract_key, success: evaluation.success, scripted: true })]
      );
      await client.query(
        `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
         VALUES($1,'npc.contract.resolved','npc_pve_mission',$2,$3::jsonb)`,
        [mission.owner_user_id, mission.id, JSON.stringify({ status, resultKey: evaluation.resultKey, rewards: reward, shipSurvivors: evaluation.survivors, shipLosses: evaluation.losses })]
      );
      processed += 1;
    }, { logger, guard });
  }
  return processed;
}


export async function listNpcRewardClaims(userId) {
  const result = await pool.query(
    `SELECT id,mission_id,preferred_planet_id,metal,nanite,plasma,data,created_at
       FROM npc_pve_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export function claimNpcReward(userId, claimId, planetId) {
  return claimResourceGrant(userId, claimId, planetId, {
    table: 'npc_pve_reward_claims',
    notFoundCode: 'NPC_REWARD_CLAIM_NOT_FOUND',
    notFoundMessage: 'NPC reward claim not found.',
    fullMessage: 'No reward fits in this planet storage. Upgrade the Storage Sphere or choose another planet.'
  });
}
