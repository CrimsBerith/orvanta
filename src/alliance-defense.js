import { createHash } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { COMBAT_SHIPS, calculateFleetTravel, validateFleetManifest } from './combat-engine.js';
import { inPeace } from './peace-mode.js';
import { settlePlanetEconomy } from './game.js';
import { runIsolated } from './savepoint.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SUPPORT_SHIPS = 100;
const MAX_ACTIVE_DEPLOYMENTS = 3;

function validateUUID(value, field) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid.`);
  return value;
}

function validateIdempotency(value) {
  const key = String(value || '').trim();
  if (key.length < 8 || key.length > 120 || !/^[a-zA-Z0-9._:-]+$/.test(key)) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key header.');
  return key;
}

export async function deployAllianceDefense(userId, input, idempotencyHeader) {
  const hostPlanetId = validateUUID(input?.hostPlanetId, 'hostPlanetId');
  const originPlanetId = validateUUID(input?.originPlanetId, 'originPlanetId');
  if (hostPlanetId === originPlanetId) throw new HttpError(400, 'SAME_PLANET', 'Choose an ally planet as the host.');
  const key = validateIdempotency(idempotencyHeader);
  const validated = validateFleetManifest(input?.ships);
  if (validated.total > MAX_SUPPORT_SHIPS) throw new HttpError(400, 'SUPPORT_FLEET_TOO_LARGE', `Alliance support is limited to ${MAX_SUPPORT_SHIPS} ships.`);
  const manifest = Object.fromEntries(Object.entries(validated.manifest).sort(([a], [b]) => a.localeCompare(b)));
  const requestHash = createHash('sha256').update(JSON.stringify({ hostPlanetId, originPlanetId, ships: manifest })).digest('hex');

  return withTransaction(async (client) => {
    const donorResult = await client.query(`SELECT id,user_id,name,peace_since FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE`, [userId]);
    if (!donorResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const donor = donorResult.rows[0];
    const replay = await client.query(
      `SELECT * FROM alliance_defense_deployments WHERE donor_user_id=$1 AND idempotency_key=$2`, [userId, key]
    );
    if (replay.rowCount) {
      const previous = replay.rows[0];
      if (previous.request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different support deployment.');
      return { replayed: true, deployment: previous };
    }
    // Finding D28: peace mode takes an empire out of PvP, so its fleets cannot reinforce an ally's war either.
    if (inPeace(donor.peace_since)) throw new HttpError(409, 'PEACE_MODE', 'Defense support is closed in peace mode. Leave peace mode to send ships.');
    const member = await client.query(
      `SELECT alliance_id FROM alliance_members WHERE user_id=$1 FOR UPDATE`, [userId]
    );
    if (!member.rowCount) throw new HttpError(409, 'ALLIANCE_REQUIRED', 'Join an alliance before sending defense support.');
    const allianceId = member.rows[0].alliance_id;
    const host = await client.query(
      `SELECT p.id AS planet_id,p.empire_id,e.user_id AS host_user_id,e.name AS host_empire_name
         FROM planets p JOIN empires e ON e.id=p.empire_id
         JOIN alliance_members hm ON hm.user_id=e.user_id AND hm.alliance_id=$3
        WHERE p.id=$1 AND e.owner_type='player' AND e.user_id<>$2`, [hostPlanetId, userId, allianceId]
    );
    if (!host.rowCount) throw new HttpError(404, 'ALLY_PLANET_NOT_FOUND', 'Choose a planet belonging to another member of your alliance.');
    const originAndHost = await client.query(
      `SELECT p.* FROM planets p WHERE p.id=ANY($1::uuid[]) ORDER BY p.id FOR UPDATE`, [[originPlanetId, hostPlanetId]]
    );
    const planetMap = new Map(originAndHost.rows.map((row) => [row.id, row]));
    const target = planetMap.get(hostPlanetId);
    if (!planetMap.has(originPlanetId) || planetMap.get(originPlanetId).empire_id !== donor.id) throw new HttpError(404, 'ORIGIN_PLANET_NOT_FOUND', 'Origin planet is not yours.');
    if (!target || target.empire_id !== host.rows[0].empire_id) throw new HttpError(404, 'HOST_PLANET_NOT_FOUND', 'Ally planet is unavailable.');
    // Settle the locked origin before the fuel check and before ships leave: the plasma check then sees what the planet
    // holds now, and production and upkeep up to now are earned with the ships still docked (settlePlanetEconomy).
    const origin = (await settlePlanetEconomy(client, planetMap.get(originPlanetId))).planet;
    const active = await client.query(
      `SELECT count(*)::int AS count FROM alliance_defense_deployments WHERE donor_user_id=$1 AND status IN ('outbound','active','returning')`, [userId]
    );
    if (Number(active.rows[0].count) >= MAX_ACTIVE_DEPLOYMENTS) throw new HttpError(409, 'SUPPORT_DEPLOYMENT_LIMIT', `You may maintain at most ${MAX_ACTIVE_DEPLOYMENTS} defense deployments.`);
    const existing = await client.query(
      `SELECT id FROM alliance_defense_deployments WHERE origin_planet_id=$1 AND host_planet_id=$2 AND status IN ('outbound','active','returning')`,
      [originPlanetId, hostPlanetId]
    );
    if (existing.rowCount) throw new HttpError(409, 'SUPPORT_ALREADY_DEPLOYED', 'This origin planet already supports that ally planet.');

    const distance = Math.abs(Number(origin.system_x) - Number(target.system_x)) + Math.abs(Number(origin.system_y) - Number(target.system_y));
    if (distance > 40) throw new HttpError(400, 'ALLY_OUT_OF_RANGE', 'The ally planet is beyond support range.');
    const travel = calculateFleetTravel(distance, manifest);
    const roundTripFuel = travel.fuelCost * 2;
    if (Number(origin.plasma) < roundTripFuel) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for deployment and return.', { required: roundTripFuel });
    const shipsResult = await client.query(
      `SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=ANY($3::text[]) FOR UPDATE`,
      [donor.id, originPlanetId, Object.keys(manifest)]
    );
    const inventory = Object.fromEntries(shipsResult.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      if ((inventory[shipKey] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${COMBAT_SHIPS[shipKey].name}.`, { available: inventory[shipKey] || 0, requested: quantity });
    }
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [donor.id, originPlanetId, shipKey, quantity]);
    }
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [originPlanetId, roundTripFuel]);
    const created = await client.query(
      `INSERT INTO alliance_defense_deployments(alliance_id,donor_user_id,donor_empire_id,host_user_id,host_empire_id,
          host_planet_id,origin_planet_id,ships_remaining,fuel_cost,return_seconds,arrives_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,now()+($11 * interval '1 second'),$12,$13) RETURNING *`,
      [allianceId, userId, donor.id, host.rows[0].host_user_id, host.rows[0].empire_id, hostPlanetId, originPlanetId,
        JSON.stringify(manifest), roundTripFuel, travel.flightSeconds, travel.flightSeconds, key, requestHash]
    );
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       VALUES($1,'alliance_support_inbound','Alliance defense fleet inbound',$2,$3::jsonb)`,
      [host.rows[0].host_user_id, `${donor.name} has dispatched a defense fleet to ${host.rows[0].host_empire_name}.`, JSON.stringify({ deploymentId: created.rows[0].id, eta: created.rows[0].arrives_at, ships: manifest })]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'alliance.defense.deployed','alliance_defense_deployment',$2,$3::jsonb)`,
      [userId, created.rows[0].id, JSON.stringify({ hostPlanetId, ships: manifest, roundTripFuel })]
    );
    return { replayed: false, deployment: created.rows[0], distance, arrivalSeconds: travel.flightSeconds, roundTripFuel };
  });
}

export async function listEligibleAllianceDefensePlanets(userId) {
  const membership = await pool.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
  if (!membership.rowCount) return { planets: [] };
  const result = await pool.query(
    `SELECT p.id AS planet_id,p.name AS planet_name,p.system_x,p.system_y,p.planet_slot,
            e.id AS empire_id,e.name AS empire_name,u.username,COALESCE(pp.display_name,u.username) AS display_name
       FROM alliance_members m
       JOIN empires e ON e.user_id=m.user_id AND e.owner_type='player'
       JOIN users u ON u.id=e.user_id AND u.status='active'
       JOIN planets p ON p.empire_id=e.id
       LEFT JOIN player_profiles pp ON pp.user_id=u.id
      WHERE m.alliance_id=$1 AND m.user_id<>$2
      ORDER BY lower(COALESCE(pp.display_name,u.username)),p.planet_slot
      LIMIT 100`, [membership.rows[0].alliance_id, userId]
  );
  return { planets: result.rows };
}

export async function listAllianceDefenseDeployments(userId) {
  const result = await pool.query(
    `SELECT d.id,d.alliance_id,d.donor_user_id,d.donor_empire_id,d.host_user_id,d.host_empire_id,d.host_planet_id,
            d.origin_planet_id,d.ships_remaining,d.fuel_cost,d.arrives_at,d.return_at,d.return_seconds,d.status,d.created_at,
            de.name AS donor_empire_name,he.name AS host_empire_name,hp.name AS host_planet_name,op.name AS origin_planet_name
       FROM alliance_defense_deployments d
       JOIN empires de ON de.id=d.donor_empire_id JOIN empires he ON he.id=d.host_empire_id
       JOIN planets hp ON hp.id=d.host_planet_id JOIN planets op ON op.id=d.origin_planet_id
      WHERE d.donor_user_id=$1 OR d.host_user_id=$1
      ORDER BY d.created_at DESC LIMIT 100`, [userId]
  );
  return result.rows;
}

export async function recallAllianceDefense(userId, deploymentIdInput) {
  const deploymentId = validateUUID(deploymentIdInput, 'deploymentId');
  return withTransaction(async (client) => {
    const result = await client.query(
      `SELECT * FROM alliance_defense_deployments WHERE id=$1 AND donor_user_id=$2 FOR UPDATE`, [deploymentId, userId]
    );
    if (!result.rowCount) throw new HttpError(404, 'DEPLOYMENT_NOT_FOUND', 'Defense deployment not found.');
    const deployment = result.rows[0];
    if (deployment.status !== 'active') throw new HttpError(409, 'DEPLOYMENT_NOT_ACTIVE', 'Only an arrived defense deployment can be recalled.');
    const updated = await client.query(
      `UPDATE alliance_defense_deployments SET status='returning',return_at=now()+(return_seconds * interval '1 second'),updated_at=now()
        WHERE id=$1 RETURNING *`, [deploymentId]
    );
    return { deployment: updated.rows[0], returnSeconds: Number(deployment.return_seconds) };
  });
}

async function addShips(client, empireId, planetId, ships) {
  for (const [shipKey, raw] of Object.entries(ships || {})) {
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    if (!quantity) continue;
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, shipKey, quantity]
    );
  }
}

export async function processDueAllianceDefenseDeployments(client, batchSize = 30, { logger = console, guard } = {}) {
  // Plan item Y3: each deployment below runs in its own savepoint, so one that fails is retried next cycle.
  // If either member leaves or changes alliance while a support fleet is stationed,
  // recall it on the next worker tick. A stationed fleet never becomes ownerless.
  const invalidActive = await client.query(
    `SELECT d.* FROM alliance_defense_deployments d
      WHERE d.status='active'
        AND (NOT EXISTS (SELECT 1 FROM alliance_members m WHERE m.alliance_id=d.alliance_id AND m.user_id=d.donor_user_id)
          OR NOT EXISTS (SELECT 1 FROM alliance_members m WHERE m.alliance_id=d.alliance_id AND m.user_id=d.host_user_id))
      ORDER BY d.updated_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const deployment of invalidActive.rows) {
    await runIsolated(client, `alliance_defense_recall ${deployment.id}`, async () => {
      await client.query(
        `UPDATE alliance_defense_deployments SET status='returning',return_at=now()+(return_seconds * interval '1 second'),updated_at=now() WHERE id=$1`,
        [deployment.id]
      );
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         VALUES($1,'alliance_support_recalled','Alliance support is returning','The alliance relationship changed, so your stationed fleet is returning home.',$2::jsonb)`,
        [deployment.donor_user_id, JSON.stringify({ deploymentId: deployment.id, hostUserId: deployment.host_user_id })]
      );
    }, { logger, guard });
  }

  const arriving = await client.query(
    `SELECT * FROM alliance_defense_deployments WHERE status='outbound' AND arrives_at<=now()
      ORDER BY arrives_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const deployment of arriving.rows) {
    await runIsolated(client, `alliance_defense_arrival ${deployment.id}`, async () => {
      const members = await client.query(
        `SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1 AND user_id=ANY($2::uuid[])`,
        [deployment.alliance_id, [deployment.donor_user_id, deployment.host_user_id]]
      );
      if (Number(members.rows[0].count) !== 2) {
        await client.query(
          `UPDATE alliance_defense_deployments SET status='returning',return_at=now()+(return_seconds * interval '1 second'),updated_at=now() WHERE id=$1`,
          [deployment.id]
        );
        // The donor learns why the fleet turned back, as it does when a stationed fleet is recalled above.
        await client.query(
          `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
           VALUES($1,'alliance_support_recalled','Alliance support is returning','The alliance relationship changed before arrival, so your fleet is returning home.',$2::jsonb)`,
          [deployment.donor_user_id, JSON.stringify({ deploymentId: deployment.id, hostUserId: deployment.host_user_id })]
        );
        return;
      }
      await client.query("UPDATE alliance_defense_deployments SET status='active',updated_at=now() WHERE id=$1", [deployment.id]);
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         VALUES($1,'alliance_support_arrived','Alliance defense fleet arrived','An allied defense fleet is now stationed at your planet.',$2::jsonb)`,
        [deployment.host_user_id, JSON.stringify({ deploymentId: deployment.id, hostPlanetId: deployment.host_planet_id })]
      );
    }, { logger, guard });
  }

  const returning = await client.query(
    `SELECT * FROM alliance_defense_deployments WHERE status='returning' AND return_at<=now()
      ORDER BY return_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const deployment of returning.rows) {
    await runIsolated(client, `alliance_defense_return ${deployment.id}`, async () => {
      const origin = await client.query('SELECT id FROM planets WHERE id=$1 FOR UPDATE', [deployment.origin_planet_id]);
      if (origin.rowCount) await addShips(client, deployment.donor_empire_id, deployment.origin_planet_id, deployment.ships_remaining);
      await client.query("UPDATE alliance_defense_deployments SET status='returned',updated_at=now() WHERE id=$1", [deployment.id]);
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         VALUES($1,'alliance_support_returned','Alliance defense fleet returned','Your surviving allied defense ships have returned to their origin planet.',$2::jsonb)`,
        [deployment.donor_user_id, JSON.stringify({ deploymentId: deployment.id, ships: deployment.ships_remaining })]
      );
    }, { logger, guard });
  }
  return arriving.rowCount + returning.rowCount;
}
