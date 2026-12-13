/**
 * Plan item Y3: the science path in the database. The station board, scans, experiments and the atlas; the worker
 * resolves scans and experiment stages here. An experiment's seed stays on the server and its result is drawn only
 * when the second stage ends. Side technology factors are read through side-techs.js.
 */
import { createHash, randomInt } from 'node:crypto';
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { settlePlanetEconomy } from './game.js';
import { empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { validateIdempotencyKey } from './social-utils.js';
import { UUID_PATTERN } from './validation.js';
import { activeSideTechKeys } from './science-effects.js';
import {
  ANOMALY_CLASSES, MAX_ACTIVE_EXPERIMENTS, MAX_STORED_ANOMALIES, MAX_WEAKNESS_CHARGES, NEST_WEAKNESS_FACTOR, NEW_ENTRY_HOURS,
  PHENOMENA, PHENOMENON_BY_KEY, PROTOCOLS, QUALITY_HOURS, SCAN_DATA_COST, SCAN_HOURS, SCAN_SECONDS, SIDE_TECHS, anomalyClass,
  experimentResult, protocol, publicExperiment, scanClass, scienceTitle, sideTech
} from './science-engine.js';

async function playerEmpire(client, userId, lock = false) {
  const result = await client.query(
    `SELECT id,name,empire_level FROM empires WHERE user_id=$1 AND owner_type='player'${lock ? ' FOR NO KEY UPDATE' : ''}`, [userId]
  );
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

async function scienceRow(client, empireId) {
  await client.query('INSERT INTO empire_science(empire_id) VALUES($1) ON CONFLICT(empire_id) DO NOTHING', [empireId]);
  return (await client.query('SELECT * FROM empire_science WHERE empire_id=$1 FOR UPDATE', [empireId])).rows[0];
}

async function storedAnomalies(client, empireId) {
  const result = await client.query("SELECT count(*)::int AS count FROM science_anomalies WHERE empire_id=$1 AND status='stored'", [empireId]);
  return result.rows[0].count;
}

/** Stores an anomaly when the station has room. Returns the new row, or null when it is full or already stored. */
export async function addAnomaly(client, { empireId, anomalyClass: classKey, source, sourceId }) {
  if (!anomalyClass(classKey)) return null;
  if (await storedAnomalies(client, empireId) >= MAX_STORED_ANOMALIES) return null;
  const inserted = await client.query(
    `INSERT INTO science_anomalies(empire_id,anomaly_class,source,source_id) VALUES($1,$2,$3,$4)
     ON CONFLICT(empire_id,source,source_id) DO NOTHING RETURNING *`, [empireId, classKey, source, String(sourceId)]
  );
  return inserted.rows[0] || null;
}

/** Every new station starts with one faint signal, so the path opens without an expedition. */
async function giveHomeSignal(client, empireId) {
  const row = await scienceRow(client, empireId);
  if (row.home_signal_given) return row;
  await addAnomaly(client, { empireId, anomalyClass: 'faint', source: 'home_signal', sourceId: 'home' });
  await client.query('UPDATE empire_science SET home_signal_given=TRUE,updated_at=now() WHERE empire_id=$1', [empireId]);
  return { ...row, home_signal_given: true };
}

async function atlasView(client, empireId) {
  const mine = await client.query('SELECT phenomenon_key,quality,first_finder,found_at FROM science_atlas WHERE empire_id=$1', [empireId]);
  const firsts = await client.query(
    `SELECT a.phenomenon_key,e.name AS empire_name,a.found_at FROM science_atlas a JOIN empires e ON e.id=a.empire_id
      WHERE a.first_finder`
  );
  const mineByKey = new Map(mine.rows.map((row) => [row.phenomenon_key, row]));
  const firstByKey = new Map(firsts.rows.map((row) => [row.phenomenon_key, row]));
  return PHENOMENA.map((entry) => {
    const own = mineByKey.get(entry.key);
    const first = firstByKey.get(entry.key);
    return {
      key: entry.key, anomalyClass: entry.anomalyClass,
      // A phenomenon nobody has charted keeps its name and yield hidden.
      name: own || first ? entry.name : null,
      yield: own ? entry.yield : null,
      charted: Boolean(own), quality: own?.quality || null, foundAt: own?.found_at || null, firstFinder: own?.first_finder || false,
      firstFoundBy: first ? { empireName: first.empire_name, foundAt: first.found_at } : null
    };
  });
}

async function sideTechView(client, empireId) {
  const rows = await client.query('SELECT tech_key,active,unlocked_at FROM science_side_techs WHERE empire_id=$1', [empireId]);
  const byKey = new Map(rows.rows.map((row) => [row.tech_key, row]));
  return Object.values(SIDE_TECHS).map((tech) => ({
    key: tech.key, name: tech.name, effect: tech.effect, factors: tech.factors,
    unlocked: byKey.has(tech.key), active: byKey.get(tech.key)?.active || false
  }));
}

async function scienceState(client, empire) {
  const row = await giveHomeSignal(client, empire.id);
  const anomalies = await client.query(
    "SELECT id,anomaly_class,source,status,created_at FROM science_anomalies WHERE empire_id=$1 AND status<>'studied' ORDER BY created_at", [empire.id]
  );
  const scans = await client.query(
    "SELECT id,status,data_cost,started_at,completes_at FROM science_scans WHERE empire_id=$1 AND status='active' ORDER BY started_at", [empire.id]
  );
  const experiments = await client.query('SELECT * FROM science_experiments WHERE empire_id=$1 ORDER BY started_at DESC LIMIT 10', [empire.id]);
  const atlas = await atlasView(client, empire.id);
  return {
    classes: Object.values(ANOMALY_CLASSES),
    scan: { dataCost: SCAN_DATA_COST, seconds: SCAN_SECONDS },
    maxStoredAnomalies: MAX_STORED_ANOMALIES,
    maxActiveExperiments: MAX_ACTIVE_EXPERIMENTS,
    anomalies: anomalies.rows,
    scans: scans.rows,
    experiments: experiments.rows.map((experiment) => publicExperiment(experiment)),
    atlas,
    title: scienceTitle(atlas.filter((entry) => entry.charted).length),
    weaknessCharges: Number(row.weakness_charges),
    maxWeaknessCharges: MAX_WEAKNESS_CHARGES,
    nestWeaknessFactor: NEST_WEAKNESS_FACTOR,
    scienceChainOpen: row.science_chain_open,
    sideTechs: await sideTechView(client, empire.id)
  };
}

export async function getScienceBoard(userId) {
  return withTransaction(async (client) => scienceState(client, await playerEmpire(client, userId)));
}

/** Locks the origin planet, settles it and takes the data, or refuses without taking anything. */
async function payData(client, empireId, planetId, amount) {
  const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empireId]);
  if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
  const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
  if (Number(planet.data) < amount) throw new HttpError(409, 'INSUFFICIENT_DATA', `This needs ${amount} data.`, { dataCost: amount });
  await client.query('UPDATE planets SET data=data-$2 WHERE id=$1', [planet.id, amount]);
}

function originPlanet(input) {
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_PATTERN.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  return planetId;
}

function hashOf(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function replayed(client, table, userId, idempotencyKey, requestHash) {
  const replay = await client.query(`SELECT * FROM ${table} WHERE user_id=$1 AND idempotency_key=$2`, [userId, idempotencyKey]);
  if (!replay.rowCount) return null;
  if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different request.');
  return replay.rows[0];
}

export async function startScan(userId, input, idempotencyHeader) {
  const idempotencyKey = validateIdempotencyKey(idempotencyHeader);
  const planetId = originPlanet(input);
  const requestHash = hashOf({ kind: 'scan', planetId });
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const replay = await replayed(client, 'science_scans', userId, idempotencyKey, requestHash);
    if (replay) return { replayed: true, scan: { id: replay.id, status: replay.status, completesAt: replay.completes_at } };
    const active = await client.query("SELECT 1 FROM science_scans WHERE empire_id=$1 AND status='active'", [empire.id]);
    if (active.rowCount) throw new HttpError(409, 'SCAN_RUNNING', 'The station is already scanning.');
    if (await storedAnomalies(client, empire.id) >= MAX_STORED_ANOMALIES) {
      throw new HttpError(409, 'STATION_FULL', `The station holds ${MAX_STORED_ANOMALIES} anomalies. Study one first.`);
    }
    await payData(client, empire.id, planetId, SCAN_DATA_COST);
    const scan = await client.query(
      `INSERT INTO science_scans(empire_id,user_id,planet_id,seed,data_cost,completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,now()+($6 * interval '1 second'),$7,$8) RETURNING id,status,completes_at`,
      [empire.id, userId, planetId, randomInt(1, 2_000_000_000), SCAN_DATA_COST, SCAN_SECONDS, idempotencyKey, requestHash]
    );
    return { replayed: false, scan: { id: scan.rows[0].id, status: scan.rows[0].status, completesAt: scan.rows[0].completes_at }, dataCost: SCAN_DATA_COST };
  });
}

export async function startExperiment(userId, input, idempotencyHeader) {
  const idempotencyKey = validateIdempotencyKey(idempotencyHeader);
  const planetId = originPlanet(input);
  const anomalyId = String(input?.anomalyId || '');
  if (!UUID_PATTERN.test(anomalyId)) throw new HttpError(400, 'INVALID_ANOMALY', 'A valid anomalyId is required.');
  const requestHash = hashOf({ kind: 'experiment', planetId, anomalyId });
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const replay = await replayed(client, 'science_experiments', userId, idempotencyKey, requestHash);
    if (replay) return { replayed: true, experiment: publicExperiment(replay) };
    const running = await client.query("SELECT count(*)::int AS count FROM science_experiments WHERE empire_id=$1 AND phase<>'complete'", [empire.id]);
    if (running.rows[0].count >= MAX_ACTIVE_EXPERIMENTS) throw new HttpError(409, 'EXPERIMENT_RUNNING', 'The station runs one experiment at a time.');
    const anomaly = await client.query('SELECT * FROM science_anomalies WHERE id=$1 AND empire_id=$2 FOR UPDATE', [anomalyId, empire.id]);
    if (!anomaly.rowCount) throw new HttpError(404, 'ANOMALY_NOT_FOUND', 'Anomaly not found at your station.');
    if (anomaly.rows[0].status !== 'stored') throw new HttpError(409, 'ANOMALY_NOT_STORED', 'This anomaly is already being studied or was studied.');
    const classDefinition = anomalyClass(anomaly.rows[0].anomaly_class);
    await payData(client, empire.id, planetId, classDefinition.dataCost);
    await client.query("UPDATE science_anomalies SET status='studying' WHERE id=$1", [anomalyId]);
    const experiment = await client.query(
      `INSERT INTO science_experiments(empire_id,user_id,anomaly_id,anomaly_class,planet_id,seed,data_cost,stage_completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,now()+($8 * interval '1 second'),$9,$10) RETURNING *`,
      [empire.id, userId, anomalyId, classDefinition.key, planetId, randomInt(1, 2_000_000_000), classDefinition.dataCost,
        classDefinition.stageSeconds, idempotencyKey, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'science.experiment.started','science_experiment',$2,$3::jsonb)`,
      [userId, experiment.rows[0].id, JSON.stringify({ anomalyClass: classDefinition.key, dataCost: classDefinition.dataCost })]
    );
    return { replayed: false, experiment: publicExperiment(experiment.rows[0]), dataCost: classDefinition.dataCost };
  });
}

export async function chooseProtocol(userId, experimentId, input) {
  if (!UUID_PATTERN.test(String(experimentId || ''))) throw new HttpError(400, 'INVALID_EXPERIMENT', 'A valid experiment id is required.');
  const chosen = protocol(input?.protocol);
  if (!chosen) throw new HttpError(400, 'PROTOCOL_NOT_FOUND', `Choose ${Object.keys(PROTOCOLS).join(' or ')}.`);
  return withTransaction(async (client) => {
    const result = await client.query('SELECT * FROM science_experiments WHERE id=$1 AND user_id=$2 FOR UPDATE', [experimentId, userId]);
    if (!result.rowCount) throw new HttpError(404, 'EXPERIMENT_NOT_FOUND', 'Experiment not found.');
    const experiment = result.rows[0];
    if (experiment.phase !== 'deciding') throw new HttpError(409, 'EXPERIMENT_NOT_DECIDING', 'This experiment is not waiting for a protocol.');
    const updated = await client.query(
      `UPDATE science_experiments SET protocol=$2,phase='resolving',stage_completes_at=now()+($3 * interval '1 second')
        WHERE id=$1 RETURNING *`, [experiment.id, chosen.key, anomalyClass(experiment.anomaly_class).stageSeconds]
    );
    return { experiment: publicExperiment(updated.rows[0]) };
  });
}

export async function setSideTech(userId, key, input) {
  const tech = sideTech(key);
  if (!tech) throw new HttpError(404, 'SIDE_TECH_NOT_FOUND', 'Side technology not found.');
  if (typeof input?.active !== 'boolean') throw new HttpError(400, 'INVALID_SIDE_TECH_STATE', 'Send { "active": true } or { "active": false }.');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const updated = await client.query(
      'UPDATE science_side_techs SET active=$3,changed_at=now() WHERE empire_id=$1 AND tech_key=$2 RETURNING tech_key', [empire.id, tech.key, input.active]
    );
    if (!updated.rowCount) throw new HttpError(409, 'SIDE_TECH_LOCKED', 'Chart the phenomenon that holds this plan first.');
    return { sideTechs: await sideTechView(client, empire.id), active: await activeSideTechKeys(client, empire.id) };
  });
}

async function notify(client, userId, type, title, body, metadata) {
  await client.query(
    'INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,$2,$3,$4,$5::jsonb)',
    [userId, type, title.slice(0, 120), body.slice(0, 500), JSON.stringify(metadata)]
  );
}

async function resolveScan(client, scan) {
  const classKey = scanClass(scan.seed);
  const anomaly = await addAnomaly(client, { empireId: scan.empire_id, anomalyClass: classKey, source: 'scan', sourceId: scan.id });
  await client.query("UPDATE science_scans SET status='completed',anomaly_id=$2,resolved_at=now() WHERE id=$1", [scan.id, anomaly?.id || null]);
  await awardEmpireXp(client, {
    empireId: scan.empire_id, path: 'science', sourceType: 'science_scan', sourceId: scan.id, points: empireXpForHours('science', SCAN_HOURS)
  });
  const name = ANOMALY_CLASSES[classKey].name;
  await notify(client, scan.user_id, 'science_scan_done', anomaly ? `Scan found a ${name.toLowerCase()}` : 'Scan finished',
    anomaly ? 'It is waiting at the station.' : 'The station was full, so the signal was lost.', { scanId: scan.id, anomalyClass: anomaly ? classKey : null });
}

/** A finding's cross reward. A chain or a plan comes with the first entry only; a weakness comes every time. */
async function grantYield(client, empireId, phenomenon, isNew) {
  if (phenomenon.yield === 'weakness') {
    await client.query(
      'UPDATE empire_science SET weakness_charges=LEAST($2,weakness_charges+1),updated_at=now() WHERE empire_id=$1', [empireId, MAX_WEAKNESS_CHARGES]
    );
    return { kind: 'weakness' };
  }
  if (!isNew) return null;
  if (phenomenon.yield === 'chain') {
    await client.query('UPDATE empire_science SET science_chain_open=TRUE,updated_at=now() WHERE empire_id=$1', [empireId]);
    return { kind: 'chain' };
  }
  await client.query(
    'INSERT INTO science_side_techs(empire_id,tech_key) VALUES($1,$2) ON CONFLICT(empire_id,tech_key) DO NOTHING', [empireId, phenomenon.techKey]
  );
  return { kind: 'plan', techKey: phenomenon.techKey, techName: SIDE_TECHS[phenomenon.techKey].name };
}

async function resolveExperiment(client, experiment) {
  const drawn = experimentResult({ anomalyClass: experiment.anomaly_class, protocol: experiment.protocol, seed: experiment.seed });
  await scienceRow(client, experiment.empire_id);
  let result = { quality: drawn.quality, phenomenon: null, newEntry: false, firstFinder: false, reward: null };
  if (drawn.phenomenon) {
    const phenomenon = PHENOMENON_BY_KEY[drawn.phenomenon];
    const entry = await client.query(
      `INSERT INTO science_atlas(empire_id,phenomenon_key,quality,first_finder,experiment_id)
       VALUES($1,$2,$3,NOT EXISTS(SELECT 1 FROM science_atlas WHERE phenomenon_key=$2 AND first_finder),$4)
       ON CONFLICT(empire_id,phenomenon_key) DO NOTHING RETURNING first_finder`,
      [experiment.empire_id, phenomenon.key, drawn.quality, experiment.id]
    );
    const isNew = entry.rowCount > 0;
    result = {
      quality: drawn.quality, phenomenon: phenomenon.key, phenomenonName: phenomenon.name, newEntry: isNew,
      firstFinder: isNew && entry.rows[0].first_finder, reward: await grantYield(client, experiment.empire_id, phenomenon, isNew)
    };
  }
  const hours = QUALITY_HOURS[drawn.quality] + (result.newEntry ? NEW_ENTRY_HOURS : 0);
  const award = await awardEmpireXp(client, {
    empireId: experiment.empire_id, path: 'science', sourceType: 'experiment', sourceId: experiment.id, points: empireXpForHours('science', hours)
  });
  result.empirePoints = award?.points || 0;
  await client.query(
    "UPDATE science_experiments SET phase='complete',stage_completes_at=NULL,result=$2::jsonb,resolved_at=now() WHERE id=$1",
    [experiment.id, JSON.stringify(result)]
  );
  await client.query("UPDATE science_anomalies SET status='studied' WHERE id=$1", [experiment.anomaly_id]);
  await notify(client, experiment.user_id, 'science_result',
    result.phenomenon ? `Charted: ${result.phenomenonName}` : 'The experiment found nothing',
    result.phenomenon ? `A ${drawn.quality} finding${result.firstFinder ? ', and you charted it first' : ''}.` : 'The field collapsed before a reading held.',
    { experimentId: experiment.id, quality: drawn.quality, phenomenon: result.phenomenon });
}

/** Worker stage: scans that finished, calibrations that wait for a protocol, experiments that resolve. */
export async function processDueScience(client, batchSize = 25) {
  const scans = await client.query(
    "SELECT * FROM science_scans WHERE status='active' AND completes_at<=now() ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED", [batchSize]
  );
  for (const scan of scans.rows) await resolveScan(client, scan);
  const stages = await client.query(
    `SELECT * FROM science_experiments WHERE phase IN ('calibrating','resolving') AND stage_completes_at<=now()
      ORDER BY stage_completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
  );
  for (const experiment of stages.rows) {
    if (experiment.phase === 'resolving') {
      await resolveExperiment(client, experiment);
      continue;
    }
    await client.query("UPDATE science_experiments SET phase='deciding',stage_completes_at=NULL WHERE id=$1", [experiment.id]);
    await notify(client, experiment.user_id, 'science_decision', 'Calibration finished', 'Choose a protocol to finish the experiment.', { experimentId: experiment.id });
  }
  return scans.rowCount + stages.rowCount;
}
