import { createHash } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { inPeace } from './peace-mode.js';
import { applyMegaSpeedup, hasSectorMegaBonus } from './mega-bonuses.js';
import { settlePlanetEconomy } from './game.js';
import { COMBAT_SHIPS, calculateFleetTravel, validateFleetManifest } from './combat-engine.js';
import { MEGA_PROJECTS, RESOURCE_KEYS, calculateSectorInfluence, capProjectContribution, mergeFunding, projectReadiness, selectSectorController, isValidSectorKey } from './sector-engine.js';
import { runIsolated } from './savepoint.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_RE = /^[a-zA-Z0-9._:-]{8,120}$/;
const MAX_SECTOR_OPERATIONS = 2;
const SEASON_DAYS = 90;

function assertUuid(value, field) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, 'INVALID_FIELD', `${field} is invalid.`);
  return value;
}

function assertIdempotency(value) {
  const key = String(value || '').trim();
  if (!IDEMPOTENCY_RE.test(key)) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide a valid Idempotency-Key header (8–120 characters).');
  return key;
}

function hashRequest(...parts) {
  return createHash('sha256').update(parts.map((part) => typeof part === 'string' ? part : JSON.stringify(part)).join('|')).digest('hex');
}

function normalizeResources(input) {
  const result = {};
  for (const key of RESOURCE_KEYS) {
    const value = input?.[key] ?? 0;
    if (!Number.isSafeInteger(value) || value < 0) throw new HttpError(400, 'INVALID_RESOURCES', `${key} must be a non-negative integer.`);
    result[key] = value;
  }
  return result;
}

async function getUserEmpire(client, userId, { refusePeace = false } = {}) {
  const result = await client.query("SELECT id,peace_since FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE", [userId]);
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  // Peace mode keeps an empire out of the sector war (plan item E6).
  if (refusePeace && inPeace(result.rows[0].peace_since)) throw new HttpError(409, 'PEACE_MODE', 'Sector operations are closed in peace mode. Leave peace mode to join them.');
  return result.rows[0].id;
}

async function getActiveSeason(client) {
  const result = await client.query("SELECT * FROM game_seasons WHERE status='active' ORDER BY season_number DESC LIMIT 1");
  return result.rows[0] || null;
}

async function addSeasonScores(client, { userId, allianceId, personalPoints, alliancePoints }) {
  const season = await getActiveSeason(client);
  if (!season) return;
  // An empire in peace mode earns no personal season war points (plan item E6).
  const peaceful = await client.query("SELECT 1 FROM empires WHERE user_id=$1 AND owner_type='player' AND peace_since IS NOT NULL", [userId]);
  if (personalPoints > 0 && !peaceful.rowCount) {
    await client.query(
      `INSERT INTO season_player_scores(season_id,user_id,score) VALUES($1,$2,$3)
       ON CONFLICT(season_id,user_id) DO UPDATE SET score=season_player_scores.score+EXCLUDED.score,updated_at=now()`,
      [season.id, userId, Math.floor(personalPoints)]
    );
  }
  if (allianceId && alliancePoints > 0) {
    await client.query(
      `INSERT INTO season_alliance_scores(season_id,alliance_id,score) VALUES($1,$2,$3)
       ON CONFLICT(season_id,alliance_id) DO UPDATE SET score=season_alliance_scores.score+EXCLUDED.score,updated_at=now()`,
      [season.id, allianceId, Math.floor(alliancePoints)]
    );
  }
}

async function recalculateSectorController(client, sectorKey) {
  const definition = await client.query('SELECT control_threshold FROM sector_definitions WHERE sector_key=$1', [sectorKey]);
  const control = await client.query('SELECT controller_alliance_id,control_lock_until FROM sector_control WHERE sector_key=$1 FOR UPDATE', [sectorKey]);
  const ranks = await client.query('SELECT alliance_id,influence_points FROM sector_influence WHERE sector_key=$1 ORDER BY influence_points DESC,updated_at ASC LIMIT 10', [sectorKey]);
  if (!definition.rowCount || !control.rowCount) return null;
  const current = control.rows[0];
  const decision = selectSectorController(
    ranks.rows,
    Number(definition.rows[0].control_threshold),
    Date.now(),
    current.controller_alliance_id,
    current.control_lock_until ? new Date(current.control_lock_until).getTime() : 0
  );
  if (!decision.changed) return { controllerAllianceId: current.controller_alliance_id, reason: decision.reason };
  await client.query(
    `UPDATE sector_control SET controller_alliance_id=$2,controlled_at=now(),control_lock_until=now()+interval '12 hours',updated_at=now()
     WHERE sector_key=$1`, [sectorKey, decision.controllerId]
  );
  const alliance = await client.query('SELECT name,tag FROM alliances WHERE id=$1', [decision.controllerId]);
  const sector = await client.query('SELECT display_name FROM sector_definitions WHERE sector_key=$1', [sectorKey]);
  await client.query(
    `INSERT INTO galactic_chronicle_events(event_type,sector_key,alliance_id,title,narrative,metadata)
     VALUES('sector_captured',$1,$2,$3,$4,$5::jsonb)`,
    [sectorKey, decision.controllerId, `${alliance.rows[0]?.tag || 'ALLIANCE'} captured ${sector.rows[0]?.display_name || sectorKey}`,
      `${alliance.rows[0]?.name || 'An alliance'} established control of ${sector.rows[0]?.display_name || sectorKey}.`,
      JSON.stringify({ sectorKey, allianceId: decision.controllerId, controlLockHours: 12 })]
  );
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
     SELECT am.user_id,'sector.captured',$2,$3,$4::jsonb FROM alliance_members am WHERE am.alliance_id=$1`,
    [decision.controllerId, `Sector captured: ${sector.rows[0]?.display_name || sectorKey}`, 'Your alliance has established control of a strategic sector.', JSON.stringify({ sectorKey, allianceId: decision.controllerId })]
  );
  return { controllerAllianceId: decision.controllerId, changed: true };
}

export async function listSectors(userId) {
  const home = await pool.query(
    `SELECT p.system_x,p.system_y,e.id AS empire_id FROM empires e JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'`, [userId]
  );
  if (!home.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  const [sectors, membership, season] = await Promise.all([
    pool.query(
      `SELECT sd.sector_key,sd.display_name,sd.min_x,sd.max_x,sd.min_y,sd.max_y,sd.center_x,sd.center_y,
              sd.control_threshold,sc.controller_alliance_id,sc.controlled_at,sc.control_lock_until,
              a.name AS controller_name,a.tag AS controller_tag,
              COALESCE((SELECT count(*)::int FROM galaxy_systems gs WHERE gs.system_x BETWEEN sd.min_x AND sd.max_x AND gs.system_y BETWEEN sd.min_y AND sd.max_y),0) AS system_count,
              COALESCE((SELECT count(*)::int FROM planets p WHERE p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y),0) AS colony_count,
              COALESCE((SELECT jsonb_agg(jsonb_build_object('tag',al.tag,'name',al.name,'points',si.influence_points) ORDER BY si.influence_points DESC)
                        FROM sector_influence si JOIN alliances al ON al.id=si.alliance_id WHERE si.sector_key=sd.sector_key), '[]'::jsonb) AS influence_leaders
         FROM sector_definitions sd LEFT JOIN sector_control sc ON sc.sector_key=sd.sector_key
         LEFT JOIN alliances a ON a.id=sc.controller_alliance_id
        ORDER BY sd.sector_key`, []
    ),
    pool.query('SELECT alliance_id,role FROM alliance_members WHERE user_id=$1', [userId]),
    pool.query("SELECT season_number,name,starts_at,ends_at FROM game_seasons WHERE status='active' ORDER BY season_number DESC LIMIT 1", [])
  ]);
  return {
    center: { x: Number(home.rows[0].system_x), y: Number(home.rows[0].system_y) },
    alliance: membership.rows[0] || null,
    season: season.rows[0] || null,
    sectors: sectors.rows.map((row) => ({ ...row, isControlledByMyAlliance: !!membership.rows[0] && row.controller_alliance_id === membership.rows[0].alliance_id }))
  };
}

export async function getSectorDetail(userId, sectorKey) {
  if (!isValidSectorKey(sectorKey)) throw new HttpError(404, 'SECTOR_NOT_FOUND', 'Sector not found.');
  const overview = await listSectors(userId);
  const sector = overview.sectors.find((item) => item.sector_key === sectorKey);
  if (!sector) throw new HttpError(404, 'SECTOR_NOT_FOUND', 'Sector not found.');
  const [systems, influence, projects] = await Promise.all([
    pool.query(
      `SELECT gs.system_x,gs.system_y,gs.name,gs.star_class,gs.danger_level,
              (SELECT count(*)::int FROM planets p WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y) AS planet_count
         FROM galaxy_systems gs WHERE gs.system_x BETWEEN $1 AND $2 AND gs.system_y BETWEEN $3 AND $4
        ORDER BY gs.system_y DESC,gs.system_x`,
      [sector.min_x, sector.max_x, sector.min_y, sector.max_y]
    ),
    pool.query(
      `SELECT si.influence_points,si.last_activity_at,a.id AS alliance_id,a.name,a.tag
         FROM sector_influence si JOIN alliances a ON a.id=si.alliance_id
        WHERE si.sector_key=$1 ORDER BY si.influence_points DESC LIMIT 10`, [sectorKey]
    ),
    pool.query('SELECT id,project_type,status,requirements,funded,build_seconds,created_at,completes_at,operational_at FROM mega_projects WHERE sector_key=$1 ORDER BY created_at DESC', [sectorKey])
  ]);
  return { sector, systems: systems.rows, influence: influence.rows, projects: projects.rows };
}

export async function listSectorOperations(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT so.*,sd.display_name AS sector_name,a.name AS alliance_name
       FROM sector_operations so JOIN sector_definitions sd ON sd.sector_key=so.sector_key
       LEFT JOIN alliances a ON a.id=so.alliance_id
      WHERE so.owner_user_id=$1 ORDER BY so.created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function startSectorOperation(userId, input, idempotencyHeader) {
  const originPlanetId = assertUuid(input?.originPlanetId, 'originPlanetId');
  const sectorKey = String(input?.sectorKey || '');
  if (!isValidSectorKey(sectorKey)) throw new HttpError(400, 'INVALID_SECTOR', 'Choose a valid sector.');
  const operationType = String(input?.operationType || '');
  if (!['patrol', 'survey'].includes(operationType)) throw new HttpError(400, 'INVALID_OPERATION', 'Operation must be patrol or survey.');
  const key = assertIdempotency(idempotencyHeader);
  const validated = validateFleetManifest(input?.ships);
  if (operationType === 'patrol' && !((validated.manifest.lance || 0) + (validated.manifest.bastion || 0) + (validated.manifest.falcon || 0))) {
    throw new HttpError(400, 'PATROL_FLEET_REQUIRED', 'A patrol requires at least one Lance, Bastion or Falcon.');
  }
  if (operationType === 'survey' && !((validated.manifest.wayfarer || 0) + (validated.manifest.spark || 0))) {
    throw new HttpError(400, 'SURVEY_SHIP_REQUIRED', 'A survey requires at least one Spark or Wayfarer.');
  }
  const manifest = Object.fromEntries(Object.entries(validated.manifest).sort(([a],[b]) => a.localeCompare(b)));
  const requestHash = hashRequest(originPlanetId, sectorKey, operationType, manifest);

  return withTransaction(async (client) => {
    const empireId = await getUserEmpire(client, userId, { refusePeace: true });
    const replay = await client.query('SELECT * FROM sector_operations WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different sector operation.');
      return { replayed: true, operation: replay.rows[0] };
    }
    const active = await client.query("SELECT count(*)::int AS count FROM sector_operations WHERE owner_empire_id=$1 AND status='active'", [empireId]);
    if (Number(active.rows[0].count) >= MAX_SECTOR_OPERATIONS) throw new HttpError(409, 'SECTOR_OPERATION_LIMIT', `At most ${MAX_SECTOR_OPERATIONS} sector operations may be active.`);
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND p.empire_id=$2 AND e.user_id=$3 FOR UPDATE OF p`,
      [originPlanetId, empireId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const sectorResult = await client.query('SELECT * FROM sector_definitions WHERE sector_key=$1', [sectorKey]);
    if (!sectorResult.rowCount) throw new HttpError(404, 'SECTOR_NOT_FOUND', 'Sector not found.');
    const sector = sectorResult.rows[0];
    const distance = Math.abs(Number(planet.system_x) - Number(sector.center_x)) + Math.abs(Number(planet.system_y) - Number(sector.center_y));
    if (distance > 40) throw new HttpError(400, 'SECTOR_OUT_OF_RANGE', 'This sector is beyond the 40-step operation range.');
    const membership = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    const allianceId = membership.rows[0]?.alliance_id || null;
    const inventoryRows = await client.query(
      `SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 AND ship_key=ANY($3::text[]) FOR UPDATE`,
      [empireId, originPlanetId, Object.keys(manifest)]
    );
    const inventory = Object.fromEntries(inventoryRows.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      if ((inventory[shipKey] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${shipKey} ships.`, { available: inventory[shipKey] || 0, requested: quantity });
    }
    const travel = calculateFleetTravel(Math.max(1, distance), manifest);
    let flightSeconds = travel.flightSeconds;
    if (await hasSectorMegaBonus(client, sectorKey, allianceId, 'galactic_gate')) flightSeconds = applyMegaSpeedup(flightSeconds, 'galactic_gate', 60);
    const fuelCost = travel.fuelCost * 2;
    if (Number(planet.plasma) < fuelCost) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for the round trip.', { fuelCost });
    const operationSeconds = operationType === 'patrol' ? 300 : 420;
    const durationSeconds = flightSeconds * 2 + operationSeconds;
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      await client.query('UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3', [empireId, originPlanetId, shipKey, quantity]);
    }
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [originPlanetId, fuelCost]);
    const created = await client.query(
      `INSERT INTO sector_operations(owner_user_id,owner_empire_id,alliance_id,origin_planet_id,sector_key,operation_type,
          ship_manifest,fuel_cost,distance,flight_seconds,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,now()+($11*interval '1 second'),$12,$13) RETURNING *`,
      [userId, empireId, allianceId, originPlanetId, sectorKey, operationType, JSON.stringify(manifest), fuelCost, Math.max(1,distance), flightSeconds, durationSeconds, key, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'sector.operation.started','sector_operation',$2,$3::jsonb)`,
      [userId, created.rows[0].id, JSON.stringify({ sectorKey, operationType, manifest, fuelCost, durationSeconds, allianceId })]
    );
    return { replayed: false, operation: created.rows[0], fuelCost, durationSeconds, allianceId };
  });
}

export async function processDueSectorOperations(client, batchSize = 30, { logger = console, guard } = {}) {
  // Plan item Y3: each operation runs in its own savepoint, so one that fails is retried next cycle.
  const due = await client.query(
    `SELECT * FROM sector_operations WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const operation of due.rows) {
    await runIsolated(client, `sector_operation ${operation.id}`, async () => {
      const origin = await client.query('SELECT id FROM planets WHERE id=$1 FOR UPDATE', [operation.origin_planet_id]);
      if (!origin.rowCount) {
        await client.query("UPDATE sector_operations SET status='failed',resolved_at=now(),outcome=$2::jsonb WHERE id=$1", [operation.id, JSON.stringify({ reason: 'origin_missing' })]);
        return;
      }
      const manifest = operation.ship_manifest || {};
      for (const [shipKey, raw] of Object.entries(manifest)) {
        const quantity = Math.max(0, Math.floor(Number(raw) || 0));
        if (!quantity) continue;
        await client.query(
          `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,$4)
           ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
          [operation.owner_empire_id, operation.origin_planet_id, shipKey, quantity]
        );
      }
      const influence = calculateSectorInfluence(operation.operation_type, manifest, COMBAT_SHIPS);
      // Influence belongs to the alliance that launched the operation only if the
      // player is still a member when it resolves. Leaving an alliance cannot
      // create delayed territory points for a former group.
      const currentMembership = operation.alliance_id
        ? await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [operation.owner_user_id])
        : { rowCount: 0, rows: [] };
      const effectiveAllianceId = currentMembership.rowCount && currentMembership.rows[0].alliance_id === operation.alliance_id
        ? operation.alliance_id
        : null;
      if (effectiveAllianceId) {
        await client.query(
          `INSERT INTO sector_influence(sector_key,alliance_id,influence_points,last_activity_at)
           VALUES($1,$2,$3,now()) ON CONFLICT(sector_key,alliance_id) DO UPDATE
             SET influence_points=sector_influence.influence_points+EXCLUDED.influence_points,last_activity_at=now(),updated_at=now()`,
          [operation.sector_key, effectiveAllianceId, influence]
        );
      }
      await client.query(
        `INSERT INTO sector_operation_events(operation_id,sector_key,user_id,alliance_id,influence_awarded)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT(operation_id) DO NOTHING`,
        [operation.id, operation.sector_key, operation.owner_user_id, effectiveAllianceId, influence]
      );
      await addSeasonScores(client, { userId: operation.owner_user_id, allianceId: effectiveAllianceId, personalPoints: influence, alliancePoints: effectiveAllianceId ? influence : 0 });
      const outcome = { operationType: operation.operation_type, shipsReturned: manifest, influenceAwarded: influence, sectorKey: operation.sector_key, allianceId: effectiveAllianceId, allianceInfluenceGranted: Boolean(effectiveAllianceId) };
      await client.query("UPDATE sector_operations SET status='completed',influence_awarded=$2,outcome=$3::jsonb,resolved_at=now() WHERE id=$1", [operation.id, influence, JSON.stringify(outcome)]);
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         VALUES($1,'sector.operation.completed',$2,$3,$4::jsonb)`,
        [operation.owner_user_id, 'Sector operation completed', `${operation.operation_type === 'patrol' ? 'Patrol' : 'Survey'} complete. ${influence} influence points recorded.`, JSON.stringify({ operationId: operation.id, sectorKey: operation.sector_key, influence })]
      );
      if (effectiveAllianceId) await recalculateSectorController(client, operation.sector_key);
      await client.query(
        `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
         VALUES($1,'sector.operation.completed','sector_operation',$2,$3::jsonb)`,
        [operation.owner_user_id, operation.id, JSON.stringify(outcome)]
      );
    }, { logger, guard });
  }
  return due.rowCount;
}

export async function listMegaProjects(userId, sectorKey = null) {
  if (sectorKey && !isValidSectorKey(sectorKey)) throw new HttpError(400, 'INVALID_SECTOR', 'Choose a valid sector.');
  const result = await pool.query(
    `SELECT mp.*,sd.display_name AS sector_name,a.name AS alliance_name,a.tag AS alliance_tag,
            u.username AS creator_username,
            (SELECT count(*)::int FROM mega_project_contributions mc WHERE mc.project_id=mp.id) AS contribution_count,
            (sc.controller_alliance_id IS NOT NULL AND sc.controller_alliance_id=mp.alliance_id) AS sector_held
       FROM mega_projects mp JOIN sector_definitions sd ON sd.sector_key=mp.sector_key
       LEFT JOIN sector_control sc ON sc.sector_key=mp.sector_key
       JOIN alliances a ON a.id=mp.alliance_id JOIN users u ON u.id=mp.created_by
      WHERE ($1::text IS NULL OR mp.sector_key=$1)
      ORDER BY CASE mp.status WHEN 'building' THEN 0 WHEN 'funding' THEN 1 ELSE 2 END,mp.created_at DESC LIMIT 100`, [sectorKey]
  );
  const membership = await pool.query('SELECT alliance_id,role FROM alliance_members WHERE user_id=$1', [userId]);
  const mine = membership.rows[0] || null;
  return { projects: result.rows.map((project) => ({ ...project, isMyAlliance: mine?.alliance_id === project.alliance_id, canContribute: mine?.alliance_id === project.alliance_id && project.status === 'funding' && project.sector_held })) };
}

export async function createMegaProject(userId, input) {
  const sectorKey = String(input?.sectorKey || '');
  const projectType = String(input?.projectType || '');
  if (!isValidSectorKey(sectorKey)) throw new HttpError(400, 'INVALID_SECTOR', 'Choose a valid sector.');
  const definition = Object.hasOwn(MEGA_PROJECTS, projectType) ? MEGA_PROJECTS[projectType] : null;
  if (!definition) throw new HttpError(400, 'INVALID_PROJECT_TYPE', 'Unknown megastructure project.');
  return withTransaction(async (client) => {
    const membership = await client.query('SELECT alliance_id,role FROM alliance_members WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!membership.rowCount || !['founder','officer'].includes(membership.rows[0].role)) throw new HttpError(403, 'ALLIANCE_OFFICER_REQUIRED', 'Only alliance founders and officers can start a megastructure project.');
    const allianceId = membership.rows[0].alliance_id;
    const control = await client.query('SELECT controller_alliance_id FROM sector_control WHERE sector_key=$1 FOR UPDATE', [sectorKey]);
    if (!control.rowCount || control.rows[0].controller_alliance_id !== allianceId) throw new HttpError(403, 'SECTOR_CONTROL_REQUIRED', 'Your alliance must control this sector before starting a megastructure.');
    // One project of a type per sector and alliance (finding O6): a project left by an alliance that lost the sector
    // gives it no bonus and does not stop the new controller from building its own.
    const existing = await client.query(
      'SELECT 1 FROM mega_projects WHERE sector_key=$1 AND project_type=$2 AND alliance_id=$3', [sectorKey, projectType, allianceId]
    );
    if (existing.rowCount) throw new HttpError(409, 'PROJECT_ALREADY_EXISTS', 'Your alliance already has this megastructure project in the sector.');
    const created = await client.query(
      `INSERT INTO mega_projects(sector_key,alliance_id,project_type,requirements,funded,build_seconds,created_by)
       VALUES($1,$2,$3,$4::jsonb,'{"metal":0,"nanite":0,"plasma":0,"data":0}'::jsonb,$5,$6) RETURNING *`,
      [sectorKey, allianceId, projectType, JSON.stringify(definition.requirements), definition.buildSeconds, userId]
    );
    await client.query(
      `INSERT INTO galactic_chronicle_events(event_type,sector_key,alliance_id,project_id,title,narrative,metadata)
       VALUES('mega_project_started',$1,$2,$3,$4,$5,$6::jsonb)`,
      [sectorKey, allianceId, created.rows[0].id, `${definition.name} project announced`, `The ${definition.name} project has been opened for alliance contributions.`, JSON.stringify({ projectType })]
    );
    return { project: created.rows[0], definition };
  });
}

export async function contributeToMegaProject(userId, projectId, input, idempotencyHeader) {
  assertUuid(projectId, 'projectId');
  const planetId = assertUuid(input?.planetId, 'planetId');
  const idempotencyKey = assertIdempotency(idempotencyHeader);
  const resources = normalizeResources(input?.resources);
  const requestHash = hashRequest(projectId, planetId, resources);
  return withTransaction(async (client) => {
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    const replay = await client.query('SELECT * FROM mega_project_contributions WHERE user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different project contribution.');
      return { replayed: true, contribution: replay.rows[0] };
    }
    const projectResult = await client.query('SELECT * FROM mega_projects WHERE id=$1 FOR UPDATE', [projectId]);
    if (!projectResult.rowCount) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Megastructure project not found.');
    const project = projectResult.rows[0];
    if (project.status !== 'funding') throw new HttpError(409, 'PROJECT_NOT_FUNDING', 'This project is no longer accepting contributions.');
    const membership = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    if (!membership.rowCount || membership.rows[0].alliance_id !== project.alliance_id) throw new HttpError(403, 'PROJECT_ALLIANCE_REQUIRED', 'Only members of the project alliance may contribute.');
    // A project keeps its funding when the sector falls, but new contributions need the sector back.
    // FOR SHARE holds off a capture that would change the controller while this contribution commits.
    const control = await client.query('SELECT controller_alliance_id FROM sector_control WHERE sector_key=$1 FOR SHARE', [project.sector_key]);
    if (!control.rowCount || control.rows[0].controller_alliance_id !== project.alliance_id) {
      throw new HttpError(409, 'SECTOR_CONTROL_LOST', 'Your alliance no longer controls this sector, so the project cannot take contributions until the sector is retaken.');
    }
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId,userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Contribution planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const capped = capProjectContribution(project.funded, project.requirements, resources);
    if (!capped.ok) throw new HttpError(400, capped.code, capped.code === 'EMPTY_CONTRIBUTION' ? 'Contribute at least one resource.' : `Contribution exceeds remaining ${capped.resource} requirement.`, capped);
    for (const key of RESOURCE_KEYS) {
      if (Number(planet[key]) < capped.resources[key]) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', `Not enough ${key}.`, { resource: key, available: Number(planet[key]), requested: capped.resources[key] });
    }
    const funded = mergeFunding(project.funded, capped.resources);
    const ready = projectReadiness(funded, project.requirements);
    const updated = await client.query(
      `UPDATE mega_projects SET funded=$2::jsonb,status=CASE WHEN $3 THEN 'building' ELSE 'funding' END,
         started_at=CASE WHEN $3 THEN now() ELSE started_at END,
         completes_at=CASE WHEN $3 THEN now() + (build_seconds * interval '1 second') ELSE completes_at END,updated_at=now()
       WHERE id=$1 RETURNING *`, [projectId,JSON.stringify(funded),ready]
    );
    await client.query(
      `UPDATE planets SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4,data=data-$5 WHERE id=$1`,
      [planetId,capped.resources.metal,capped.resources.nanite,capped.resources.plasma,capped.resources.data]
    );
    const season = await getActiveSeason(client);
    const priorContribution = season ? await client.query(
      `SELECT COALESCE(sum((resources->>'metal')::bigint + (resources->>'nanite')::bigint +
                           (resources->>'plasma')::bigint + (resources->>'data')::bigint),0)::bigint AS total
         FROM mega_project_contributions WHERE user_id=$1 AND created_at >= $2`, [userId, season.starts_at]
    ) : { rows: [{ total: 0 }] };
    const previousTotal = Number(priorContribution.rows[0].total || 0);
    const addedTotal = Object.values(capped.resources).reduce((sum,value)=>sum+value,0);
    const score = Math.max(0, Math.floor((previousTotal + addedTotal) / 1000) - Math.floor(previousTotal / 1000));
    const contribution = await client.query(
      `INSERT INTO mega_project_contributions(project_id,user_id,planet_id,resources,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4::jsonb,$5,$6) RETURNING *`,
      [projectId,userId,planetId,JSON.stringify(capped.resources),idempotencyKey,requestHash]
    );
    await addSeasonScores(client, { userId, allianceId: project.alliance_id, personalPoints: score, alliancePoints: score });
    if (ready) {
      await client.query(
        `INSERT INTO galactic_chronicle_events(event_type,sector_key,alliance_id,project_id,title,narrative,metadata)
         VALUES('mega_project_started',$1,$2,$3,$4,$5,$6::jsonb)`,
        [project.sector_key,project.alliance_id,projectId,`${MEGA_PROJECTS[project.project_type].name} construction started`,`The alliance funded the project. Construction is now underway.`,JSON.stringify({projectType:project.project_type,completesAt:updated.rows[0].completes_at})]
      );
    }
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'mega_project.contributed','mega_project',$2,$3::jsonb)`,
      [userId,projectId,JSON.stringify({resources:capped.resources,funded,ready,score})]
    );
    return { replayed: false, contribution: contribution.rows[0], project: updated.rows[0], funded, requirements: project.requirements, ready, score };
  });
}

export async function processDueMegaProjects(client, batchSize = 20, { logger = console, guard } = {}) {
  // Plan item Y3: each project runs in its own savepoint, so one that fails is retried next cycle.
  const due = await client.query(
    `SELECT * FROM mega_projects WHERE status='building' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1,Math.min(100,batchSize))]
  );
  for (const project of due.rows) {
    await runIsolated(client, `mega_project ${project.id}`, async () => {
      const updated = await client.query(
        `UPDATE mega_projects SET status='operational',operational_at=now(),updated_at=now() WHERE id=$1 AND status='building' RETURNING *`,
        [project.id]
      );
      if (!updated.rowCount) return;
      const definition = MEGA_PROJECTS[project.project_type];
      await client.query(
        `INSERT INTO galactic_chronicle_events(event_type,sector_key,alliance_id,project_id,title,narrative,metadata)
         VALUES('mega_project_completed',$1,$2,$3,$4,$5,$6::jsonb)`,
        [project.sector_key,project.alliance_id,project.id,`${definition.name} is operational`,`The alliance has completed the ${definition.name}. ${definition.effect.label}.`,JSON.stringify({projectType:project.project_type,effect:definition.effect})]
      );
      await client.query(
        `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
         SELECT am.user_id,'mega_project.operational',$2,$3,$4::jsonb FROM alliance_members am WHERE am.alliance_id=$1`,
        [project.alliance_id,`${definition.name} is operational`,`Your alliance megastructure is online: ${definition.effect.label}.`,JSON.stringify({projectId:project.id,sectorKey:project.sector_key,projectType:project.project_type,effect:definition.effect})]
      );
    }, { logger, guard });
  }
  return due.rowCount;
}

export async function rotateSeasonsIfDue(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('orvanta-season-rotation'))");
  const current = await client.query("SELECT * FROM game_seasons WHERE status='active' ORDER BY season_number DESC LIMIT 1 FOR UPDATE");
  if (current.rowCount && new Date(current.rows[0].ends_at).getTime() > Date.now()) return current.rows[0];
  if (current.rowCount) {
    const ended = current.rows[0];
    await client.query("UPDATE game_seasons SET status='completed' WHERE id=$1 AND status='active'", [ended.id]);
    await client.query(
      `INSERT INTO galactic_chronicle_events(event_type,title,narrative,metadata)
       VALUES('season_completed',$1,$2,$3::jsonb)`,
      [`${ended.name} concluded`,`${ended.name} has concluded. Final rankings are now archived.`,JSON.stringify({seasonId:ended.id,seasonNumber:ended.season_number})]
    );
  }
  const nextNumber = current.rowCount ? Number(current.rows[0].season_number) + 1 : Number((await client.query('SELECT COALESCE(max(season_number),0)+1 AS next_number FROM game_seasons')).rows[0].next_number);
  const next = await client.query(
    `INSERT INTO game_seasons(season_number,name,status,starts_at,ends_at)
     VALUES($1,$2,'active',now(),now()+($3*interval '1 day')) RETURNING *`,
    [nextNumber,`Season ${nextNumber} · Expanding Frontiers`,SEASON_DAYS]
  );
  await client.query(
    `INSERT INTO galactic_chronicle_events(event_type,title,narrative,metadata)
     VALUES('season_started',$1,$2,$3::jsonb)`,
    [`${next.rows[0].name} started`,`A new ${SEASON_DAYS}-day galactic season has begun.`,JSON.stringify({seasonId:next.rows[0].id,seasonNumber:nextNumber})]
  );
  return next.rows[0];
}

export async function getCurrentSeason() {
  const result = await pool.query("SELECT id,season_number,name,status,starts_at,ends_at,EXTRACT(EPOCH FROM (ends_at-now()))::int AS seconds_remaining FROM game_seasons WHERE status='active' ORDER BY season_number DESC LIMIT 1");
  return result.rows[0] || null;
}

export async function getSeasonLeaderboard(userId, category = 'players', limit = 50) {
  const safeLimit = Math.max(5,Math.min(100,Number(limit)||50));
  const season = await getCurrentSeason();
  if (!season) return { season: null, category, entries: [] };
  if (category === 'players') {
    const result = await pool.query(
      `SELECT s.score,s.user_id,u.username,COALESCE(pp.display_name,u.username) AS display_name,e.name AS empire_name,
              row_number() OVER (ORDER BY s.score DESC,s.updated_at ASC) AS rank
         FROM season_player_scores s JOIN users u ON u.id=s.user_id
         LEFT JOIN player_profiles pp ON pp.user_id=u.id LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player'
        WHERE s.season_id=$1 AND u.status='active' AND e.peace_since IS NULL ORDER BY s.score DESC,s.updated_at ASC LIMIT $2`, [season.id,safeLimit]
    );
    return { season, category, entries: result.rows.map((row)=>({...row,isMe:row.user_id===userId})) };
  }
  if (category === 'alliances') {
    const result = await pool.query(
      `SELECT s.score,s.alliance_id,a.name,a.tag,(SELECT count(*)::int FROM alliance_members m WHERE m.alliance_id=a.id) AS member_count,
              row_number() OVER (ORDER BY s.score DESC,s.updated_at ASC) AS rank
         FROM season_alliance_scores s JOIN alliances a ON a.id=s.alliance_id
        WHERE s.season_id=$1 ORDER BY s.score DESC,s.updated_at ASC LIMIT $2`, [season.id,safeLimit]
    );
    const mine = await pool.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1',[userId]);
    return { season, category, entries: result.rows.map((row)=>({...row,isMyAlliance:mine.rows[0]?.alliance_id===row.alliance_id})) };
  }
  throw new HttpError(400,'INVALID_LEADERBOARD_CATEGORY','Category must be players or alliances.');
}
