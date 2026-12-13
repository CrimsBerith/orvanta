import { randomInt } from 'node:crypto';
import { config } from './config.js';
import { withTransaction, pool } from './db.js';
import { BUILDINGS, EXPEDITION_TYPES, PLANET_TYPES, SHIPS, TECHNOLOGIES } from './catalog.js';
import { accrueResourcesWithBonusWindows, applyResourceGrant, buildingCost, buildingDuration, calcProductionRates, canAfford, RESOURCE_KEYS, researchCost } from './economy.js';
import { HttpError } from './errors.js';
import { welcomeTransmission } from './npc-policy.js';
import { withoutSecretFields } from './public-rows.js';
import { uuidField } from './validation.js';

const MAX_PLANETS_PER_SYSTEM = 8;
const FALLBACK_SPAWN_ATTEMPTS = 20;

function assertRequirementLevels(requirements, buildingLevels, techLevels = {}) {
  for (const [key, needed] of Object.entries(requirements || {})) {
    const actual = key in buildingLevels ? buildingLevels[key] : (techLevels[key] || 0);
    if (actual < needed) throw new HttpError(409, 'PREREQUISITE_MISSING', `Requires ${key} level ${needed}.`, { key, required: needed, actual });
  }
}

/**
 * Brings a planet's stored resources up to date. Call it, with the planet row locked, before anything that
 * spends, grants or changes production (building or technology levels); otherwise the next settlement would
 * apply today's rates and stock to the whole elapsed interval. `until` settles only up to that moment (never
 * past now), for example a construction job's completion time.
 */
export async function settlePlanetEconomy(client, planet, { until } = {}) {
  const buildingRows = await client.query('SELECT building_key, level FROM buildings WHERE planet_id = $1', [planet.id]);
  const techRows = await client.query('SELECT technology_key, level FROM technologies WHERE empire_id = $1', [planet.empire_id]);
  const bonusRows = await client.query(`SELECT (metadata->>'percent')::numeric AS percent, starts_at, expires_at FROM entitlements
    WHERE user_id = (SELECT user_id FROM empires WHERE id = $1)
    AND entitlement_key IN ('industrial_overdrive','frontier_membership')
    AND starts_at < now() AND (expires_at IS NULL OR expires_at > $2)`, [planet.empire_id, planet.last_economy_at]);
  const techLevels = Object.fromEntries(techRows.rows.map((row) => [row.technology_key, Number(row.level)]));
  // Calculate base production once; bonus time windows are applied only to the intervals they cover.
  const baseProduction = calcProductionRates({ buildings: buildingRows.rows, planetType: planet.planet_type, techLevels, activeBonuses: [] });
  const realNow = new Date();
  const untilMs = until ? new Date(until).getTime() : Number.NaN;
  const now = Number.isFinite(untilMs) && untilMs < realNow.getTime() ? new Date(untilMs) : realNow;
  const activeBonuses = bonusRows.rows
    .filter((row) => new Date(row.starts_at).getTime() <= now.getTime() && (!row.expires_at || new Date(row.expires_at).getTime() > now.getTime()))
    .map((row) => ({ percent: Number(row.percent || 0) }));
  const production = calcProductionRates({ buildings: buildingRows.rows, planetType: planet.planet_type, techLevels, activeBonuses });
  const accrued = accrueResourcesWithBonusWindows(planet, baseProduction, bonusRows.rows, now);
  const updated = await client.query(
    `UPDATE planets SET metal=$2, crystal=$3, isotope=$4, data=$5, energy_balance=$6, last_economy_at=$7, production_remainders=$8
      WHERE id=$1 RETURNING *`,
    [planet.id, accrued.metal, accrued.crystal, accrued.isotope, accrued.data, accrued.energy_balance, accrued.last_economy_at, JSON.stringify(accrued.production_remainders)]
  );
  return { planet: updated.rows[0], production };
}

export async function createEmpire(userId, input) {
  const name = String(input.name || '').trim();
  const planetType = String(input.planetType || '').toLowerCase();
  if (name.length < 2 || name.length > 32) throw new HttpError(400, 'INVALID_EMPIRE_NAME', 'Empire name must be 2–32 characters.');
  if (!PLANET_TYPES[planetType]) throw new HttpError(400, 'INVALID_PLANET_TYPE', 'Unknown starting planet type.');

  return withTransaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const existing = await client.query('SELECT id FROM empires WHERE user_id=$1', [userId]);
    if (existing.rowCount) throw new HttpError(409, 'EMPIRE_EXISTS', 'This account already has an empire.');
    const empireResult = await client.query("INSERT INTO empires(user_id,name,owner_type,public_visibility) VALUES($1,$2,'player',TRUE) RETURNING *", [userId, name]);
    const empire = empireResult.rows[0];
    let planet;
    // New empires spawn in the populated Haven Reach starter sector so they immediately see NPC civilizations.
    const candidate = await client.query(
      `SELECT gs.system_x,gs.system_y,
              COALESCE((SELECT MAX(p.planet_slot) FROM planets p WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y),0)+1 AS next_slot
         FROM galaxy_systems gs
        WHERE gs.region='starter'
          AND (SELECT count(*) FROM planets p WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y) < $1
        ORDER BY ((gs.system_x-10000)*(gs.system_x-10000) + (gs.system_y-10000)*(gs.system_y-10000)) + random()*18
        LIMIT 1 FOR UPDATE OF gs SKIP LOCKED`,
      [MAX_PLANETS_PER_SYSTEM]
    );
    if (candidate.rowCount) {
      const { system_x: x, system_y: y, next_slot: slot } = candidate.rows[0];
      const result = await client.query(
        `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot)
         VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
        [empire.id, `${name} Prime`, planetType, x, y, Number(slot)]
      );
      planet = result.rows[0];
    } else {
      // Safe fallback for a completely full starter sector; it still creates a known galaxy-system record.
      // A random system may already hold planets, so lock it and take the next free slot instead of
      // assuming slot 1, and try another system when it is full.
      for (let attempt = 0; attempt < FALLBACK_SPAWN_ATTEMPTS && !planet; attempt += 1) {
        const x = randomInt(9990, 10011);
        const y = randomInt(9990, 10011);
        await client.query(
          `INSERT INTO galaxy_systems(system_x,system_y,name,sector_name,star_class,region)
           VALUES($1,$2,$3,'Haven Reach','G','starter') ON CONFLICT(system_x,system_y) DO NOTHING`,
          [x, y, `HR-${x}-${y}`]
        );
        await client.query('SELECT 1 FROM galaxy_systems WHERE system_x=$1 AND system_y=$2 FOR UPDATE', [x, y]);
        const occupancy = await client.query(
          `SELECT count(*)::int AS planets,COALESCE(MAX(planet_slot),0)+1 AS next_slot
             FROM planets WHERE system_x=$1 AND system_y=$2`,
          [x, y]
        );
        const { planets, next_slot: slot } = occupancy.rows[0];
        if (planets >= MAX_PLANETS_PER_SYSTEM) continue;
        const result = await client.query(
          `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot)
           VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
          [empire.id, `${name} Prime`, planetType, x, y, Number(slot)]
        );
        planet = result.rows[0];
      }
      if (!planet) throw new HttpError(503, 'NO_STARTER_SYSTEM', 'No starter system has room right now. Try again shortly.');
    }
    await client.query('UPDATE empires SET home_planet_id=$2 WHERE id=$1', [empire.id, planet.id]);
    // New players receive three nearby, explicitly automated first-contact transmissions.
    const nearbyNpcs = await client.query(
      `SELECT e.id,e.name,np.archetype,p.system_x,p.system_y
         FROM empires e JOIN npc_profiles np ON np.empire_id=e.id AND np.enabled=TRUE
         JOIN planets p ON p.id=e.home_planet_id
        WHERE e.owner_type='npc'
        ORDER BY abs(p.system_x-$1)+abs(p.system_y-$2),e.name
        LIMIT 3`,
      [planet.system_x, planet.system_y]
    );
    for (const npc of nearbyNpcs.rows) {
      const message = welcomeTransmission(npc.archetype, npc.name, name);
      await client.query(
        `INSERT INTO npc_inbox_messages(player_empire_id,npc_empire_id,message_type,dedupe_key,subject,body,metadata)
         VALUES($1,$2,'welcome',$3,$4,$5,$6::jsonb)
         ON CONFLICT(player_empire_id,dedupe_key) DO NOTHING`,
        [empire.id, npc.id, `welcome:${npc.id}`, message.subject, message.body, JSON.stringify({ isNpc: true, behaviorMode: 'scripted', presentationLabel: 'NPC · SCRIPTED', archetype: npc.archetype, systemX: npc.system_x, systemY: npc.system_y })]
      );
    }
    const initialBuildings = [
      ['metal_extractor', 1], ['crystal_synthesizer', 1], ['solar_array', 2], ['research_lab', 1], ['data_archive', 0]
    ];
    for (const [key, level] of initialBuildings) {
      await client.query('INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)', [planet.id, key, level]);
    }
    await client.query(
      'INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)',
      [empire.id, planet.id, 'scout', 2]
    );
    const walletMode = config.simulatedPayments ? 'DEMO' : 'LIVE';
    const initialOrbits = walletMode === 'DEMO' ? 400 : 0;
    await client.query('INSERT INTO wallets(user_id,balance,mode) VALUES($1,$2,$3)', [userId, initialOrbits, walletMode]);
    if (initialOrbits > 0) {
      await client.query(
        `INSERT INTO wallet_ledger(user_id,delta,balance_after,entry_type,reference_type,reference_id,idempotency_key,metadata)
         VALUES($1,$2,$2,'demo_grant','system','welcome','welcome-demo-orbits','{"notice":"Demo currency; no monetary value."}'::jsonb)`,
        [userId, initialOrbits]
      );
    }
    await client.query(
      'INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,$2,$3,$4,$5)',
      [userId, 'empire.created', 'empire', empire.id, JSON.stringify({ planetType, planetId: planet.id })]
    );
    return { empire: { ...empire, home_planet_id: planet.id }, planet, wallet: { balance: initialOrbits, mode: walletMode } };
  });
}

export async function getEmpireSnapshot(userId) {
  return withTransaction(async (client) => {
    const empireResult = await client.query('SELECT * FROM empires WHERE user_id=$1', [userId]);
    if (!empireResult.rowCount) return null;
    const empire = empireResult.rows[0];
    const planetResult = await client.query('SELECT * FROM planets WHERE empire_id=$1 ORDER BY created_at FOR UPDATE', [empire.id]);
    const planets = [];
    for (const planet of planetResult.rows) {
      const settled = await settlePlanetEconomy(client, planet);
      const buildings = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1 ORDER BY building_key', [planet.id]);
      const buildingJob = await client.query("SELECT id,building_key,target_level,started_at,completes_at,status FROM building_jobs WHERE planet_id=$1 AND status='active'", [planet.id]);
      const ships = await client.query('SELECT ship_key,quantity FROM ship_inventory WHERE planet_id=$1 ORDER BY ship_key', [planet.id]);
      planets.push({
        ...settled.planet,
        buildings: buildings.rows,
        activeBuildingJob: buildingJob.rows[0] || null,
        ships: ships.rows,
        production: settled.production
      });
    }
    const technologies = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1 ORDER BY technology_key', [empire.id]);
    const researchJob = await client.query("SELECT id,technology_key,target_level,started_at,completes_at,status FROM research_jobs WHERE empire_id=$1 AND status='active'", [empire.id]);
    const expeditions = await client.query('SELECT id,mission_type,destination_code,started_at,completes_at,status,outcome FROM expeditions WHERE empire_id=$1 ORDER BY started_at DESC LIMIT 20', [empire.id]);
    const wallet = await client.query('SELECT balance,mode FROM wallets WHERE user_id=$1', [userId]);
    return { empire, planets, technologies: technologies.rows, activeResearchJob: researchJob.rows[0] || null, expeditions: expeditions.rows, wallet: wallet.rows[0] || { balance: 0, mode: 'LIVE' } };
  });
}

export async function startBuilding(userId, planetIdInput, buildingKey) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const definition = BUILDINGS[buildingKey];
  if (!definition) throw new HttpError(404, 'BUILDING_NOT_FOUND', 'Unknown building.');
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const active = await client.query("SELECT id FROM building_jobs WHERE planet_id=$1 AND status='active'", [planetId]);
    if (active.rowCount) throw new HttpError(409, 'BUILD_QUEUE_BUSY', 'This planet already has an active construction job.');
    const buildingRows = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [planetId]);
    const techRows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [planet.empire_id]);
    const levels = Object.fromEntries(buildingRows.rows.map((r) => [r.building_key, Number(r.level)]));
    const techs = Object.fromEntries(techRows.rows.map((r) => [r.technology_key, Number(r.level)]));
    assertRequirementLevels(definition.requirements, levels, techs);
    const currentLevel = levels[buildingKey] || 0;
    const targetLevel = currentLevel + 1;
    const costs = buildingCost(definition.base, targetLevel);
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const reduction = Math.min(0.50, (techs.advanced_metallurgy || 0) * 0.01);
    const seconds = buildingDuration(definition.baseSeconds, currentLevel, reduction);
    await client.query(
      `UPDATE planets SET metal=metal-$2, crystal=crystal-$3, isotope=isotope-$4, data=data-$5 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.crystal || 0, costs.isotope || 0, costs.data || 0]
    );
    const job = await client.query(
      `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,completes_at)
       VALUES($1,$2,$3,$4,now()+($5 * interval '1 second')) RETURNING *`,
      [planetId, buildingKey, targetLevel, JSON.stringify(costs), seconds]
    );
    return { job: job.rows[0], costs, durationSeconds: seconds };
  });
}

export async function startResearch(userId, planetIdInput, technologyKey) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const definition = TECHNOLOGIES[technologyKey];
  if (!definition) throw new HttpError(404, 'TECH_NOT_FOUND', 'Unknown technology.');
  return withTransaction(async (client) => {
    const empireResult = await client.query(
      `SELECT e.* FROM empires e JOIN planets p ON p.empire_id=e.id WHERE e.user_id=$1 AND p.id=$2`,
      [userId, planetId]
    );
    if (!empireResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const empire = empireResult.rows[0];
    await client.query('SELECT id FROM empires WHERE id=$1 FOR NO KEY UPDATE', [empire.id]);
    const active = await client.query("SELECT id FROM research_jobs WHERE empire_id=$1 AND status='active'", [empire.id]);
    if (active.rowCount) throw new HttpError(409, 'RESEARCH_QUEUE_BUSY', 'The research queue is busy.');
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [planetId]);
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const buildingRows = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [planetId]);
    const techRows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [empire.id]);
    const levels = Object.fromEntries(buildingRows.rows.map((r) => [r.building_key, Number(r.level)]));
    const techs = Object.fromEntries(techRows.rows.map((r) => [r.technology_key, Number(r.level)]));
    assertRequirementLevels(definition.requirements, levels, techs);
    const currentLevel = techs[technologyKey] || 0;
    const targetLevel = currentLevel + 1;
    const costs = researchCost(definition.base, targetLevel);
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const labLevel = levels.research_lab || 0;
    let durationSeconds = Math.max(30, Math.ceil(definition.baseSeconds * Math.pow(1.4, currentLevel) / (1 + labLevel * 0.10)));
    const researchArray = await client.query(
      `SELECT 1 FROM planets p
         JOIN sector_definitions sd ON p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y
         JOIN mega_projects mp ON mp.sector_key=sd.sector_key AND mp.project_type='research_array' AND mp.status='operational'
         JOIN alliance_members am ON am.alliance_id=mp.alliance_id AND am.user_id=$1
        WHERE p.id=$2 LIMIT 1`, [userId, planetId]
    );
    if (researchArray.rowCount) durationSeconds = Math.max(30, Math.ceil(durationSeconds * 0.90));
    await client.query(
      `UPDATE planets SET metal=metal-$2, crystal=crystal-$3, isotope=isotope-$4, data=data-$5 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.crystal || 0, costs.isotope || 0, costs.data || 0]
    );
    const job = await client.query(
      `INSERT INTO research_jobs(empire_id,planet_id,technology_key,target_level,costs,completes_at)
       VALUES($1,$2,$3,$4,$5,now()+($6 * interval '1 second')) RETURNING *`,
      [empire.id, planetId, technologyKey, targetLevel, JSON.stringify(costs), durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds };
  });
}

export async function startShipJob(userId, planetIdInput, shipKey, quantity) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const definition = SHIPS[shipKey];
  if (!definition) throw new HttpError(404, 'SHIP_NOT_FOUND', 'Unknown ship type.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new HttpError(400, 'INVALID_QUANTITY', 'Quantity must be 1–100.');
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`,
      [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const shipyard = await client.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='shipyard'", [planetId]);
    if (!shipyard.rowCount || Number(shipyard.rows[0].level) < 1) throw new HttpError(409, 'SHIPYARD_REQUIRED', 'Build a Shipyard first.');
    const costs = Object.fromEntries(Object.entries(definition.costs).map(([key, value]) => [key, value * quantity]));
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const jobCount = await client.query("SELECT count(*)::int AS count FROM ship_jobs WHERE planet_id=$1 AND status='active'", [planetId]);
    const empire = await client.query('SELECT id FROM empires WHERE user_id=$1', [userId]);
    if (jobCount.rows[0].count >= Math.max(1, Number(shipyard.rows[0].level))) throw new HttpError(409, 'SHIP_QUEUE_FULL', 'Shipyard production lanes are full.');
    let durationSeconds = definition.buildSeconds * quantity;
    const orbitalShipyard = await client.query(
      `SELECT 1 FROM planets p
         JOIN sector_definitions sd ON p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y
         JOIN mega_projects mp ON mp.sector_key=sd.sector_key AND mp.project_type='orbital_shipyard' AND mp.status='operational'
         JOIN alliance_members am ON am.alliance_id=mp.alliance_id AND am.user_id=$1
        WHERE p.id=$2 LIMIT 1`, [userId, planetId]
    );
    if (orbitalShipyard.rowCount) durationSeconds = Math.max(30, Math.ceil(durationSeconds * 0.90));
    await client.query(
      `UPDATE planets SET metal=metal-$2, crystal=crystal-$3, isotope=isotope-$4 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.crystal || 0, costs.isotope || 0]
    );
    const job = await client.query(
      `INSERT INTO ship_jobs(empire_id,planet_id,ship_key,quantity,costs,completes_at)
       VALUES($1,$2,$3,$4,$5,now()+($6 * interval '1 second')) RETURNING *`,
      [empire.rows[0].id, planetId, shipKey, quantity, JSON.stringify(costs), durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds };
  });
}

export async function startExpedition(userId, planetIdInput, missionType, destinationCode, shipKey = 'scout', shipCount = 1) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const mission = EXPEDITION_TYPES[missionType];
  if (!mission) throw new HttpError(400, 'INVALID_MISSION', 'Unknown expedition mission.');
  if (!['scout', 'explorer'].includes(shipKey)) throw new HttpError(400, 'INVALID_EXPEDITION_SHIP', 'This ship cannot perform exploration missions.');
  if (!Number.isInteger(shipCount) || shipCount < 1 || shipCount > 5) throw new HttpError(400, 'INVALID_SHIP_COUNT', 'Ship count must be 1–5.');
  const destination = String(destinationCode || '').trim();
  if (!/^[A-Z0-9-]{2,20}$/i.test(destination)) throw new HttpError(400, 'INVALID_DESTINATION', 'Destination code must be 2–20 letters, numbers or hyphens.');
  return withTransaction(async (client) => {
    const planet = await client.query(
      `SELECT p.*,e.id AS empire_id FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`,
      [planetId, userId]
    );
    if (!planet.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const settled = (await settlePlanetEconomy(client, planet.rows[0])).planet;
    const inv = await client.query('SELECT quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3 FOR UPDATE', [planet.rows[0].empire_id, planetId, shipKey]);
    if (!inv.rowCount || Number(inv.rows[0].quantity) < shipCount) throw new HttpError(409, 'INSUFFICIENT_SHIPS', 'Not enough exploration ships.');
    const fuel = 40 * shipCount * (missionType === 'anomaly_research' ? 2 : 1);
    if (Number(settled.isotope) < fuel) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough isotope for this expedition.', { fuel });
    await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [planet.rows[0].empire_id, planetId, shipKey, shipCount]);
    await client.query('UPDATE planets SET isotope=isotope-$2 WHERE id=$1', [planetId, fuel]);
    const seed = randomInt(1, 2_000_000_000);
    const durationSeconds = mission.seconds * (shipKey === 'explorer' ? 0.9 : 1) * (shipCount > 1 ? 0.95 : 1);
    const expedition = await client.query(
      `INSERT INTO expeditions(empire_id,planet_id,mission_type,destination_code,ship_key,ship_count,seed,completes_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,now()+($8 * interval '1 second')) RETURNING *`,
      [planet.rows[0].empire_id, planetId, missionType, destination, shipKey, shipCount, seed, Math.ceil(durationSeconds)]
    );
    return { expedition: withoutSecretFields(expedition.rows[0]), fuel, durationSeconds: Math.ceil(durationSeconds) };
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listExpeditionRewardClaims(userId) {
  const result = await pool.query(
    `SELECT id,expedition_id,preferred_planet_id,metal,crystal,isotope,data,created_at
       FROM expedition_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

const RESOURCE_CLAIM_TABLES = new Set(['expedition_reward_claims', 'npc_pve_reward_claims']);

/**
 * Move as much of a resource claim as fits into one of the player's planets; the rest stays claimable.
 * Shared by expedition and NPC reward claims, whose tables have the same resource columns.
 */
export async function claimResourceGrant(userId, claimId, planetId, { table, notFoundCode, notFoundMessage, fullMessage }) {
  if (!RESOURCE_CLAIM_TABLES.has(table)) throw new TypeError(`Unsupported claim table: ${table}`);
  if (!UUID_PATTERN.test(String(claimId || ''))) throw new HttpError(400, 'INVALID_CLAIM_ID', 'Reward claim ID is invalid.');
  if (!UUID_PATTERN.test(String(planetId || ''))) throw new HttpError(400, 'INVALID_PLANET', 'A valid planetId is required.');
  return withTransaction(async (client) => {
    const claimResult = await client.query(
      `SELECT * FROM ${table} WHERE id=$1 AND user_id=$2 AND claimed_at IS NULL FOR UPDATE`, [claimId, userId]
    );
    if (!claimResult.rowCount) throw new HttpError(404, notFoundCode, notFoundMessage);
    const claim = claimResult.rows[0];
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your own planets.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const applied = applyResourceGrant(planet, claim);
    const moved = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(claim[key]) - Number(applied.overflow[key])]));
    if (Object.values(moved).every((value) => value <= 0)) throw new HttpError(409, 'STORAGE_FULL', fullMessage);
    await client.query(
      'UPDATE planets SET metal=$2,crystal=$3,isotope=$4,data=$5 WHERE id=$1',
      [planet.id, applied.resources.metal, applied.resources.crystal, applied.resources.isotope, applied.resources.data]
    );
    const remainingTotal = Object.values(applied.overflow).reduce((sum, value) => sum + Number(value), 0);
    await client.query(
      `UPDATE ${table} SET preferred_planet_id=$2,metal=$3,crystal=$4,isotope=$5,data=$6,
              claimed_at=CASE WHEN $7=0 THEN now() ELSE NULL END
        WHERE id=$1`,
      [claimId, planet.id, applied.overflow.metal, applied.overflow.crystal, applied.overflow.isotope, applied.overflow.data, remainingTotal]
    );
    return { claimId, moved, remaining: applied.overflow, completed: remainingTotal === 0 };
  });
}

export function claimExpeditionReward(userId, claimId, planetId) {
  return claimResourceGrant(userId, claimId, planetId, {
    table: 'expedition_reward_claims',
    notFoundCode: 'EXPEDITION_REWARD_CLAIM_NOT_FOUND',
    notFoundMessage: 'Expedition reward claim not found.',
    fullMessage: 'No reward fits in this planet storage. Spend some resources or choose another planet.'
  });
}

export async function listStoreCatalog() {
  const { STORE_PRODUCTS, TOPUP_PACKAGES } = await import('./catalog.js');
  return {
    currency: 'ORBITS',
    products: Object.entries(STORE_PRODUCTS).map(([id, product]) => ({ id, ...product })),
    topups: Object.entries(TOPUP_PACKAGES).map(([id, pkg]) => ({ id, ...pkg }))
  };
}

export async function getWallet(userId) {
  const [wallet, ledger, entitlements] = await Promise.all([
    pool.query('SELECT balance,mode,updated_at FROM wallets WHERE user_id=$1', [userId]),
    pool.query('SELECT id,delta,balance_after,entry_type,reference_type,reference_id,metadata,created_at FROM wallet_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [userId]),
    pool.query('SELECT entitlement_key,quantity,starts_at,expires_at,metadata FROM entitlements WHERE user_id=$1 AND (expires_at IS NULL OR expires_at>now()) ORDER BY created_at DESC', [userId])
  ]);
  return { wallet: wallet.rows[0] || { balance: 0, mode: 'LIVE' }, ledger: ledger.rows, entitlements: entitlements.rows };
}
