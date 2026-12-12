import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { COMBAT_SHIPS, calculateFleetTravel } from './combat-engine.js';
import { NPC_CONTRACTS, evaluateNpcContract, getNpcContractDefinitions, validateContractFleet } from './npc-contract-catalog.js';
import { applyResourceGrant } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import { withoutSecretFields } from './public-rows.js';
import { calculateWreckageFromLosses } from './wreckage-engine.js';
import { createWreckageField } from './wreckage.js';

const NPC_HANDLES = Object.freeze(['asterion_compact', 'helion_exchange', 'veyra_survey_union']);
const RESOURCE_KEYS = Object.freeze(['metal', 'crystal', 'isotope', 'data']);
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

function relationStatus(score) {
  if (score <= -35) return 'hostile';
  if (score <= -10) return 'wary';
  if (score < 10) return 'unknown';
  if (score < 35) return 'contacted';
  if (score < 60) return 'friendly';
  if (score < 85) return 'trusted';
  return 'allied';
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
  const usageMap = new Map(usage.rows.map((row) => [row.contract_key, Number(row.used)]));
  const activeCount = active.rows.filter((row) => row.status === 'active').length;
  const definitions = getNpcContractDefinitions().map((contract) => {
    const npc = npcMap.get(contract.npcHandle);
    const used = usageMap.get(contract.key) || 0;
    return {
      ...contract,
      estimatedDurationSeconds: (() => { const travel = calculateFleetTravel(contract.distance, contract.minimumShips); return travel.flightSeconds * 2 + contract.operationSeconds; })(),
      npcEmpireId: npc?.npc_empire_id || null,
      npcTagline: npc?.tagline || '',
      enabled: Boolean(npc),
      dailyLimit: DAILY_CONTRACT_LIMIT,
      usedToday: used,
      remainingToday: Math.max(0, DAILY_CONTRACT_LIMIT - used),
      canLaunch: Boolean(npc) && activeCount < MAX_ACTIVE_CONTRACTS && used < DAILY_CONTRACT_LIMIT,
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
    missions: active.rows
  };
}

export async function startNpcContract(userId, contractKey, input, idempotencyHeader) {
  const contract = NPC_CONTRACTS[contractKey];
  if (!contract) throw new HttpError(404, 'NPC_CONTRACT_NOT_FOUND', 'NPC contract not found.');
  const idempotencyKey = validateIdempotency(idempotencyHeader);
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_RE.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  const validated = validateContractFleet(contract, input?.ships);
  const requestHash = makeRequestHash(contractKey, planetId, validated.manifest);
  const travel = calculateFleetTravel(contract.distance, validated.manifest);
  const fuelCost = travel.fuelCost * 2;
  const durationSeconds = travel.flightSeconds * 2 + contract.operationSeconds;

  return withTransaction(async (client) => {
    const empireResult = await client.query(
      `SELECT id,home_planet_id FROM empires WHERE user_id=$1 AND owner_type='player' FOR UPDATE`, [userId]
    );
    if (!empireResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empire = empireResult.rows[0];
    const replay = await client.query('SELECT * FROM npc_pve_missions WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      const row = replay.rows[0];
      if (row.request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different contract request.');
      return { replayed: true, mission: withoutSecretFields(row), durationSeconds, fuelCost, shipsReserved: validated.manifest };
    }

    const active = await client.query("SELECT count(*)::int AS count FROM npc_pve_missions WHERE owner_empire_id=$1 AND status='active'", [empire.id]);
    if (Number(active.rows[0].count) >= MAX_ACTIVE_CONTRACTS) throw new HttpError(409, 'NPC_CONTRACT_LIMIT', `You can have at most ${MAX_ACTIVE_CONTRACTS} active NPC contracts.`);
    const daily = await client.query(
      `SELECT count(*)::int AS count FROM npc_pve_missions
        WHERE owner_empire_id=$1 AND contract_key=$2 AND created_at>now()-interval '24 hours'`, [empire.id, contractKey]
    );
    if (Number(daily.rows[0].count) >= DAILY_CONTRACT_LIMIT) throw new HttpError(429, 'NPC_CONTRACT_DAILY_LIMIT', 'This contract has reached its rolling 24-hour limit.');

    const npcResult = await client.query(
      `SELECT e.id AS npc_empire_id,e.name,np.handle FROM empires e
         JOIN npc_profiles np ON np.empire_id=e.id
        WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND np.handle=$1`, [contract.npcHandle]
    );
    if (!npcResult.rowCount) throw new HttpError(503, 'NPC_CONTRACT_UNAVAILABLE', 'This scripted NPC contract provider is currently unavailable.');

    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND p.empire_id=$2 FOR UPDATE OF p`, [planetId, empire.id]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    const planet = settled.planet;
    const inventory = await client.query(
      `SELECT ship_key,quantity FROM ship_inventory
        WHERE empire_id=$1 AND planet_id=$2 AND ship_key=ANY($3::text[]) FOR UPDATE`,
      [empire.id, planetId, Object.keys(validated.manifest)]
    );
    const counts = Object.fromEntries(inventory.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [shipKey, quantity] of Object.entries(validated.manifest)) {
      if ((counts[shipKey] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${COMBAT_SHIPS[shipKey].name} ships at this planet.`, { shipKey, available: counts[shipKey] || 0, requested: quantity });
    }
    if (Number(planet.isotope) < fuelCost) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough isotope for the outbound and return journey.', { fuelCost });

    for (const [shipKey, quantity] of Object.entries(validated.manifest)) {
      await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [empire.id, planetId, shipKey, quantity]);
    }
    await client.query('UPDATE planets SET isotope=isotope-$2 WHERE id=$1', [planetId, fuelCost]);
    const seed = randomInt(1, 2_000_000_000);
    const mission = await client.query(
      `INSERT INTO npc_pve_missions(
        owner_user_id,owner_empire_id,npc_empire_id,npc_handle,origin_planet_id,contract_key,contract_title,mission_type,
        ship_manifest,enemy_manifest,reward_manifest,fuel_cost,distance,flight_seconds,seed,completes_at,idempotency_key,request_hash
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15,now()+($16 * interval '1 second'),$17,$18)
      RETURNING *`,
      [userId, empire.id, npcResult.rows[0].npc_empire_id, contract.npcHandle, planetId, contract.key, contract.title, contract.category,
        JSON.stringify(validated.manifest), JSON.stringify(contract.enemyShips), JSON.stringify(contract.rewards), fuelCost,
        contract.distance, travel.flightSeconds, seed, durationSeconds, idempotencyKey, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'npc.contract.started','npc_pve_mission',$2,$3::jsonb)`,
      [userId, mission.rows[0].id, JSON.stringify({ contractKey, npcHandle: contract.npcHandle, ships: validated.manifest, fuelCost, durationSeconds })]
    );
    return { replayed: false, mission: withoutSecretFields(mission.rows[0]), durationSeconds, fuelCost, shipsReserved: validated.manifest };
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

function scaledRewards(rewards, factor) {
  return Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.max(0, Math.floor(Number(rewards[key] || 0) * factor))]));
}

async function addShips(client, empireId, planetId, manifest) {
  for (const [shipKey, quantity] of Object.entries(manifest || {})) {
    const amount = Math.max(0, Math.floor(Number(quantity) || 0));
    if (!amount) continue;
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, shipKey, amount]
    );
  }
}

async function updateNpcRelation(client, playerEmpireId, npcEmpireId, delta) {
  const current = await client.query('SELECT relation_score FROM empire_relations WHERE source_empire_id=$1 AND target_empire_id=$2 FOR UPDATE', [playerEmpireId, npcEmpireId]);
  const next = Math.max(-100, Math.min(100, Number(current.rows[0]?.relation_score || 0) + delta));
  await client.query(
    `INSERT INTO empire_relations(source_empire_id,target_empire_id,relation_score,relation_status)
     VALUES($1,$2,$3,$4) ON CONFLICT(source_empire_id,target_empire_id)
     DO UPDATE SET relation_score=EXCLUDED.relation_score,relation_status=EXCLUDED.relation_status,updated_at=now()`,
    [playerEmpireId, npcEmpireId, next, relationStatus(next)]
  );
  return next;
}

export async function processDueNpcPveMissions(client, batchSize = 25) {
  const due = await client.query(
    `SELECT m.*,e.name AS empire_name,np.handle,np.archetype
       FROM npc_pve_missions m
       JOIN empires e ON e.id=m.npc_empire_id
       JOIN npc_profiles np ON np.empire_id=e.id
      WHERE m.status='active' AND m.completes_at<=now()
      ORDER BY m.completes_at LIMIT $1 FOR UPDATE OF m SKIP LOCKED`, [batchSize]
  );
  let processed = 0;
  for (const mission of due.rows) {
    const contract = NPC_CONTRACTS[mission.contract_key];
    if (!contract) continue;
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [mission.origin_planet_id]);
    if (!planetResult.rowCount) {
      await client.query("UPDATE npc_pve_missions SET status='failed',resolved_at=now(),outcome=$2::jsonb,updated_at=now() WHERE id=$1", [mission.id, JSON.stringify({ resultKey: 'origin_planet_missing', narrative: 'The origin colony no longer exists.' })]);
      processed += 1;
      continue;
    }
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const evaluation = evaluateNpcContract(mission.contract_key, { ships: mission.ship_manifest, seed: mission.seed });
    const reward = scaledRewards(mission.reward_manifest, evaluation.rewardFactor);
    const granted = applyResourceGrant(planet, reward);
    const overflowTotal = Object.values(granted.overflow).reduce((sum, value) => sum + Number(value), 0);
    await client.query(
      `UPDATE planets SET metal=$2,crystal=$3,isotope=$4,data=$5 WHERE id=$1`,
      [planet.id, granted.resources.metal, granted.resources.crystal, granted.resources.isotope, granted.resources.data]
    );
    let rewardClaimId = null;
    if (overflowTotal > 0) {
      const claim = await client.query(
        `INSERT INTO npc_pve_reward_claims(mission_id,user_id,preferred_planet_id,metal,crystal,isotope,data)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(mission_id) DO NOTHING RETURNING id`,
        [mission.id, mission.owner_user_id, planet.id, granted.overflow.metal, granted.overflow.crystal, granted.overflow.isotope, granted.overflow.data]
      );
      rewardClaimId = claim.rows[0]?.id || null;
    }
    await addShips(client, mission.owner_empire_id, mission.origin_planet_id, evaluation.survivors);
    const combinedLosses = {};
    for (const [key, value] of Object.entries(evaluation.losses || {})) combinedLosses[key] = (combinedLosses[key] || 0) + Number(value || 0);
    for (const [key, value] of Object.entries(evaluation.enemyLosses || {})) combinedLosses[key] = (combinedLosses[key] || 0) + Number(value || 0);
    const wreckage = calculateWreckageFromLosses({ shipLosses: combinedLosses });
    let wreckageFieldId = null;
    if (wreckage.metal + wreckage.crystal > 0) {
      const offset = Math.max(1, Number(mission.distance) || 1);
      const direction = Number(mission.seed) % 4;
      const destinationX = Math.max(1, Number(planet.system_x) + (direction === 0 ? offset : direction === 1 ? -offset : 0));
      const destinationY = Math.max(1, Number(planet.system_y) + (direction === 2 ? offset : direction === 3 ? -offset : 0));
      await client.query(
        `INSERT INTO galaxy_systems(system_x,system_y,name,sector_name,star_class,region,danger_level)
         VALUES($1,$2,$3,'Haven Reach','G','frontier',2) ON CONFLICT(system_x,system_y) DO NOTHING`,
        [destinationX, destinationY, `SALVAGE-${destinationX}-${destinationY}`]
      );
      const field = await createWreckageField(client, {
        sourceType: 'npc_pve', sourceId: mission.id, planetId: null,
        systemX: destinationX, systemY: destinationY, metal: wreckage.metal, crystal: wreckage.crystal
      });
      wreckageFieldId = field?.id || null;
    }
    const relationDelta = evaluation.success ? contract.relationGain : -1;
    const relationScore = await updateNpcRelation(client, mission.owner_empire_id, mission.npc_empire_id, relationDelta);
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
      overflow: granted.overflow,
      overflowTotal,
      rewardClaimId,
      wreckageFieldId,
      wreckage,
      relationDelta,
      relationScore
    };
    await client.query(
      `UPDATE npc_pve_missions SET status=$2,outcome=$3::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1 AND status='active'`,
      [mission.id, status, JSON.stringify(outcome)]
    );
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
  }
  return processed;
}


export async function listNpcRewardClaims(userId) {
  const result = await pool.query(
    `SELECT id,mission_id,preferred_planet_id,metal,crystal,isotope,data,created_at
       FROM npc_pve_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export async function claimNpcReward(userId, claimId, planetId) {
  if (!UUID_RE.test(String(claimId || ''))) throw new HttpError(400, 'INVALID_CLAIM_ID', 'Reward claim ID is invalid.');
  if (!UUID_RE.test(String(planetId || ''))) throw new HttpError(400, 'INVALID_PLANET', 'A valid planetId is required.');
  return withTransaction(async (client) => {
    const claimResult = await client.query(
      `SELECT * FROM npc_pve_reward_claims WHERE id=$1 AND user_id=$2 AND claimed_at IS NULL FOR UPDATE`, [claimId, userId]
    );
    if (!claimResult.rowCount) throw new HttpError(404, 'NPC_REWARD_CLAIM_NOT_FOUND', 'NPC reward claim not found.');
    const claim = claimResult.rows[0];
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your own planets.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const applied = applyResourceGrant(planet, claim);
    const moved = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(claim[key]) - Number(applied.overflow[key])]));
    if (Object.values(moved).every((value) => value <= 0)) throw new HttpError(409, 'STORAGE_FULL', 'No reward fits in this planet storage. Upgrade storage or choose another planet.');
    await client.query(
      `UPDATE planets SET metal=$2,crystal=$3,isotope=$4,data=$5 WHERE id=$1`,
      [planet.id, applied.resources.metal, applied.resources.crystal, applied.resources.isotope, applied.resources.data]
    );
    const remainingTotal = Object.values(applied.overflow).reduce((sum, value) => sum + Number(value), 0);
    await client.query(
      `UPDATE npc_pve_reward_claims SET preferred_planet_id=$2,metal=$3,crystal=$4,isotope=$5,data=$6,
              claimed_at=CASE WHEN $7=0 THEN now() ELSE NULL END
        WHERE id=$1`,
      [claimId, planet.id, applied.overflow.metal, applied.overflow.crystal, applied.overflow.isotope, applied.overflow.data, remainingTotal]
    );
    return { claimId, moved, remaining: applied.overflow, completed: remainingTotal === 0 };
  });
}
