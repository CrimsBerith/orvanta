/**
 * Plan item C3 in the database: the guide's progress, its timer caps, claiming a step and skipping the guide.
 * Progress is counted from the game's own records since the guide began, so a step done early counts at once.
 */
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { applyResourceGrant } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import { uuidField } from './validation.js';
import { GUIDE_STEPS, GUIDE_TOTAL, guideCapSeconds } from './guide.js';

/** One query per step: how much of the step empire $1 has done since $2. */
const STEP_PROGRESS_SQL = Object.freeze({
  deep_bore: `SELECT count(*)::int AS done FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id
    WHERE p.empire_id=$1 AND bj.building_key='deep_bore' AND bj.status='completed' AND bj.completes_at>=$2`,
  first_expedition: `SELECT count(*)::int AS done FROM expeditions WHERE empire_id=$1 AND status='completed' AND resolved_at>=$2`,
  research_and_escort: `SELECT (
      (SELECT CASE WHEN EXISTS (SELECT 1 FROM research_jobs WHERE empire_id=$1 AND status='completed' AND completes_at>=$2) THEN 1 ELSE 0 END)
    + (SELECT CASE WHEN EXISTS (SELECT 1 FROM npc_pve_missions WHERE owner_empire_id=$1 AND status='completed' AND mission_type='escort' AND resolved_at>=$2) THEN 1 ELSE 0 END)
    )::int AS done`,
  path_taste: `SELECT (
      (SELECT count(*) FROM npc_pve_missions WHERE owner_empire_id=$1 AND status='completed' AND mission_type IN ('combat','recovery','survey') AND resolved_at>=$2)
    + (SELECT count(*) FROM npc_trade_receipts WHERE player_empire_id=$1 AND created_at>=$2)
    + (SELECT count(*) FROM player_trade_receipts r JOIN empires e ON e.user_id=r.buyer_user_id WHERE e.id=$1 AND r.created_at>=$2)
    )::int AS done`
});

async function stepProgress(client, empireId, guide) {
  const definition = GUIDE_STEPS[guide.step];
  if (!definition) return 0;
  const done = (await client.query(STEP_PROGRESS_SQL[definition.key], [empireId, guide.created_at])).rows[0].done;
  return Math.min(definition.target, done);
}

/** Starts the guide for a newly created empire. */
export async function startGuide(client, empireId) {
  await client.query('INSERT INTO empire_guide(empire_id) VALUES($1) ON CONFLICT (empire_id) DO NOTHING', [empireId]);
}

/** The guide as the client shows it, or null for an empire that never had one. */
export async function guideState(client, empireId) {
  const result = await client.query('SELECT * FROM empire_guide WHERE empire_id=$1', [empireId]);
  if (!result.rowCount) return null;
  const guide = result.rows[0];
  const step = Number(guide.step);
  if (guide.status !== 'open') return { status: guide.status, step, total: GUIDE_TOTAL, current: null };
  const definition = GUIDE_STEPS[step];
  const progress = await stepProgress(client, empireId, { ...guide, step });
  return {
    status: 'open', step, total: GUIDE_TOTAL,
    current: {
      key: definition.key, title: definition.title, hint: definition.hint, target: definition.target,
      progress, ready: progress >= definition.target, reward: { ...definition.reward }
    }
  };
}

/** Guide timer caps end this long after the guide began, claimed or not (finding K3). */
export const GUIDE_CAP_WINDOW_MINUTES = 30;

/**
 * How many actions of a capped kind empire $1 has started since $2 (the open step began). $3 lists the keys the cap
 * covers for building and contract caps. Each capped action is allowed once per step.
 */
const CAPPED_USE_SQL = Object.freeze({
  building: `SELECT count(*)::int AS used FROM building_jobs bj JOIN planets p ON p.id=bj.planet_id
    WHERE p.empire_id=$1 AND bj.created_at>=$2 AND bj.status<>'cancelled' AND bj.building_key=ANY($3::text[])`,
  research: `SELECT count(*)::int AS used FROM research_jobs WHERE empire_id=$1 AND created_at>=$2 AND $3::text[] IS NOT NULL`,
  expedition: `SELECT count(*)::int AS used FROM expeditions WHERE empire_id=$1 AND started_at>=$2 AND $3::text[] IS NOT NULL`,
  contract: `SELECT count(*)::int AS used FROM npc_pve_missions WHERE owner_empire_id=$1 AND created_at>=$2 AND mission_type=ANY($3::text[])`
});

/**
 * The longest timer the open guide step allows for this action, or null when the guide sets none. A cap holds only
 * while the step is unfinished, for one action of each capped kind, and for the guide's first 30 minutes, so an
 * unclaimed step cannot keep a timer short forever.
 */
export async function guideTimerCap(client, empireId, action, detail) {
  const result = await client.query(
    `SELECT step,created_at,updated_at,created_at>now()-($2 * interval '1 minute') AS in_window
       FROM empire_guide WHERE empire_id=$1 AND status='open'`, [empireId, GUIDE_CAP_WINDOW_MINUTES]
  );
  if (!result.rowCount || !result.rows[0].in_window) return null;
  const guide = result.rows[0];
  const step = Number(guide.step);
  const cap = guideCapSeconds(step, action, detail);
  if (cap == null || !Object.hasOwn(CAPPED_USE_SQL, action)) return null;
  const definition = GUIDE_STEPS[step];
  if (await stepProgress(client, empireId, { ...guide, step }) >= definition.target) return null;
  const covered = definition.caps[action];
  const keys = covered && typeof covered === 'object' ? Object.keys(covered) : [];
  const used = (await client.query(CAPPED_USE_SQL[action], [empireId, guide.updated_at, keys])).rows[0].used;
  return used >= 1 ? null : cap;
}

async function playerEmpireId(client, userId) {
  const empire = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return empire.rows[0].id;
}

export async function getGuide(userId) {
  return withTransaction(async (client) => guideState(client, await playerEmpireId(client, userId)));
}

/** Pays a finished step's reward into one of the player's planets and opens the next step. */
export async function claimGuideStep(userId, planetIdInput) {
  const planetId = uuidField(planetIdInput, 'planetId');
  return withTransaction(async (client) => {
    const empireId = await playerEmpireId(client, userId);
    const result = await client.query("SELECT * FROM empire_guide WHERE empire_id=$1 AND status='open' FOR UPDATE", [empireId]);
    if (!result.rowCount) throw new HttpError(404, 'GUIDE_NOT_OPEN', 'There is no open guide step.');
    const guide = result.rows[0];
    const step = Number(guide.step);
    const definition = GUIDE_STEPS[step];
    const progress = await stepProgress(client, empireId, { ...guide, step });
    if (progress < definition.target) {
      throw new HttpError(409, 'GUIDE_STEP_NOT_DONE', 'This guide step is not finished yet.', { progress, target: definition.target });
    }
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empireId]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets for the reward.');
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    const reward = { ...definition.reward };
    const applied = applyResourceGrant(settled.planet, reward);
    if (Object.values(applied.overflow).some((value) => value > 0)) {
      throw new HttpError(409, 'STORAGE_CAPACITY', 'The reward does not fit in this planet storage. Upgrade the Storage Sphere or choose another planet.', { reward, overflow: applied.overflow });
    }
    await client.query(
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    const nextStep = step + 1;
    await client.query(
      `UPDATE empire_guide SET step=$2,status=$3,rewards=rewards || $4::jsonb,updated_at=now() WHERE empire_id=$1`,
      [empireId, nextStep, nextStep >= GUIDE_TOTAL ? 'done' : 'open', JSON.stringify([{ step: definition.key, reward, planetId }])]
    );
    return { step: definition.key, reward, planetId, guide: await guideState(client, empireId) };
  });
}

/** Closes the guide for good. Rewards already claimed stay; nothing else changes. */
export async function skipGuide(userId) {
  return withTransaction(async (client) => {
    const empireId = await playerEmpireId(client, userId);
    const result = await client.query(
      "UPDATE empire_guide SET status='skipped',updated_at=now() WHERE empire_id=$1 AND status='open' RETURNING empire_id", [empireId]
    );
    if (!result.rowCount) throw new HttpError(404, 'GUIDE_NOT_OPEN', 'There is no open guide to skip.');
    return { guide: await guideState(client, empireId) };
  });
}
