import { createHash, randomInt } from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { applyResourceGrant, RESOURCE_CAPACITY_KEYS } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import {
  calculateBattleCargo, calculateFleetTravel, calculatePvpEligibility,
  selectDefenderFleet, simulateBattle, validateFleetManifest
} from './combat-engine.js';
import { splitSurvivorsAcrossSources } from './wreckage-engine.js';
import { calculateWreckageFromLosses } from './wreckage-engine.js';
import { createWreckageField } from './wreckage.js';
import { withoutSecretFields } from './public-rows.js';
import { withSavepoint } from './savepoint.js';
import { recordGameEvent } from './game-events.js';
import { attackFleetSlots } from './empire-level.js';
import { awardBattleXp } from './empire-progress.js';
import { defeatLine, defeatSummary, splitDefenderShare } from './battle-aftermath.js';
import { inPeace } from './peace-mode.js';
import { dailyIncomingLimit, hasOutgrownProtection, isProtected, plunderRate, protectionPhase } from './protection.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOURCE_KEYS = ['metal', 'nanite', 'plasma', 'data'];
const ATTACK_PAIR_COOLDOWN_MINUTES = 30;

function validateId(value, name) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new HttpError(400, 'INVALID_FIELD', `${name} is invalid.`);
  return value;
}

function validateIdempotency(value) {
  const key = String(value || '').trim();
  if (key.length < 8 || key.length > 120 || !/^[a-zA-Z0-9._:-]+$/.test(key)) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide a valid Idempotency-Key header (8–120 characters).');
  }
  return key;
}

function normalizeManifest(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
  return Object.fromEntries(Object.entries(json).map(([key, value]) => [key, Number(value)]).filter(([, value]) => value > 0));
}

function totalManifestShips(manifest) {
  return Object.values(manifest || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
}

export async function empirePowerScore(client, empireId) {
  const result = await client.query(
    `SELECT GREATEST(1,
       e.prestige_points
       + COALESCE((SELECT sum(b.level) * 100 FROM buildings b JOIN planets p ON p.id=b.planet_id WHERE p.empire_id=e.id),0)
       + COALESCE((SELECT sum(t.level) * 150 FROM technologies t WHERE t.empire_id=e.id),0)
       + COALESCE((SELECT sum(si.quantity) * 5 FROM ship_inventory si WHERE si.empire_id=e.id),0)
       + COALESCE((SELECT sum(mission_ship.quantity_text::bigint) * 5
                     FROM fleet_missions fm
                     CROSS JOIN LATERAL jsonb_each_text(CASE WHEN fm.status='outbound' THEN fm.ship_manifest ELSE fm.survivor_manifest END) AS mission_ship(ship_key,quantity_text)
                    WHERE fm.owner_empire_id=e.id AND fm.status IN ('outbound','returning')),0)
       + COALESCE((SELECT sum(mission_ship.quantity_text::bigint) * 5
                     FROM npc_pve_missions pm
                     CROSS JOIN LATERAL jsonb_each_text(pm.ship_manifest) AS mission_ship(ship_key,quantity_text)
                    WHERE pm.owner_empire_id=e.id AND pm.status='active'),0)
       + COALESCE((SELECT sum(mission_ship.quantity_text::bigint) * 5
                     FROM pirate_raids pr
                     CROSS JOIN LATERAL jsonb_each_text(pr.ship_manifest) AS mission_ship(ship_key,quantity_text)
                    WHERE pr.owner_empire_id=e.id AND pr.status='active'),0)
       + COALESCE((SELECT sum(x.ship_count) * 5 FROM expeditions x WHERE x.empire_id=e.id AND x.status='active'),0)
       + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM sector_operations so
                     CROSS JOIN LATERAL jsonb_each_text(so.ship_manifest) AS s(ship_key,quantity_text)
                    WHERE so.owner_empire_id=e.id AND so.status='active'),0)
       + COALESCE((SELECT sum(s.quantity::bigint) * 5 FROM alliance_defense_deployments d CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity) WHERE d.donor_empire_id=e.id AND d.status IN ('outbound','returning')),0)
       + COALESCE((SELECT sum(s.quantity::bigint) * 5 FROM alliance_defense_deployments d
                     CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity)
                    WHERE d.host_empire_id=e.id AND d.status='active'
                      AND EXISTS (SELECT 1 FROM alliance_members hm WHERE hm.alliance_id=d.alliance_id AND hm.user_id=d.host_user_id)
                      AND EXISTS (SELECT 1 FROM alliance_members dm WHERE dm.alliance_id=d.alliance_id AND dm.user_id=d.donor_user_id)),0)
     )::bigint AS score
       FROM empires e WHERE e.id=$1`, [empireId]
  );
  return Number(result.rows[0]?.score || 1);
}

async function areAllied(client, empireA, empireB) {
  const result = await client.query(
    `SELECT 1 FROM alliance_members a
       JOIN alliance_members b ON b.alliance_id=a.alliance_id
      WHERE a.user_id=(SELECT user_id FROM empires WHERE id=$1)
        AND b.user_id=(SELECT user_id FROM empires WHERE id=$2)
      LIMIT 1`, [empireA, empireB]
  );
  return result.rowCount > 0;
}

async function consumeCombatCharge(client, userId, requested) {
  if (!requested) return { bonus: 0, entitlementId: null };
  const charge = await client.query(
    `SELECT id,metadata FROM entitlements
      WHERE user_id=$1 AND entitlement_key='combat_protocol_charge'
        AND quantity>0 AND starts_at<=now() AND expires_at>now()
      ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`, [userId]
  );
  if (!charge.rowCount) throw new HttpError(409, 'COMBAT_CHARGE_REQUIRED', 'No active Combat Protocol charge is available.');
  await client.query('UPDATE entitlements SET quantity=quantity-1 WHERE id=$1', [charge.rows[0].id]);
  const bonus = Math.max(0, Math.min(0.05, Number(charge.rows[0].metadata?.attackBonus || 0.05)));
  return { bonus, entitlementId: charge.rows[0].id };
}

/** Ends an empire's newcomer protection now; the soft period starts from this moment. */
async function endProtection(client, empire, reason) {
  const ended = await client.query(
    'UPDATE empires SET pvp_protection_until=now() WHERE id=$1 AND pvp_protection_until>now() RETURNING pvp_protection_until', [empire.id]
  );
  if (!ended.rowCount || !empire.user_id) return;
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,'protection_ended',$2,$3,$4::jsonb)`,
    [empire.user_id, 'Newcomer protection ended',
      reason === 'pvp_attack'
        ? 'You launched a PvP attack, so your protection has ended. For the next 7 days you can be attacked half as often and lose half the usual plunder.'
        : 'Your empire has grown strong enough to leave protection. For the next 7 days you can be attacked half as often and lose half the usual plunder.',
      JSON.stringify({ reason, endedAt: ended.rows[0].pvp_protection_until })]
  );
}

export async function getCombatTargets(userId, limit = 60) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 60));
  const home = await pool.query(
    `SELECT e.id AS empire_id,e.pvp_protection_until,e.peace_since,p.system_x,p.system_y FROM empires e
       JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'`, [userId]
  );
  if (!home.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire before viewing PvP targets.');
  const center = home.rows[0];
  const result = await pool.query(
    `SELECT p.id AS planet_id,p.name AS planet_name,p.planet_type,p.system_x,p.system_y,p.planet_slot,
            e.id AS empire_id,e.name AS empire_name,e.created_at,e.pvp_protection_until,e.prestige_points,e.peace_since,
            u.username,COALESCE(pp.display_name,u.username) AS display_name,
            GREATEST(1,e.prestige_points
              + COALESCE((SELECT sum(b.level)*100 FROM buildings b JOIN planets p2 ON p2.id=b.planet_id WHERE p2.empire_id=e.id),0)
              + COALESCE((SELECT sum(t.level)*150 FROM technologies t WHERE t.empire_id=e.id),0)
              + COALESCE((SELECT sum(si.quantity)*5 FROM ship_inventory si WHERE si.empire_id=e.id),0)
              + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                            FROM fleet_missions fm
                            CROSS JOIN LATERAL jsonb_each_text(CASE WHEN fm.status='outbound' THEN fm.ship_manifest ELSE fm.survivor_manifest END) AS mission_ship(ship_key,quantity_text)
                           WHERE fm.owner_empire_id=e.id AND fm.status IN ('outbound','returning')),0)
              + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                            FROM npc_pve_missions pm
                            CROSS JOIN LATERAL jsonb_each_text(pm.ship_manifest) AS mission_ship(ship_key,quantity_text)
                           WHERE pm.owner_empire_id=e.id AND pm.status='active'),0)
              + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                            FROM pirate_raids pr
                            CROSS JOIN LATERAL jsonb_each_text(pr.ship_manifest) AS mission_ship(ship_key,quantity_text)
                           WHERE pr.owner_empire_id=e.id AND pr.status='active'),0)
              + COALESCE((SELECT sum(x.ship_count)*5 FROM expeditions x WHERE x.empire_id=e.id AND x.status='active'),0)
              + COALESCE((SELECT sum(s.quantity_text::bigint) * 5 FROM sector_operations so
                            CROSS JOIN LATERAL jsonb_each_text(so.ship_manifest) AS s(ship_key,quantity_text)
                           WHERE so.owner_empire_id=e.id AND so.status='active'),0)
              + COALESCE((SELECT sum(s.quantity_text::bigint)*5 FROM alliance_defense_deployments d
                            CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                           WHERE d.donor_empire_id=e.id AND d.status IN ('outbound','returning')),0)
              + COALESCE((SELECT sum(s.quantity_text::bigint)*5 FROM alliance_defense_deployments d
                            CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                           WHERE d.host_empire_id=e.id AND d.status='active'
                             AND EXISTS (SELECT 1 FROM alliance_members hm WHERE hm.alliance_id=d.alliance_id AND hm.user_id=d.host_user_id)
                             AND EXISTS (SELECT 1 FROM alliance_members dm WHERE dm.alliance_id=d.alliance_id AND dm.user_id=d.donor_user_id)),0))::bigint AS power_score,
            EXISTS(SELECT 1 FROM alliance_members am
              WHERE am.user_id=e.user_id AND am.alliance_id IN
                (SELECT alliance_id FROM alliance_members WHERE user_id=$1)) AS is_allied
       FROM planets p JOIN empires e ON e.id=p.empire_id
       JOIN users u ON u.id=e.user_id AND u.status='active'
       LEFT JOIN player_profiles pp ON pp.user_id=u.id
      WHERE e.owner_type='player' AND e.public_visibility=TRUE AND COALESCE(pp.is_public,TRUE)=TRUE
        AND e.id<>$2 AND abs(p.system_x-$3)+abs(p.system_y-$4)<=40
      ORDER BY abs(p.system_x-$3)+abs(p.system_y-$4),e.prestige_points DESC
      LIMIT $5`, [userId, center.empire_id, center.system_x, center.system_y, safeLimit]
  );
  const attackerScore = await pool.query(
    `SELECT GREATEST(1,e.prestige_points
      + COALESCE((SELECT sum(b.level)*100 FROM buildings b JOIN planets p2 ON p2.id=b.planet_id WHERE p2.empire_id=e.id),0)
      + COALESCE((SELECT sum(t.level)*150 FROM technologies t WHERE t.empire_id=e.id),0)
      + COALESCE((SELECT sum(si.quantity)*5 FROM ship_inventory si WHERE si.empire_id=e.id),0)
      + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                    FROM fleet_missions fm
                    CROSS JOIN LATERAL jsonb_each_text(CASE WHEN fm.status='outbound' THEN fm.ship_manifest ELSE fm.survivor_manifest END) AS mission_ship(ship_key,quantity_text)
                   WHERE fm.owner_empire_id=e.id AND fm.status IN ('outbound','returning')),0)
      + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                    FROM npc_pve_missions pm
                    CROSS JOIN LATERAL jsonb_each_text(pm.ship_manifest) AS mission_ship(ship_key,quantity_text)
                   WHERE pm.owner_empire_id=e.id AND pm.status='active'),0)
      + COALESCE((SELECT sum(mission_ship.quantity_text::bigint)*5
                    FROM pirate_raids pr
                    CROSS JOIN LATERAL jsonb_each_text(pr.ship_manifest) AS mission_ship(ship_key,quantity_text)
                   WHERE pr.owner_empire_id=e.id AND pr.status='active'),0)
      + COALESCE((SELECT sum(x.ship_count)*5 FROM expeditions x WHERE x.empire_id=e.id AND x.status='active'),0)
      + COALESCE((SELECT sum(s.quantity_text::bigint)*5 FROM sector_operations so
                    CROSS JOIN LATERAL jsonb_each_text(so.ship_manifest) AS s(ship_key,quantity_text)
                   WHERE so.owner_empire_id=e.id AND so.status='active'),0)
      + COALESCE((SELECT sum(s.quantity_text::bigint)*5 FROM alliance_defense_deployments d
                    CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                   WHERE d.donor_empire_id=e.id AND d.status IN ('outbound','returning')),0)
      + COALESCE((SELECT sum(s.quantity_text::bigint)*5 FROM alliance_defense_deployments d
                    CROSS JOIN LATERAL jsonb_each_text(d.ships_remaining) AS s(ship_key,quantity_text)
                   WHERE d.host_empire_id=e.id AND d.status='active'
                     AND EXISTS (SELECT 1 FROM alliance_members hm WHERE hm.alliance_id=d.alliance_id AND hm.user_id=d.host_user_id)
                     AND EXISTS (SELECT 1 FROM alliance_members dm WHERE dm.alliance_id=d.alliance_id AND dm.user_id=d.donor_user_id)),0))::bigint AS score
       FROM empires e WHERE e.id=$1`, [center.empire_id]
  );
  const score = Number(attackerScore.rows[0]?.score || 1);
  return result.rows.map((row) => {
    const distance = Math.max(1, Math.abs(Number(row.system_x) - Number(center.system_x)) + Math.abs(Number(row.system_y) - Number(center.system_y)));
    const attackerProtected = isProtected({ protectionUntil: center.pvp_protection_until, powerScore: score });
    const eligibility = calculatePvpEligibility({
      attackerScore: score,
      defenderScore: Number(row.power_score),
      defenderProtectionUntil: row.pvp_protection_until,
      sameAlliance: row.is_allied,
      attackerInPeace: inPeace(center.peace_since),
      defenderInPeace: inPeace(row.peace_since)
    });
    const phase = protectionPhase({ protectionUntil: row.pvp_protection_until, powerScore: row.power_score });
    return {
      planetId: row.planet_id, planetName: row.planet_name, planetType: row.planet_type,
      empireId: row.empire_id, empireName: row.empire_name, username: row.username,
      displayName: row.display_name, x: Number(row.system_x), y: Number(row.system_y), slot: Number(row.planet_slot),
      distance, powerScore: Number(row.power_score), isAllied: Boolean(row.is_allied),
      protectionUntil: row.pvp_protection_until, protected: phase.phase === 'protected', softPeriod: phase.phase === 'soft',
      inPeace: inPeace(row.peace_since),
      // Attacking while protected is allowed, but it ends the attacker's own protection (plan item E3).
      canAttack: eligibility.allowed && distance <= 40,
      endsYourProtection: Boolean(attackerProtected),
      reason: distance > 40 ? 'OUT_OF_RANGE' : eligibility.reason
    };
  });
}

export async function launchAttack(userId, input, idempotencyHeader) {
  const idempotencyKey = validateIdempotency(idempotencyHeader);
  const originPlanetId = validateId(input.originPlanetId, 'originPlanetId');
  const targetPlanetId = validateId(input.targetPlanetId, 'targetPlanetId');
  const validated = validateFleetManifest(input.ships);
  const manifest = Object.fromEntries(Object.entries(validated.manifest).sort(([a], [b]) => a.localeCompare(b)));
  const total = validated.total;
  const useCombatBoost = input.useCombatBoost === true;
  const requestHash = createHash('sha256').update(JSON.stringify({ originPlanetId, targetPlanetId, manifest, useCombatBoost })).digest('hex');
  if (input.useCombatBoost !== undefined && typeof input.useCombatBoost !== 'boolean') {
    throw new HttpError(400, 'INVALID_FIELD', 'useCombatBoost must be a boolean.');
  }
  if (input.endProtection !== undefined && typeof input.endProtection !== 'boolean') {
    throw new HttpError(400, 'INVALID_FIELD', 'endProtection must be a boolean.');
  }

  return withTransaction(async (client) => {
    const previous = await client.query('SELECT * FROM fleet_missions WHERE owner_user_id=$1 AND idempotency_key=$2 FOR UPDATE', [userId, idempotencyKey]);
    if (previous.rowCount) {
      if (previous.rows[0].request_hash !== requestHash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'This Idempotency-Key was already used for a different fleet request.');
      return { replayed: true, mission: withoutSecretFields(previous.rows[0]) };
    }

    const attackerResult = await client.query("SELECT * FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE", [userId]);
    if (!attackerResult.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire before launching an attack.');
    const attackerEmpire = attackerResult.rows[0];
    const originResult = await client.query(
      'SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [originPlanetId, attackerEmpire.id]
    );
    if (!originResult.rowCount) throw new HttpError(404, 'ORIGIN_PLANET_NOT_FOUND', 'Origin planet does not belong to your empire.');
    const origin = (await settlePlanetEconomy(client, originResult.rows[0])).planet;

    const targetResult = await client.query(
      `SELECT p.*,e.id AS target_empire_id,e.name AS target_empire_name,e.user_id AS target_user_id,
              e.owner_type,e.pvp_protection_until,e.prestige_points,e.peace_since
         FROM planets p JOIN empires e ON e.id=p.empire_id
         JOIN users u ON u.id=e.user_id AND u.status='active'
        WHERE p.id=$1 AND e.public_visibility=TRUE
          AND COALESCE((SELECT pp.is_public FROM player_profiles pp WHERE pp.user_id=e.user_id),TRUE)=TRUE`, [targetPlanetId]
    );
    if (!targetResult.rowCount) throw new HttpError(404, 'TARGET_NOT_FOUND', 'Target planet not found.');
    const target = targetResult.rows[0];
    if (target.owner_type !== 'player' || !target.target_user_id) throw new HttpError(400, 'PLAYER_TARGET_REQUIRED', 'PvP attacks can only target real player empires in v0.6.');
    if (target.target_empire_id === attackerEmpire.id) throw new HttpError(400, 'SELF_TARGET', 'You cannot attack your own planet.');

    const dx = Math.abs(Number(target.system_x) - Number(origin.system_x));
    const dy = Math.abs(Number(target.system_y) - Number(origin.system_y));
    const distance = Math.max(1, dx + dy);
    const travel = calculateFleetTravel(distance, manifest);

    if (inPeace(attackerEmpire.peace_since)) throw new HttpError(409, 'ATTACKER_IN_PEACE', 'Your empire is in peace mode. Leave peace mode to attack.');
    if (inPeace(target.peace_since)) throw new HttpError(409, 'TARGET_IN_PEACE', 'This empire is in peace mode and cannot be attacked.');
    const attackerScore = await empirePowerScore(client, attackerEmpire.id);
    const defenderScore = await empirePowerScore(client, target.target_empire_id);
    if (isProtected({ protectionUntil: attackerEmpire.pvp_protection_until, powerScore: attackerScore })) {
      if (input.endProtection !== true) {
        throw new HttpError(409, 'ATTACKER_PROTECTED', 'Launching a PvP attack ends your newcomer protection. Confirm with endProtection to go ahead.');
      }
      await endProtection(client, attackerEmpire, 'pvp_attack');
    } else if (hasOutgrownProtection({ protectionUntil: attackerEmpire.pvp_protection_until, powerScore: attackerScore })) {
      await endProtection(client, attackerEmpire, 'outgrown');
    }
    const allied = await areAllied(client, attackerEmpire.id, target.target_empire_id);
    const eligibility = calculatePvpEligibility({
      attackerScore, defenderScore, defenderProtectionUntil: target.pvp_protection_until, sameAlliance: allied
    });
    if (!eligibility.allowed) {
      const messages = {
        ALLIED_TARGET: 'You cannot attack a member of your own alliance.',
        NEW_PLAYER_PROTECTION: 'This empire is still under newcomer protection.',
        TARGET_TOO_WEAK: 'This target is outside the permitted power range.',
        TARGET_TOO_STRONG: 'This target is outside the permitted power range.'
      };
      throw new HttpError(409, eligibility.reason, messages[eligibility.reason] || 'Target is not eligible for attack.');
    }

    // Serialize attack launches against the same defender without reciprocal empire row locks.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('pvp-target:' || $1::text, 0))", [target.target_empire_id]);

    const pairCooldown = await client.query(
      `SELECT created_at FROM pvp_attack_history
        WHERE attacker_empire_id=$1 AND defender_empire_id=$2
          AND created_at>now()-($3 * interval '1 minute')
        ORDER BY created_at DESC LIMIT 1`, [attackerEmpire.id, target.target_empire_id, ATTACK_PAIR_COOLDOWN_MINUTES]
    );
    if (pairCooldown.rowCount) throw new HttpError(429, 'TARGET_COOLDOWN', 'You attacked this empire recently. Try again later.');
    const dailyIncoming = await client.query(
      `SELECT count(*)::int AS count FROM pvp_attack_history
        WHERE defender_empire_id=$1 AND created_at>now()-interval '24 hours'`, [target.target_empire_id]
    );
    const targetPhase = protectionPhase({ protectionUntil: target.pvp_protection_until, powerScore: defenderScore });
    if (dailyIncoming.rows[0].count >= dailyIncomingLimit(targetPhase.phase)) {
      throw new HttpError(429, 'DEFENDER_DAILY_LIMIT', 'This player has reached the daily incoming attack launch limit.');
    }
    const activeFleets = await client.query(
      "SELECT count(*)::int AS count FROM fleet_missions WHERE owner_user_id=$1 AND status IN ('outbound','returning')", [userId]
    );
    // Five fleets, one more from Empire Level 8 (plan item C1).
    const fleetSlots = attackFleetSlots(Number(attackerEmpire.empire_level || 1));
    if (activeFleets.rows[0].count >= fleetSlots) throw new HttpError(409, 'ACTIVE_FLEET_LIMIT', `You can have at most ${fleetSlots} active combat fleets.`, { slots: fleetSlots });

    const inventoryRows = await client.query(
      'SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 FOR UPDATE', [attackerEmpire.id, originPlanetId]
    );
    const inventory = Object.fromEntries(inventoryRows.rows.map((row) => [row.ship_key, Number(row.quantity)]));
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      if ((inventory[shipKey] || 0) < quantity) throw new HttpError(409, 'INSUFFICIENT_SHIPS', `Not enough ${shipKey} ships at the origin planet.`, { shipKey, available: inventory[shipKey] || 0, requested: quantity });
    }
    if (Number(origin.plasma) < travel.fuelCost) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma to fuel this fleet.', { required: travel.fuelCost, available: Number(origin.plasma) });

    const boost = await consumeCombatCharge(client, userId, useCombatBoost);
    for (const [shipKey, quantity] of Object.entries(manifest)) {
      await client.query(
        'UPDATE ship_inventory SET quantity=quantity-$4,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3',
        [attackerEmpire.id, originPlanetId, shipKey, quantity]
      );
    }
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [originPlanetId, travel.fuelCost]);
    const seed = randomInt(1, 2_147_483_647);
    const missionResult = await client.query(
      `INSERT INTO fleet_missions(owner_empire_id,owner_user_id,origin_planet_id,target_planet_id,mission_type,status,
          ship_manifest,distance,flight_seconds,fuel_cost,attack_bonus,seed,combat_entitlement_id,idempotency_key,request_hash,next_event_at)
       VALUES($1,$2,$3,$4,'attack','outbound',$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,now()+($7::integer * interval '1 second'))
       RETURNING *`,
      [attackerEmpire.id, userId, originPlanetId, targetPlanetId, JSON.stringify(manifest), distance, travel.flightSeconds,
        travel.fuelCost, boost.bonus, seed, boost.entitlementId, idempotencyKey, requestHash]
    );
    const mission = missionResult.rows[0];
    await client.query(
      'INSERT INTO pvp_attack_history(attacker_empire_id,defender_empire_id,target_planet_id,mission_id) VALUES($1,$2,$3,$4)',
      [attackerEmpire.id, target.target_empire_id, targetPlanetId, mission.id]
    );
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       VALUES($1,'incoming_attack','Incoming fleet detected',$2,$3::jsonb)`,
      [target.target_user_id, `${attackerEmpire.name} has dispatched a fleet toward ${target.name}.`, JSON.stringify({ missionId: mission.id, targetPlanetId, arrivalAt: mission.next_event_at })]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'pvp.attack.launched','fleet_mission',$2,$3::jsonb)`,
      [userId, mission.id, JSON.stringify({ targetEmpireId: target.target_empire_id, targetPlanetId, distance, shipCount: total, attackBonus: boost.bonus })]
    );
    return { replayed: false, mission: withoutSecretFields(mission), distance, fuelCost: travel.fuelCost, flightSeconds: travel.flightSeconds, attackBonus: boost.bonus };
  });
}

async function setShipInventory(client, empireId, planetId, manifest) {
  const current = await client.query('SELECT ship_key FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 FOR UPDATE', [empireId, planetId]);
  const allKeys = new Set([...current.rows.map((row) => row.ship_key), ...Object.keys(manifest || {})]);
  for (const key of allKeys) {
    const quantity = Math.max(0, Number(manifest?.[key] || 0));
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, key, quantity]
    );
  }
}

// Returning ships join whatever is already stationed at the planet. Never use setShipInventory here:
// it overwrites quantities and zeroes every ship type that is not part of the returning fleet.
async function addShipsToInventory(client, empireId, planetId, manifest) {
  for (const [key, raw] of Object.entries(manifest || {})) {
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    if (quantity <= 0) continue;
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+EXCLUDED.quantity,updated_at=now()`,
      [empireId, planetId, key, quantity]
    );
  }
}

async function refundCombatCharge(client, mission) {
  if (!mission.combat_entitlement_id || mission.combat_charge_refunded_at) return false;
  const restored = await client.query(
    `UPDATE entitlements SET quantity=quantity+1
      WHERE id=$1 AND user_id=$2 AND expires_at>now() RETURNING id`,
    [mission.combat_entitlement_id, mission.owner_user_id]
  );
  if (!restored.rowCount) return false;
  await client.query('UPDATE fleet_missions SET combat_charge_refunded_at=now() WHERE id=$1 AND combat_charge_refunded_at IS NULL', [mission.id]);
  return true;
}

async function returnMission(client, mission, survivorManifest, cargo = {}, { refundCombatBoost = false } = {}) {
  if (refundCombatBoost) await refundCombatCharge(client, mission);
  const survivorCount = Object.values(survivorManifest || {}).reduce((sum, count) => sum + Number(count || 0), 0);
  if (survivorCount <= 0) {
    await client.query("UPDATE fleet_missions SET status='completed',survivor_manifest='{}'::jsonb,cargo='{}'::jsonb,resolved_at=now(),updated_at=now() WHERE id=$1", [mission.id]);
    return;
  }
  await client.query(
    `UPDATE fleet_missions SET status='returning',survivor_manifest=$2::jsonb,cargo=$3::jsonb,
       next_event_at=now()+(flight_seconds * interval '1 second'),updated_at=now() WHERE id=$1`,
    [mission.id, JSON.stringify(survivorManifest), JSON.stringify(cargo)]
  );
}

async function resolveOutboundMission(client, mission) {
  // Lock order everywhere is empire first, then planet (launchAttack, research, trades). Lock the
  // defender's empire on its own before the planet, so a defender launching from this planet at the
  // same moment cannot deadlock with the worker.
  if (mission.target_planet_id) {
    await client.query(
      'SELECT e.id FROM empires e WHERE e.id=(SELECT empire_id FROM planets WHERE id=$1) FOR NO KEY UPDATE', [mission.target_planet_id]
    );
  }
  const targetResult = mission.target_planet_id ? await client.query(
    `SELECT p.*,e.id AS defender_empire_id,e.user_id AS defender_user_id,e.owner_type,e.pvp_protection_until,e.peace_since,
            e.public_visibility,e.name AS defender_empire_name,u.status AS defender_user_status,
            COALESCE((SELECT pp.is_public FROM player_profiles pp WHERE pp.user_id=e.user_id),TRUE) AS defender_profile_public
       FROM planets p JOIN empires e ON e.id=p.empire_id
       LEFT JOIN users u ON u.id=e.user_id
      WHERE p.id=$1 FOR UPDATE OF p,e`, [mission.target_planet_id]
  ) : { rowCount: 0, rows: [] };
  if (!targetResult.rowCount || targetResult.rows[0].owner_type !== 'player'
      || targetResult.rows[0].public_visibility !== true
      || targetResult.rows[0].defender_profile_public !== true
      || targetResult.rows[0].defender_user_status !== 'active') {
    await returnMission(client, mission, normalizeManifest(mission.ship_manifest), {}, { refundCombatBoost: true });
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       VALUES($1,'attack_aborted','Target unavailable','The target is no longer publicly available. Your fleet is returning; an unused Combat Protocol charge was refunded when still valid.',$2::jsonb)`,
      [mission.owner_user_id, JSON.stringify({ missionId: mission.id, reason: 'TARGET_UNAVAILABLE' })]
    );
    return;
  }
  const targetRow = targetResult.rows[0];
  // Settle the defender's economy at the exact arrival timestamp before plunder.
  const targetEconomy = await settlePlanetEconomy(client, targetRow);
  const target = { ...targetRow, ...targetEconomy.planet };
  const allied = await areAllied(client, mission.owner_empire_id, target.defender_empire_id);
  const defenderScore = await empirePowerScore(client, target.defender_empire_id);
  const protection = calculatePvpEligibility({
    attackerScore: await empirePowerScore(client, mission.owner_empire_id),
    defenderScore,
    defenderProtectionUntil: target.pvp_protection_until,
    sameAlliance: allied,
    defenderInPeace: inPeace(target.peace_since)
  });
  // The defender's empire row is locked above, so an outgrown protection is written back here.
  if (protection.allowed && hasOutgrownProtection({ protectionUntil: target.pvp_protection_until, powerScore: defenderScore })) {
    await endProtection(client, { id: target.defender_empire_id, user_id: target.defender_user_id }, 'outgrown');
  }
  if (!protection.allowed) {
    await returnMission(client, mission, normalizeManifest(mission.ship_manifest), {}, { refundCombatBoost: true });
    await client.query(
      `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
       VALUES($1,'attack_aborted','Fleet recalled before combat','The target became protected, allied or peaceful before arrival. Your fleet is returning.',$2::jsonb)`,
      [mission.owner_user_id, JSON.stringify({ missionId: mission.id, reason: protection.reason })]
    );
    return;
  }

  const defenders = await client.query(
    'SELECT ship_key,quantity FROM ship_inventory WHERE empire_id=$1 AND planet_id=$2 FOR UPDATE',
    [target.defender_empire_id, target.id]
  );
  const localManifest = Object.fromEntries(defenders.rows.filter((row) => Number(row.quantity) > 0).map((row) => [row.ship_key, Number(row.quantity)]));
  const supportResult = await client.query(
    `SELECT d.id,d.donor_user_id,d.donor_empire_id,d.ships_remaining
       FROM alliance_defense_deployments d
       JOIN alliance_members hm ON hm.alliance_id=d.alliance_id AND hm.user_id=d.host_user_id
       JOIN alliance_members dm ON dm.alliance_id=d.alliance_id AND dm.user_id=d.donor_user_id
      WHERE d.host_planet_id=$1 AND d.host_user_id=$2 AND d.status='active'
      ORDER BY d.created_at,d.id FOR UPDATE OF d`, [target.id, target.defender_user_id]
  );
  const defenseSources = [
    { id: 'local', kind: 'local', ships: localManifest },
    ...supportResult.rows.map((row) => ({ id: row.id, kind: 'support', deploymentId: row.id, donorUserId: row.donor_user_id, donorEmpireId: row.donor_empire_id, ships: normalizeManifest(row.ships_remaining) }))
  ];
  const combinedDefenderManifest = {};
  for (const source of defenseSources) {
    for (const [key, quantity] of Object.entries(source.ships)) combinedDefenderManifest[key] = (combinedDefenderManifest[key] || 0) + quantity;
  }
  const defenderFleet = Object.keys(combinedDefenderManifest).length ? selectDefenderFleet(combinedDefenderManifest) : { engaged: {}, reserve: {} };
  const engagedBySource = splitSurvivorsAcrossSources({ sourceManifests: defenseSources, survivors: defenderFleet.engaged });
  const defenseRows = await client.query(
    'SELECT defense_key,quantity FROM planetary_defense_inventory WHERE empire_id=$1 AND planet_id=$2 FOR UPDATE',
    [target.defender_empire_id, target.id]
  );
  const defenseManifest = Object.fromEntries(defenseRows.rows.filter((row) => Number(row.quantity) > 0).map((row) => [row.defense_key, Number(row.quantity)]));
  const battle = simulateBattle({
    attackerShips: normalizeManifest(mission.ship_manifest),
    defenderShips: defenderFleet.engaged,
    defenderStructures: defenseManifest,
    seed: Number(mission.seed),
    attackerBonus: Number(mission.attack_bonus)
  });

  const survivorsBySource = splitSurvivorsAcrossSources({
    sourceManifests: defenseSources.map((source) => ({ id: source.id, ships: engagedBySource[source.id] || {} })),
    survivors: battle.defenderSurvivors
  });
  const supportLosses = {};
  for (const source of defenseSources) {
    const nextShips = {};
    const engaged = engagedBySource[source.id] || {};
    const survivors = survivorsBySource[source.id] || {};
    const keys = new Set([...Object.keys(source.ships), ...Object.keys(engaged), ...Object.keys(survivors)]);
    for (const key of keys) {
      const next = Math.max(0, Number(source.ships[key] || 0) - Number(engaged[key] || 0) + Number(survivors[key] || 0));
      if (next > 0) nextShips[key] = next;
    }
    if (source.kind === 'local') {
      await setShipInventory(client, target.defender_empire_id, target.id, nextShips);
    } else {
      const before = totalManifestShips(source.ships);
      const after = totalManifestShips(nextShips);
      supportLosses[source.deploymentId] = before - after;
      await client.query(
        `UPDATE alliance_defense_deployments SET ships_remaining=$2::jsonb,
           status=CASE WHEN $3=0 THEN 'depleted' ELSE status END,updated_at=now() WHERE id=$1`,
        [source.deploymentId, JSON.stringify(nextShips), after]
      );
      if (before > after) {
        await client.query(
          `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
           VALUES($1,'alliance_support_losses','Alliance defense fleet took losses',$2,$3::jsonb)`,
          [source.donorUserId, `Your stationed fleet lost ${before - after} ships while defending an ally.`, JSON.stringify({ deploymentId: source.deploymentId, losses: before - after, survivors: nextShips })]
        );
      }
    }
  }
  for (const [key, quantity] of Object.entries(battle.defenderStructuresSurvivors)) {
    await client.query(
      `UPDATE planetary_defense_inventory SET quantity=$3,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND defense_key=$4`,
      [target.defender_empire_id, target.id, quantity, key]
    );
  }
  for (const [key, quantity] of Object.entries(battle.defenderStructureLosses)) {
    if (quantity > 0 && !Object.hasOwn(battle.defenderStructuresSurvivors, key)) {
      await client.query('UPDATE planetary_defense_inventory SET quantity=0,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND defense_key=$3', [target.defender_empire_id, target.id, key]);
    }
  }
  let cargoResult = { cargo: { metal: 0, nanite: 0, plasma: 0, data: 0 }, plunder: { metal: 0, nanite: 0, plasma: 0, data: 0 }, wreckage: { metal: 0, nanite: 0, plasma: 0 }, salvaged: { metal: 0, nanite: 0, plasma: 0 } };
  if (battle.outcome === 'attacker_won') {
    cargoResult = calculateBattleCargo({
      defenderResources: target,
      attackerSurvivors: battle.attackerSurvivors,
      attackerLosses: battle.attackerLosses,
      defenderLosses: battle.defenderLosses,
      // Half the plunder in the defender's soft period (plan item E3).
      plunderShare: plunderRate(protectionPhase({ protectionUntil: target.pvp_protection_until, powerScore: defenderScore }).phase)
    });
    await client.query(
      `UPDATE planets SET metal=GREATEST(0,metal-$2),nanite=GREATEST(0,nanite-$3),
          plasma=GREATEST(0,plasma-$4),data=GREATEST(0,data-$5) WHERE id=$1`,
      [target.id, cargoResult.plunder.metal, cargoResult.plunder.nanite, cargoResult.plunder.plasma, cargoResult.plunder.data]
    );
  } else {
    // Wreckage remains at the planet; no attacker cargo is awarded on a draw or defeat.
    cargoResult.wreckage = calculateBattleCargo({ defenderResources: {}, attackerSurvivors: {}, attackerLosses: battle.attackerLosses, defenderLosses: battle.defenderLosses }).wreckage;
  }

  const defenseWreckage = calculateWreckageFromLosses({ defenseLosses: battle.defenderStructureLosses });
  for (const resource of ['metal', 'nanite', 'plasma']) cargoResult.wreckage[resource] += defenseWreckage[resource];

  // The defender keeps part of the wreckage nobody salvaged; storage overflow stays in the field (plan item E4).
  const unclaimedWreckage = Object.fromEntries(['metal', 'nanite', 'plasma'].map((resource) => [
    resource, Math.max(0, Number(cargoResult.wreckage[resource]) - Number(cargoResult.salvaged[resource] || 0))
  ]));
  const { defenderShare, field: wreckageField } = splitDefenderShare(unclaimedWreckage);
  const keptWreckage = await creditDefenderShare(client, target.id, defenderShare);
  for (const resource of ['metal', 'nanite', 'plasma']) wreckageField[resource] += defenderShare[resource] - keptWreckage[resource];
  const defeat = defeatSummary({
    outcome: battle.outcome,
    attackerShips: normalizeManifest(mission.ship_manifest),
    defenderShips: defenderFleet.engaged,
    defenderStructures: defenseManifest,
    attackerLosses: battle.attackerLosses,
    defenderLosses: battle.defenderLosses,
    defenderStructureLosses: battle.defenderStructureLosses,
    plunder: cargoResult.plunder,
    defenderShare: keptWreckage
  });

  const reportResult = await client.query(
    `INSERT INTO battle_reports(mission_id,attacker_empire_id,defender_empire_id,target_planet_id,outcome,rounds,
       attacker_losses,defender_losses,attacker_survivors,defender_survivors,plunder,wreckage,salvaged,seed,summary)
     VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15::jsonb)
     RETURNING *`,
    [mission.id, mission.owner_empire_id, target.defender_empire_id, target.id, battle.outcome, battle.rounds,
      JSON.stringify(battle.attackerLosses), JSON.stringify(battle.defenderLosses), JSON.stringify(battle.attackerSurvivors),
      JSON.stringify(battle.defenderSurvivors), JSON.stringify(cargoResult.plunder), JSON.stringify(cargoResult.wreckage),
      JSON.stringify(cargoResult.salvaged), mission.seed,
      JSON.stringify({ attackerStrengthRemaining: battle.attackerStrengthRemaining, defenderStrengthRemaining: battle.defenderStrengthRemaining, attackerBonus: battle.attackerBonus, defenderStructureLosses: battle.defenderStructureLosses, supportLosses, defenderShare: keptWreckage, defeat })]
  );
  const report = reportResult.rows[0];
  // Combat points: the attacker for a win; the defender for a win or for any attacking ship it destroyed.
  if (battle.outcome === 'attacker_won') await awardBattleXp(client, { empireId: mission.owner_empire_id, sourceId: report.id });
  const attackerShipsLost = Object.values(battle.attackerLosses).some((count) => Number(count) > 0);
  if (battle.outcome === 'defender_won' || attackerShipsLost) await awardBattleXp(client, { empireId: target.defender_empire_id, sourceId: report.id });
  await createWreckageField(client, { sourceType: 'pvp_battle', sourceId: report.id, planetId: target.id, systemX: target.system_x, systemY: target.system_y, ...wreckageField });
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
     VALUES($1,'battle_report','Battle concluded',$2,$3::jsonb),
           ($4,'battle_report','Your planet was attacked',$5,$3::jsonb)`,
    [mission.owner_user_id, attackerNotice(target, battle.outcome, defeat), JSON.stringify({ reportId: report.id, missionId: mission.id }),
      target.defender_user_id, defenderNotice(target, battle.outcome, defeat, keptWreckage)]
  );
  await client.query(
    `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
     VALUES($1,'pvp.battle.resolved','battle_report',$2,$3::jsonb),
           ($4,'pvp.defense.resolved','battle_report',$2,$3::jsonb)`,
    [mission.owner_user_id, report.id, JSON.stringify({ outcome: battle.outcome, rounds: battle.rounds, missionId: mission.id }), target.defender_user_id]
  );
  await recordGameEvent(client, target.defender_user_id, 'pvp.attack.received', {
    reportId: report.id, outcome: battle.outcome,
    protectionUntil: target.pvp_protection_until ? new Date(target.pvp_protection_until).toISOString() : null
  });
  await client.query('UPDATE fleet_missions SET battle_report_id=$2 WHERE id=$1', [mission.id, report.id]);
  await returnMission(client, mission, battle.attackerSurvivors, cargoResult.cargo);
}

/** Adds the defender's wreckage share to the defended planet; returns what fit in storage. */
async function creditDefenderShare(client, planetId, share) {
  const kept = { metal: 0, nanite: 0, plasma: 0 };
  if (share.metal + share.nanite + share.plasma <= 0) return kept;
  const locked = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [planetId]);
  if (!locked.rowCount) return kept;
  const planet = (await settlePlanetEconomy(client, locked.rows[0])).planet;
  // Only free storage is filled; stock already above the cap is left as it is.
  for (const resource of Object.keys(kept)) {
    const room = Math.max(0, Number(planet[RESOURCE_CAPACITY_KEYS[resource]]) - Number(planet[resource] || 0));
    kept[resource] = Math.min(share[resource], Math.floor(room));
  }
  await client.query('UPDATE planets SET metal=metal+$2,nanite=nanite+$3,plasma=plasma+$4 WHERE id=$1', [planet.id, kept.metal, kept.nanite, kept.plasma]);
  return kept;
}

function attackerNotice(target, outcome, defeat) {
  const line = `Battle at ${target.name}: ${outcome.replaceAll('_', ' ')}.`;
  return defeat?.side === 'attacker' ? `${line} ${defeatLine(defeat)}` : line;
}

function defenderNotice(target, outcome, defeat, kept) {
  const parts = [`${target.defender_empire_name} was attacked. Result: ${outcome.replaceAll('_', ' ')}.`];
  const keptTotal = kept.metal + kept.nanite + kept.plasma;
  if (keptTotal > 0) parts.push(`Your crews salvaged ${keptTotal} resources from the wreckage.`);
  if (defeat?.side === 'defender') parts.push(defeatLine(defeat));
  return parts.join(' ');
}

async function resolveReturningMission(client, mission) {
  const originResult = await client.query('SELECT * FROM planets WHERE id=$1 FOR UPDATE', [mission.origin_planet_id]);
  if (!originResult.rowCount) {
    await client.query("UPDATE fleet_missions SET status='failed',resolved_at=now(),updated_at=now() WHERE id=$1", [mission.id]);
    return;
  }
  await addShipsToInventory(client, mission.owner_empire_id, mission.origin_planet_id, normalizeManifest(mission.survivor_manifest));
  // Settle production before adding cargo so storage caps are checked against current stock.
  const origin = (await settlePlanetEconomy(client, originResult.rows[0])).planet;
  const cargo = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Math.max(0, Number(mission.cargo?.[key] || 0))]));
  const applied = applyResourceGrant(origin, cargo);
  await client.query(
    'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
    [origin.id, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
  );
  const overflowTotal = Object.values(applied.overflow).reduce((sum, value) => sum + Number(value), 0);
  if (overflowTotal > 0) {
    await client.query(
      `INSERT INTO fleet_cargo_claims(mission_id,user_id,preferred_planet_id,metal,nanite,plasma,data)
       VALUES($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT(mission_id) DO NOTHING`,
      [mission.id, mission.owner_user_id, origin.id, applied.overflow.metal, applied.overflow.nanite, applied.overflow.plasma, applied.overflow.data]
    );
  }
  await client.query("UPDATE fleet_missions SET status='completed',resolved_at=now(),updated_at=now() WHERE id=$1", [mission.id]);
  await client.query(
    `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata)
     VALUES($1,'fleet_returned','Fleet returned',$2,$3::jsonb)`,
    [mission.owner_user_id, overflowTotal > 0 ? 'Your fleet returned. Some cargo is waiting in a claim because storage was full.' : 'Your fleet returned to its origin planet.', JSON.stringify({ missionId: mission.id, cargoOverflow: applied.overflow })]
  );
}

export async function processDueFleetMissions(client, batchSize = 20, { logger = console } = {}) {
  const due = await client.query(
    `SELECT * FROM fleet_missions WHERE status IN ('outbound','returning') AND next_event_at<=now()
      ORDER BY next_event_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [Math.max(1, Math.min(100, batchSize))]
  );
  for (const mission of due.rows) {
    // Each mission runs in its own savepoint: a mission that fails is rolled back and retried next cycle,
    // while every other due mission is still resolved.
    const result = await withSavepoint(client, () => (
      mission.status === 'outbound' ? resolveOutboundMission(client, mission) : resolveReturningMission(client, mission)
    ));
    if (!result.ok) logger.error?.(`[worker] fleet_mission ${mission.id} failed:`, result.error?.message || result.error);
  }
  return due.rowCount;
}

export async function recallFleet(userId, missionId) {
  validateId(missionId, 'missionId');
  return withTransaction(async (client) => {
    const result = await client.query(
      `SELECT * FROM fleet_missions WHERE id=$1 AND owner_user_id=$2 FOR UPDATE`, [missionId, userId]
    );
    if (!result.rowCount) throw new HttpError(404, 'FLEET_NOT_FOUND', 'Fleet mission not found.');
    const mission = result.rows[0];
    if (mission.status !== 'outbound' || new Date(mission.next_event_at).getTime() <= Date.now()) {
      throw new HttpError(409, 'FLEET_NOT_RECALLABLE', 'Only a fleet still travelling toward its target can be recalled.');
    }
    await refundCombatCharge(client, mission);
    const elapsed = Math.max(30, Math.min(Number(mission.flight_seconds), Math.ceil((Date.now() - new Date(mission.started_at).getTime()) / 1000)));
    const updated = await client.query(
      `UPDATE fleet_missions SET status='returning',survivor_manifest=ship_manifest,cargo='{}'::jsonb,
         next_event_at=now()+($2 * interval '1 second'),updated_at=now()
       WHERE id=$1 RETURNING *`, [missionId, elapsed]
    );
    return { mission: withoutSecretFields(updated.rows[0]), returnSeconds: elapsed };
  });
}

export async function listMyFleets(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT fm.id,fm.mission_type,fm.status,fm.ship_manifest,fm.survivor_manifest,fm.distance,
            fm.flight_seconds,fm.fuel_cost,fm.attack_bonus,fm.started_at,fm.next_event_at,fm.resolved_at,
            op.name AS origin_planet,tp.name AS target_planet,be.name AS target_empire,br.id AS battle_report_id,br.outcome
       FROM fleet_missions fm
       JOIN planets op ON op.id=fm.origin_planet_id
       LEFT JOIN planets tp ON tp.id=fm.target_planet_id
       LEFT JOIN empires be ON be.id=tp.empire_id
       LEFT JOIN battle_reports br ON br.mission_id=fm.id
      WHERE fm.owner_user_id=$1 ORDER BY fm.created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function listBattleReports(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT br.id,br.outcome,br.rounds,br.attacker_losses,br.defender_losses,br.attacker_survivors,
            br.defender_survivors,br.plunder,br.wreckage,br.salvaged,br.created_at,
            ae.name AS attacker_empire,de.name AS defender_empire,tp.name AS target_planet,
            CASE WHEN ae.user_id=$1 THEN 'attacker' ELSE 'defender' END AS my_side
       FROM battle_reports br JOIN empires ae ON ae.id=br.attacker_empire_id
       JOIN empires de ON de.id=br.defender_empire_id JOIN planets tp ON tp.id=br.target_planet_id
      WHERE ae.user_id=$1 OR de.user_id=$1 ORDER BY br.created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function getBattleReport(userId, reportId) {
  validateId(reportId, 'reportId');
  const result = await pool.query(
    `SELECT br.*,ae.name AS attacker_empire,de.name AS defender_empire,tp.name AS target_planet,
            CASE WHEN ae.user_id=$1 THEN 'attacker' ELSE 'defender' END AS my_side
       FROM battle_reports br JOIN empires ae ON ae.id=br.attacker_empire_id
       JOIN empires de ON de.id=br.defender_empire_id JOIN planets tp ON tp.id=br.target_planet_id
      WHERE br.id=$2 AND (ae.user_id=$1 OR de.user_id=$1)`, [userId, reportId]
  );
  if (!result.rowCount) throw new HttpError(404, 'BATTLE_REPORT_NOT_FOUND', 'Battle report not found.');
  return result.rows[0];
}

export async function listCargoClaims(userId) {
  const result = await pool.query(
    `SELECT id,mission_id,preferred_planet_id,metal,nanite,plasma,data,created_at
       FROM fleet_cargo_claims WHERE user_id=$1 AND claimed_at IS NULL ORDER BY created_at`, [userId]
  );
  return result.rows;
}

export async function claimFleetCargo(userId, claimId, planetId) {
  validateId(claimId, 'claimId');
  validateId(planetId, 'planetId');
  return withTransaction(async (client) => {
    const claimResult = await client.query('SELECT * FROM fleet_cargo_claims WHERE id=$1 AND user_id=$2 AND claimed_at IS NULL FOR UPDATE', [claimId, userId]);
    if (!claimResult.rowCount) throw new HttpError(404, 'CARGO_CLAIM_NOT_FOUND', 'Cargo claim not found.');
    const claim = claimResult.rows[0];
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const applied = applyResourceGrant(planet, claim);
    const moved = Object.fromEntries(RESOURCE_KEYS.map((key) => [key, Number(claim[key]) - Number(applied.overflow[key])]));
    if (Object.values(moved).every((value) => value <= 0)) throw new HttpError(409, 'STORAGE_FULL', 'No cargo fits in this planet storage.');
    await client.query('UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1', [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]);
    const remainingTotal = Object.values(applied.overflow).reduce((sum, value) => sum + Number(value), 0);
    await client.query(
      `UPDATE fleet_cargo_claims SET preferred_planet_id=$2,metal=$3,nanite=$4,plasma=$5,data=$6,claimed_at=CASE WHEN $7=0 THEN now() ELSE NULL END WHERE id=$1`,
      [claimId, planetId, applied.overflow.metal, applied.overflow.nanite, applied.overflow.plasma, applied.overflow.data, remainingTotal]
    );
    return { claimId, moved, remaining: applied.overflow, completed: remainingTotal === 0 };
  });
}

export async function listCombatNotifications(userId, limit = 30) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 30));
  const result = await pool.query(
    `SELECT id,notification_type,title,body,metadata,created_at,read_at
       FROM player_notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function markCombatNotificationRead(userId, notificationId) {
  validateId(notificationId, 'notificationId');
  const result = await pool.query(
    'UPDATE player_notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING id,read_at', [notificationId, userId]
  );
  if (!result.rowCount) throw new HttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
  return result.rows[0];
}
