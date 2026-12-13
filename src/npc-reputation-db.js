/**
 * Plan item D2: writes NPC reputation. All relation changes with the starter NPCs go through adjustNpcRelation,
 * so a new tier always pays its Empire points once and sends one notice, whatever raised the score.
 */
import { pool } from './db.js';
import { HttpError } from './errors.js';
import { empireXpForHours } from './empire-level.js';
import { awardEmpireXp } from './empire-progress.js';
import { relationStatus } from './npc-policy.js';
import { MODULE_PLAN_TIER, REPUTATION_TIERS, TIER_REWARD_HOURS, reputationView, tierForScore, tiersGained } from './npc-reputation.js';
import { STARTER_NPC_HANDLES } from './npc-roster.js';

export const TIER_SOURCE = 'npc_tier';

function tierSourceId(npcEmpireId, tier) {
  return `${npcEmpireId}:${tier}`;
}

/**
 * Moves a player's score with one NPC by delta (clamped to -100..100) and returns the before and after scores,
 * the tier and the tiers reached for the first time. The caller holds a transaction.
 */
export async function adjustNpcRelation(client, { playerEmpireId, npcEmpireId, delta, npcName = null }) {
  const current = await client.query(
    'SELECT relation_score FROM empire_relations WHERE source_empire_id=$1 AND target_empire_id=$2 FOR UPDATE',
    [playerEmpireId, npcEmpireId]
  );
  const before = Number(current.rows[0]?.relation_score || 0);
  const after = Math.max(-100, Math.min(100, before + Math.trunc(Number(delta) || 0)));
  await client.query(
    `INSERT INTO empire_relations(source_empire_id,target_empire_id,relation_score,relation_status)
     VALUES($1,$2,$3,$4) ON CONFLICT(source_empire_id,target_empire_id)
     DO UPDATE SET relation_score=EXCLUDED.relation_score,relation_status=EXCLUDED.relation_status,updated_at=now()`,
    [playerEmpireId, npcEmpireId, after, relationStatus(after)]
  );
  const reached = [];
  for (const tier of tiersGained(before, after)) {
    // The xp event is the record that this tier was reached once; falling back and climbing again pays nothing.
    const award = await awardEmpireXp(client, {
      empireId: playerEmpireId, path: 'quest', sourceType: TIER_SOURCE, sourceId: tierSourceId(npcEmpireId, tier),
      points: empireXpForHours('quest', TIER_REWARD_HOURS)
    });
    if (award) reached.push(tier);
  }
  if (reached.length) {
    const owner = await client.query(
      `SELECT (SELECT user_id FROM empires WHERE id=$1) AS user_id,(SELECT name FROM empires WHERE id=$2) AS name`,
      [playerEmpireId, npcEmpireId]
    );
    const userId = owner.rows[0]?.user_id;
    const name = npcName || owner.rows[0]?.name || 'An NPC';
    if (userId) {
      for (const tier of reached) {
        const info = REPUTATION_TIERS[tier - 1];
        const plan = tier === MODULE_PLAN_TIER ? ' Their ship-module plan is now yours.' : '';
        await client.query(
          `INSERT INTO player_notifications(user_id,notification_type,title,body,metadata) VALUES($1,'npc_tier_reached',$2,$3,$4::jsonb)`,
          [userId, `${name}: ${info.name}`.slice(0, 120), `Your standing with ${name} is now ${info.name}.${plan}`.slice(0, 500),
            JSON.stringify({ npcEmpireId, tier, tierKey: info.key })]
        );
      }
    }
  }
  return { before, score: after, status: relationStatus(after), tier: tierForScore(after).tier, tiersReached: reached };
}

/** Current tier with one NPC, for checks inside a transaction (contracts, market). */
export async function npcTier(client, playerEmpireId, npcEmpireId) {
  const result = await client.query(
    'SELECT relation_score FROM empire_relations WHERE source_empire_id=$1 AND target_empire_id=$2',
    [playerEmpireId, npcEmpireId]
  );
  return tierForScore(result.rows[0]?.relation_score || 0);
}

/** Reputation with each starter NPC, keyed by handle, as the client and the contract board show it. */
export async function reputationByHandle(client, playerEmpireId) {
  const rows = await client.query(
    `SELECT e.id AS npc_empire_id,e.name,np.handle,COALESCE(er.relation_score,0) AS relation_score,
            EXISTS(SELECT 1 FROM empire_xp_events x WHERE x.empire_id=$1 AND x.source_type=$3
                    AND x.source_id=e.id::text||':'||$4::text) AS plan_earned
       FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
       LEFT JOIN empire_relations er ON er.source_empire_id=$1 AND er.target_empire_id=e.id
      WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND np.handle=ANY($2::text[])
      ORDER BY array_position($2::text[],np.handle)`,
    [playerEmpireId, STARTER_NPC_HANDLES, TIER_SOURCE, String(MODULE_PLAN_TIER)]
  );
  return new Map(rows.rows.map((row) => [row.handle, {
    ...reputationView(row.handle, row.relation_score, { planEarned: row.plan_earned }),
    npcEmpireId: row.npc_empire_id,
    name: row.name
  }]));
}

export async function getNpcReputation(userId) {
  const empire = await pool.query(`SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'`, [userId]);
  if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  const byHandle = await reputationByHandle(pool, empire.rows[0].id);
  return {
    tiers: REPUTATION_TIERS.map((tier) => ({ ...tier })),
    npcs: [...byHandle.values()]
  };
}
