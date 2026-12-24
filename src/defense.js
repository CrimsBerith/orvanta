import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { settlePlanetEconomy } from './game.js';
import { runIsolated } from './savepoint.js';
import { DEFENSE_STRUCTURES, defenseBuildCost, defenseBuildDuration } from './defense-catalog.js';
import { UNIVERSE_SPEED } from './game-speed.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOURCE_KEYS = ['metal', 'nanite', 'plasma'];

function validatePlanetId(value) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, 'INVALID_PLANET', 'A valid planetId is required.');
  return value;
}

function canAfford(planet, costs) {
  return RESOURCE_KEYS.every((key) => Number(planet[key]) >= Number(costs[key] || 0));
}

export function getDefenseCatalog() {
  return Object.values(DEFENSE_STRUCTURES).map((item) => ({
    ...item,
    costs: { ...item.costs },
    category: 'planetary_defense',
    mobile: false
  }));
}

export async function getPlanetDefense(userId, planetIdInput) {
  const planetId = validatePlanetId(planetIdInput);
  const planet = await pool.query(
    `SELECT p.id,p.name,p.empire_id FROM planets p JOIN empires e ON e.id=p.empire_id
      WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player'`, [planetId, userId]
  );
  if (!planet.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found in your empire.');
  const [inventory, jobs] = await Promise.all([
    pool.query('SELECT defense_key,quantity,updated_at FROM planetary_defense_inventory WHERE planet_id=$1 ORDER BY defense_key', [planetId]),
    pool.query("SELECT id,defense_key,quantity,costs,started_at,completes_at,status FROM planetary_defense_jobs WHERE planet_id=$1 AND status='active' ORDER BY completes_at", [planetId])
  ]);
  const counts = Object.fromEntries(inventory.rows.map((row) => [row.defense_key, Number(row.quantity)]));
  return {
    planet: planet.rows[0],
    defenses: getDefenseCatalog().map((item) => ({ ...item, quantity: counts[item.key] || 0 })),
    activeJob: jobs.rows[0] || null,
    jobs: jobs.rows
  };
}

export async function startDefenseBuild(userId, input) {
  const planetId = validatePlanetId(input?.planetId);
  const defenseKey = String(input?.defenseKey || '');
  const definition = Object.hasOwn(DEFENSE_STRUCTURES, defenseKey) ? DEFENSE_STRUCTURES[defenseKey] : null;
  if (!definition) throw new HttpError(404, 'DEFENSE_NOT_FOUND', 'Unknown defense structure.');
  const quantity = Number(input?.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > Math.min(100, definition.maxPerPlanet)) {
    throw new HttpError(400, 'INVALID_QUANTITY', `Quantity must be between 1 and ${Math.min(100, definition.maxPerPlanet)}.`);
  }

  return withTransaction(async (client) => {
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const active = await client.query("SELECT id FROM planetary_defense_jobs WHERE planet_id=$1 AND status='active' FOR UPDATE", [planetId]);
    if (active.rowCount) throw new HttpError(409, 'DEFENSE_QUEUE_BUSY', 'This planet already has an active defense construction job.');
    const currentResult = await client.query(
      `SELECT quantity FROM planetary_defense_inventory WHERE empire_id=$1 AND planet_id=$2 AND defense_key=$3 FOR UPDATE`,
      [planet.empire_id, planetId, defenseKey]
    );
    const current = Number(currentResult.rows[0]?.quantity || 0);
    if (current + quantity > definition.maxPerPlanet) throw new HttpError(409, 'DEFENSE_CAP_REACHED', `This planet can have at most ${definition.maxPerPlanet} ${definition.name} units.`);
    const costs = defenseBuildCost(defenseKey, quantity);
    if (!canAfford(planet, costs)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources to build this defense.', { costs });
    const durationSeconds = Math.max(15, Math.ceil(defenseBuildDuration(defenseKey, quantity) / UNIVERSE_SPEED));
    await client.query(
      `UPDATE planets SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4 WHERE id=$1`,
      [planetId, costs.metal, costs.nanite, costs.plasma]
    );
    const job = await client.query(
      `INSERT INTO planetary_defense_jobs(owner_user_id,empire_id,planet_id,defense_key,quantity,costs,completes_at)
       VALUES($1,$2,$3,$4,$5,$6::jsonb,now()+($7 * interval '1 second')) RETURNING *`,
      [userId, planet.empire_id, planetId, defenseKey, quantity, JSON.stringify(costs), durationSeconds]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'defense.build.started','planetary_defense_job',$2,$3::jsonb)`,
      [userId, job.rows[0].id, JSON.stringify({ planetId, defenseKey, quantity, costs, durationSeconds })]
    );
    return { job: job.rows[0], costs, durationSeconds };
  });
}

export async function processDueDefenseJobs(client, batchSize = 50, { logger = console, guard } = {}) {
  const due = await client.query(
    `SELECT * FROM planetary_defense_jobs WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  // Plan item Y3: each job in its own savepoint, so one that fails is retried next cycle and the others go through.
  for (const job of due.rows) {
    await runIsolated(client, `defense_job ${job.id}`, () => completeDefenseJob(client, job), { logger, guard });
  }
  return due.rowCount;
}

async function completeDefenseJob(client, job) {
  await client.query(
    `INSERT INTO planetary_defense_inventory(empire_id,planet_id,defense_key,quantity)
     VALUES($1,$2,$3,$4)
     ON CONFLICT(empire_id,planet_id,defense_key)
     DO UPDATE SET quantity=planetary_defense_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
    [job.empire_id, job.planet_id, job.defense_key, job.quantity]
  );
  await client.query("UPDATE planetary_defense_jobs SET status='completed' WHERE id=$1", [job.id]);
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
     VALUES($1,'defense_ready','Planetary defense completed',$2,$3::jsonb)`,
    [job.owner_user_id, `${job.quantity} ${DEFENSE_STRUCTURES[job.defense_key]?.name || job.defense_key} units are operational.`, JSON.stringify({ jobId: job.id, planetId: job.planet_id, defenseKey: job.defense_key, quantity: job.quantity })]
  );
}
