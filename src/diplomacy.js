/**
 * Plan item Y2: diplomacy in the database. An envoy pays its gift (goodwill) when it leaves; the worker brings it
 * home, pays standing or writes the NPC's counter-offer, and awards diplomacy points for the trip. Signing pays the
 * tribute from one planet and starts the treaty. Breaking a treaty costs the fixed penalty in diplomacy-engine.js.
 * Alliance duties are set here; the charter itself is fed in alliance-charter.js.
 */
import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { settlePlanetEconomy } from './game.js';
import { EVENT_HOURS, empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { adjustNpcRelation, reputationByHandle } from './npc-reputation-db.js';
import { validateIdempotencyKey } from './social-utils.js';
import { withoutSecretFields } from './public-rows.js';
import { UUID_PATTERN } from './validation.js';
import { keBundle } from './trade-engine.js';
import { runIsolated } from './savepoint.js';
import {
  ALLIANCE_DUTIES, BREAK_COOLDOWN_HOURS, DUTY_CHANGE_HOURS, ENVOY_TARGETS, GOODWILL_GIFT_KE, GOODWILL_REPUTATION,
  MAX_ACTIVE_ENVOYS, MAX_BARGAIN_ROUNDS, OFFER_HOURS, SIGNING_REPUTATION, TREATY_DAYS, TREATY_TYPES, allianceDuty,
  bargainChance, bargainRound, breakPenalty, charterProgress, envoySeconds, envoyTitle, openingTribute, surveyReputation,
  treatyType, tributeRange
} from './diplomacy-engine.js';

async function playerEmpire(client, userId, lock = false) {
  const result = await client.query(
    `SELECT id,empire_level FROM empires WHERE user_id=$1 AND owner_type='player'${lock ? ' FOR NO KEY UPDATE' : ''}`, [userId]
  );
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return result.rows[0];
}

async function signedCount(client, empireId) {
  const result = await client.query('SELECT count(*)::int AS count FROM diplomacy_treaties WHERE empire_id=$1', [empireId]);
  return result.rows[0].count;
}

async function activeTreatyCount(client, empireId) {
  const result = await client.query("SELECT count(*)::int AS count FROM diplomacy_treaties WHERE empire_id=$1 AND status='active'", [empireId]);
  return result.rows[0].count;
}

/** When the cooldown after a broken treaty with this NPC ends, or null when there is none. */
async function cooldownUntil(client, empireId, handle) {
  const result = await client.query(
    "SELECT max(cooldown_until) AS until FROM diplomacy_treaties WHERE empire_id=$1 AND npc_handle=$2 AND status='broken' AND cooldown_until>now()",
    [empireId, handle]
  );
  return result.rows[0].until || null;
}

async function treatyBlock(client, empireId, handle) {
  const active = await client.query("SELECT 1 FROM diplomacy_treaties WHERE empire_id=$1 AND npc_handle=$2 AND status='active'", [empireId, handle]);
  if (active.rowCount) throw new HttpError(409, 'TREATY_ALREADY_ACTIVE', 'A treaty with this NPC is already running.');
  const until = await cooldownUntil(client, empireId, handle);
  if (until) throw new HttpError(409, 'TREATY_COOLDOWN', 'This NPC will not sign again until the cooldown after the broken treaty ends.', { cooldownUntil: until });
}

function npcStanding(standing, handle) {
  const entry = standing.get(handle);
  if (!entry) throw new HttpError(409, 'NPC_UNAVAILABLE', 'This NPC is not taking envoys right now.');
  return entry;
}

export async function getDiplomacyBoard(userId) {
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const standing = await reputationByHandle(client, empire.id);
    const treaties = await client.query(
      `SELECT id,npc_handle,treaty_type,tribute,payment,status,signed_at,ends_at,ended_at,cooldown_until,outcome
         FROM diplomacy_treaties WHERE empire_id=$1 ORDER BY signed_at DESC LIMIT 20`, [empire.id]
    );
    const envoys = await client.query(
      `SELECT id,npc_handle,kind,treaty_type,treaty_days,gift,tribute,bargain_rounds,status,outcome,started_at,completes_at,offer_expires_at,resolved_at
         FROM diplomacy_envoys WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 20`, [userId]
    );
    const npcs = [];
    for (const target of Object.values(ENVOY_TARGETS)) {
      const entry = standing.get(target.handle);
      if (!entry) continue;
      const active = treaties.rows.find((row) => row.npc_handle === target.handle && row.status === 'active') || null;
      npcs.push({
        handle: target.handle, name: entry.name, tier: entry.tier, tierName: entry.tierName, score: entry.score,
        envoySeconds: envoySeconds(target.handle), activeTreaty: active, cooldownUntil: await cooldownUntil(client, empire.id, target.handle),
        treaties: Object.values(TREATY_TYPES).map((type) => ({
          key: type.key, open: entry.tier >= type.minTier, minTier: type.minTier,
          tribute: Object.fromEntries(Object.keys(TREATY_DAYS).map((days) => [days, tributeRange({ type: type.key, days, tier: entry.tier })]))
        }))
      });
    }
    const signed = await signedCount(client, empire.id);
    const title = envoyTitle(signed);
    return {
      maxActiveEnvoys: MAX_ACTIVE_ENVOYS,
      activeEnvoys: envoys.rows.filter((row) => row.status === 'active').length,
      goodwillGift: keBundle(GOODWILL_GIFT_KE, { roundUp: true }),
      goodwillReputation: GOODWILL_REPUTATION,
      treatyTypes: Object.values(TREATY_TYPES),
      treatyDays: Object.keys(TREATY_DAYS).map(Number),
      penalty: breakPenalty(),
      title, treatySlots: title.treatySlots, activeTreaties: await activeTreatyCount(client, empire.id),
      npcs,
      envoys: envoys.rows.map((row) => ({
        ...row,
        nextBargainChance: row.status === 'offer' && row.bargain_rounds < MAX_BARGAIN_ROUNDS
          ? bargainChance(row.bargain_rounds + 1, standing.get(row.npc_handle)?.tier || 1) : null
      })),
      treaties: treaties.rows,
      alliance: await allianceDutyView(client, userId)
    };
  });
}

function parseEnvoy(input) {
  const handle = String(input?.npcHandle || '');
  if (!Object.hasOwn(ENVOY_TARGETS, handle)) throw new HttpError(400, 'ENVOY_TARGET_NOT_FOUND', 'Choose one of the starter NPCs.');
  const kind = String(input?.kind || '');
  if (kind === 'goodwill') return { handle, kind, type: null, days: null };
  if (kind !== 'treaty') throw new HttpError(400, 'INVALID_ENVOY_KIND', 'An envoy goes on goodwill or to propose a treaty.');
  const type = treatyType(input?.treatyType);
  if (!type) throw new HttpError(400, 'TREATY_TYPE_NOT_FOUND', 'Choose a known treaty type.');
  const days = Number(input?.days);
  if (!Object.hasOwn(TREATY_DAYS, String(days))) throw new HttpError(400, 'INVALID_TREATY_DAYS', `A treaty runs for ${Object.keys(TREATY_DAYS).join(' or ')} days.`);
  return { handle, kind, type, days };
}

export async function startEnvoy(userId, input, idempotencyHeader) {
  const idempotencyKey = validateIdempotencyKey(idempotencyHeader);
  const planetId = String(input?.originPlanetId || '');
  if (!UUID_PATTERN.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid originPlanetId is required.');
  const requestHash = createHash('sha256').update(JSON.stringify({
    planetId, npcHandle: String(input?.npcHandle || ''), kind: String(input?.kind || ''),
    treatyType: input?.treatyType ?? null, days: input?.days ?? null
  })).digest('hex');

  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const replay = await client.query('SELECT * FROM diplomacy_envoys WHERE owner_user_id=$1 AND idempotency_key=$2', [userId, idempotencyKey]);
    if (replay.rowCount) {
      if (replay.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This idempotency key was already used for a different envoy.');
      return { replayed: true, envoy: withoutSecretFields(replay.rows[0]) };
    }
    const envoy = parseEnvoy(input);
    const active = await client.query("SELECT count(*)::int AS count FROM diplomacy_envoys WHERE owner_empire_id=$1 AND status='active'", [empire.id]);
    if (active.rows[0].count >= MAX_ACTIVE_ENVOYS) throw new HttpError(409, 'ENVOY_LIMIT', `You can have at most ${MAX_ACTIVE_ENVOYS} envoys out.`);
    const standing = npcStanding(await reputationByHandle(client, empire.id), envoy.handle);
    if (envoy.kind === 'treaty') {
      if (standing.tier < envoy.type.minTier) {
        throw new HttpError(403, 'TREATY_TIER_LOCKED', `${envoy.type.name} needs standing tier ${envoy.type.minTier} with this NPC.`, { minTier: envoy.type.minTier });
      }
      await treatyBlock(client, empire.id, envoy.handle);
      const pending = await client.query(
        "SELECT 1 FROM diplomacy_envoys WHERE owner_empire_id=$1 AND npc_handle=$2 AND kind='treaty' AND status IN ('active','offer')",
        [empire.id, envoy.handle]
      );
      if (pending.rowCount) throw new HttpError(409, 'TREATY_TALKS_OPEN', 'Talks with this NPC are already under way.');
      const title = envoyTitle(await signedCount(client, empire.id));
      if (await activeTreatyCount(client, empire.id) >= title.treatySlots) {
        throw new HttpError(409, 'TREATY_SLOTS_FULL', `Your title allows ${title.treatySlots} running treaties.`, { treatySlots: title.treatySlots });
      }
    }
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Origin planet not found in your empire.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const gift = envoy.kind === 'goodwill' ? keBundle(GOODWILL_GIFT_KE, { roundUp: true }) : null;
    if (gift) {
      const short = ['metal', 'nanite', 'plasma'].filter((key) => Number(planet[key]) < gift[key]);
      if (short.length) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources for the gift.', { gift, short });
      await client.query('UPDATE planets SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4 WHERE id=$1', [planet.id, gift.metal, gift.nanite, gift.plasma]);
    }
    const seconds = envoySeconds(envoy.handle);
    const row = await client.query(
      `INSERT INTO diplomacy_envoys(owner_user_id,owner_empire_id,origin_planet_id,npc_handle,kind,treaty_type,treaty_days,gift,seed,
         completes_at,idempotency_key,request_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,now()+($10 * interval '1 second'),$11,$12) RETURNING *`,
      [userId, empire.id, planet.id, envoy.handle, envoy.kind, envoy.type?.key || null, envoy.days, gift ? JSON.stringify(gift) : null,
        randomInt(1, 2_000_000_000), seconds, idempotencyKey, requestHash]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'diplomacy.envoy.sent','diplomacy_envoy',$2,$3::jsonb)`,
      [userId, row.rows[0].id, JSON.stringify({ npc: envoy.handle, kind: envoy.kind, treatyType: envoy.type?.key || null, days: envoy.days })]
    );
    return { replayed: false, envoy: withoutSecretFields(row.rows[0]), gift, durationSeconds: seconds };
  });
}

async function lockOffer(client, userId, envoyId) {
  if (!UUID_PATTERN.test(String(envoyId || ''))) throw new HttpError(400, 'INVALID_ENVOY', 'A valid envoy id is required.');
  const result = await client.query('SELECT * FROM diplomacy_envoys WHERE id=$1 AND owner_user_id=$2 FOR UPDATE', [envoyId, userId]);
  if (!result.rowCount) throw new HttpError(404, 'ENVOY_NOT_FOUND', 'Envoy not found.');
  const envoy = result.rows[0];
  if (envoy.status !== 'offer' || new Date(envoy.offer_expires_at).getTime() <= Date.now()) {
    throw new HttpError(409, 'OFFER_CLOSED', 'There is no open offer from this envoy.');
  }
  return envoy;
}

async function npcEmpireByHandle(client, handle) {
  const result = await client.query(
    `SELECT e.id,e.name FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
      WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.handle=$1`, [handle]
  );
  return result.rows[0] || null;
}

async function moveStanding(client, empireId, handle, delta) {
  if (!delta) return null;
  const npc = await npcEmpireByHandle(client, handle);
  if (!npc) return null;
  return adjustNpcRelation(client, { playerEmpireId: empireId, npcEmpireId: npc.id, delta, npcName: npc.name });
}

export async function bargainOffer(userId, envoyId) {
  return withTransaction(async (client) => {
    const envoy = await lockOffer(client, userId, envoyId);
    const rounds = Number(envoy.bargain_rounds);
    if (rounds >= MAX_BARGAIN_ROUNDS) throw new HttpError(409, 'BARGAIN_EXHAUSTED', 'The NPC will not move any further.');
    const standing = npcStanding(await reputationByHandle(client, envoy.owner_empire_id), envoy.npc_handle);
    const result = bargainRound({ tribute: Number(envoy.tribute), round: rounds + 1, tier: standing.tier, seed: envoy.seed });
    await client.query('UPDATE diplomacy_envoys SET tribute=$2,bargain_rounds=$3,updated_at=now() WHERE id=$1', [envoy.id, result.tribute, rounds + 1]);
    await moveStanding(client, envoy.owner_empire_id, envoy.npc_handle, -result.reputationLoss);
    return { envoyId: envoy.id, round: rounds + 1, ...result, roundsLeft: MAX_BARGAIN_ROUNDS - rounds - 1 };
  });
}

export async function declineOffer(userId, envoyId) {
  return withTransaction(async (client) => {
    const envoy = await lockOffer(client, userId, envoyId);
    await client.query("UPDATE diplomacy_envoys SET status='declined',resolved_at=now(),updated_at=now() WHERE id=$1", [envoy.id]);
    return { envoyId: envoy.id, status: 'declined' };
  });
}

export async function acceptOffer(userId, envoyId, input) {
  const planetId = String(input?.planetId || '');
  if (!UUID_PATTERN.test(planetId)) throw new HttpError(400, 'INVALID_PLANET', 'A valid planetId is required.');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId, true);
    const envoy = await lockOffer(client, userId, envoyId);
    // Bargaining costs standing, so the tier the treaty needs is checked again at signing (finding D10).
    const type = TREATY_TYPES[envoy.treaty_type];
    const standing = npcStanding(await reputationByHandle(client, empire.id), envoy.npc_handle);
    if (type && standing.tier < type.minTier) {
      throw new HttpError(403, 'TREATY_TIER_LOCKED', `${type.name} needs standing tier ${type.minTier} with this NPC.`, { minTier: type.minTier });
    }
    await treatyBlock(client, empire.id, envoy.npc_handle);
    const title = envoyTitle(await signedCount(client, empire.id));
    if (await activeTreatyCount(client, empire.id) >= title.treatySlots) {
      throw new HttpError(409, 'TREATY_SLOTS_FULL', `Your title allows ${title.treatySlots} running treaties.`, { treatySlots: title.treatySlots });
    }
    const planetResult = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found in your empire.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const payment = keBundle(Number(envoy.tribute), { roundUp: true });
    const short = ['metal', 'nanite', 'plasma'].filter((key) => Number(planet[key]) < payment[key]);
    if (short.length) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources for the tribute.', { payment, short });
    await client.query('UPDATE planets SET metal=metal-$2,nanite=nanite-$3,plasma=plasma-$4 WHERE id=$1', [planet.id, payment.metal, payment.nanite, payment.plasma]);
    const treaty = await client.query(
      `INSERT INTO diplomacy_treaties(empire_id,user_id,envoy_id,npc_handle,treaty_type,tribute,payment,ends_at)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,now()+($8 * interval '1 day')) RETURNING *`,
      [empire.id, userId, envoy.id, envoy.npc_handle, envoy.treaty_type, Number(envoy.tribute), JSON.stringify(payment), Number(envoy.treaty_days)]
    );
    await client.query("UPDATE diplomacy_envoys SET status='signed',resolved_at=now(),updated_at=now() WHERE id=$1", [envoy.id]);
    await moveStanding(client, empire.id, envoy.npc_handle, SIGNING_REPUTATION);
    const award = await awardEmpireXp(client, {
      empireId: empire.id, path: 'diplomacy', sourceType: 'treaty_signed', sourceId: envoy.id, points: empireXpForHours('diplomacy', EVENT_HOURS.treaty)
    });
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata) VALUES($1,'diplomacy.treaty.signed','diplomacy_treaty',$2,$3::jsonb)`,
      [userId, treaty.rows[0].id, JSON.stringify({ npc: envoy.npc_handle, treatyType: envoy.treaty_type, days: envoy.treaty_days, tribute: envoy.tribute })]
    );
    return { treaty: treaty.rows[0], payment, empirePoints: award?.points || 0, title: envoyTitle(await signedCount(client, empire.id)) };
  });
}

export async function breakTreaty(userId, treatyId) {
  if (!UUID_PATTERN.test(String(treatyId || ''))) throw new HttpError(400, 'INVALID_TREATY', 'A valid treaty id is required.');
  return withTransaction(async (client) => {
    const result = await client.query('SELECT * FROM diplomacy_treaties WHERE id=$1 AND user_id=$2 FOR UPDATE', [treatyId, userId]);
    if (!result.rowCount) throw new HttpError(404, 'TREATY_NOT_FOUND', 'Treaty not found.');
    const treaty = result.rows[0];
    if (treaty.status !== 'active') throw new HttpError(409, 'TREATY_NOT_ACTIVE', 'This treaty is no longer running.');
    const endsAtMs = new Date(treaty.ends_at).getTime();
    if (endsAtMs <= Date.now()) {
      // Finding D9: a treaty past its end has run its course; the worker just has not closed it yet. It ends as
      // expired, with no penalty, and shared surveys count only up to its end.
      const survey = treaty.treaty_type === 'shared_survey' ? surveyReputation(new Date(treaty.signed_at).getTime(), endsAtMs) : 0;
      await client.query("UPDATE diplomacy_treaties SET status='expired',ended_at=now(),outcome=$2::jsonb WHERE id=$1", [treaty.id, JSON.stringify({ surveyReputation: survey })]);
      const standing = await moveStanding(client, treaty.empire_id, treaty.npc_handle, survey);
      return { treatyId: treaty.id, broken: false, expired: true, reputationLoss: 0, surveyReputation: survey, tributeRefunded: false, cooldownHours: 0, score: standing?.score ?? null };
    }
    const penalty = breakPenalty();
    const survey = treaty.treaty_type === 'shared_survey' ? surveyReputation(new Date(treaty.signed_at).getTime(), Math.min(Date.now(), endsAtMs)) : 0;
    const outcome = { broken: true, reputationLoss: penalty.reputationLoss, surveyReputation: survey, tributeRefunded: false };
    await client.query(
      `UPDATE diplomacy_treaties SET status='broken',ended_at=now(),cooldown_until=now()+($2 * interval '1 hour'),outcome=$3::jsonb
        WHERE id=$1`, [treaty.id, penalty.cooldownHours, JSON.stringify(outcome)]
    );
    const standing = await moveStanding(client, treaty.empire_id, treaty.npc_handle, survey - penalty.reputationLoss);
    return { treatyId: treaty.id, ...outcome, cooldownHours: BREAK_COOLDOWN_HOURS, score: standing?.score ?? null };
  });
}

async function notify(client, userId, type, title, body, metadata) {
  await client.query(
    'INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,$2,$3,$4,$5::jsonb)',
    [userId, type, title.slice(0, 120), body.slice(0, 500), JSON.stringify(metadata)]
  );
}

/** Worker stage: envoys home, offers that lapsed, treaties that ran their course. */
export async function processDueDiplomacy(client, batchSize = 25, { logger = console, guard } = {}) {
  // Plan item Y3: each item below runs in its own savepoint, so one that fails is retried next cycle.
  const due = await client.query(
    `SELECT * FROM diplomacy_envoys WHERE status='active' AND completes_at<=now()
      ORDER BY completes_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
  );
  for (const envoy of due.rows) {
    await runIsolated(client, `diplomacy_envoy ${envoy.id}`, async () => {
      const npc = await npcEmpireByHandle(client, envoy.npc_handle);
      const name = npc?.name || envoy.npc_handle;
      // Points for the trip as planned, so an envoy that resolves late is worth no more than one on time.
      const award = await awardEmpireXp(client, {
        empireId: envoy.owner_empire_id, path: 'diplomacy', sourceType: 'envoy_mission', sourceId: envoy.id,
        points: empireXpForHours('diplomacy', envoySeconds(envoy.npc_handle) / 3600)
      });
      if (envoy.kind === 'goodwill') {
        const standing = await moveStanding(client, envoy.owner_empire_id, envoy.npc_handle, GOODWILL_REPUTATION);
        const outcome = { reputation: GOODWILL_REPUTATION, score: standing?.score ?? null, empirePoints: award?.points || 0 };
        await client.query("UPDATE diplomacy_envoys SET status='completed',outcome=$2::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1", [envoy.id, JSON.stringify(outcome)]);
        await notify(client, envoy.owner_user_id, 'diplomacy_envoy_home', 'Envoy home', `${name} welcomed your gift. Standing +${GOODWILL_REPUTATION}.`, { envoyId: envoy.id, outcome });
        return;
      }
      const standing = (await reputationByHandle(client, envoy.owner_empire_id)).get(envoy.npc_handle);
      const tribute = openingTribute({ type: envoy.treaty_type, days: envoy.treaty_days, tier: standing?.tier || 1, seed: envoy.seed });
      await client.query(
        `UPDATE diplomacy_envoys SET status='offer',tribute=$2,offer_expires_at=now()+($3 * interval '1 hour'),
                outcome=$4::jsonb,updated_at=now() WHERE id=$1`,
        [envoy.id, tribute, OFFER_HOURS, JSON.stringify({ openingTribute: tribute, empirePoints: award?.points || 0 })]
      );
      await notify(client, envoy.owner_user_id, 'diplomacy_offer', 'Treaty offer',
        `${name} will sign the ${TREATY_TYPES[envoy.treaty_type].name} for ${tribute} KE. The offer stands for ${OFFER_HOURS} hours.`,
        { envoyId: envoy.id, tribute });
    }, { logger, guard });
  }
  await client.query(
    "UPDATE diplomacy_envoys SET status='expired',resolved_at=now(),updated_at=now() WHERE status='offer' AND offer_expires_at<=now()"
  );
  const ended = await client.query(
    `SELECT * FROM diplomacy_treaties WHERE status='active' AND ends_at<=now() ORDER BY ends_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batchSize]
  );
  for (const treaty of ended.rows) {
    await runIsolated(client, `diplomacy_treaty ${treaty.id}`, async () => {
      const survey = treaty.treaty_type === 'shared_survey' ? surveyReputation(new Date(treaty.signed_at).getTime(), new Date(treaty.ends_at).getTime()) : 0;
      await client.query("UPDATE diplomacy_treaties SET status='expired',ended_at=now(),outcome=$2::jsonb WHERE id=$1", [treaty.id, JSON.stringify({ surveyReputation: survey })]);
      await moveStanding(client, treaty.empire_id, treaty.npc_handle, survey);
      await notify(client, treaty.user_id, 'diplomacy_treaty_ended', 'Treaty ended',
        `The ${TREATY_TYPES[treaty.treaty_type].name} has run its course.${survey ? ` Shared surveys: standing +${survey}.` : ''}`,
        { treatyId: treaty.id, surveyReputation: survey });
    }, { logger, guard });
  }
  return due.rowCount + ended.rowCount;
}

async function allianceDutyView(client, userId) {
  const member = await client.query(
    `SELECT am.alliance_id,am.contribution_points,d.duty,d.chosen_at,c.points
       FROM alliance_members am
       LEFT JOIN alliance_duties d ON d.user_id=am.user_id AND d.alliance_id=am.alliance_id
       LEFT JOIN alliance_charters c ON c.alliance_id=am.alliance_id
      WHERE am.user_id=$1`, [userId]
  );
  if (!member.rowCount) return null;
  const row = member.rows[0];
  const roster = await client.query(
    'SELECT duty,count(*)::int AS members FROM alliance_duties WHERE alliance_id=$1 GROUP BY duty', [row.alliance_id]
  );
  return {
    allianceId: row.alliance_id,
    duty: row.duty || null,
    dutyChosenAt: row.chosen_at || null,
    contribution: Number(row.contribution_points),
    duties: Object.values(ALLIANCE_DUTIES).map((duty) => ({ ...duty, members: roster.rows.find((entry) => entry.duty === duty.key)?.members || 0 })),
    charter: charterProgress(row.points || 0)
  };
}

export async function getAllianceCharter(userId) {
  const view = await allianceDutyView(pool, userId);
  if (!view) throw new HttpError(404, 'ALLIANCE_MEMBERSHIP_NOT_FOUND', 'You are not in an alliance.');
  return view;
}

export async function setAllianceDuty(userId, input) {
  const duty = allianceDuty(input?.duty);
  if (!duty) throw new HttpError(400, 'ALLIANCE_DUTY_NOT_FOUND', 'Choose commander, merchant, architect or explorer.');
  return withTransaction(async (client) => {
    const member = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!member.rowCount) throw new HttpError(404, 'ALLIANCE_MEMBERSHIP_NOT_FOUND', 'You are not in an alliance.');
    const allianceId = member.rows[0].alliance_id;
    const current = await client.query('SELECT alliance_id,duty,chosen_at FROM alliance_duties WHERE user_id=$1 FOR UPDATE', [userId]);
    const existing = current.rows[0];
    if (existing && existing.alliance_id === allianceId && existing.duty !== duty.key
      && Date.now() - new Date(existing.chosen_at).getTime() < DUTY_CHANGE_HOURS * 3_600_000) {
      throw new HttpError(409, 'ALLIANCE_DUTY_COOLDOWN', `You can change duty once every ${DUTY_CHANGE_HOURS} hours.`, {
        changeAt: new Date(new Date(existing.chosen_at).getTime() + DUTY_CHANGE_HOURS * 3_600_000).toISOString()
      });
    }
    if (existing && existing.alliance_id === allianceId && existing.duty === duty.key) return allianceDutyView(client, userId);
    await client.query(
      `INSERT INTO alliance_duties(user_id,alliance_id,duty) VALUES($1,$2,$3)
       ON CONFLICT(user_id) DO UPDATE SET alliance_id=EXCLUDED.alliance_id,duty=EXCLUDED.duty,chosen_at=now()`,
      [userId, allianceId, duty.key]
    );
    return allianceDutyView(client, userId);
  });
}
