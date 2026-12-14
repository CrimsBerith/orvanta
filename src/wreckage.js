import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { COMBAT_SHIPS, calculateFleetTravel, validateFleetManifest } from './combat-engine.js';
import { applyResourceGrant } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import { planSalvageReservation } from './wreckage-engine.js';
import { withSavepoint } from './savepoint.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOURCE_KEYS = ['metal', 'nanite', 'plasma', 'data'];
const MAX_ACTIVE_SALVAGE = 2;
const MAX_SALVAGE_FLEET = 100;

function validateUUID(value, field) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid.`);
  return value;
}

function validateIdempotency(value) {
  const key = String(value || '').trim();
  if (key.length < 8 || key.length > 120 || !/^[a-zA-Z0-9._:-]+$/.test(key)) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key header (8–120 characters).');
  return key;
}

function canonicalManifest(manifest) {
  return Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
}

function requestHash(planetId, wreckageId, manifest) {
  return createHash('sha256').update(JSON.stringify({ planetId, wreckageId, ships: canonicalManifest(manifest) })).digest('hex');
}

function totalShips(manifest) { return Object.values(manifest).reduce((sum, value) => sum + Number(value), 0); }

export async function createWreckageField(client, {
  sourceType, sourceId, planetId = null, systemX, systemY, metal = 0, nanite = 0, plasma = 0, expiresDays = 30
}) {
  const safeMetal = Math.max(0, Math.floor(Number(metal) || 0));
  const safeNanite = Math.max(0, Math.floor(Number(nanite) || 0));
  const safePlasma = Math.max(0, Math.floor(Number(plasma) || 0));
  if (safeMetal + safeNanite + safePlasma <= 0) return null;
  if (!['pvp_battle', 'npc_pve', 'expedition', 'pirate_raid'].includes(sourceType)) throw new Error('Unsupported wreckage source type.');
  const result = await client.query(
    `INSERT INTO wreckage_fields(source_type,source_id,planet_id,system_x,system_y,metal_remaining,nanite_remaining,plasma_remaining,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+($9 * interval '1 day'))
     ON CONFLICT(source_type,source_id) DO NOTHING RETURNING *`,
    [sourceType, sourceId, planetId, Number(systemX), Number(systemY), safeMetal, safeNanite, safePlasma, expiresDays]
  );
  return result.rows[0] || null;
}

export async function listNearbyWreckage(userId, radius = 20) {
  const safeRadius = Math.max(1, Math.min(40, Number(radius) || 20));
  const home = await pool.query(
    `SELECT p.system_x,p.system_y FROM empires e JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'`, [userId]
  );
  if (!home.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  const { system_x: x, system_y: y } = home.rows[0];
  const result = await pool.query(
    `SELECT w.id,w.source_type,w.planet_id,w.system_x,w.system_y,w.metal_remaining,w.nanite_remaining,w.plasma_remaining,
            w.reserved_metal,w.reserved_nanite,w.reserved_plasma,w.created_at,w.expires_at,
            abs(w.system_x-$1)+abs(w.system_y-$2) AS distance,
            (w.metal_remaining+w.nanite_remaining+w.plasma_remaining) AS available_total
       FROM wreckage_fields w
      WHERE w.status='active' AND w.expires_at>now()
        AND abs(w.system_x-$1)+abs(w.system_y-$2)<=$3
        AND (w.metal_remaining+w.nanite_remaining+w.plasma_remaining)>0
      ORDER BY distance,w.created_at DESC LIMIT 200`, [x, y, safeRadius]
  );
  return result.rows;
}

export async function listMySalvageMissions(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT m.id,m.origin_planet_id,m.wreckage_id,m.ship_manifest,m.reserved_metal,m.reserved_nanite,m.reserved_plasma,
            m.fuel_cost,m.distance,m.flight_seconds,m.completes_at,m.status,m.outcome,m.started_at,m.resolved_at,
            w.system_x,w.system_y,w.source_type
       FROM wreckage_salvage_missions m JOIN wreckage_fields w ON w.id=m.wreckage_id
      WHERE m.owner_user_id=$1 ORDER BY m.created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function startSalvageMission(userId, input, idempotencyHeader) {
  const planetId = validateUUID(input?.originPlanetId, 'originPlanetId');
  const wreckageId = validateUUID(input?.wreckageId, 'wreckageId');
  const key = validateIdempotency(idempotencyHeader);
  const validated = validateFleetManifest(input?.ships);
  if (validated.total > MAX_SALVAGE_FLEET) throw new HttpError(400, 'SALVAGE_FLEET_TOO_LARGE', `A salvage fleet may contain at most ${MAX_SALVAGE_FLEET} ships.`);
  if ((validated.manifest.wayfarer || 0) < 1) throw new HttpError(400, 'WAYFARER_REQUIRED', 'At least one Wayfarer is required to operate salvage equipment.');
  const manifest = canonicalManifest(validated.manifest);
  const hash = requestHash(planetId, wreckageId, manifest);

  return withTransaction(async (client) => {
    const empireResult = await client.query('SELECT id FROM empires WHERE user_id=$1 AND owner_type=\'player\' FOR NO KEY UPDATE', [userId]);
    if (!empireResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empireId = empireResult.rows[0].id;
    const replay = await client.query('SELECT * FROM wreckage_salvage_missions WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== hash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different salvage request.');
      return { replayed: true, mission: replay.rows[0] };
    }
    const active = await client.query("SELECT count(*)::int AS count FROM wreckage_salvage_missions WHERE owner_empire_id=$1 AND status='active'", [empireId]);
    if (Number(active.rows[0].count) >= MAX_ACTIVE_SALVAGE) throw new HttpError(409, 'SALVAGE_LIMIT', `At most ${MAX_ACTIVE_SALVAGE} salvage missions may be active.`);

    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.id=$2 AND e.user_id=$3 FOR UPDATE OF p`, [planetId, empireId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const wreckageResult = await client.query("SELECT * FROM wreckage_fields WHERE id=$1 AND status='active' AND expires_at>now() FOR UPDATE", [wreckageId]);
    if (!wreckageResult.rowCount) throw new HttpError(404, 'WRECKAGE_UNAVAILABLE', 'This wreckage field is no longer available.');
    const field = wreckageResult.rows[0];
    const distance = Math.abs(Number(planet.system_x) - Number(field.system_x)) + Math.abs(Number(planet.system_y) - Number(field.system_y));
    if (distance > 40) throw new HttpError(400, 'WRECKAGE_OUT_OF_RANGE', 'Wreckage is beyond the 40-step salvage range.');
    const travel = calculateFleetTravel(distance, manifest);
    const flightSeconds = travel.flightSeconds;
    const fuelCost = travel.fuelCost * 2;
    const cargoCapacity = Object.entries(manifest).reduce((sum, [shipKey, qty]) => sum + (COMBAT_SHIPS[shipKey]?.cargo || 0) * qty, 0);
    const reservation = planSalvageReservation({
      availableMetal: field.metal_remaining,
      availableNanite: field.nanite_remaining,
      availablePlasma: field.plasma_remaining,
      cargoCapacity
    });
    if (reservation.total <= 0) throw new HttpError(409, 'WRECKAGE_EMPTY', 'This field has no unreserved salvage remaining.');
    if (Number(planet.plasma) < fuelCost) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for the round trip.', { fuelCost });

    const inventoryResult = await client.query(
      `SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=ANY($3::text[]) FOR UPDATE`,
      [empireId, planetId, Object.keys(manifest)]
    );
    const inventory = Object.fromEntries(inventoryResult.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      if ((inventory[shipKey] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${shipKey} ships.`, { available: inventory[shipKey] || 0, requested: quantity });
    }
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [empireId, planetId, shipKey, quantity]);
    }
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [planetId, fuelCost]);
    await client.query(
      `UPDATE wreckage_fields SET metal_remaining=metal_remaining-$2,nanite_remaining=nanite_remaining-$3,plasma_remaining=plasma_remaining-$4,
          reserved_metal=reserved_metal+$2,reserved_nanite=reserved_nanite+$3,reserved_plasma=reserved_plasma+$4,updated_at=now() WHERE id=$1`,
      [wreckageId, reservation.metal, reservation.nanite, reservation.plasma]
    );
    const operationSeconds = 180;
    const durationSeconds = flightSeconds * 2 + operationSeconds;
    const mission = await client.query(
      `INSERT INTO wreckage_salvage_missions(owner_user_id,owner_empire_id,origin_planet_id,wreckage_id,ship_manifest,
          reserved_metal,reserved_nanite,reserved_plasma,cargo_capacity,fuel_cost,distance,flight_seconds,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,now()+($13 * interval '1 second'),$14,$15)
       RETURNING *`,
      [userId, empireId, planetId, wreckageId, JSON.stringify(manifest), reservation.metal, reservation.nanite, reservation.plasma,
        cargoCapacity, fuelCost, Math.max(1, distance), flightSeconds, durationSeconds, key, hash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'wreckage.salvage.started','wreckage_salvage_mission',$2,$3::jsonb)`,
      [userId, mission.rows[0].id, JSON.stringify({ wreckageId, ships: manifest, reserved: reservation, fuelCost, durationSeconds })]
    );
    return { replayed: false, mission: mission.rows[0], reservation, fuelCost, durationSeconds };
  });
}

async function addShips(client, empireId, planetId, manifest) {
  for (const [shipKey, raw] of Object.entries(manifest || {})) {
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    if (!quantity) continue;
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, shipKey, quantity]
    );
  }
}

export async function processDueSalvageMissions(client, batchSize = 25, { logger = console } = {}) {
  const due = await client.query(
    `SELECT * FROM wreckage_salvage_missions WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const mission of due.rows) {
    // Each mission runs in its own savepoint: one that fails is rolled back and retried next cycle, while every
    // other due mission is still resolved.
    const result = await withSavepoint(client, () => resolveSalvageMission(client, mission));
    if (!result.ok) logger.error?.(`[worker] salvage_mission ${mission.id} failed:`, result.error?.message || result.error);
  }
  return due.rowCount;
}

async function resolveSalvageMission(client, mission) {
  const originResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [mission.origin_planet_id]);
  const wreckageResult = await client.query('SELECT * FROM wreckage_fields WHERE id=$1 FOR UPDATE', [mission.wreckage_id]);
  if (!originResult.rowCount || !wreckageResult.rowCount) {
    if (wreckageResult.rowCount) {
      await client.query(
        `UPDATE wreckage_fields SET reserved_metal=GREATEST(0,reserved_metal-$2),reserved_nanite=GREATEST(0,reserved_nanite-$3),
           reserved_plasma=GREATEST(0,reserved_plasma-$4),metal_remaining=metal_remaining+$2,nanite_remaining=nanite_remaining+$3,
           plasma_remaining=plasma_remaining+$4,updated_at=now() WHERE id=$1`,
        [mission.wreckage_id, mission.reserved_metal, mission.reserved_nanite, mission.reserved_plasma]
      );
    }
    await client.query("UPDATE wreckage_salvage_missions SET status='failed',resolved_at=now(),outcome=$2::jsonb,updated_at=now() WHERE id=$1", [mission.id, JSON.stringify({ reason: 'origin_or_field_missing' })]);
    return;
  }
  const origin = (await settlePlanetEconomy(client, originResult.rows[0])).planet;
  const field = wreckageResult.rows[0];
  await addShips(client, mission.owner_empire_id, mission.origin_planet_id, mission.ship_manifest);
  const cargo = { metal: Number(mission.reserved_metal), nanite: Number(mission.reserved_nanite), plasma: Number(mission.reserved_plasma || 0), data: 0 };
  const applied = applyResourceGrant(origin, cargo);
  await client.query(
    'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
    [origin.id, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
  );
  await client.query(
    `UPDATE wreckage_fields SET reserved_metal=GREATEST(0,reserved_metal-$2),reserved_nanite=GREATEST(0,reserved_nanite-$3),
       reserved_plasma=GREATEST(0,reserved_plasma-$4),
       status=CASE WHEN metal_remaining+nanite_remaining+plasma_remaining+GREATEST(0,reserved_metal-$2)+GREATEST(0,reserved_nanite-$3)+GREATEST(0,reserved_plasma-$4)=0 THEN 'depleted' ELSE status END,
       updated_at=now() WHERE id=$1`,
    [field.id, mission.reserved_metal, mission.reserved_nanite, mission.reserved_plasma]
  );
  const overflow = { metal: applied.overflow.metal, nanite: applied.overflow.nanite, plasma: applied.overflow.plasma };
  if (overflow.metal + overflow.nanite + overflow.plasma > 0) {
    await client.query(
      `INSERT INTO wreckage_salvage_claims(mission_id,user_id,preferred_planet_id,metal,nanite,plasma)
       VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(mission_id) DO NOTHING`,
      [mission.id, mission.owner_user_id, origin.id, overflow.metal, overflow.nanite, overflow.plasma]
    );
  }
  const outcome = { recovered: cargo, overflow, shipsReturned: mission.ship_manifest, sourceType: field.source_type };
  await client.query(
    `UPDATE wreckage_salvage_missions SET status='completed',outcome=$2::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1 AND status='active'`,
    [mission.id, JSON.stringify(outcome)]
  );
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
     VALUES($1,'wreckage_salvaged','Salvage fleet returned',$2,$3::jsonb)`,
    [mission.owner_user_id, overflow.metal + overflow.nanite + overflow.plasma > 0 ? 'Your salvage fleet returned. Some materials are waiting in a storage claim.' : 'Your salvage fleet returned with recovered materials.', JSON.stringify({ missionId: mission.id, wreckageId: field.id, outcome })]
  );
  await client.query(
    `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
     VALUES($1,'wreckage.salvage.completed','wreckage_salvage_mission',$2,$3::jsonb)`,
    [mission.owner_user_id, mission.id, JSON.stringify(outcome)]
  );
}

export async function expireWreckageFields(client, batchSize = 100) {
  const result = await client.query(
    `WITH due AS (
       SELECT id FROM wreckage_fields
        WHERE status='active' AND expires_at<=now() AND reserved_metal=0 AND reserved_nanite=0 AND reserved_plasma=0
        ORDER BY expires_at LIMIT $1 FOR UPDATE SKIP LOCKED
     )
     UPDATE wreckage_fields w SET metal_remaining=0,nanite_remaining=0,plasma_remaining=0,status='expired',updated_at=now()
       FROM due WHERE w.id=due.id RETURNING w.id`, [Math.max(1, Math.min(500, batchSize))]
  );
  return result.rowCount;
}

export async function listSalvageClaims(userId) {
  const result = await pool.query(
    `SELECT id,mission_id,preferred_planet_id,metal,nanite,plasma,created_at FROM wreckage_salvage_claims
      WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export async function claimSalvageRewards(userId, claimIdInput, planetIdInput) {
  const claimId = validateUUID(claimIdInput, 'claimId');
  const planetId = validateUUID(planetIdInput, 'planetId');
  return withTransaction(async (client) => {
    const claimResult = await client.query('SELECT * FROM wreckage_salvage_claims WHERE id=$1 AND user_id=$2 AND claimed_at IS NULL FOR UPDATE', [claimId, userId]);
    if (!claimResult.rowCount) throw new HttpError(404, 'SALVAGE_CLAIM_NOT_FOUND', 'Salvage claim not found.');
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const claim = claimResult.rows[0];
    const applied = applyResourceGrant(planet, { metal: claim.metal, nanite: claim.nanite, plasma: claim.plasma, data: 0 });
    const moved = { metal: Number(claim.metal) - Number(applied.overflow.metal), nanite: Number(claim.nanite) - Number(applied.overflow.nanite), plasma: Number(claim.plasma) - Number(applied.overflow.plasma) };
    if (moved.metal + moved.nanite + moved.plasma <= 0) throw new HttpError(409, 'STORAGE_FULL', 'No salvage fits. Upgrade the Storage Sphere or choose another planet.');
    await client.query('UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1', [planet.id, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]);
    const remaining = applied.overflow.metal + applied.overflow.nanite + applied.overflow.plasma;
    await client.query(
      `UPDATE wreckage_salvage_claims SET preferred_planet_id=$2,metal=$3,nanite=$4,plasma=$5,claimed_at=CASE WHEN $6=0 THEN now() ELSE NULL END WHERE id=$1`,
      [claimId, planet.id, applied.overflow.metal, applied.overflow.nanite, applied.overflow.plasma, remaining]
    );
    return { claimId, moved, remaining: { metal: applied.overflow.metal, nanite: applied.overflow.nanite, plasma: applied.overflow.plasma }, completed: remaining === 0 };
  });
}
