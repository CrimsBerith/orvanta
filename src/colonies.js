// Plan item B4: colonies. A Seed Ark flies to a free slot and founds a colony there; each colony has a role
// that steers its production and can be changed after a short wait.
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { STARTING_BUILDINGS } from './catalog.js';
import { astrophysicsColonyRights, canColonizeSlot, generatePlanetProfile, SYSTEM_SLOTS } from './planet-fields.js';
import { calculateFleetTravel } from './combat-engine.js';
import { settlePlanetEconomy } from './game.js';
import { EVENT_HOURS, colonyRightsForLevel, empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { integerField, stringField, uuidField } from './validation.js';
import {
  COLONY_ROLES, FIRST_WEEK_FLIGHT_CAP_SECONDS, colonyPlanetType, isFirstWeek, roleChangeSeconds
} from './colony-rules.js';

export const MAX_COLONY_SLOT = SYSTEM_SLOTS;
const SEED_ARK = 'seed_ark';

function roleField(value) {
  if (typeof value !== 'string' || !Object.hasOwn(COLONY_ROLES, value)) {
    throw new HttpError(400, 'INVALID_COLONY_ROLE', `role must be one of: ${Object.keys(COLONY_ROLES).join(', ')}.`);
  }
  return value;
}

/** Colonies held plus Seed Arks in flight, against the empire's colony rights. */
export async function colonyRightsUsage(client, empire) {
  const held = await client.query(
    'SELECT count(*)::int AS count FROM planets WHERE empire_id=$1 AND id IS DISTINCT FROM $2', [empire.id, empire.home_planet_id]
  );
  const flying = await client.query("SELECT count(*)::int AS count FROM colony_missions WHERE empire_id=$1 AND status='outbound'", [empire.id]);
  const astronomy = await client.query(
    "SELECT level FROM technologies WHERE empire_id=$1 AND technology_key='astrophysics'", [empire.id]
  );
  const astrophysicsLevel = Number(astronomy.rows[0]?.level || 0);
  const astrophysicsRights = astrophysicsColonyRights(astrophysicsLevel);
  const empireBonusRights = Math.max(0, colonyRightsForLevel(Number(empire.empire_level || 1)) - 1);
  return {
    used: held.rows[0].count + flying.rows[0].count,
    total: astrophysicsRights + empireBonusRights,
    astrophysicsLevel,
    astrophysicsRights,
    empireBonusRights
  };
}

/** The flight a Seed Ark makes over a distance. In an account's first week it takes at most 30 minutes. */
export function seedArkFlight(distance, accountCreatedAt, now = new Date()) {
  const travel = calculateFleetTravel(distance, { [SEED_ARK]: 1 });
  const flightSeconds = isFirstWeek(accountCreatedAt, now) ? Math.min(travel.flightSeconds, FIRST_WEEK_FLIGHT_CAP_SECONDS) : travel.flightSeconds;
  return { distance: travel.distance, flightSeconds, fuelCost: travel.fuelCost };
}

export async function launchColony(userId, input = {}) {
  const originPlanetId = uuidField(input.originPlanetId, 'originPlanetId');
  const systemX = integerField(input.systemX, 'systemX', { min: 0, max: 1_000_000 });
  const systemY = integerField(input.systemY, 'systemY', { min: 0, max: 1_000_000 });
  const slot = integerField(input.slot, 'slot', { min: 1, max: MAX_COLONY_SLOT });
  const name = stringField(input.name, 'name', { min: 2, max: 32 });
  const role = roleField(input.role);
  return withTransaction(async (client) => {
    const empireResult = await client.query("SELECT * FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE", [userId]);
    if (!empireResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    const empire = empireResult.rows[0];
    const usage = await colonyRightsUsage(client, empire);
    if (usage.total < 1 || usage.used >= usage.total) {
      throw new HttpError(409, 'COLONY_LIMIT_REACHED', `You have ${usage.used} of ${usage.total} colony rights in use. Astrophysics unlocks colonisation.`, usage);
    }
    if (!canColonizeSlot(slot, usage.astrophysicsLevel)) {
      throw new HttpError(409, 'ASTROPHYSICS_SLOT_LOCKED', 'Astrophysics does not yet permit colonising this orbital position.', {
        slot,
        astrophysicsLevel: usage.astrophysicsLevel,
        requiredLevel: slot >= 4 && slot <= 12 ? 1 : (slot === 3 || slot === 13 ? 4 : (slot === 2 || slot === 14 ? 6 : 8))
      });
    }
    const originResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [originPlanetId, empire.id]);
    if (!originResult.rowCount) throw new HttpError(404, 'ORIGIN_PLANET_NOT_FOUND', 'Origin planet does not belong to your empire.');
    const origin = (await settlePlanetEconomy(client, originResult.rows[0])).planet;

    // Lock the target system so two launches cannot claim the same slot.
    const system = await client.query('SELECT system_x FROM galaxy_systems WHERE system_x=$1 AND system_y=$2 FOR UPDATE', [systemX, systemY]);
    if (!system.rowCount) throw new HttpError(404, 'SYSTEM_NOT_FOUND', 'No star system at those coordinates.');
    const taken = await client.query(
      `SELECT 1 FROM planets WHERE system_x=$1 AND system_y=$2 AND planet_slot=$3
       UNION ALL SELECT 1 FROM colony_missions WHERE system_x=$1 AND system_y=$2 AND planet_slot=$3 AND status='outbound'`,
      [systemX, systemY, slot]
    );
    if (taken.rowCount) throw new HttpError(409, 'SLOT_TAKEN', 'That slot already holds a planet or an incoming Seed Ark.');

    const ark = await client.query(
      'SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3 FOR UPDATE', [empire.id, origin.id, SEED_ARK]
    );
    if (!ark.rowCount || Number(ark.rows[0].quantity) < 1) throw new HttpError(409, 'SEED_ARK_REQUIRED', 'Build a Seed Ark at the origin planet first.');

    const distance = Math.abs(systemX - Number(origin.system_x)) + Math.abs(systemY - Number(origin.system_y));
    const flight = seedArkFlight(distance, empire.created_at);
    if (Number(origin.plasma) < flight.fuelCost) {
      throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma to fuel the Seed Ark.', { required: flight.fuelCost, available: Number(origin.plasma) });
    }
    await client.query('UPDATE ship_inventory SET quantity=quantity-1,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [empire.id, origin.id, SEED_ARK]);
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [origin.id, flight.fuelCost]);
    const mission = await client.query(
      `INSERT INTO colony_missions(empire_id,origin_planet_id,system_x,system_y,planet_slot,name,role,fuel_cost,arrives_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+($9 * interval '1 second')) RETURNING *`,
      [empire.id, origin.id, systemX, systemY, slot, name, role, flight.fuelCost, flight.flightSeconds]
    );
    await client.query(
      'INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5)',
      [userId, 'colony.launched', 'colony_mission', mission.rows[0].id, JSON.stringify({ systemX, systemY, slot, role, fuelCost: flight.fuelCost })]
    );
    return { mission: mission.rows[0], flightSeconds: flight.flightSeconds, fuelCost: flight.fuelCost, rights: { used: usage.used + 1, total: usage.total } };
  });
}

/** Asks for a new role. The colony keeps producing under its old role until the change lands. */
export async function setColonyRole(userId, planetIdInput, roleInput) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const role = roleField(roleInput);
  return withTransaction(async (client) => {
    const result = await client.query(
      `SELECT p.*,e.home_planet_id,e.created_at AS empire_created_at FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!result.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = result.rows[0];
    if (planet.id === planet.home_planet_id) throw new HttpError(409, 'HOME_PLANET_HAS_NO_ROLE', 'Your home planet has no role.');
    if (planet.pending_role) throw new HttpError(409, 'ROLE_CHANGE_PENDING', 'This colony is already changing its role.', { pendingRole: planet.pending_role, roleChangeAt: planet.role_change_at });
    if (planet.colony_role === role) throw new HttpError(400, 'ROLE_UNCHANGED', 'The colony already has this role.');
    const seconds = roleChangeSeconds(planet.empire_created_at);
    const updated = await client.query(
      `UPDATE planets SET pending_role=$2,role_change_at=now()+($3 * interval '1 second') WHERE id=$1
       RETURNING id,colony_role,pending_role,role_change_at`, [planetId, role, seconds]
    );
    return { planet: updated.rows[0], changeSeconds: seconds };
  });
}

async function returnArk(client, mission, reason) {
  const origin = await client.query('SELECT id FROM planets WHERE id=$1 AND empire_id=$2', [mission.origin_planet_id, mission.empire_id]);
  if (origin.rowCount) {
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,1)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+1,updated_at=now()`,
      [mission.empire_id, mission.origin_planet_id, SEED_ARK]
    );
  }
  await client.query(
    "UPDATE colony_missions SET status='returned',outcome=$2 WHERE id=$1",
    [mission.id, JSON.stringify({ reason, arkReturned: origin.rowCount > 0 })]
  );
}

async function resolveColonyMission(client, mission) {
  // Match launchColony lock order: empire first, then the destination system.
  const empireResult = await client.query('SELECT * FROM empires WHERE id=$1 FOR NO KEY UPDATE', [mission.empire_id]);
  const empire = empireResult.rows[0];
  if (!empire) {
    // Finding D5: a mission whose empire is gone is closed, so it does not stay outbound and come up every cycle.
    await client.query("UPDATE colony_missions SET status='returned',outcome=$2 WHERE id=$1", [mission.id, JSON.stringify({ reason: 'EMPIRE_MISSING', arkReturned: false })]);
    return null;
  }
  await client.query('SELECT 1 FROM galaxy_systems WHERE system_x=$1 AND system_y=$2 FOR UPDATE', [mission.system_x, mission.system_y]);
  const taken = await client.query(
    'SELECT 1 FROM planets WHERE system_x=$1 AND system_y=$2 AND planet_slot=$3', [mission.system_x, mission.system_y, mission.planet_slot]
  );
  if (taken.rowCount) return returnArk(client, mission, 'SLOT_TAKEN');
  // This outbound mission is still included in colonyRightsUsage; it owns one reserved right until arrival.
  const usage = await colonyRightsUsage(client, empire);
  if (usage.used > usage.total || !canColonizeSlot(mission.planet_slot, usage.astrophysicsLevel)) {
    return returnArk(client, mission, 'COLONY_LIMIT_OR_ASTROPHYSICS_CHANGED');
  }

  const planetType = colonyPlanetType(mission.system_x, mission.system_y, mission.planet_slot);
  const profile = generatePlanetProfile(mission.system_x, mission.system_y, mission.planet_slot, { planetType });
  const env = profile.environment;
  const planet = await client.query(
    `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot,colony_role,diameter_km,temperature_c,
       gravity_milli_g,atmosphere_type,toxicity_index,usable_area_pct,metal_affinity_bp,nanite_affinity_bp,plasma_affinity_bp,data_affinity_bp,last_economy_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
    [empire.id, mission.name, planetType, mission.system_x, mission.system_y, mission.planet_slot, mission.role,
      profile.diameterKm, profile.temperature, env.gravityMilliG, env.atmosphereType, env.toxicityIndex, env.usableAreaPercent,
      env.resourceAffinityBp.metal, env.resourceAffinityBp.nanite, env.resourceAffinityBp.plasma, env.resourceAffinityBp.data, mission.arrives_at]
  );
  const planetId = planet.rows[0].id;
  for (const [key, level] of Object.entries(STARTING_BUILDINGS)) {
    await client.query('INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)', [planetId, key, level]);
  }
  await client.query(
    "UPDATE colony_missions SET status='founded',planet_id=$2,outcome=$3 WHERE id=$1",
    [mission.id, planetId, JSON.stringify({ reason: 'FOUNDED' })]
  );
  // A new colony is a large step on the build path (plan item C1).
  await awardEmpireXp(client, {
    empireId: empire.id, path: 'build', sourceType: 'colony', sourceId: mission.id,
    points: empireXpForHours('build', EVENT_HOURS.colony)
  });
  if (empire.user_id) {
    await client.query(
      'INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5)',
      [empire.user_id, 'colony.founded', 'planet', planetId, JSON.stringify({ missionId: mission.id, role: mission.role })]
    );
  }
  return planetId;
}

/** Worker stage: Seed Arks that have arrived found their colony, or come home if the slot was taken. */
export async function processDueColonyMissions(client, guard) {
  const due = await client.query(
    `SELECT * FROM colony_missions WHERE status='outbound' AND arrives_at<=now()
      ORDER BY arrives_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const mission of due.rows) {
    await guard.run(client, `colony_mission ${mission.id}`, () => resolveColonyMission(client, mission));
  }
}

/** Worker stage: a role change lands. Production up to the change is settled under the old role. */
export async function processDueRoleChanges(client, guard) {
  const due = await client.query(
    `SELECT * FROM planets WHERE role_change_at IS NOT NULL AND role_change_at<=now()
      ORDER BY role_change_at LIMIT 100 FOR UPDATE SKIP LOCKED`
  );
  for (const planet of due.rows) {
    await guard.run(client, `role_change ${planet.id}`, async () => {
      await settlePlanetEconomy(client, planet, { until: planet.role_change_at });
      await client.query(
        'UPDATE planets SET colony_role=pending_role,pending_role=NULL,role_change_at=NULL WHERE id=$1 AND pending_role IS NOT NULL', [planet.id]
      );
    });
  }
}

export async function listColonyMissions(client, empireId) {
  const result = await client.query(
    `SELECT id,origin_planet_id,system_x,system_y,planet_slot,name,role,fuel_cost,status,planet_id,launched_at,arrives_at,outcome
       FROM colony_missions WHERE empire_id=$1 ORDER BY created_at DESC LIMIT 20`, [empireId]
  );
  return result.rows;
}
