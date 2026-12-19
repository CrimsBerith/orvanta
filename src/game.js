import { UPKEEP_GRACE_DAYS, netRates, planetUpkeep } from './upkeep.js';
import { applyMegaSpeedup, hasPlanetMegaBonus } from './mega-bonuses.js';
import { randomInt } from 'node:crypto';
import { config } from './config.js';
import { withTransaction, pool } from './db.js';
import { shipBuildTimeMultiplier } from './research-tree.js';
import { buildingFieldsUsed, generatePlanetProfile, planetFieldCapacity, validatePlanetBuildFields } from './planet-fields.js';
import { BUILDINGS, EXPEDITION_TYPES, PLANET_TYPES, SHIPS, STARTING_BUILDINGS, STARTING_SHIPS, TECHNOLOGIES } from './catalog.js';
import {
  accrueResourcesWithBonusWindows, applyResourceGrant, buildingCost, buildingDurationFromCost, buildingTimeReduction, researchDurationFromCost, shipProductionDuration, calcProductionRates, canAfford,
  DEFAULT_ENERGY_PRIORITY, ENERGY_CONSUMERS, expeditionDuration, expeditionFuel, missingRequirement, normalizeEnergyPriority, RESOURCE_KEYS,
  researchCost, researchDuration
} from './economy.js';
import { COLONY_ROLES } from './colony-rules.js';
import { colonyRightsUsage, listColonyMissions } from './colonies.js';
import { planQueueCancel, projectedLevels, refundOf, scheduleQueue } from './build-queue.js';
import { buildLines, empireUnlocks, queueSlots } from './empire-level.js';
import { empireProgressSummary, planetEmpireLevel } from './empire-progress.js';
import { taskBoard } from './tasks.js';
import { guideTimerCap, startGuide } from './guide-progress.js';
import { applyGuideCap } from './guide.js';
import { returnReport } from './return-report-db.js';
import { HttpError } from './errors.js';
import { welcomeTransmission } from './npc-policy.js';
import { withoutSecretFields } from './public-rows.js';
import { uuidField } from './validation.js';
import { equippedArtifactBonuses } from './artifacts-db.js';
import { empireSideTechFactors } from './science-effects.js';
import { scaleCost } from './science-engine.js';
import { reduceByBonus } from './artifacts.js';

const MAX_PLANETS_PER_SYSTEM = 15;
const FALLBACK_SPAWN_ATTEMPTS = 20;
const STARTER_SPAWN_ATTEMPTS = 5;

function assertRequirementLevels(requirements, buildingLevels, techLevels = {}) {
  const missing = missingRequirement(requirements, buildingLevels, techLevels);
  if (missing) throw new HttpError(409, 'PREREQUISITE_MISSING', `Requires ${missing.key} level ${missing.required}.`, missing);
}

/**
 * Star classes never change once a system exists, so they are kept in memory per process (plan item Y8). A system
 * missing from the galaxy table counts as a G star and is looked up again next time, since it may be added later.
 */
const STAR_CLASS_CACHE_LIMIT = 50_000;
const starClassCache = new Map();

async function starClasses(client, planets) {
  const result = new Map();
  const missing = [];
  for (const planet of planets) {
    const key = `${planet.system_x}:${planet.system_y}`;
    if (starClassCache.has(key)) result.set(key, starClassCache.get(key));
    else if (!missing.some((entry) => entry.key === key)) missing.push({ key, x: Number(planet.system_x), y: Number(planet.system_y) });
  }
  if (missing.length) {
    const rows = await client.query(
      `SELECT gs.system_x,gs.system_y,gs.star_class FROM galaxy_systems gs
         JOIN unnest($1::int[],$2::int[]) AS want(x,y) ON gs.system_x=want.x AND gs.system_y=want.y`,
      [missing.map((entry) => entry.x), missing.map((entry) => entry.y)]
    );
    for (const row of rows.rows) {
      const key = `${row.system_x}:${row.system_y}`;
      if (starClassCache.size >= STAR_CLASS_CACHE_LIMIT) starClassCache.clear();
      starClassCache.set(key, row.star_class);
      result.set(key, row.star_class);
    }
  }
  return (planet) => result.get(`${planet.system_x}:${planet.system_y}`) || 'G';
}

/** Ships counted for upkeep per planet; see upkeepFacts. One query for any number of planets of one empire. */
const UPKEEP_FACTS_SQL = `WITH owned(planet_id,ship_key,quantity) AS (
       SELECT si.planet_id,si.ship_key,si.quantity::bigint FROM ship_inventory si WHERE si.planet_id=ANY($2::uuid[]) AND si.empire_id=$1 AND si.quantity>0
       UNION ALL
       SELECT fm.origin_planet_id,s.key,s.value::bigint FROM fleet_missions fm
         CROSS JOIN LATERAL jsonb_each_text(CASE WHEN fm.status='outbound' THEN fm.ship_manifest ELSE fm.survivor_manifest END) AS s(key,value)
        WHERE fm.origin_planet_id=ANY($2::uuid[]) AND fm.owner_empire_id=$1 AND fm.status IN ('outbound','returning')
       UNION ALL
       SELECT pm.origin_planet_id,s.key,s.value::bigint FROM npc_pve_missions pm CROSS JOIN LATERAL jsonb_each_text(pm.ship_manifest) AS s(key,value)
        WHERE pm.origin_planet_id=ANY($2::uuid[]) AND pm.owner_empire_id=$1 AND pm.status='active'
       UNION ALL
       SELECT pr.origin_planet_id,s.key,s.value::bigint FROM pirate_raids pr CROSS JOIN LATERAL jsonb_each_text(pr.ship_manifest) AS s(key,value)
        WHERE pr.origin_planet_id=ANY($2::uuid[]) AND pr.owner_empire_id=$1 AND pr.status='active'
       UNION ALL
       SELECT so.origin_planet_id,s.key,s.value::bigint FROM sector_operations so CROSS JOIN LATERAL jsonb_each_text(so.ship_manifest) AS s(key,value)
        WHERE so.origin_planet_id=ANY($2::uuid[]) AND so.owner_empire_id=$1 AND so.status='active'
       UNION ALL
       SELECT tc.origin_planet_id,s.key,s.value::bigint FROM trade_convoys tc CROSS JOIN LATERAL jsonb_each_text(tc.ship_manifest) AS s(key,value)
        WHERE tc.origin_planet_id=ANY($2::uuid[]) AND tc.owner_empire_id=$1 AND tc.status='active'
       UNION ALL
       SELECT wm.origin_planet_id,s.key,s.value::bigint FROM wreckage_salvage_missions wm CROSS JOIN LATERAL jsonb_each_text(wm.ship_manifest) AS s(key,value)
        WHERE wm.origin_planet_id=ANY($2::uuid[]) AND wm.owner_empire_id=$1 AND wm.status='active'
       UNION ALL
       SELECT d.origin_planet_id,s.key,s.value::bigint FROM alliance_defense_deployments d CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(key,value)
        WHERE d.origin_planet_id=ANY($2::uuid[]) AND d.donor_empire_id=$1 AND d.status IN ('outbound','active','returning')
       UNION ALL
       SELECT x.planet_id,x.ship_key,x.ship_count::bigint FROM expeditions x WHERE x.planet_id=ANY($2::uuid[]) AND x.empire_id=$1 AND x.status='active'
       UNION ALL
       SELECT c.planet_id,c.ship_key,1 FROM empire_discovery_chains c
        WHERE c.planet_id=ANY($2::uuid[]) AND c.empire_id=$1 AND c.status='active' AND c.phase='traveling' AND c.ship_key IS NOT NULL
     )
     SELECT want.planet_id,e.created_at,e.owner_type,(SELECT count(*)::int FROM planets p WHERE p.empire_id=e.id) AS planet_count,
            COALESCE((SELECT jsonb_object_agg(ship_key,quantity) FROM (
              SELECT o.ship_key,sum(o.quantity) AS quantity FROM owned o WHERE o.planet_id=want.planet_id
               GROUP BY o.ship_key HAVING sum(o.quantity)>0) totals),'{}'::jsonb) AS ships
       FROM empires e CROSS JOIN unnest($2::uuid[]) AS want(planet_id) WHERE e.id=$1`;

/**
 * Everything settling needs to know about some planets of one empire, loaded with a fixed number of queries however
 * many planets there are (plan item Y8): buildings, technologies, star classes, paid boosts and the upkeep facts.
 * Plan item F5: ships away from a planet (an attack fleet, a contract, a raid, a convoy, a salvage run, a sector
 * operation, an alliance defense deployment, an expedition or a chain scout) cost upkeep to the planet they left
 * from, as docked ships do (finding O1).
 */
export async function loadEconomyContext(client, planets, { techLevels, productionOnly = false } = {}) {
  if (!planets.length) return { buildingsByPlanet: new Map(), techLevels: techLevels || {}, starClassOf: () => 'G', bonusRows: [], upkeepByPlanet: new Map() };
  const empireId = planets[0].empire_id;
  if (planets.some((planet) => planet.empire_id !== empireId)) throw new Error('loadEconomyContext takes planets of one empire.');
  const planetIds = planets.map((planet) => planet.id);
  const buildingRows = await client.query(
    'SELECT planet_id,building_key,level FROM buildings WHERE planet_id=ANY($1::uuid[]) ORDER BY planet_id,building_key', [planetIds]
  );
  const buildingsByPlanet = new Map(planetIds.map((id) => [id, []]));
  for (const row of buildingRows.rows) buildingsByPlanet.get(row.planet_id)?.push({ building_key: row.building_key, level: row.level });
  const levels = techLevels || await empireTechLevels(client, empireId);
  const starClassOf = await starClasses(client, planets);
  if (productionOnly) return { buildingsByPlanet, techLevels: levels, starClassOf, bonusRows: [], upkeepByPlanet: new Map() };
  // Boosts that may cover any of the planets' unsettled spans; each planet keeps those that end after its own time.
  const earliest = planets.reduce((min, planet) => (new Date(planet.last_economy_at) < min ? new Date(planet.last_economy_at) : min), new Date(planets[0].last_economy_at));
  const bonusRows = await client.query(`SELECT (metadata->>'percent')::numeric AS percent, starts_at, expires_at FROM entitlements
    WHERE user_id = (SELECT user_id FROM empires WHERE id = $1)
    AND entitlement_key IN ('industrial_overdrive','frontier_membership')
    AND starts_at < now() AND (expires_at IS NULL OR expires_at > $2)`, [empireId, earliest]);
  const upkeepRows = await client.query(UPKEEP_FACTS_SQL, [empireId, planetIds]);
  const upkeepByPlanet = new Map(upkeepRows.rows.map((row) => [row.planet_id, row]));
  return { buildingsByPlanet, techLevels: levels, starClassOf, bonusRows: bonusRows.rows, upkeepByPlanet };
}

/** What calcProductionRates needs to know about a planet, apart from paid boosts. */
function productionInputsFrom(planet, context) {
  return {
    buildings: context.buildingsByPlanet.get(planet.id) || [], planetType: planet.planet_type, techLevels: context.techLevels,
    planetSlot: planet.planet_slot, starClass: context.starClassOf(planet), energyPriority: planet.energy_priority,
    colonyRole: planet.colony_role || null, population: Number(planet.population), temperatureC: Number(planet.temperature_c ?? 30),
    planetEnvironment: {
      gravityMilliG: Number(planet.gravity_milli_g ?? 1000), atmosphereType: planet.atmosphere_type ?? 'breathable',
      toxicityIndex: Number(planet.toxicity_index ?? 0), usableAreaPercent: Number(planet.usable_area_pct ?? 100),
      resourceAffinityBp: { metal: Number(planet.metal_affinity_bp ?? 10000), nanite: Number(planet.nanite_affinity_bp ?? 10000),
        plasma: Number(planet.plasma_affinity_bp ?? 10000), data: Number(planet.data_affinity_bp ?? 10000) }
    }
  };
}

async function productionInputs(client, planet) {
  return productionInputsFrom(planet, await loadEconomyContext(client, [planet], { productionOnly: true }));
}

/** The planet's upkeep an hour (zeros in the grace week and for NPC empires) and when the grace week ends. */
function planetSinks(facts, grossRatesPerHour, now = new Date()) {
  if (!facts || facts.owner_type !== 'player') return { upkeep: planetUpkeep({ grossRatesPerHour, empireCreatedAt: null }), upkeepFromMs: Number.POSITIVE_INFINITY };
  const upkeep = planetUpkeep({ grossRatesPerHour, ships: facts.ships, planetCount: facts.planet_count, empireCreatedAt: facts.created_at, now });
  return { upkeep, upkeepFromMs: new Date(facts.created_at).getTime() + UPKEEP_GRACE_DAYS * 86_400_000 };
}

/**
 * Works out, in memory, what a planet holds at `until` (or now) from a loaded economy context. Writes nothing: the
 * empire snapshot uses it to show live stock without locking or updating planets (plan item Y8), and
 * settlePlanetEconomy stores its result. The returned planet has the shape of a planets row read from the database.
 */
export function computePlanetEconomy(planet, context, { until } = {}) {
  const inputs = productionInputsFrom(planet, context);
  const lastEconomyMs = new Date(planet.last_economy_at).getTime();
  const bonusRows = context.bonusRows.filter((row) => !row.expires_at || new Date(row.expires_at).getTime() > lastEconomyMs);
  // Calculate base production once; bonus time windows are applied only to the intervals they cover.
  const grossBase = calcProductionRates({ ...inputs, activeBonuses: [] });
  const realNow = new Date();
  const untilMs = until ? new Date(until).getTime() : Number.NaN;
  const requested = Number.isFinite(untilMs) && untilMs < realNow.getTime() ? untilMs : realNow.getTime();
  // Never settle backwards: a planet already settled past `until` (a job the worker finished late) keeps its time,
  // so the span after it is not produced twice.
  const now = new Date(Math.max(requested, lastEconomyMs || 0));
  const activeBonuses = bonusRows
    .filter((row) => new Date(row.starts_at).getTime() <= now.getTime() && (!row.expires_at || new Date(row.expires_at).getTime() > now.getTime()))
    .map((row) => ({ percent: Number(row.percent || 0) }));
  // Plan item F5: sinks are sized on output without boosts and apply only after the grace week.
  const { upkeep, upkeepFromMs } = planetSinks(context.upkeepByPlanet.get(planet.id), grossBase.ratesPerHour, now);
  const sinkFields = { upkeepPerHour: upkeep.perHour, upkeep, netRatesPerHour: netRates(grossBase.ratesPerHour, upkeep.perHour) };
  const baseProduction = { ...grossBase, ...sinkFields };
  const boosted = calcProductionRates({ ...inputs, activeBonuses });
  const production = { ...boosted, ...sinkFields, netRatesPerHour: netRates(boosted.ratesPerHour, upkeep.perHour) };
  const accrued = accrueResourcesWithBonusWindows(planet, baseProduction, bonusRows, now, { upkeepFromMs });
  const row = {
    ...planet,
    metal: String(accrued.metal), nanite: String(accrued.nanite), plasma: String(accrued.plasma), data: String(accrued.data),
    energy_balance: String(accrued.energy_balance), last_economy_at: new Date(accrued.last_economy_at),
    production_remainders: accrued.production_remainders, population: String(accrued.population ?? planet.population)
  };
  return { planet: row, production, baseProduction };
}

async function storeSettlement(client, row) {
  const updated = await client.query(
    `UPDATE planets SET metal=$2, nanite=$3, plasma=$4, data=$5, energy_balance=$6, last_economy_at=$7, production_remainders=$8, population=$9
      WHERE id=$1 RETURNING *`,
    [row.id, row.metal, row.nanite, row.plasma, row.data, row.energy_balance, row.last_economy_at, JSON.stringify(row.production_remainders), row.population]
  );
  return updated.rows[0];
}

/**
 * Brings a planet's stored resources up to date. Call it, with the planet row locked, before anything that
 * spends, grants or changes production (building or technology levels); otherwise the next settlement would
 * apply today's rates and stock to the whole elapsed interval. `until` settles only up to that moment (never
 * past now), for example a construction job's completion time.
 */
export async function settlePlanetEconomy(client, planet, { until } = {}) {
  const computed = computePlanetEconomy(planet, await loadEconomyContext(client, [planet]), { until });
  // baseProduction leaves paid boosts out; plan item D4 sizes rewards by it.
  return { planet: await storeSettlement(client, computed.planet), production: computed.production, baseProduction: computed.baseProduction };
}

/** Settles several locked planets of one empire, loading what they need once (plan item Y8). Results keep the order given. */
export async function settlePlanetsEconomy(client, planets, { until } = {}) {
  if (!planets.length) return [];
  const context = await loadEconomyContext(client, planets);
  const results = [];
  for (const planet of planets) {
    const computed = computePlanetEconomy(planet, context, { until });
    results.push({ planet: await storeSettlement(client, computed.planet), production: computed.production, baseProduction: computed.baseProduction });
  }
  return results;
}

/** A planet's output per hour without paid boosts, read without settling it (plan item D4 reward estimates). */
export async function planetBaseRates(client, planet) {
  return calcProductionRates({ ...(await productionInputs(client, planet)), activeBonuses: [] }).ratesPerHour;
}

/** The empire's technology levels by key, for the research tree's effects (plan item B6). */
export async function empireTechLevels(client, empireId) {
  const rows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [empireId]);
  return Object.fromEntries(rows.rows.map((row) => [row.technology_key, Number(row.level)]));
}

/** Inserts the home planet into an already locked system when it has a free slot; returns null when it is full. */
async function insertIntoLockedSystem(client, empireId, planetName, planetType, x, y) {
  // Read occupancy in a statement of its own, after the lock is held: under READ COMMITTED it then sees
  // every planet another sign-up committed before releasing the same lock. A count taken inside the
  // locking statement can be stale, which let two concurrent sign-ups pick the same slot.
  const free = await client.query(
    `SELECT s.slot FROM generate_series(1,$3::int) AS s(slot)
      WHERE NOT EXISTS (SELECT 1 FROM planets p WHERE p.system_x=$1 AND p.system_y=$2 AND p.planet_slot=s.slot)
      ORDER BY s.slot LIMIT 1`,
    [x, y, MAX_PLANETS_PER_SYSTEM]
  );
  if (!free.rowCount) return null;
  const slot = free.rows[0].slot;
  const profile = generatePlanetProfile(x, y, Number(slot), { planetType });
  const env = profile.environment;
  const result = await client.query(
    `INSERT INTO planets(empire_id,name,planet_type,system_x,system_y,planet_slot,diameter_km,temperature_c,
       gravity_milli_g,atmosphere_type,toxicity_index,usable_area_pct,metal_affinity_bp,nanite_affinity_bp,plasma_affinity_bp,data_affinity_bp)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
    [empireId, planetName, planetType, x, y, Number(slot), profile.diameterKm, profile.temperature,
      env.gravityMilliG, env.atmosphereType, env.toxicityIndex, env.usableAreaPercent,
      env.resourceAffinityBp.metal, env.resourceAffinityBp.nanite, env.resourceAffinityBp.plasma, env.resourceAffinityBp.data]
  );
  return result.rows[0];
}

/**
 * Picks a home system and slot. New empires spawn in the populated Haven Reach starter sector so they
 * immediately see NPC civilizations. Every writer of planets locks the galaxy_systems row first, so the
 * slot chosen after that lock is free.
 */
async function placeHomePlanet(client, empireId, planetName, planetType) {
  for (let attempt = 0; attempt < STARTER_SPAWN_ATTEMPTS; attempt += 1) {
    const candidate = await client.query(
      `SELECT gs.system_x,gs.system_y
         FROM galaxy_systems gs
        WHERE gs.region='starter'
          AND (SELECT count(*) FROM planets p WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y) < $1
        ORDER BY ((gs.system_x-10000)*(gs.system_x-10000) + (gs.system_y-10000)*(gs.system_y-10000)) + random()*18
        LIMIT 1 FOR UPDATE OF gs SKIP LOCKED`,
      [MAX_PLANETS_PER_SYSTEM]
    );
    if (!candidate.rowCount) break;
    const { system_x: x, system_y: y } = candidate.rows[0];
    const planet = await insertIntoLockedSystem(client, empireId, planetName, planetType, x, y);
    if (planet) return planet;
  }
  // Safe fallback for a completely full starter sector; it still creates a known galaxy-system record.
  // A random system may already hold planets, so lock it and take the next free slot, and try another
  // system when it is full.
  for (let attempt = 0; attempt < FALLBACK_SPAWN_ATTEMPTS; attempt += 1) {
    const x = randomInt(9990, 10011);
    const y = randomInt(9990, 10011);
    await client.query(
      `INSERT INTO galaxy_systems(system_x,system_y,name,sector_name,star_class,region)
       VALUES($1,$2,$3,'Haven Reach','G','starter') ON CONFLICT(system_x,system_y) DO NOTHING`,
      [x, y, `HR-${x}-${y}`]
    );
    await client.query('SELECT 1 FROM galaxy_systems WHERE system_x=$1 AND system_y=$2 FOR UPDATE', [x, y]);
    const planet = await insertIntoLockedSystem(client, empireId, planetName, planetType, x, y);
    if (planet) return planet;
  }
  throw new HttpError(503, 'NO_STARTER_SYSTEM', 'No starter system has room right now. Try again shortly.');
}

export async function createEmpire(userId, input) {
  const name = String(input.name || '').trim();
  const planetType = String(input.planetType || '').toLowerCase();
  if (name.length < 2 || name.length > 32) throw new HttpError(400, 'INVALID_EMPIRE_NAME', 'Empire name must be 2–32 characters.');
  if (!Object.hasOwn(PLANET_TYPES, planetType)) throw new HttpError(400, 'INVALID_PLANET_TYPE', 'Unknown starting planet type.');

  return withTransaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const existing = await client.query('SELECT id FROM empires WHERE user_id=$1', [userId]);
    if (existing.rowCount) throw new HttpError(409, 'EMPIRE_EXISTS', 'This account already has an empire.');
    const empireResult = await client.query("INSERT INTO empires(user_id,name,owner_type,public_visibility) VALUES($1,$2,'player',TRUE) RETURNING *", [userId, name]);
    const empire = empireResult.rows[0];
    const planet = await placeHomePlanet(client, empire.id, `${name} Prime`, planetType);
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
    for (const [key, level] of Object.entries(STARTING_BUILDINGS)) {
      await client.query('INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)', [planet.id, key, level]);
    }
    for (const [shipKey, quantity] of Object.entries(STARTING_SHIPS)) {
      await client.query(
        'INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)',
        [empire.id, planet.id, shipKey, quantity]
      );
    }
    await startGuide(client, empire.id);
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

/** Groups rows by their planet_id, leaving that column out, for the planets given (each gets a list). */
function rowsByPlanet(planetIds, rows) {
  const grouped = new Map(planetIds.map((id) => [id, []]));
  for (const { planet_id: planetId, ...row } of rows) grouped.get(planetId)?.push(row);
  return grouped;
}

/**
 * The empire as the client shows it. Plan item Y8: this is read on every poll, so it locks and updates no planet.
 * Stock is worked out in memory up to now (the next action or worker pass stores it), and buildings, ships and
 * queues of all planets load with one query each. The only writes are the task board's refill when a task is due
 * and the return report's bookkeeping, and those happen only when something changed.
 */
export async function getEmpireSnapshot(userId) {
  return withTransaction(async (client) => {
    const empireResult = await client.query('SELECT * FROM empires WHERE user_id=$1', [userId]);
    if (!empireResult.rowCount) return null;
    const empire = empireResult.rows[0];
    const planetResult = await client.query('SELECT * FROM planets WHERE empire_id=$1 ORDER BY created_at', [empire.id]);
    const planetIds = planetResult.rows.map((planet) => planet.id);
    const unlocks = empireUnlocks(Number(empire.empire_level || 1));
    const technologies = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1 ORDER BY technology_key', [empire.id]);
    const techLevels = Object.fromEntries(technologies.rows.map((row) => [row.technology_key, Number(row.level)]));
    const context = await loadEconomyContext(client, planetResult.rows, { techLevels });
    const ships = rowsByPlanet(planetIds, (await client.query(
      'SELECT planet_id,ship_key,quantity FROM ship_inventory WHERE planet_id=ANY($1::uuid[]) ORDER BY planet_id,ship_key', [planetIds]
    )).rows);
    const queues = rowsByPlanet(planetIds, (await client.query(
      `SELECT planet_id,${QUEUE_JOB_COLUMNS} FROM building_jobs WHERE planet_id=ANY($1::uuid[]) AND status IN ('active','queued')
        ORDER BY planet_id, (status='active') DESC, queue_position NULLS FIRST, created_at`, [planetIds]
    )).rows);
    const moons = rowsByPlanet(planetIds, (await client.query(
      'SELECT id,planet_id,name,diameter_km,jump_gate_ready_at FROM moons WHERE planet_id=ANY($1::uuid[])', [planetIds]
    )).rows);
    const planets = planetResult.rows.map((planet) => {
      const settled = computePlanetEconomy(planet, context);
      const buildQueue = queues.get(planet.id).map(({ costs, ...job }) => job);
      const buildings = context.buildingsByPlanet.get(planet.id) || [];
      const completedLevels = Object.fromEntries(buildings.map((building) => [building.building_key, Number(building.level)]));
      const fieldsUsed = buildingFieldsUsed(completedLevels);
      const fieldCapacity = planetFieldCapacity({ diameterKm: Number(planet.diameter_km), terraformerLevel: completedLevels.terraformer || 0 });
      const pendingTerraformerLevels = buildQueue.filter((job) => job.building_key === 'terraformer')
        .reduce((max, job) => Math.max(max, Number(job.target_level) || 0), completedLevels.terraformer || 0);
      const moon = moons.get(planet.id)[0] || null;
      return {
        ...settled.planet,
        isHome: planet.id === empire.home_planet_id,
        buildings,
        fields: {
          used: fieldsUsed, queued: buildQueue.length, reserved: fieldsUsed + buildQueue.length,
          capacity: fieldCapacity, available: Math.max(0, fieldCapacity - fieldsUsed - buildQueue.length),
          afterTerraformer: planetFieldCapacity({ diameterKm: Number(planet.diameter_km), terraformerLevel: pendingTerraformerLevels })
        },
        moon: moon ? { id: moon.id, name: moon.name, diameterKm: Number(moon.diameter_km), jumpGateReadyAt: moon.jump_gate_ready_at } : null,
        activeBuildingJob: buildQueue.find((job) => job.status === 'active') || null,
        buildQueue,
        buildQueueSlots: unlocks.queueSlots,
        buildLines: unlocks.buildLines,
        ships: ships.get(planet.id),
        production: settled.production
      };
    });
    const researchJob = await client.query("SELECT id,technology_key,target_level,started_at,completes_at,status FROM research_jobs WHERE empire_id=$1 AND status='active'", [empire.id]);
    const expeditions = await client.query('SELECT id,mission_type,destination_code,started_at,completes_at,status,outcome FROM expeditions WHERE empire_id=$1 ORDER BY started_at DESC LIMIT 20', [empire.id]);
    const wallet = await client.query('SELECT balance,mode FROM wallets WHERE user_id=$1', [userId]);
    const colonyMissions = await listColonyMissions(client, empire.id);
    const colonyRights = await colonyRightsUsage(client, empire);
    const empireProgress = await empireProgressSummary(client, empire);
    const tasks = empire.owner_type === 'player' ? await taskBoard(client, empire.id, { empire }) : null;
    // Plan item C4: what happened while the player was away, on one card.
    const report = empire.owner_type === 'player' ? await returnReport(client, empire, planets, tasks) : null;
    return { empire, empireProgress, taskBoard: tasks, returnReport: report, planets, colonyMissions, colonyRights, technologies: technologies.rows, activeResearchJob: researchJob.rows[0] || null, expeditions: expeditions.rows, wallet: wallet.rows[0] || { balance: 0, mode: 'LIVE' } };
  });
}

/**
 * Sets the order in which a planet's buildings draw from the energy grid. The order must name each grid
 * building at most once; buildings left out keep their default place after the named ones.
 */
export async function setEnergyPriority(userId, planetIdInput, orderInput) {
  const planetId = uuidField(planetIdInput, 'planetId');
  if (!Array.isArray(orderInput) || orderInput.length > DEFAULT_ENERGY_PRIORITY.length) {
    throw new HttpError(400, 'INVALID_ENERGY_PRIORITY', `order must be a list of at most ${DEFAULT_ENERGY_PRIORITY.length} grid buildings.`);
  }
  const seen = new Set();
  for (const key of orderInput) {
    if (typeof key !== 'string' || !Object.hasOwn(ENERGY_CONSUMERS, key) || seen.has(key)) {
      throw new HttpError(400, 'INVALID_ENERGY_PRIORITY', 'order may name each grid building once: deep_bore, nanite_hive, star_siphon, memory_core.');
    }
    seen.add(key);
  }
  const order = normalizeEnergyPriority(orderInput);
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    // Settle at the old order first so the new one applies only from now on.
    await settlePlanetEconomy(client, planetResult.rows[0]);
    const updated = await client.query('UPDATE planets SET energy_priority=$2 WHERE id=$1 RETURNING *', [planetId, JSON.stringify(order)]);
    const settled = await settlePlanetEconomy(client, updated.rows[0]);
    return { planet: withoutSecretFields(settled.planet), production: settled.production };
  });
}

const QUEUE_JOB_COLUMNS = 'id,building_key,target_level,costs,started_at,completes_at,duration_seconds,queue_position,status';

/** The planet's active and queued construction jobs, in the order they run. */
async function constructionQueue(client, planetId, { lock = false } = {}) {
  const result = await client.query(
    `SELECT ${QUEUE_JOB_COLUMNS} FROM building_jobs WHERE planet_id=$1 AND status IN ('active','queued')
      ORDER BY (status='active') DESC, queue_position NULLS FIRST, created_at${lock ? ' FOR UPDATE' : ''}`, [planetId]
  );
  return result.rows;
}

/**
 * Gives queued jobs fresh estimated times. Running jobs keep theirs; a queued job starts on the first free build
 * line once what it depends on is done (plan item C1: Empire Level 5 opens a second line). A job whose start has
 * come by `now` becomes active. Used after a job is added, finishes, is cancelled or is sped up. The worker passes
 * the finished job's completion time as `now`, so a restart loses no time.
 */
export async function rescheduleConstructionQueue(client, planetId, { now } = {}) {
  const jobs = await constructionQueue(client, planetId, { lock: true });
  if (!jobs.length) return [];
  const reference = now || (await client.query('SELECT now() AS now')).rows[0].now;
  const lines = buildLines(await planetEmpireLevel(client, planetId));
  const times = scheduleQueue(jobs, reference, { lines, isRunning: (job) => job.status === 'active' });
  const referenceMs = new Date(reference).getTime();
  for (const time of times) {
    if (time.running) continue;
    await client.query(
      `UPDATE building_jobs SET status=$2, started_at=$3, completes_at=$4 WHERE id=$1`,
      [time.id, time.startsAt.getTime() <= referenceMs ? 'active' : 'queued', time.startsAt, time.completesAt]
    );
  }
  return constructionQueue(client, planetId);
}

/** Adds a building level to the planet's queue and pays for it now; the queue holds 3 jobs, 5 from Empire Level 10. */
export async function startBuilding(userId, planetIdInput, buildingKey) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const definition = Object.hasOwn(BUILDINGS, String(buildingKey)) ? BUILDINGS[buildingKey] : null;
  if (!definition) throw new HttpError(404, 'BUILDING_NOT_FOUND', 'Unknown building.');
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const queue = await constructionQueue(client, planetId, { lock: true });
    const slots = queueSlots(await planetEmpireLevel(client, planetId));
    if (queue.length >= slots) {
      throw new HttpError(409, 'BUILD_QUEUE_FULL', `The construction queue holds ${slots} jobs. Wait for one to finish or cancel one.`, { slots });
    }
    const buildingRows = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [planetId]);
    const techRows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [planet.empire_id]);
    const completedLevels = Object.fromEntries(buildingRows.rows.map((r) => [r.building_key, Number(r.level)]));
    const levels = projectedLevels(completedLevels, queue);
    const techs = Object.fromEntries(techRows.rows.map((r) => [r.technology_key, Number(r.level)]));
    assertRequirementLevels(definition.requirements, levels, techs);
    const currentLevel = levels[buildingKey] || 0;
    const targetLevel = currentLevel + 1;
    const fieldCheck = validatePlanetBuildFields({
      diameterKm: Number(planet.diameter_km), levels: completedLevels, queue, buildingKey, targetLevel
    });
    if (!fieldCheck.ok) {
      throw new HttpError(409, 'PLANET_FIELDS_FULL', 'This planet has no free building fields for another level.', {
        capacity: fieldCheck.capacity, used: fieldCheck.used, required: fieldCheck.required, reason: fieldCheck.reason
      });
    }
    // Plan item Y3: Patient Foundry, when switched on, trades a lower cost for a longer build.
    const sideTech = await empireSideTechFactors(client, planet.empire_id);
    const costs = scaleCost(buildingCost(definition.base, targetLevel, definition.costGrowth), sideTech.buildingCost);
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const reduction = buildingTimeReduction(techs);
    const artifacts = await equippedArtifactBonuses(client, planet.empire_id);
    // Artifacts (plan item D3) shorten it; the first-ten-minutes guide (plan item C3) caps the one build it asks for.
    const seconds = applyGuideCap(
      Math.ceil(reduceByBonus(buildingDurationFromCost(costs, levels.robotics_bay || 0, levels.nanite_foundry || 0, reduction), artifacts.building_time) * sideTech.buildingTime),
      await guideTimerCap(client, planet.empire_id, 'building', buildingKey)
    );
    await client.query(
      `UPDATE planets SET metal=metal-$2, nanite=nanite-$3, plasma=plasma-$4, data=data-$5 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.nanite || 0, costs.plasma || 0, costs.data || 0]
    );
    const position = queue.reduce((max, job) => Math.max(max, Number(job.queue_position) || 0), 0) + 1;
    const inserted = await client.query(
      `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,status,started_at,completes_at,duration_seconds,queue_position)
       VALUES($1,$2,$3,$4,'queued',now(),now()+($5::integer * interval '1 second'),$5::integer,$6::integer) RETURNING id`,
      [planetId, buildingKey, targetLevel, JSON.stringify(costs), seconds, position]
    );
    // The scheduler decides when it starts: at once on a free build line, otherwise behind the jobs before it.
    await rescheduleConstructionQueue(client, planetId);
    const job = await client.query('SELECT * FROM building_jobs WHERE id=$1', [inserted.rows[0].id]);
    return { job: job.rows[0], costs, durationSeconds: seconds, queueLength: queue.length + 1, slots, fields: { capacity: fieldCheck.capacity, used: fieldCheck.used + 1, queued: queue.length, available: Math.max(0, fieldCheck.capacity - fieldCheck.used - 1) } };
  });
}

/**
 * Cancels a construction job and gives back everything it cost. Later jobs that depend on it (a higher level of
 * the same building, or a building that needs it) are cancelled and refunded too. The refund must fit in storage.
 */
export async function cancelBuildingJob(userId, planetIdInput, jobIdInput) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const jobId = uuidField(jobIdInput, 'jobId');
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const queue = await constructionQueue(client, planetId, { lock: true });
    const buildingRows = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [planetId]);
    const techRows = await client.query('SELECT technology_key,level FROM technologies WHERE empire_id=$1', [planet.empire_id]);
    const levels = Object.fromEntries(buildingRows.rows.map((r) => [r.building_key, Number(r.level)]));
    const techs = Object.fromEntries(techRows.rows.map((r) => [r.technology_key, Number(r.level)]));
    const plan = planQueueCancel(levels, techs, queue, jobId);
    if (!plan) throw new HttpError(404, 'BUILD_JOB_NOT_FOUND', 'No active or queued construction job with this id on this planet.');
    const refund = refundOf(plan.cancelled);
    const applied = applyResourceGrant(planet, refund);
    if (Object.values(applied.overflow).some((value) => value > 0)) {
      throw new HttpError(409, 'REFUND_STORAGE_FULL', 'The refund does not fit in storage. Spend some resources or upgrade the Storage Sphere first.', { refund, overflow: applied.overflow });
    }
    await client.query(
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    await client.query("UPDATE building_jobs SET status='cancelled' WHERE id=ANY($1::uuid[])", [plan.cancelled.map((job) => job.id)]);
    const remaining = await rescheduleConstructionQueue(client, planetId);
    return { cancelled: plan.cancelled.map((job) => job.id), refund, queue: remaining };
  });
}

export async function startResearch(userId, planetIdInput, technologyKey) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const definition = Object.hasOwn(TECHNOLOGIES, String(technologyKey)) ? TECHNOLOGIES[technologyKey] : null;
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
    const costs = researchCost(definition.base, targetLevel, definition.costGrowth);
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const labLevel = levels.codex || 0;
    let durationSeconds = researchDurationFromCost(costs, labLevel, techs);
    if (await hasPlanetMegaBonus(client, userId, planetId, 'research_array')) durationSeconds = applyMegaSpeedup(durationSeconds, 'research_array', 30);
    durationSeconds = reduceByBonus(durationSeconds, (await equippedArtifactBonuses(client, empire.id)).research_time);
    durationSeconds = applyGuideCap(durationSeconds, await guideTimerCap(client, empire.id, 'research'));
    await client.query(
      `UPDATE planets SET metal=metal-$2, nanite=nanite-$3, plasma=plasma-$4, data=data-$5 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.nanite || 0, costs.plasma || 0, costs.data || 0]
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
  const definition = Object.hasOwn(SHIPS, String(shipKey)) ? SHIPS[shipKey] : null;
  if (!definition) throw new HttpError(404, 'SHIP_NOT_FOUND', 'Unknown ship type.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new HttpError(400, 'INVALID_QUANTITY', 'Quantity must be 1–100.');
  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`,
      [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const [slipway, naniteFoundry] = await Promise.all([
      client.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='slipway'", [planetId]),
      client.query("SELECT level FROM buildings WHERE planet_id=$1 AND building_key='nanite_foundry'", [planetId])
    ]);
    if (!slipway.rowCount || Number(slipway.rows[0].level) < 1) throw new HttpError(409, 'SLIPWAY_REQUIRED', 'Build a Slipway first.');
    if (definition.requirements) {
      const buildingRows = await client.query('SELECT building_key,level FROM buildings WHERE planet_id=$1', [planetId]);
      assertRequirementLevels(definition.requirements, Object.fromEntries(buildingRows.rows.map((r) => [r.building_key, Number(r.level)])));
    }
    const costs = Object.fromEntries(Object.entries(definition.costs).map(([key, value]) => [key, value * quantity]));
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources.', { costs });
    const jobCount = await client.query("SELECT count(*)::int AS count FROM ship_jobs WHERE planet_id=$1 AND status='active'", [planetId]);
    const empire = await client.query('SELECT id FROM empires WHERE user_id=$1', [userId]);
    if (jobCount.rows[0].count >= Math.max(1, Number(slipway.rows[0].level))) throw new HttpError(409, 'SHIP_QUEUE_FULL', 'Slipway production lanes are full.');
    // A shipyard colony (plan item B4) builds faster.
    // Drydock Doctrine (plan item B6) shortens it too.
    const techs = await empireTechLevels(client, empire.rows[0].id);
    let durationSeconds = shipProductionDuration(
      costs, Number(slipway.rows[0].level), Number(naniteFoundry.rows[0]?.level || 0),
      (COLONY_ROLES[planet.colony_role]?.shipBuildTime ?? 1) * shipBuildTimeMultiplier(techs)
    );
    if (await hasPlanetMegaBonus(client, userId, planetId, 'orbital_shipyard')) durationSeconds = applyMegaSpeedup(durationSeconds, 'orbital_shipyard', 30);
    await client.query(
      `UPDATE planets SET metal=metal-$2, nanite=nanite-$3, plasma=plasma-$4 WHERE id=$1`,
      [planetId, costs.metal || 0, costs.nanite || 0, costs.plasma || 0]
    );
    const job = await client.query(
      `INSERT INTO ship_jobs(empire_id,planet_id,ship_key,quantity,costs,completes_at)
       VALUES($1,$2,$3,$4,$5,now()+($6 * interval '1 second')) RETURNING *`,
      [empire.rows[0].id, planetId, shipKey, quantity, JSON.stringify(costs), durationSeconds]
    );
    return { job: job.rows[0], costs, durationSeconds };
  });
}

export async function startExpedition(userId, planetIdInput, missionType, destinationCode, shipKey = 'spark', shipCount = 1) {
  const planetId = uuidField(planetIdInput, 'planetId');
  const mission = Object.hasOwn(EXPEDITION_TYPES, String(missionType)) ? EXPEDITION_TYPES[missionType] : null;
  if (!mission) throw new HttpError(400, 'INVALID_MISSION', 'Unknown expedition mission.');
  if (!['spark', 'wayfarer'].includes(shipKey)) throw new HttpError(400, 'INVALID_EXPEDITION_SHIP', 'This ship cannot perform exploration missions.');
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
    const techs = await empireTechLevels(client, planet.rows[0].empire_id);
    const artifacts = await equippedArtifactBonuses(client, planet.rows[0].empire_id);
    // Plan item Y3: Ember Drive, when switched on, burns less plasma and flies longer.
    const sideTech = await empireSideTechFactors(client, planet.rows[0].empire_id);
    const fuel = Math.ceil(reduceByBonus(expeditionFuel(shipCount, techs), artifacts.expedition_fuel) * sideTech.expeditionFuel);
    if (Number(settled.plasma) < fuel) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for this expedition.', { fuel });
    await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [planet.rows[0].empire_id, planetId, shipKey, shipCount]);
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [planetId, fuel]);
    const seed = randomInt(1, 2_000_000_000);
    const durationSeconds = applyGuideCap(
      reduceByBonus(expeditionDuration(mission.seconds, shipKey, shipCount, techs), artifacts.expedition_time) * sideTech.expeditionTime,
      await guideTimerCap(client, planet.rows[0].empire_id, 'expedition')
    );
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
    `SELECT id,expedition_id,preferred_planet_id,metal,nanite,plasma,data,created_at
       FROM expedition_reward_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

const RESOURCE_CLAIM_TABLES = new Set(['expedition_reward_claims', 'npc_pve_reward_claims', 'pirate_raid_reward_claims', 'trade_reward_claims']);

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
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planet.id, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    const remainingTotal = Object.values(applied.overflow).reduce((sum, value) => sum + Number(value), 0);
    await client.query(
      `UPDATE ${table} SET preferred_planet_id=$2,metal=$3,nanite=$4,plasma=$5,data=$6,
              claimed_at=CASE WHEN $7=0 THEN now() ELSE NULL END
        WHERE id=$1`,
      [claimId, planet.id, applied.overflow.metal, applied.overflow.nanite, applied.overflow.plasma, applied.overflow.data, remainingTotal]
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
