import { pool, withTransaction } from './db.js';
import { createHash, randomInt } from 'node:crypto';
import { HttpError } from './errors.js';
import { SHIPS } from './catalog.js';
import { calculateFleetTravel, calculatePvpEligibility, simulateBattle } from './combat-engine.js';
import { areAllied, empirePowerScore, ATTACK_PAIR_COOLDOWN_MINUTES } from './combat.js';
import { withoutSecretFields } from './public-rows.js';
import { attackFleetSlots } from './empire-level.js';
import { inPeace } from './peace-mode.js';
import { dailyIncomingLimit, isProtected, protectionPhase } from './protection.js';
import { DEFENSE_STRUCTURES, defenseBuildCost, defenseBuildDuration } from './defense-catalog.js';
import { applyResourceGrant, RESOURCE_KEYS } from './economy.js';
import { missingRequirement } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import {
  buildingFieldsUsed, moonFieldCapacity,
  sensorPhalanxRange, jumpGateCooldownSeconds
} from './planet-fields.js';
import { calculateFleetCargoCapacity, isPhalanxMovementVisible, resolveMoonDestructionAttempt } from './moon-engine.js';
import { uuidField } from './validation.js';
import { UNIVERSE_SPEED } from './game-speed.js';

const MOON_BUILD_RATE_KE_PER_HOUR = 2500;
const MOON_SCAN_COST = 5000;
const MOON_DESTRUCTION_MAX_DISTANCE = 40;
const MOON_BREAKER_KEY = 'singularity_engine';
const MAX_MOON_SHIP_COUNT = 500;
const MAX_MOON_FLEET = 1000;

const MOON_IDEMPOTENCY_RE = /^[a-zA-Z0-9._:-]{8,120}$/;

function validateMoonIdempotencyKey(value) {
  const key = String(value || '').trim();
  if (!MOON_IDEMPOTENCY_RE.test(key)) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide a valid Idempotency-Key header (8–120 characters).');
  }
  return key;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

async function runIdempotentMoonAction(client, userId, actionType, idempotencyHeader, request, operation) {
  const idempotencyKey = validateMoonIdempotencyKey(idempotencyHeader);
  const requestHash = createHash('sha256').update(canonicalJson(request)).digest('hex');
  const inserted = await client.query(
    `INSERT INTO moon_action_idempotency(user_id,idempotency_key,action_type,request_hash)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(user_id,idempotency_key) DO NOTHING
     RETURNING id`,
    [userId, idempotencyKey, actionType, requestHash]
  );
  if (!inserted.rowCount) {
    const previous = await client.query(
      'SELECT action_type,request_hash,response FROM moon_action_idempotency WHERE user_id=$1 AND idempotency_key=$2 FOR UPDATE',
      [userId, idempotencyKey]
    );
    if (!previous.rowCount) throw new HttpError(409, 'IDEMPOTENCY_RETRY', 'The previous action is still being committed. Retry with the same key.');
    const row = previous.rows[0];
    if (row.action_type !== actionType || row.request_hash !== requestHash) {
      throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different moon action.');
    }
    if (!row.response) throw new HttpError(409, 'IDEMPOTENCY_RETRY', 'The previous action has no committed result. Retry with the same key.');
    return { ...row.response, replayed: true };
  }

  const response = await operation();
  const result = { ...response, replayed: false };
  await client.query(
    'UPDATE moon_action_idempotency SET response=$2::jsonb,completed_at=now() WHERE id=$1',
    [inserted.rows[0].id, JSON.stringify(result)]
  );
  return result;
}

export const MOON_BUILDINGS = Object.freeze({
  lunar_base: Object.freeze({ label: 'Lunar Base', base: { metal: 20000, nanite: 40000, plasma: 20000, data: 0 }, requirements: {} }),
  robotics_factory: Object.freeze({ label: 'Robotics Factory', base: { metal: 400, nanite: 120, plasma: 200, data: 0 }, requirements: { lunar_base: 1 } }),
  slipway: Object.freeze({ label: 'Shipyard', base: { metal: 1000, nanite: 500, plasma: 300, data: 0 }, requirements: { lunar_base: 1 } }),
  sensor_phalanx: Object.freeze({ label: 'Sensor Phalanx', base: { metal: 20000, nanite: 40000, plasma: 20000, data: 0 }, requirements: { lunar_base: 1, codex: 3 } }),
  jump_gate: Object.freeze({ label: 'Jump Gate', base: { metal: 2000000, nanite: 4000000, plasma: 2000000, data: 0 }, requirements: { lunar_base: 1, hyperspace_technology: 7 } })
});

function normalizeMoonManifest(input, { allowCivilian = true } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'INVALID_FLEET', 'Ships must be an object keyed by ship type.');
  const manifest = {};
  let total = 0;
  for (const [key, raw] of Object.entries(input)) {
    if (!Object.hasOwn(SHIPS, key)) throw new HttpError(400, 'UNKNOWN_SHIP', `Unknown ship type: ${key}.`);
    if (!allowCivilian && SHIPS[key].civilian) throw new HttpError(400, 'CIVILIAN_SHIP', `${SHIPS[key].name} cannot join this mission.`);
    if (!Number.isSafeInteger(raw) || raw < 0 || raw > MAX_MOON_SHIP_COUNT) {
      throw new HttpError(400, 'INVALID_SHIP_COUNT', `Ship count for ${key} must be an integer between 0 and ${MAX_MOON_SHIP_COUNT}.`);
    }
    if (raw > 0) { manifest[key] = raw; total += raw; }
  }
  if (total < 1 || total > MAX_MOON_FLEET) throw new HttpError(400, 'INVALID_FLEET_SIZE', `Fleet must contain 1–${MAX_MOON_FLEET} ships.`);
  return manifest;
}

function normalizeMoonCargo(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'INVALID_CARGO', 'Cargo must be a resource object.');
  const cargo = Object.fromEntries(RESOURCE_KEYS.map((key) => {
    const value = input[key] ?? 0;
    if (!Number.isSafeInteger(value) || value < 0) throw new HttpError(400, 'INVALID_CARGO', `${key} cargo must be a non-negative integer.`);
    return [key, value];
  }));
  return cargo;
}

function safeBuildingRows(rows) {
  return Object.fromEntries(rows.map((row) => [row.building_key, Number(row.level)]));
}

function safeJson(value) {
  return typeof value === 'string' ? JSON.parse(value) : (value || {});
}

async function ownedMoon(client, userId, moonId, lock = true) {
  const result = await client.query(
    `SELECT m.*,p.name AS parent_planet_name,p.system_x,p.system_y,p.planet_slot,
            e.user_id,e.name AS empire_name
       FROM moons m JOIN planets p ON p.id=m.planet_id JOIN empires e ON e.id=m.empire_id
      WHERE m.id=$1 AND e.user_id=$2 ${lock ? 'FOR UPDATE OF m' : ''}`,
    [moonId, userId]
  );
  if (!result.rowCount) throw new HttpError(404, 'MOON_NOT_FOUND', 'Moon not found.');
  return result.rows[0];
}

async function ownedPlanet(client, userId, planetId, lock = true) {
  const result = await client.query(
    `SELECT p.*,e.id AS owner_empire_id,e.user_id FROM planets p JOIN empires e ON e.id=p.empire_id
      WHERE p.id=$1 AND e.user_id=$2 ${lock ? 'FOR UPDATE OF p' : ''}`,
    [planetId, userId]
  );
  if (!result.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
  return result.rows[0];
}

async function moonLevels(client, moonId) {
  const result = await client.query('SELECT building_key,level FROM moon_buildings WHERE moon_id=$1', [moonId]);
  return safeBuildingRows(result.rows);
}

async function empireTechs(client, empireId) {
  const result = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [empireId]);
  return Object.fromEntries(result.rows.map((row) => [row.technology_key, Number(row.level)]));
}

export async function getMoonSnapshot(userId, moonIdInput) {
  const moonId = uuidField(moonIdInput, 'moonId');
  const moonResult = await pool.query(
    `SELECT m.*,p.name AS parent_planet_name,p.system_x,p.system_y,p.planet_slot,
            e.name AS empire_name
       FROM moons m JOIN planets p ON p.id=m.planet_id JOIN empires e ON e.id=m.empire_id
      WHERE m.id=$1 AND e.user_id=$2`,
    [moonId, userId]
  );
  if (!moonResult.rowCount) throw new HttpError(404, 'MOON_NOT_FOUND', 'Moon not found.');
  const moon = moonResult.rows[0];
  const [buildings, buildingJobs, ships, defenses, defenseJobs, shipJobs, claims, technologyRows, transportMissions] = await Promise.all([
    pool.query('SELECT building_key,level FROM moon_buildings WHERE moon_id=$1 ORDER BY building_key', [moonId]),
    pool.query("SELECT id,building_key,target_level,duration_seconds,completes_at,status FROM moon_building_jobs WHERE moon_id=$1 AND status='active' ORDER BY created_at", [moonId]),
    pool.query('SELECT ship_key,quantity FROM moon_ship_inventory WHERE moon_id=$1 AND quantity>0 ORDER BY ship_key', [moonId]),
    pool.query('SELECT defense_key,quantity FROM moon_defense_inventory WHERE moon_id=$1 AND quantity>0 ORDER BY defense_key', [moonId]),
    pool.query("SELECT id,defense_key,quantity,costs,completes_at,status FROM moon_defense_jobs WHERE moon_id=$1 AND status='active' ORDER BY created_at", [moonId]),
    pool.query("SELECT id,ship_key,quantity,completes_at,status FROM moon_ship_jobs WHERE moon_id=$1 AND status='active' ORDER BY created_at", [moonId]),
    pool.query("SELECT id,mission_id,resources,created_at FROM moon_transport_claims WHERE owner_empire_id=$1 AND claimed_at IS NULL ORDER BY created_at DESC LIMIT 20", [moon.empire_id]),
    pool.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [moon.empire_id]),
    pool.query("SELECT id,status,origin_planet_id,origin_moon_id,target_planet_id,target_moon_id,arrives_at,returns_at,created_at FROM moon_transport_missions WHERE owner_empire_id=$1 AND status IN ('outbound','returning') ORDER BY created_at DESC LIMIT 10", [moon.empire_id])
  ]);
  const levels = safeBuildingRows(buildings.rows);
  const used = buildingFieldsUsed(levels);
  const capacity = moonFieldCapacity(Number(moon.diameter_km), levels.lunar_base || 0);
  const phalanxRange = sensorPhalanxRange(levels.sensor_phalanx || 0);
  const phalanxTargets = phalanxRange > 0 || Number(levels.sensor_phalanx || 0) > 0
    ? (await pool.query(
      `SELECT p.id,p.name,p.system_x,p.system_y,p.planet_slot,e.name AS empire_name
         FROM planets p JOIN empires e ON e.id=p.empire_id
         LEFT JOIN npc_profiles np ON np.empire_id=e.id
        WHERE e.public_visibility=TRUE
          AND (e.owner_type='player' OR (e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE))
          AND p.system_x BETWEEN $1-$3 AND $1+$3
          AND p.system_y BETWEEN $2-$3 AND $2+$3
          AND abs(p.system_x-$1)+abs(p.system_y-$2)<=$3
        ORDER BY abs(p.system_x-$1)+abs(p.system_y-$2),p.system_x,p.system_y,p.planet_slot
        LIMIT 2000`,
      [Number(moon.system_x), Number(moon.system_y), phalanxRange]
    )).rows.map((row) => ({
      id: row.id, name: row.name, systemX: Number(row.system_x), systemY: Number(row.system_y),
      slot: Number(row.planet_slot), empireName: row.empire_name,
      distance: Math.abs(Number(row.system_x)-Number(moon.system_x))+Math.abs(Number(row.system_y)-Number(moon.system_y))
    }))
    : [];
  return {
    moon: {
      id: moon.id, planetId: moon.planet_id, name: moon.name, parentPlanetName: moon.parent_planet_name,
      systemX: Number(moon.system_x), systemY: Number(moon.system_y), slot: Number(moon.planet_slot),
      diameterKm: Number(moon.diameter_km), empireName: moon.empire_name,
      resources: Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(moon[key])])),
      capacities: Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(moon[`${key}_capacity`])])),
      jumpGateReadyAt: moon.jump_gate_ready_at
    },
    buildings: buildings.rows,
    fields: { used, capacity, available: Math.max(0, capacity - used) },
    activeBuildingJob: buildingJobs.rows[0] || null,
    activeShipJobs: shipJobs.rows,
    ships: ships.rows,
    defenses: defenses.rows,
    activeDefenseJob: defenseJobs.rows[0] || null,
    transportClaims: claims.rows,
    activeTransports: transportMissions.rows,
    phalanxRange,
    phalanxTargets,
    technologies: Object.fromEntries(technologyRows.rows.map((row) => [row.technology_key, Number(row.level)]))
  };
}

export async function startMoonBuilding(userId, moonIdInput, buildingKey, idempotencyHeader) {
  const moonId = uuidField(moonIdInput, 'moonId');
  const definition = MOON_BUILDINGS[String(buildingKey)];
  if (!definition) throw new HttpError(400, 'MOON_BUILDING_FORBIDDEN', 'This structure cannot be built on a moon.');
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-building', idempotencyHeader, { moonId, buildingKey }, async () => {
    const moon = await ownedMoon(client, userId, moonId);
    const levels = await moonLevels(client, moonId);
    const techs = await empireTechs(client, moon.empire_id);
    const active = await client.query("SELECT id FROM moon_building_jobs WHERE moon_id=$1 AND status='active' FOR UPDATE", [moonId]);
    if (active.rowCount) throw new HttpError(409, 'MOON_CONSTRUCTION_BUSY', 'The moon construction queue is busy.');
    const targetLevel = (levels[buildingKey] || 0) + 1;
    if (targetLevel > 100) throw new HttpError(409, 'MAX_LEVEL', 'This moon building is already at level 100.', { maxLevel: 100 });
    const missing = missingRequirement(definition.requirements, levels, techs);
    if (missing) throw new HttpError(409, 'PREREQUISITE_MISSING', 'Moon building requirements are not met.', missing);
    const used = buildingFieldsUsed(levels);
    const capacity = moonFieldCapacity(Number(moon.diameter_km), levels.lunar_base || 0);
    if (used + 1 > capacity) {
      throw new HttpError(409, 'MOON_FIELDS_FULL', 'This moon has no free building fields.', { capacity, used, required: used + 1 });
    }
    const scale = Math.pow(2, targetLevel - 1);
    const costs = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.ceil(Number(definition.base[key] || 0) * scale)]));
    if (RESOURCE_KEYS.some((key) => Number(moon[key]) < costs[key])) {
      throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough moon resources.', { costs });
    }
    const ke = costs.metal + costs.nanite * 1.5 + costs.plasma * 2 + costs.data * 3;
    const robotics = Math.max(0, levels.robotics_factory || 0);
    const durationSeconds = Math.max(15, Math.ceil(ke / (MOON_BUILD_RATE_KE_PER_HOUR * UNIVERSE_SPEED * (1 + robotics)) * 3600));
    await client.query(
      'UPDATE moons SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4,data=data-$5,updated_at=now() WHERE id=$1',
      [moonId, costs.metal, costs.nanite, costs.plasma, costs.data]
    );
    const job = await client.query(
      `INSERT INTO moon_building_jobs(moon_id,building_key,target_level,costs,duration_seconds,completes_at)
       VALUES($1,$2,$3,$4::jsonb,$5::integer,now()+($5::double precision * interval '1 second')) RETURNING *`,
      [moonId, buildingKey, targetLevel, JSON.stringify(costs), durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds, fields: { used: used + 1, capacity, available: Math.max(0, capacity - used - 1) } };
  }));
}

export async function startMoonShipJob(userId, moonIdInput, shipKey, quantity, idempotencyHeader) {
  const moonId = uuidField(moonIdInput, 'moonId');
  const definition = SHIPS[String(shipKey)];
  if (!definition) throw new HttpError(404, 'SHIP_NOT_FOUND', 'Unknown ship type.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new HttpError(400, 'INVALID_QUANTITY', 'Quantity must be 1–100.');
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-shipyard', idempotencyHeader, { moonId, shipKey, quantity }, async () => {
    const moon = await ownedMoon(client, userId, moonId);
    const levels = await moonLevels(client, moonId);
    const techs = await empireTechs(client, moon.empire_id);
    const shipyard = Number(levels.slipway || 0);
    if (shipyard < 1) throw new HttpError(409, 'MOON_SHIPYARD_REQUIRED', 'Build a Lunar Base and Shipyard on this moon first.');
    const missing = missingRequirement(definition.requirements || {}, levels, techs);
    if (missing) throw new HttpError(409, 'PREREQUISITE_MISSING', 'Ship requirements are not met.', missing);
    const active = await client.query("SELECT count(*)::int AS count FROM moon_ship_jobs WHERE moon_id=$1 AND status='active'", [moonId]);
    if (active.rows[0].count >= shipyard) throw new HttpError(409, 'MOON_SHIPYARD_BUSY', 'All moon shipyard lanes are occupied.', { lanes: shipyard });
    const costs = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(definition.costs[key] || 0) * quantity]));
    if (RESOURCE_KEYS.some((key) => Number(moon[key]) < costs[key])) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough moon resources.', { costs });
    const robotics = Math.max(0, levels.robotics_factory || 0);
    const durationSeconds = Math.max(15, Math.ceil(Number(definition.buildSeconds) * quantity / (UNIVERSE_SPEED * (1 + robotics))));
    await client.query(
      'UPDATE moons SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4,data=data-$5,updated_at=now() WHERE id=$1',
      [moonId, costs.metal, costs.nanite, costs.plasma, costs.data]
    );
    const job = await client.query(
      `INSERT INTO moon_ship_jobs(moon_id,ship_key,quantity,costs,duration_seconds,completes_at)
       VALUES($1,$2,$3,$4::jsonb,$5::integer,now()+($6::double precision * interval '1 second')) RETURNING *`,
      [moonId, shipKey, quantity, JSON.stringify(costs), durationSeconds, durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds, lanes: shipyard };
  }));
}

export async function startMoonDefenseJob(userId, moonIdInput, defenseKey, quantity, idempotencyHeader) {
  const moonId = uuidField(moonIdInput, 'moonId');
  const definition = DEFENSE_STRUCTURES[String(defenseKey)];
  if (!definition) throw new HttpError(404, 'DEFENSE_NOT_FOUND', 'Unknown defense structure.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > Math.min(100, definition.maxPerPlanet)) {
    throw new HttpError(400, 'INVALID_QUANTITY', `Quantity must be between 1 and ${Math.min(100, definition.maxPerPlanet)}.`);
  }
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-defense', idempotencyHeader, { moonId, defenseKey, quantity }, async () => {
    const moon = await ownedMoon(client, userId, moonId);
    const levels = await moonLevels(client, moonId);
    if (Number(levels.lunar_base || 0) < 1 || Number(levels.slipway || 0) < 1) {
      throw new HttpError(409, 'MOON_SHIPYARD_REQUIRED', 'Build a Lunar Base and Shipyard before constructing moon defenses.');
    }
    const active = await client.query("SELECT id FROM moon_defense_jobs WHERE moon_id=$1 AND status='active' FOR UPDATE", [moonId]);
    if (active.rowCount) throw new HttpError(409, 'MOON_DEFENSE_QUEUE_BUSY', 'The moon already has an active defense construction job.');
    const currentResult = await client.query(
      'SELECT quantity FROM moon_defense_inventory WHERE moon_id=$1 AND defense_key=$2 FOR UPDATE',
      [moonId, defenseKey]
    );
    const current = Number(currentResult.rows[0]?.quantity || 0);
    if (current + quantity > definition.maxPerPlanet) {
      throw new HttpError(409, 'DEFENSE_CAP_REACHED', `This moon can have at most ${definition.maxPerPlanet} ${definition.name} units.`);
    }
    const costs = defenseBuildCost(defenseKey, quantity);
    if (RESOURCE_KEYS.some((key) => Number(moon[key]) < Number(costs[key] || 0))) {
      throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough moon resources for this defense.', { costs });
    }
    const robotics = Number(levels.robotics_factory || 0);
    const durationSeconds = Math.max(15, Math.ceil(defenseBuildDuration(defenseKey, quantity) / (UNIVERSE_SPEED * (1 + robotics))));
    await client.query(
      'UPDATE moons SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4,data=data-$5,updated_at=now() WHERE id=$1',
      [moonId, costs.metal || 0, costs.nanite || 0, costs.plasma || 0, costs.data || 0]
    );
    const job = await client.query(
      `INSERT INTO moon_defense_jobs(moon_id,defense_key,quantity,costs,duration_seconds,completes_at)
       VALUES($1,$2,$3,$4::jsonb,$5::integer,now()+($6::double precision * interval '1 second')) RETURNING *`,
      [moonId, defenseKey, quantity, JSON.stringify(costs), durationSeconds, durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds };
  }));
}

export async function processDueMoonDefenseJobs(client, guard) {
  const due = await client.query(
    "SELECT * FROM moon_defense_jobs WHERE status='active' AND completes_at<=now() ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED"
  );
  for (const job of due.rows) {
    await guard.run(client, `moon_defense_job ${job.id}`, async () => {
      await client.query(
        `INSERT INTO moon_defense_inventory(moon_id,defense_key,quantity) VALUES($1,$2,$3)
         ON CONFLICT(moon_id,defense_key) DO UPDATE SET quantity=moon_defense_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
        [job.moon_id, job.defense_key, job.quantity]
      );
      await client.query("UPDATE moon_defense_jobs SET status='completed' WHERE id=$1", [job.id]);
    });
  }
}

export async function processDueMoonBuildingJobs(client, guard) {
  const due = await client.query(
    "SELECT * FROM moon_building_jobs WHERE status='active' AND completes_at<=now() ORDER BY completes_at LIMIT 50 FOR UPDATE SKIP LOCKED"
  );
  for (const job of due.rows) {
    await guard.run(client, `moon_building_job ${job.id}`, async () => {
      await client.query(
        `INSERT INTO moon_buildings(moon_id,building_key,level) VALUES($1,$2,$3)
         ON CONFLICT(moon_id,building_key) DO UPDATE SET level=GREATEST(moon_buildings.level,EXCLUDED.level),updated_at=now()`,
        [job.moon_id, job.building_key, job.target_level]
      );
      await client.query("UPDATE moon_building_jobs SET status='completed' WHERE id=$1", [job.id]);
    });
  }
}

export async function processDueMoonShipJobs(client, guard) {
  const due = await client.query(
    "SELECT * FROM moon_ship_jobs WHERE status='active' AND completes_at<=now() ORDER BY completes_at LIMIT 100 FOR UPDATE SKIP LOCKED"
  );
  for (const job of due.rows) {
    await guard.run(client, `moon_ship_job ${job.id}`, async () => {
      await client.query(
        `INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,$2,$3)
         ON CONFLICT(moon_id,ship_key) DO UPDATE SET quantity=moon_ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
        [job.moon_id, job.ship_key, job.quantity]
      );
      await client.query("UPDATE moon_ship_jobs SET status='completed' WHERE id=$1", [job.id]);
    });
  }
}

export async function scanMoonPhalanx(userId, moonIdInput, targetPlanetIdInput, idempotencyHeader) {
  const moonId = uuidField(moonIdInput, 'moonId');
  const targetPlanetId = uuidField(targetPlanetIdInput, 'targetPlanetId');
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-phalanx', idempotencyHeader, { moonId, targetPlanetId }, async () => {
    const moon = await ownedMoon(client, userId, moonId);
    const levels = await moonLevels(client, moonId);
    const level = Number(levels.sensor_phalanx || 0);
    if (level < 1) throw new HttpError(409, 'SENSOR_PHALANX_REQUIRED', 'Build a Sensor Phalanx on this moon first.');
    const target = await client.query(
      `SELECT p.id,p.name,p.system_x,p.system_y
         FROM planets p JOIN empires e ON e.id=p.empire_id
         LEFT JOIN npc_profiles np ON np.empire_id=e.id
        WHERE p.id=$1 AND e.public_visibility=TRUE
          AND (e.owner_type='player' OR (e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE))`,
      [targetPlanetId]
    );
    if (!target.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'The Sensor Phalanx can scan planets, not moons or debris fields.');
    const planet = target.rows[0];
    const distance = Math.abs(Number(planet.system_x) - Number(moon.system_x)) + Math.abs(Number(planet.system_y) - Number(moon.system_y));
    const range = sensorPhalanxRange(level);
    if (distance > range) {
      throw new HttpError(409, 'PHALANX_OUT_OF_RANGE', 'The target planet is outside this Sensor Phalanx range.', { distance, range });
    }
    if (Number(moon.plasma) < MOON_SCAN_COST) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'A Sensor Phalanx scan costs 5,000 Plasma.', { required: MOON_SCAN_COST, available: Number(moon.plasma) });

    const [planetFlights, moonFlights, moonDestructionFlights] = await Promise.all([
      client.query(
        `SELECT id,mission_type,status,ship_manifest,survivor_manifest,recalled_at,
                COALESCE(CASE WHEN status='returning' THEN survivor_manifest ELSE ship_manifest END,ship_manifest) AS visible_manifest,
                created_at,next_event_at
           FROM fleet_missions WHERE status IN ('outbound','returning')
             AND (origin_planet_id=$1 OR target_planet_id=$1)
           ORDER BY next_event_at`, [targetPlanetId]
      ),
      client.query(
        `SELECT id,origin_planet_id,target_planet_id,status,ship_manifest,created_at,arrives_at,returns_at
           FROM moon_transport_missions WHERE status IN ('outbound','returning')
             AND (origin_planet_id=$1 OR target_planet_id=$1)
           ORDER BY arrives_at`, [targetPlanetId]
      ),
      client.query(
        `SELECT id,origin_planet_id,target_planet_id,status,ship_manifest,outcome,created_at,arrives_at,returns_at,
                CASE WHEN status='returning'
                  THEN COALESCE(outcome->'returningShips','{}'::jsonb)
                  ELSE ship_manifest
                END AS visible_manifest
           FROM moon_destruction_missions WHERE status IN ('outbound','returning')
             AND (origin_planet_id=$1 OR target_planet_id=$1)
           ORDER BY CASE WHEN status='returning' THEN returns_at ELSE arrives_at END`, [targetPlanetId]
      )
    ]);
    const visiblePlanetFlights = planetFlights.rows.filter((row) => isPhalanxMovementVisible(row, targetPlanetId));
    const visibleMoonFlights = moonFlights.rows.filter((row) => isPhalanxMovementVisible({
      mission_type: 'moon_transport',
      status: row.status,
      origin_planet_id: row.origin_planet_id,
      target_planet_id: row.target_planet_id
    }, targetPlanetId));
    const visibleMoonDestructionFlights = moonDestructionFlights.rows.filter((row) => isPhalanxMovementVisible({
      mission_type: 'moon_destruction',
      status: row.status,
      origin_planet_id: row.origin_planet_id,
      target_planet_id: row.target_planet_id
    }, targetPlanetId));
    const movements = [
      ...visiblePlanetFlights.map((row) => ({
        id: row.id, type: row.mission_type, status: row.status,
        ships: safeJson(row.visible_manifest), startedAt: row.created_at, nextEventAt: row.next_event_at
      })),
      ...visibleMoonFlights.map((row) => ({
        id: row.id, type: 'moon_transport', status: row.status,
        ships: safeJson(row.ship_manifest), startedAt: row.created_at,
        nextEventAt: row.status === 'returning' ? row.returns_at : row.arrives_at
      })),
      ...visibleMoonDestructionFlights.map((row) => ({
        id: row.id, type: 'moon_destruction', status: row.status,
        ships: safeJson(row.visible_manifest), startedAt: row.created_at,
        nextEventAt: row.status === 'returning' ? row.returns_at : row.arrives_at
      }))
    ];
    await client.query('UPDATE moons SET plasma=plasma-$2,updated_at=now() WHERE id=$1', [moonId, MOON_SCAN_COST]);
    const result = { target: { id: planet.id, name: planet.name, systemX: Number(planet.system_x), systemY: Number(planet.system_y) }, distance, range, scanCost: MOON_SCAN_COST, movements };
    await client.query(
      'INSERT INTO moon_phalanx_scans(moon_id,scanned_planet_id,scan_cost,result) VALUES($1,$2,$3,$4::jsonb)',
      [moonId, targetPlanetId, MOON_SCAN_COST, JSON.stringify(result)]
    );
    return result;
  }));
}

export async function transferShipsThroughJumpGate(userId, originMoonIdInput, destinationMoonIdInput, shipInput, idempotencyHeader) {
  const originMoonId = uuidField(originMoonIdInput, 'originMoonId');
  const destinationMoonId = uuidField(destinationMoonIdInput, 'destinationMoonId');
  if (originMoonId === destinationMoonId) throw new HttpError(400, 'SAME_MOON', 'Choose a different destination moon.');
  const ships = normalizeMoonManifest(shipInput, { allowCivilian: true });
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-jump-gate', idempotencyHeader, { originMoonId, destinationMoonId, ships }, async () => {
    const pair = await client.query(
      `SELECT m.* FROM moons m JOIN empires e ON e.id=m.empire_id
        WHERE m.id=ANY($1::uuid[]) AND e.user_id=$2 ORDER BY m.id FOR UPDATE OF m`,
      [[originMoonId, destinationMoonId], userId]
    );
    if (pair.rowCount !== 2) throw new HttpError(404, 'MOON_NOT_FOUND', 'One or both moons do not belong to this empire.');
    const byId = new Map(pair.rows.map((row) => [row.id, row]));
    const origin = byId.get(originMoonId);
    const destination = byId.get(destinationMoonId);
    if (origin.empire_id !== destination.empire_id) throw new HttpError(403, 'MOON_OWNERSHIP_REQUIRED', 'Jump Gates only connect moons owned by the same empire.');
    const [originBuildings, destinationBuildings, techs] = await Promise.all([
      moonLevels(client, originMoonId), moonLevels(client, destinationMoonId), empireTechs(client, origin.empire_id)
    ]);
    for (const [moon, buildings] of [[origin, originBuildings], [destination, destinationBuildings]]) {
      if (Number(buildings.lunar_base || 0) < 1 || Number(buildings.jump_gate || 0) < 1) {
        throw new HttpError(409, 'JUMP_GATE_REQUIREMENTS', 'Both moons need Lunar Base level 1 and a completed Jump Gate.');
      }
      if (new Date(moon.jump_gate_ready_at).getTime() > Date.now()) {
        throw new HttpError(409, 'JUMP_GATE_COOLDOWN', 'One of the Jump Gates is still recharging.', { readyAt: moon.jump_gate_ready_at });
      }
    }
    if (Number(techs.hyperspace_technology || 0) < 7) throw new HttpError(409, 'HYPERSPACE_TECHNOLOGY_REQUIRED', 'Jump Gates require Hyperspace Technology level 7.');
    const inventory = await client.query('SELECT ship_key,quantity FROM moon_ship_inventory WHERE moon_id=$1 AND ship_key=ANY($2::text[]) FOR UPDATE', [originMoonId, Object.keys(ships)]);
    const available = Object.fromEntries(inventory.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [key, quantity] of Object.entries(ships)) {
      if ((available[key] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${key} on the origin moon.`, { shipKey: key, requested: quantity, available: available[key] || 0 });
    }
    for (const [key, quantity] of Object.entries(ships)) {
      await client.query('UPDATE moon_ship_inventory SET quantity=quantity-$3,updated_at=now() WHERE moon_id=$1 AND ship_key=$2', [originMoonId, key, quantity]);
      await client.query(
        `INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,$2,$3)
         ON CONFLICT(moon_id,ship_key) DO UPDATE SET quantity=moon_ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
        [destinationMoonId, key, quantity]
      );
    }
    const originCooldown = jumpGateCooldownSeconds(Number(originBuildings.jump_gate));
    const destinationCooldown = jumpGateCooldownSeconds(Number(destinationBuildings.jump_gate));
    await client.query('UPDATE moons SET jump_gate_ready_at=now()+($2 * interval \'1 second\'),updated_at=now() WHERE id=$1', [originMoonId, originCooldown]);
    await client.query('UPDATE moons SET jump_gate_ready_at=now()+($2 * interval \'1 second\'),updated_at=now() WHERE id=$1', [destinationMoonId, destinationCooldown]);
    return { transferred: ships, instantaneous: true, fuelCost: 0, resourceCargo: false, cooldownSeconds: { origin: originCooldown, destination: destinationCooldown } };
  }));
}

async function loadEndpoint(client, userId, planetId, moonId, lock = true) {
  if (Boolean(planetId) === Boolean(moonId)) throw new HttpError(400, 'INVALID_ENDPOINT', 'Supply exactly one planet or moon id for each endpoint.');
  return planetId ? { kind: 'planet', row: await ownedPlanet(client, userId, planetId, lock) } : { kind: 'moon', row: await ownedMoon(client, userId, moonId, lock) };
}

async function readInventory(client, endpoint, ships) {
  const id = endpoint.row.id;
  const table = endpoint.kind === 'planet' ? 'ship_inventory' : 'moon_ship_inventory';
  const where = endpoint.kind === 'planet' ? 'planet_id=$1' : 'moon_id=$1';
  const rows = await client.query(`SELECT ship_key,quantity FROM ${table} WHERE ${where} AND ship_key=ANY($2::text[]) FOR UPDATE`, [id, Object.keys(ships)]);
  return Object.fromEntries(rows.rows.map((row) => [row.ship_key, Number(row.quantity)]));
}

async function updateInventory(client, endpoint, ships, mode) {
  const id = endpoint.row.id;
  for (const [key, quantity] of Object.entries(ships)) {
    if (mode === 'remove') {
      const table = endpoint.kind === 'planet' ? 'ship_inventory' : 'moon_ship_inventory';
      const keyColumn = endpoint.kind === 'planet' ? 'planet_id' : 'moon_id';
      const removed = await client.query(`UPDATE ${table} SET quantity=quantity-$3,updated_at=now() WHERE ${keyColumn}=$1 AND ship_key=$2 AND quantity >= $3 RETURNING quantity`, [id, key, quantity]);
      if (!removed.rowCount) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${key} at the origin endpoint.`);
    } else {
      const table = endpoint.kind === 'planet' ? 'ship_inventory' : 'moon_ship_inventory';
      const keyColumn = endpoint.kind === 'planet' ? 'planet_id' : 'moon_id';
      const extra = endpoint.kind === 'planet' ? 'empire_id' : null;
      if (extra) {
        await client.query(
          `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
           ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
          [endpoint.row.owner_empire_id || endpoint.row.empire_id, id, key, quantity]
        );
      } else {
        await client.query(
          `INSERT INTO moon_ship_inventory(moon_id,ship_key,quantity) VALUES($1,$2,$3)
           ON CONFLICT(moon_id,ship_key) DO UPDATE SET quantity=moon_ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
          [id, key, quantity]
        );
      }
    }
  }
}

async function updateEndpointResources(client, endpoint, values) {
  const id = endpoint.row.id;
  const table = endpoint.kind === 'planet' ? 'planets' : 'moons';
  const updatedAt = endpoint.kind === 'moon' ? ',updated_at=now()' : '';
  await client.query(
    `UPDATE ${table} SET metal=metal+$2,nanite=nanite+$3,plasma=plasma+$4,data=data+$5${updatedAt} WHERE id=$1`,
    [id, values.metal, values.nanite, values.plasma, values.data]
  );
}

export async function startMoonTransport(userId, input = {}, idempotencyHeader) {
  const ships = normalizeMoonManifest(input.ships, { allowCivilian: true });
  const cargo = normalizeMoonCargo(input.cargo);
  // A transport may move ships without resource cargo; fuel is charged separately below.
  const requestedCargo = RESOURCE_KEYS.reduce((sum, key) => sum + cargo[key], 0);
  const cargoCapacity = calculateFleetCargoCapacity(ships);
  if (requestedCargo > cargoCapacity) {
    throw new HttpError(409, 'CARGO_CAPACITY_EXCEEDED', 'The selected fleet cannot carry this much cargo.', {
      requestedCargo,
      cargoCapacity
    });
  }
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-transport', idempotencyHeader, { originPlanetId: input.originPlanetId || null, originMoonId: input.originMoonId || null, targetPlanetId: input.targetPlanetId || null, targetMoonId: input.targetMoonId || null, ships, cargo }, async () => {
    // Lock both endpoints in a stable order so simultaneous A→B and B→A transports cannot deadlock.
    const endpointRequests = [
      { name: 'origin', planetId: input.originPlanetId || null, moonId: input.originMoonId || null },
      { name: 'destination', planetId: input.targetPlanetId || null, moonId: input.targetMoonId || null }
    ];
    const lockKey = (endpoint) => `${endpoint.planetId ? 'planet' : 'moon'}:${endpoint.planetId || endpoint.moonId || ''}`;
    endpointRequests.sort((a, b) => lockKey(a).localeCompare(lockKey(b)));
    const loadedEndpoints = {};
    for (const endpoint of endpointRequests) {
      loadedEndpoints[endpoint.name] = await loadEndpoint(client, userId, endpoint.planetId, endpoint.moonId);
    }
    const origin = loadedEndpoints.origin;
    const destination = loadedEndpoints.destination;
    if (origin.row.empire_id !== destination.row.empire_id && origin.row.owner_empire_id !== destination.row.owner_empire_id) {
      throw new HttpError(403, 'MOON_TRANSPORT_OWNERSHIP', 'Planet and moon transport endpoints must belong to the same empire.');
    }
    if (origin.kind === destination.kind && origin.row.id === destination.row.id) throw new HttpError(400, 'SAME_ENDPOINT', 'Origin and destination must be different.');
    if (origin.kind === 'planet') origin.row = (await settlePlanetEconomy(client, origin.row)).planet;
    if (destination.kind === 'planet') destination.row = (await settlePlanetEconomy(client, destination.row)).planet;
    const distance = Math.max(1, Math.abs(Number(origin.row.system_x) - Number(destination.row.system_x)) + Math.abs(Number(origin.row.system_y) - Number(destination.row.system_y)));
    const travel = calculateFleetTravel(distance, ships);
    const available = await readInventory(client, origin, ships);
    for (const [key, quantity] of Object.entries(ships)) {
      if ((available[key] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${key} at the origin endpoint.`);
    }
    const required = { ...cargo, plasma: cargo.plasma + travel.fuelCost };
    for (const key of RESOURCE_KEYS) {
      if (Number(origin.row[key]) < required[key]) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', `Not enough ${key} at the origin endpoint.`, { resource: key, required: required[key], available: Number(origin.row[key]) });
    }
    await updateInventory(client, origin, ships, 'remove');
    const stockTable = origin.kind === 'planet' ? 'planets' : 'moons';
    const updatedAt = origin.kind === 'moon' ? ',updated_at=now()' : '';
    await client.query(
      `UPDATE ${stockTable} SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4,data=data-$5${updatedAt} WHERE id=$1`,
      [origin.row.id, cargo.metal, cargo.nanite, required.plasma, cargo.data]
    );
    const mission = await client.query(
      `INSERT INTO moon_transport_missions(owner_empire_id,origin_planet_id,origin_moon_id,target_planet_id,target_moon_id,
        ship_manifest,cargo,distance,flight_seconds,arrives_at)
       VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,now()+($9::integer * interval '1 second')) RETURNING *`,
      [origin.row.empire_id || origin.row.owner_empire_id,
        origin.kind === 'planet' ? origin.row.id : null, origin.kind === 'moon' ? origin.row.id : null,
        destination.kind === 'planet' ? destination.row.id : null, destination.kind === 'moon' ? destination.row.id : null,
        JSON.stringify(ships), JSON.stringify(cargo), distance, travel.flightSeconds]
    );
    return { mission: mission.rows[0], distance, flightSeconds: travel.flightSeconds, fuelCost: travel.fuelCost };
  }));
}

async function endpointByMission(client, planetId, moonId) {
  if (planetId) {
    const r = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [planetId]);
    return r.rowCount ? { kind: 'planet', row: r.rows[0] } : null;
  }
  if (moonId) {
    const r = await client.query('SELECT * FROM moons WHERE id=$1 FOR UPDATE', [moonId]);
    return r.rowCount ? { kind: 'moon', row: r.rows[0] } : null;
  }
  return null;
}

export async function processDueMoonTransportMissions(client, guard) {
  const outbound = await client.query(
    "SELECT * FROM moon_transport_missions WHERE status='outbound' AND arrives_at<=now() ORDER BY arrives_at LIMIT 50 FOR UPDATE SKIP LOCKED"
  );
  for (const mission of outbound.rows) {
    await guard.run(client, `moon_transport_arrival ${mission.id}`, async () => {
      const destination = await endpointByMission(client, mission.target_planet_id, mission.target_moon_id);
      if (!destination) {
        await client.query("UPDATE moon_transport_missions SET status='returning',returns_at=now()+(flight_seconds * interval '1 second'),outcome=$2::jsonb WHERE id=$1", [mission.id, JSON.stringify({ reason: 'TARGET_MISSING', delivered: { metal: 0, nanite: 0, plasma: 0, data: 0 } })]);
        return;
      }
      const cargo = safeJson(mission.cargo);
      const delivered = {};
      const overflow = {};
      for (const key of RESOURCE_KEYS) {
        const room = Math.max(0, Number(destination.row[`${key}_capacity`]) - Number(destination.row[key]));
        delivered[key] = Math.min(Number(cargo[key] || 0), room);
        overflow[key] = Math.max(0, Number(cargo[key] || 0) - delivered[key]);
      }
      await updateEndpointResources(client, destination, delivered);
      if (Object.values(overflow).some((n) => n > 0)) {
        await client.query(
          'INSERT INTO moon_transport_claims(mission_id,owner_empire_id,resources) VALUES($1,$2,$3::jsonb) ON CONFLICT(mission_id) DO NOTHING',
          [mission.id, mission.owner_empire_id, JSON.stringify(overflow)]
        );
      }
      await client.query(
        "UPDATE moon_transport_missions SET status='returning',returns_at=now()+(flight_seconds * interval '1 second'),outcome=$2::jsonb WHERE id=$1",
        [mission.id, JSON.stringify({ reason: 'DELIVERED', delivered, overflowClaimCreated: Object.values(overflow).some((n) => n > 0) })]
      );
    });
  }

  const returning = await client.query(
    "SELECT * FROM moon_transport_missions WHERE status='returning' AND returns_at<=now() ORDER BY returns_at LIMIT 50 FOR UPDATE SKIP LOCKED"
  );
  for (const mission of returning.rows) {
    await guard.run(client, `moon_transport_return ${mission.id}`, async () => {
      const origin = await endpointByMission(client, mission.origin_planet_id, mission.origin_moon_id);
      if (origin) await updateInventory(client, origin, safeJson(mission.ship_manifest), 'add');
      await client.query("UPDATE moon_transport_missions SET status='completed' WHERE id=$1", [mission.id]);
    });
  }
}

export async function claimMoonTransportOverflow(userId, claimIdInput, destinationPlanetIdInput, idempotencyHeader) {
  const claimId = uuidField(claimIdInput, 'claimId');
  const planetId = uuidField(destinationPlanetIdInput, 'planetId');
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-transport-claim', idempotencyHeader, { claimId, planetId }, async () => {
    const planet = await ownedPlanet(client, userId, planetId);
    const settled = await settlePlanetEconomy(client, planet);
    const claim = await client.query(
      'SELECT c.* FROM moon_transport_claims c JOIN empires e ON e.id=c.owner_empire_id WHERE c.id=$1 AND e.user_id=$2 AND c.claimed_at IS NULL FOR UPDATE',
      [claimId, userId]
    );
    if (!claim.rowCount) throw new HttpError(404, 'TRANSPORT_CLAIM_NOT_FOUND', 'No unclaimed moon-transport overflow was found.');
    const resources = safeJson(claim.rows[0].resources);
    const applied = applyResourceGrant(settled.planet, resources);
    if (Object.values(applied.overflow).some((n) => n > 0)) {
      throw new HttpError(409, 'CLAIM_STORAGE_FULL', 'The destination planet does not have enough storage for the full claim.', { overflow: applied.overflow });
    }
    await client.query(
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    await client.query('UPDATE moon_transport_claims SET claimed_at=now() WHERE id=$1', [claimId]);
    return { claimed: resources, planetId };
  }));
}

export async function listMoonDestructionTargets(userId, originPlanetIdInput) {
  const originPlanetId = uuidField(originPlanetIdInput, 'originPlanetId');
  return withTransaction(async (client) => {
    const origin = await ownedPlanet(client, userId, originPlanetId, false);
    const result = await client.query(
      `SELECT m.id AS moon_id,m.name AS moon_name,m.diameter_km,
              p.id AS planet_id,p.name AS planet_name,p.system_x,p.system_y,p.planet_slot,
              e.name AS empire_name
         FROM moons m
         JOIN planets p ON p.id=m.planet_id
         JOIN empires e ON e.id=m.empire_id
         JOIN users u ON u.id=e.user_id AND u.status='active'
        WHERE e.owner_type='player' AND e.public_visibility=TRUE AND e.user_id<>$1
          AND p.system_x BETWEEN $2-${MOON_DESTRUCTION_MAX_DISTANCE} AND $2+${MOON_DESTRUCTION_MAX_DISTANCE}
          AND p.system_y BETWEEN $3-${MOON_DESTRUCTION_MAX_DISTANCE} AND $3+${MOON_DESTRUCTION_MAX_DISTANCE}
          AND abs(p.system_x-$2)+abs(p.system_y-$3)<=${MOON_DESTRUCTION_MAX_DISTANCE}
        ORDER BY abs(p.system_x-$2)+abs(p.system_y-$3),p.system_x,p.system_y,p.planet_slot
        LIMIT 1000`,
      [userId, Number(origin.system_x), Number(origin.system_y)]
    );
    return { targets: result.rows.map((row) => ({
      moonId: row.moon_id, moonName: row.moon_name, diameterKm: Number(row.diameter_km),
      planetId: row.planet_id, planetName: row.planet_name,
      systemX: Number(row.system_x), systemY: Number(row.system_y), slot: Number(row.planet_slot),
      empireName: row.empire_name,
      distance: Math.max(1, Math.abs(Number(row.system_x)-Number(origin.system_x)) + Math.abs(Number(row.system_y)-Number(origin.system_y)))
    })) };
  });
}
export async function listMyMoonDestructionMissions(userId, limit = 10) {
  const safeLimit = Math.max(5, Math.min(30, Number(limit) || 10));
  const result = await pool.query(
    `SELECT mdm.id,mdm.status,mdm.flight_seconds,mdm.fuel_cost,mdm.arrives_at,mdm.returns_at,mdm.created_at,mdm.resolved_at,mdm.outcome,
            op.name AS origin_planet_name,tp.name AS target_planet_name,m.name AS target_moon_name
       FROM moon_destruction_missions mdm
       JOIN planets op ON op.id=mdm.origin_planet_id
       LEFT JOIN planets tp ON tp.id=mdm.target_planet_id
       LEFT JOIN moons m ON m.id=mdm.target_moon_id
      WHERE mdm.owner_user_id=$1
      ORDER BY mdm.created_at DESC LIMIT $2`,
    [userId, safeLimit]
  );
  return { missions: result.rows.map((row) => {
    const outcome = safeJson(row.outcome);
    const returningShips = outcome.returningShips || {};
    return {
      id: row.id, status: row.status, originPlanetName: row.origin_planet_name,
      targetPlanetName: row.target_planet_name, targetMoonName: row.target_moon_name,
      targetMoonDestroyed: Boolean(outcome.moonDestroyed),
      attackerFleetDestroyed: Boolean(outcome.attackerFleetDestroyed),
      destructionChance: Number(outcome.destructionChance || 0),
      attackerFleetLossChance: Number(outcome.attackerFleetLossChance || 0),
      battleOutcome: outcome.battleOutcome || null,
      reason: outcome.reason || null, returningShipCount: Object.values(returningShips).reduce((sum, count) => sum + Number(count || 0), 0),
      flightSeconds: Number(row.flight_seconds), fuelCost: Number(row.fuel_cost),
      arrivesAt: row.arrives_at, returnsAt: row.returns_at, createdAt: row.created_at, resolvedAt: row.resolved_at
    };
  }) };
}
export async function launchMoonDestruction(userId, input = {}, idempotencyHeader) {
  const originPlanetId = uuidField(input.originPlanetId, 'originPlanetId');
  const moonId = uuidField(input.moonId, 'moonId');
  const ships = normalizeMoonManifest(input.ships, { allowCivilian: false });
  if (!(Number(ships[MOON_BREAKER_KEY]) > 0)) throw new HttpError(400, 'MOON_BREAKER_REQUIRED', 'A Singularity Engine is required for a Moon Destruction mission.');
  return withTransaction(async (client) => runIdempotentMoonAction(client, userId, 'moon-destruction', idempotencyHeader, { originPlanetId, moonId, ships }, async () => {
    // Match ordinary PvP lock order: empire first, then the origin planet.
    const attackerResult = await client.query("SELECT * FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE", [userId]);
    if (!attackerResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire before launching a Moon Destruction mission.');
    const attacker = attackerResult.rows[0];
    // Settle production and upkeep before the fleet leaves, matching the other PvP launch paths.
    const attackerPlanet = (await settlePlanetEconomy(client, await ownedPlanet(client, userId, originPlanetId))).planet;
    const moon = await client.query(
      `SELECT m.*,p.id AS target_planet_id,p.system_x,p.system_y,p.name AS target_planet_name,
              e.id AS target_empire_id,e.user_id AS target_user_id,e.owner_type,
              e.public_visibility,e.pvp_protection_until,e.prestige_points,e.peace_since
         FROM moons m JOIN planets p ON p.id=m.planet_id JOIN empires e ON e.id=m.empire_id
         JOIN users u ON u.id=e.user_id AND u.status='active'
        WHERE m.id=$1 AND e.public_visibility=TRUE
        FOR UPDATE OF m`, [moonId]
    );
    if (!moon.rowCount) throw new HttpError(404, 'MOON_NOT_FOUND', 'Visible player moon not found.');
    const target = moon.rows[0];
    if (target.owner_type !== 'player' || !target.target_user_id) throw new HttpError(409, 'PLAYER_TARGET_REQUIRED', 'Moon Destruction missions can only target player moons.');
    if (target.target_empire_id === attacker.id) throw new HttpError(409, 'OWN_MOON', 'You cannot destroy your own moon.');

    const [attackerScore, defenderScore, allied] = await Promise.all([
      empirePowerScore(client, attacker.id),
      empirePowerScore(client, target.target_empire_id),
      areAllied(client, attacker.id, target.target_empire_id)
    ]);
    if (inPeace(attacker.peace_since)) throw new HttpError(409, 'ATTACKER_IN_PEACE', 'Your empire is in peace mode.');
    if (isProtected({ protectionUntil: attacker.pvp_protection_until, powerScore: attackerScore })) {
      throw new HttpError(409, 'ATTACKER_PROTECTED', 'Moon Destruction ends newcomer protection. Leave protection through a normal PvP action first.');
    }
    const eligibility = calculatePvpEligibility({
      attackerScore,
      defenderScore,
      defenderProtectionUntil: target.pvp_protection_until,
      sameAlliance: allied,
      attackerInPeace: inPeace(attacker.peace_since),
      defenderInPeace: inPeace(target.peace_since)
    });
    if (!eligibility.allowed) {
      throw new HttpError(409, eligibility.reason || 'TARGET_NOT_ELIGIBLE', 'This moon is protected by the normal PvP eligibility rules.', { reason: eligibility.reason });
    }

    // Share the same defender lock with ordinary PvP launches so both attack types obey one combined limit.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('pvp-target:' || $1::text, 0))", [target.target_empire_id]);

    const pairCooldown = await client.query(
      `SELECT 1 FROM (
         SELECT created_at FROM pvp_attack_history WHERE attacker_empire_id=$1 AND defender_empire_id=$2
         UNION ALL
         SELECT created_at FROM moon_destruction_missions WHERE owner_empire_id=$1 AND defender_empire_id=$2
       ) attacks
       WHERE created_at>now()-($3 * interval '1 minute') LIMIT 1`,
      [attacker.id, target.target_empire_id, ATTACK_PAIR_COOLDOWN_MINUTES]
    );
    if (pairCooldown.rowCount) throw new HttpError(429, 'TARGET_COOLDOWN', 'You attacked this empire recently. Try again later.');

    const incoming = await client.query(
      `SELECT
         (SELECT count(*)::int FROM pvp_attack_history WHERE defender_empire_id=$1 AND created_at>now()-interval '24 hours')
         +
         (SELECT count(*)::int FROM moon_destruction_missions WHERE defender_empire_id=$1 AND created_at>now()-interval '24 hours')
         AS count`,
      [target.target_empire_id]
    );
    const phase = protectionPhase({ protectionUntil: target.pvp_protection_until, powerScore: defenderScore });
    const limit = dailyIncomingLimit(phase.phase);
    if (Number(incoming.rows[0].count) >= limit) {
      throw new HttpError(429, 'DEFENDER_DAILY_LIMIT', 'This player has reached the daily incoming attack launch limit.', { limit });
    }

    const active = await client.query(
      `SELECT
         (SELECT count(*)::int FROM fleet_missions WHERE owner_user_id=$1 AND status IN ('outbound','returning'))
         +
         (SELECT count(*)::int FROM moon_destruction_missions WHERE owner_user_id=$1 AND status IN ('outbound','returning'))
         AS count`,
      [userId]
    );
    const fleetSlots = attackFleetSlots(Number(attacker.empire_level || 1));
    if (Number(active.rows[0].count) >= fleetSlots) {
      throw new HttpError(409, 'ACTIVE_FLEET_LIMIT', `You can have at most ${fleetSlots} active combat fleets.`, { slots: fleetSlots });
    }

    const distance = Math.max(1, Math.abs(Number(attackerPlanet.system_x) - Number(target.system_x)) + Math.abs(Number(attackerPlanet.system_y) - Number(target.system_y)));
    if (distance > MOON_DESTRUCTION_MAX_DISTANCE) {
      throw new HttpError(409, 'MOON_DESTRUCTION_OUT_OF_RANGE', 'The target moon is outside the 40-step Moon Destruction range.', {
        distance,
        maxDistance: MOON_DESTRUCTION_MAX_DISTANCE
      });
    }
    const travel = calculateFleetTravel(distance, ships);
    const inventory = await readInventory(client, { kind: 'planet', row: attackerPlanet }, ships);
    for (const [key, quantity] of Object.entries(ships)) if ((inventory[key] || 0) < quantity) {
      throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${key} at the origin planet.`, { shipKey: key, requested: quantity, available: inventory[key] || 0 });
    }
    if (Number(attackerPlanet.plasma) < travel.fuelCost) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough Plasma for the Moon Destruction mission.', { required: travel.fuelCost, available: Number(attackerPlanet.plasma) });
    await updateInventory(client, { kind: 'planet', row: attackerPlanet }, ships, 'remove');
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [originPlanetId, travel.fuelCost]);
    const seed = randomInt(1, 2_147_483_647);
    const mission = await client.query(
      `INSERT INTO moon_destruction_missions(owner_empire_id,owner_user_id,defender_empire_id,target_planet_id,origin_planet_id,target_moon_id,ship_manifest,seed,flight_seconds,fuel_cost,arrives_at)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,now()+($9::integer * interval '1 second')) RETURNING *`,
      [attacker.id, userId, target.target_empire_id, target.target_planet_id, originPlanetId, moonId, JSON.stringify(ships), seed, travel.flightSeconds, travel.fuelCost]
    );
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       VALUES($1,'moon_destruction_warning','Moon destruction fleet detected',$2,$3::jsonb)`,
      [target.target_user_id, `A Singularity Engine fleet has been dispatched toward your moon at ${target.target_planet_name}.`, JSON.stringify({ missionId: mission.rows[0].id, moonId, targetPlanetId: target.target_planet_id, arrivalAt: mission.rows[0].arrives_at })]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'moon.destruction.launched','moon_destruction_mission',$2,$3::jsonb)`,
      [userId, mission.rows[0].id, JSON.stringify({ targetEmpireId: target.target_empire_id, moonId, distance, ships, seed })]
    );
    return { mission: withoutSecretFields(mission.rows[0]), distance, flightSeconds: travel.flightSeconds, fuelCost: travel.fuelCost, dailyIncomingLimit: limit };
  }));
}

async function redirectMoonTraffic(client, moon) {
  const related = await client.query(
    `SELECT * FROM moon_transport_missions
      WHERE origin_moon_id=$1 OR target_moon_id=$1
      ORDER BY created_at,id
      FOR UPDATE`,
    [moon.id]
  );
  if (!related.rowCount) return;

  const parent = await endpointByMission(client, moon.planet_id, null);
  if (!parent) throw new HttpError(409, 'MOON_PARENT_MISSING', 'The parent planet no longer exists.');

  for (const mission of related.rows) {
    const originPlanetId = mission.origin_moon_id === moon.id ? moon.planet_id : mission.origin_planet_id;
    const targetPlanetId = mission.target_moon_id === moon.id ? moon.planet_id : mission.target_planet_id;
    const becomesLocal = originPlanetId && targetPlanetId && originPlanetId === targetPlanetId;

    if (becomesLocal) {
      let returnedCargo = {};
      let overflow = {};
      let overflowClaimCreated = false;

      // Outbound cargo has not reached its destination. Return it to the shared parent
      // planet; returning missions have already delivered their cargo and must not duplicate it.
      if (mission.status === 'outbound') {
        returnedCargo = safeJson(mission.cargo);
        const applied = applyResourceGrant(parent.row, returnedCargo);
        const accepted = Object.fromEntries(RESOURCE_KEYS.map((key) => [
          key, Number(applied.resources[key]) - Number(parent.row[key] || 0)
        ]));
        await updateEndpointResources(client, parent, accepted);
        parent.row = { ...parent.row, ...applied.resources };
        overflow = applied.overflow;
        if (Object.values(overflow).some((amount) => amount > 0)) {
          await client.query(
            'INSERT INTO moon_transport_claims(mission_id,owner_empire_id,resources) VALUES($1,$2,$3::jsonb) ON CONFLICT(mission_id) DO NOTHING',
            [mission.id, mission.owner_empire_id, JSON.stringify(overflow)]
          );
          overflowClaimCreated = true;
        }
      }

      // Both endpoints now resolve to the same planet, so the transport finishes locally.
      // Its carrier fleet is recovered there immediately and the terminal mission is retained
      // for history and any overflow claim.
      if (mission.status === 'outbound' || mission.status === 'returning') {
        await updateInventory(client, parent, safeJson(mission.ship_manifest), 'add');
      }
      const previousOutcome = safeJson(mission.outcome);
      const outcome = {
        ...previousOutcome,
        reason: 'MOON_DESTROYED_PARENT_ENDPOINT',
        returnedCargo,
        overflow,
        overflowClaimCreated,
        carriersReturnedToParent: mission.status === 'outbound' || mission.status === 'returning'
      };
      await client.query(
        `UPDATE moon_transport_missions
            SET origin_planet_id=$2,origin_moon_id=NULL,
                target_planet_id=$2,target_moon_id=NULL,
                status=CASE WHEN status IN ('outbound','returning') THEN 'completed' ELSE status END,
                returns_at=CASE WHEN status IN ('outbound','returning') THEN now() ELSE returns_at END,
                outcome=$3::jsonb
          WHERE id=$1`,
        [mission.id, moon.planet_id, JSON.stringify(outcome)]
      );
      continue;
    }

    if (mission.origin_moon_id === moon.id) {
      await client.query(
        'UPDATE moon_transport_missions SET origin_planet_id=$2,origin_moon_id=NULL WHERE id=$1',
        [mission.id, moon.planet_id]
      );
    }
    if (mission.target_moon_id === moon.id) {
      await client.query(
        'UPDATE moon_transport_missions SET target_planet_id=$2,target_moon_id=NULL WHERE id=$1',
        [mission.id, moon.planet_id]
      );
    }
  }
}

export async function processDueMoonDestruction(client, guard) {
  const due = await client.query(
    "SELECT * FROM moon_destruction_missions WHERE status='outbound' AND arrives_at<=now() ORDER BY arrives_at LIMIT 20 FOR UPDATE SKIP LOCKED"
  );
  for (const mission of due.rows) {
    await guard.run(client, `moon_destruction ${mission.id}`, async () => {
      const moonResult = await client.query(
        `SELECT m.*,p.id AS parent_planet_id,e.peace_since
           FROM moons m JOIN planets p ON p.id=m.planet_id JOIN empires e ON e.id=m.empire_id
          WHERE m.id=$1 FOR UPDATE OF m`, [mission.target_moon_id]
      );
      if (!moonResult.rowCount) {
        const returningShips = safeJson(mission.ship_manifest);
        await client.query(
          "UPDATE moon_destruction_missions SET status='returning',returns_at=now()+(flight_seconds * interval '1 second'),outcome=$2::jsonb WHERE id=$1",
          [mission.id, JSON.stringify({ reason: 'MOON_MISSING', returningShips })]
        );
        return;
      }
      const moon = moonResult.rows[0];
      if (inPeace(moon.peace_since)) {
        const returningShips = safeJson(mission.ship_manifest);
        await client.query(
          "UPDATE moon_destruction_missions SET status='returning',returns_at=now()+(flight_seconds * interval '1 second'),outcome=$2::jsonb WHERE id=$1",
          [mission.id, JSON.stringify({ reason: 'TARGET_ENTERED_PEACE', returningShips })]
        );
        return;
      }
      const [defenderShips, defenderDefenses] = await Promise.all([
        client.query('SELECT ship_key,quantity FROM moon_ship_inventory WHERE moon_id=$1 AND quantity>0 FOR UPDATE', [moon.id]),
        client.query('SELECT defense_key,quantity FROM moon_defense_inventory WHERE moon_id=$1 AND quantity>0 FOR UPDATE', [moon.id])
      ]);
      const allDefenderShips = Object.fromEntries(defenderShips.rows.map((row) => [row.ship_key, Number(row.quantity)]));
      const civilianDefenders = Object.fromEntries(Object.entries(allDefenderShips).filter(([key]) => SHIPS[key]?.civilian));
      const defenderShipManifest = Object.fromEntries(Object.entries(allDefenderShips).filter(([key]) => !SHIPS[key]?.civilian));
      const defenderDefenseManifest = Object.fromEntries(defenderDefenses.rows.map((row) => [row.defense_key, Number(row.quantity)]));
      const attackerManifest = safeJson(mission.ship_manifest);
      const battle = simulateBattle({
        attackerShips: attackerManifest,
        defenderShips: defenderShipManifest,
        defenderStructures: defenderDefenseManifest,
        seed: Number(mission.seed)
      });
      await client.query('UPDATE moon_ship_inventory SET quantity=0,updated_at=now() WHERE moon_id=$1', [moon.id]);
      const defenderSurvivors = { ...battle.defenderSurvivors, ...civilianDefenders };
      for (const [key, count] of Object.entries(defenderSurvivors)) {
        await client.query(
          'UPDATE moon_ship_inventory SET quantity=$3,updated_at=now() WHERE moon_id=$1 AND ship_key=$2',
          [moon.id, key, count]
        );
      }
      await client.query('UPDATE moon_defense_inventory SET quantity=0,updated_at=now() WHERE moon_id=$1', [moon.id]);
      for (const [key, count] of Object.entries(battle.defenderStructuresSurvivors)) {
        await client.query(
          'UPDATE moon_defense_inventory SET quantity=$3,updated_at=now() WHERE moon_id=$1 AND defense_key=$2',
          [moon.id, key, count]
        );
      }

      let moonDestroyed = false;
      let destructionChance = 0;
      let destructionRoll = null;
      let attackerFleetLossChance = 0;
      let attackerFleetLossRoll = null;
      let attackerFleetDestroyed = false;
      let survivors = { ...battle.attackerSurvivors };
      if (battle.outcome === 'attacker_won') {
        const attempt = resolveMoonDestructionAttempt({
          moonDiameterKm: Number(moon.diameter_km),
          survivingDeathStars: Number(battle.attackerSurvivors[MOON_BREAKER_KEY] || 0),
          seed: mission.seed,
          survivorManifest: survivors
        });
        moonDestroyed = attempt.moonDestroyed;
        destructionChance = attempt.destructionChance;
        destructionRoll = attempt.destructionRoll;
        attackerFleetLossChance = attempt.attackerFleetLossChance;
        attackerFleetLossRoll = attempt.attackerFleetLossRoll;
        attackerFleetDestroyed = attempt.attackerFleetDestroyed;
        survivors = attempt.returningShips;
      }
      if (moonDestroyed) {
        await redirectMoonTraffic(client, moon);
        await client.query('DELETE FROM moons WHERE id=$1', [moon.id]);
      }
      const returningShips = Object.fromEntries(Object.entries(survivors).filter(([, count]) => Number(count) > 0));
      const outcome = {
        battleOutcome: battle.outcome, battle,
        moonDestroyed, destructionChance, destructionRoll,
        attackerFleetLossChance, attackerFleetLossRoll, attackerFleetDestroyed,
        returningShips
      };
      if (Object.keys(returningShips).length) {
        await client.query(
          "UPDATE moon_destruction_missions SET status='returning',returns_at=now()+(flight_seconds * interval '1 second'),outcome=$2::jsonb WHERE id=$1",
          [mission.id, JSON.stringify(outcome)]
        );
      } else {
        await client.query(
          "UPDATE moon_destruction_missions SET status='completed',outcome=$2::jsonb,resolved_at=now() WHERE id=$1",
          [mission.id, JSON.stringify(outcome)]
        );
      }
    });
  }

  const returning = await client.query(
    "SELECT * FROM moon_destruction_missions WHERE status='returning' AND returns_at<=now() ORDER BY returns_at LIMIT 20 FOR UPDATE SKIP LOCKED"
  );
  for (const mission of returning.rows) {
    await guard.run(client, `moon_destruction_return ${mission.id}`, async () => {
      const outcome = safeJson(mission.outcome);
      const survivors = outcome.returningShips || {};
      for (const [key, quantity] of Object.entries(survivors)) {
        await client.query(
          `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
           ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
          [mission.owner_empire_id, mission.origin_planet_id, key, quantity]
        );
      }
      await client.query("UPDATE moon_destruction_missions SET status='completed',resolved_at=now() WHERE id=$1", [mission.id]);
    });
  }
}
