import { config } from './config.js';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import {
  AVATAR_KEYS, RESOURCE_COLUMNS, canonicalPair, calculateTransfer,
  normalizeAllianceTag, validateIdempotencyKey, validateProfileInput, validateResource
} from './social-utils.js';
import { settlePlanetEconomy } from './game.js';
import { merchantListingBonus } from './trade.js';
import { uuidField } from './validation.js';
import { RESOURCE_VALUE } from './empire-level.js';

const MAX_ALLIANCE_MEMBERS = 30;
// Findings Y1/Y2: a player who leaves or is removed waits this long before joining any alliance again.
export const ALLIANCE_REJOIN_COOLDOWN_HOURS = 24;
export const MAX_PENDING_ALLIANCE_APPLICATIONS = 5;
// Finding O2: player offers stay within a band of the NPC reference values, and only established accounts trade,
// so a fresh alt cannot hand its starting stock to a main for nothing.
export const PLAYER_TRADE_MIN_RATIO = 1 / 3;
export const PLAYER_TRADE_MAX_RATIO = 3;
/** Default 24 h; PLAYER_TRADE_MIN_ACCOUNT_HOURS loosens it outside production (CI, local tests). */
export const PLAYER_TRADE_MIN_ACCOUNT_HOURS = config.playerTradeMinAccountHours;
export const PLAYER_TRADE_MIN_EMPIRE_LEVEL = 3;
const ALLIANCE_JOIN_POLICIES = Object.freeze(['open', 'invite_only']);
const MANAGER_ROLES = Object.freeze(['founder', 'officer']);
// Durable per-player abuse limits. They are checked in the database, so they hold across API instances and restarts.
export const MAX_OPEN_TRADE_OFFERS = 10;
export const MAX_MESSAGES_PER_HOUR = 120;
export const MAX_UNREAD_MESSAGES_PER_PEER = 50;
const RESOURCE_KEYS = Object.keys(RESOURCE_COLUMNS);

async function assertHasEmpire(client, userId) {
  const result = await client.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!result.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire before using community features.');
  return result.rows[0].id;
}

async function findUser(client, username) {
  const result = await client.query(
    `SELECT u.id,u.username,p.display_name,p.is_public
       FROM users u LEFT JOIN player_profiles p ON p.user_id=u.id
      WHERE lower(u.username)=lower($1) AND u.status='active'`, [username]
  );
  if (!result.rowCount) throw new HttpError(404, 'PLAYER_NOT_FOUND', 'Player not found.');
  return result.rows[0];
}

async function lockPlayerScope(client, scope, userId) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${scope}:${userId}`]);
}

async function isBlockedPair(client, userA, userB) {
  const [low, high] = canonicalPair(userA, userB);
  const result = await client.query("SELECT 1 FROM player_relationships WHERE user_low=$1 AND user_high=$2 AND status='blocked'", [low, high]);
  return result.rowCount > 0;
}

async function assertFriends(client, userA, userB) {
  const [low, high] = canonicalPair(userA, userB);
  const result = await client.query(
    `SELECT status,blocked_by FROM player_relationships WHERE user_low=$1 AND user_high=$2`, [low, high]
  );
  if (!result.rowCount || result.rows[0].status !== 'accepted') throw new HttpError(403, 'FRIENDS_REQUIRED', 'You can message players after they accept your friend request.');
}

export async function getMyProfile(userId) {
  const result = await pool.query(
    `SELECT u.id,u.username,p.display_name,p.bio,p.avatar_key,p.is_public,p.updated_at,e.id AS empire_id,e.name AS empire_name,e.prestige_points
       FROM users u LEFT JOIN player_profiles p ON p.user_id=u.id
       LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player'
      WHERE u.id=$1`, [userId]
  );
  if (!result.rowCount) throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
  const row = result.rows[0];
  return { ...row, avatar_key: row.avatar_key || 'wanderer', display_name: row.display_name || row.username, is_public: row.is_public ?? true };
}

export async function updateMyProfile(userId, input) {
  const profile = validateProfileInput(input);
  const result = await pool.query(
    `INSERT INTO player_profiles(user_id,display_name,bio,avatar_key,is_public)
     VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(user_id) DO UPDATE SET display_name=EXCLUDED.display_name,bio=EXCLUDED.bio,
       avatar_key=EXCLUDED.avatar_key,is_public=EXCLUDED.is_public,updated_at=now()
     RETURNING user_id,display_name,bio,avatar_key,is_public,updated_at`,
    [userId, profile.displayName, profile.bio, profile.avatarKey, profile.isPublic]
  );
  return result.rows[0];
}

export async function getPublicProfile(username, viewerUserId) {
  const result = await pool.query(
    `SELECT u.id,u.username,p.display_name,p.bio,p.avatar_key,p.is_public,p.updated_at,
            e.id AS empire_id,e.name AS empire_name,e.prestige_points,e.created_at AS empire_created_at,
            (SELECT count(*)::int FROM planets pl WHERE pl.empire_id=e.id) AS colony_count,
            (SELECT COALESCE(sum(b.level),0)::int FROM buildings b JOIN planets pl ON pl.id=b.planet_id WHERE pl.empire_id=e.id) AS building_levels,
            (SELECT COALESCE(sum(t.level),0)::int FROM technologies t WHERE t.empire_id=e.id) AS research_levels,
            EXISTS(SELECT 1 FROM player_relationships r WHERE r.status='accepted'
              AND r.user_low=LEAST(u.id,$2::uuid) AND r.user_high=GREATEST(u.id,$2::uuid)) AS is_friend
       FROM users u LEFT JOIN player_profiles p ON p.user_id=u.id
       LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player'
      WHERE lower(u.username)=lower($1) AND u.status='active'`, [username, viewerUserId]
  );
  if (!result.rowCount || (result.rows[0].is_public === false && result.rows[0].id !== viewerUserId && !result.rows[0].is_friend)) {
    throw new HttpError(404, 'PROFILE_NOT_FOUND', 'Public player profile not found.');
  }
  const row = result.rows[0];
  return { ...row, display_name: row.display_name || row.username, avatar_key: row.avatar_key || 'wanderer' };
}

export async function getFriendOverview(userId) {
  const [friends, requests, outgoing] = await Promise.all([
    pool.query(
      `SELECT u.id,u.username,p.display_name,p.avatar_key,e.id AS empire_id,e.name AS empire_name,
              r.updated_at AS connected_at
         FROM player_relationships r
         JOIN users u ON u.id=CASE WHEN r.user_low=$1 THEN r.user_high ELSE r.user_low END
         LEFT JOIN player_profiles p ON p.user_id=u.id
         LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player'
        WHERE $1 IN (r.user_low,r.user_high) AND r.status='accepted'
        ORDER BY lower(COALESCE(p.display_name,u.username))`, [userId]
    ),
    pool.query(
      `SELECT u.id,u.username,p.display_name,r.created_at
         FROM player_relationships r JOIN users u ON u.id=r.requested_by
         LEFT JOIN player_profiles p ON p.user_id=u.id
        WHERE r.status='pending' AND (r.user_low=$1 OR r.user_high=$1) AND r.requested_by<>$1
        ORDER BY r.created_at DESC`, [userId]
    ),
    pool.query(
      `SELECT u.id,u.username,p.display_name,r.created_at
         FROM player_relationships r JOIN users u ON u.id=CASE WHEN r.user_low=$1 THEN r.user_high ELSE r.user_low END
         LEFT JOIN player_profiles p ON p.user_id=u.id
        WHERE r.status='pending' AND r.requested_by=$1
        ORDER BY r.created_at DESC`, [userId]
    )
  ]);
  return { friends: friends.rows, incomingRequests: requests.rows, outgoingRequests: outgoing.rows };
}

export async function requestFriend(userId, username) {
  return withTransaction(async (client) => {
    await assertHasEmpire(client, userId);
    const target = await findUser(client, username);
    if (target.id === userId) throw new HttpError(400, 'SELF_FRIEND_REQUEST', 'You cannot add yourself.');
    await assertHasEmpire(client, target.id);
    const [low, high] = canonicalPair(userId, target.id);
    const existing = await client.query('SELECT * FROM player_relationships WHERE user_low=$1 AND user_high=$2 FOR UPDATE', [low, high]);
    if (existing.rowCount) {
      const relation = existing.rows[0];
      if (relation.status === 'blocked') throw new HttpError(403, 'PLAYER_BLOCKED', 'This player relationship is blocked.');
      if (relation.status === 'accepted') return { status: 'accepted', alreadyFriends: true, player: target.username };
      if (relation.status === 'pending' && relation.requested_by === userId) return { status: 'pending', alreadyPending: true, player: target.username };
      if (relation.status === 'pending' && relation.requested_by === target.id) {
        await client.query(`UPDATE player_relationships SET status='accepted',blocked_by=NULL,updated_at=now() WHERE user_low=$1 AND user_high=$2`, [low, high]);
        return { status: 'accepted', autoAccepted: true, player: target.username };
      }
      await client.query(`UPDATE player_relationships SET status='pending',requested_by=$3,blocked_by=NULL,updated_at=now(),created_at=now() WHERE user_low=$1 AND user_high=$2`, [low, high, userId]);
    } else {
      await client.query('INSERT INTO player_relationships(user_low,user_high,requested_by,status) VALUES($1,$2,$3,\'pending\')', [low, high, userId]);
    }
    return { status: 'pending', player: target.username };
  });
}

export async function respondFriendRequest(userId, username, action) {
  if (!['accept','decline'].includes(action)) throw new HttpError(400, 'INVALID_ACTION', 'Action must be accept or decline.');
  return withTransaction(async (client) => {
    const target = await findUser(client, username);
    const [low, high] = canonicalPair(userId, target.id);
    const result = await client.query(
      `UPDATE player_relationships SET status=$4,updated_at=now()
        WHERE user_low=$1 AND user_high=$2 AND status='pending' AND requested_by=$3
        RETURNING status,updated_at`,
      [low, high, target.id, action === 'accept' ? 'accepted' : 'declined']
    );
    if (!result.rowCount) throw new HttpError(404, 'FRIEND_REQUEST_NOT_FOUND', 'Incoming friend request not found.');
    return { player: target.username, ...result.rows[0] };
  });
}

export async function removeFriend(userId, username) {
  const target = await findUser(pool, username);
  const [low, high] = canonicalPair(userId, target.id);
  const result = await pool.query("DELETE FROM player_relationships WHERE user_low=$1 AND user_high=$2 AND status='accepted' RETURNING user_low", [low, high]);
  if (!result.rowCount) throw new HttpError(404, 'FRIEND_NOT_FOUND', 'Friend not found.');
  return { removed: true };
}

export async function blockPlayer(userId, username) {
  const target = await findUser(pool, username);
  if (target.id === userId) throw new HttpError(400, 'SELF_BLOCK', 'You cannot block yourself.');
  const [low, high] = canonicalPair(userId, target.id);
  // An existing block is never taken over: if the other player blocked first, their block (and their right to lift it) stays.
  const result = await pool.query(
    `INSERT INTO player_relationships(user_low,user_high,requested_by,status,blocked_by)
     VALUES($1,$2,$3,'blocked',$3)
     ON CONFLICT(user_low,user_high) DO UPDATE SET status='blocked',blocked_by=EXCLUDED.blocked_by,requested_by=EXCLUDED.requested_by,updated_at=now()
      WHERE player_relationships.status<>'blocked'
     RETURNING blocked_by`,
    [low, high, userId]
  );
  return { blocked: true, username: target.username, alreadyBlocked: result.rowCount === 0 };
}


export async function getBlockedPlayers(userId) {
  const result = await pool.query(
    `SELECT u.username,p.display_name,r.updated_at AS blocked_at
       FROM player_relationships r
       JOIN users u ON u.id=CASE WHEN r.user_low=$1 THEN r.user_high ELSE r.user_low END
       LEFT JOIN player_profiles p ON p.user_id=u.id
      WHERE r.status='blocked' AND r.blocked_by=$1
      ORDER BY r.updated_at DESC`, [userId]
  );
  return result.rows;
}

export async function unblockPlayer(userId, username) {
  const target = await findUser(pool, username);
  const [low, high] = canonicalPair(userId, target.id);
  const result = await pool.query("DELETE FROM player_relationships WHERE user_low=$1 AND user_high=$2 AND status='blocked' AND blocked_by=$3 RETURNING user_low", [low, high, userId]);
  if (!result.rowCount) throw new HttpError(404, 'BLOCK_NOT_FOUND', 'Block not found.');
  return { unblocked: true };
}

export async function getConversationList(userId) {
  const result = await pool.query(
    `WITH friend_ids AS (
       SELECT CASE WHEN user_low=$1 THEN user_high ELSE user_low END AS peer_id
         FROM player_relationships WHERE status='accepted' AND (user_low=$1 OR user_high=$1)
     ), ranked AS (
       SELECT m.*,CASE WHEN m.sender_user_id=$1 THEN m.recipient_user_id ELSE m.sender_user_id END AS peer_id,
              row_number() OVER (PARTITION BY CASE WHEN m.sender_user_id=$1 THEN m.recipient_user_id ELSE m.sender_user_id END ORDER BY m.sent_at DESC) AS rn
         FROM player_messages m WHERE m.sender_user_id=$1 OR m.recipient_user_id=$1
     )
     SELECT u.id,u.username,p.display_name,p.avatar_key,r.body AS last_message,r.sent_at,
            r.sender_user_id=$1 AS last_message_from_me,
            (SELECT count(*)::int FROM player_messages unread WHERE unread.sender_user_id=u.id AND unread.recipient_user_id=$1 AND unread.read_at IS NULL) AS unread_count
       FROM friend_ids f JOIN users u ON u.id=f.peer_id
       LEFT JOIN player_profiles p ON p.user_id=u.id
       JOIN ranked r ON r.peer_id=u.id AND r.rn=1
      ORDER BY r.sent_at DESC`, [userId]
  );
  return result.rows;
}

export async function getConversationMessages(userId, username, limit = 50) {
  const peer = await findUser(pool, username);
  await assertFriends(pool, userId, peer.id);
  const result = await pool.query(
    `SELECT id,sender_user_id,recipient_user_id,body,sent_at,read_at
       FROM player_messages
      WHERE (sender_user_id=$1 AND recipient_user_id=$2) OR (sender_user_id=$2 AND recipient_user_id=$1)
      ORDER BY sent_at DESC LIMIT $3`, [userId, peer.id, Math.max(10, Math.min(100, Number(limit) || 50))]
  );
  return { peer: { id: peer.id, username: peer.username, displayName: peer.display_name || peer.username }, messages: result.rows.reverse() };
}

export async function markConversationRead(userId, username) {
  const peer = await findUser(pool, username);
  await assertFriends(pool, userId, peer.id);
  const result = await pool.query(
    `UPDATE player_messages SET read_at=COALESCE(read_at,now())
      WHERE sender_user_id=$1 AND recipient_user_id=$2 AND read_at IS NULL`, [peer.id, userId]
  );
  return { markedRead: result.rowCount };
}

export async function sendPlayerMessage(userId, input, idempotencyHeader) {
  const key = validateIdempotencyKey(idempotencyHeader);
  const username = String(input.toUsername || '').trim();
  const body = String(input.body || '').trim();
  if (username.length < 3 || username.length > 24) throw new HttpError(400, 'INVALID_RECIPIENT', 'Recipient username is invalid.');
  if (!body || body.length > 2000) throw new HttpError(400, 'INVALID_MESSAGE', 'Message must be 1–2,000 characters.');
  return withTransaction(async (client) => {
    const peer = await findUser(client, username);
    if (peer.id === userId) throw new HttpError(400, 'SELF_MESSAGE', 'You cannot message yourself.');
    // A blocked pair is never 'accepted', so the friendship check also rejects blocked players.
    await assertFriends(client, userId, peer.id);
    await lockPlayerScope(client, 'player-message', userId);
    const replayed = await client.query('SELECT id,sent_at,body FROM player_messages WHERE sender_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (replayed.rowCount) {
      if (replayed.rows[0].body !== body) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different message.');
      return { message: replayed.rows[0], replayed: true, recipient: peer.username };
    }
    const volume = await client.query(
      `SELECT count(*) FILTER (WHERE sent_at>now()-interval '1 hour')::int AS last_hour,
              count(*) FILTER (WHERE recipient_user_id=$2 AND read_at IS NULL)::int AS unread_to_peer
         FROM player_messages WHERE sender_user_id=$1 AND (sent_at>now()-interval '1 hour' OR (recipient_user_id=$2 AND read_at IS NULL))`,
      [userId, peer.id]
    );
    if (volume.rows[0].last_hour >= MAX_MESSAGES_PER_HOUR) throw new HttpError(429, 'MESSAGE_LIMIT_REACHED', 'You have sent too many messages in the last hour.', { limit: MAX_MESSAGES_PER_HOUR });
    if (volume.rows[0].unread_to_peer >= MAX_UNREAD_MESSAGES_PER_PEER) throw new HttpError(429, 'UNREAD_LIMIT_REACHED', 'This player has not read your earlier messages yet.', { limit: MAX_UNREAD_MESSAGES_PER_PEER });
    const result = await client.query(
      `INSERT INTO player_messages(sender_user_id,recipient_user_id,body,idempotency_key)
       VALUES($1,$2,$3,$4) ON CONFLICT(sender_user_id,idempotency_key) DO NOTHING RETURNING id,sent_at,body`,
      [userId, peer.id, body, key]
    );
    if (result.rowCount) return { message: result.rows[0], replayed: false, recipient: peer.username };
    const replay = await client.query('SELECT id,sent_at,body FROM player_messages WHERE sender_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (!replay.rowCount || replay.rows[0].body !== body) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different message.');
    return { message: replay.rows[0], replayed: true, recipient: peer.username };
  });
}

export async function createAlliance(userId, input) {
  const name = String(input.name || '').trim();
  const tag = normalizeAllianceTag(input.tag);
  const description = String(input.description || '').trim();
  if (name.length < 3 || name.length > 32) throw new HttpError(400, 'INVALID_ALLIANCE_NAME', 'Alliance name must be 3–32 characters.');
  if (description.length > 280) throw new HttpError(400, 'INVALID_ALLIANCE_DESCRIPTION', 'Description must be 280 characters or fewer.');
  return withTransaction(async (client) => {
    await assertHasEmpire(client, userId);
    const member = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    if (member.rowCount) throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'Leave your current alliance before founding another.');
    const alliance = await client.query(
      `INSERT INTO alliances(name,tag,description,founder_user_id) VALUES($1,$2,$3,$4)
       RETURNING id,name,tag,description,created_at`, [name, tag, description, userId]
    );
    await client.query("INSERT INTO alliance_members(alliance_id,user_id,role) VALUES($1,$2,'founder')", [alliance.rows[0].id, userId]);
    return { alliance: alliance.rows[0], role: 'founder' };
  }).catch((error) => {
    if (error.code === '23505') throw new HttpError(409, 'ALLIANCE_NAME_OR_TAG_TAKEN', 'Alliance name or tag is already in use.');
    throw error;
  });
}

export async function listAlliances(limit = 50) {
  const safeLimit = Math.max(5, Math.min(100, Number(limit) || 50));
  const result = await pool.query(
    `SELECT a.id,a.name,a.tag,a.description,a.created_at,a.join_policy,
            (SELECT count(*)::int FROM alliance_members m WHERE m.alliance_id=a.id) AS member_count,
            u.username AS founder_username
       FROM alliances a JOIN users u ON u.id=a.founder_user_id
      WHERE a.is_public=TRUE ORDER BY member_count DESC,a.created_at ASC LIMIT $1`, [safeLimit]
  );
  return result.rows;
}

export async function getAllianceDetails(allianceId, viewerUserId = null) {
  const result = await pool.query(
    `SELECT a.id,a.name,a.tag,a.description,a.founder_user_id,a.member_limit,a.created_at,a.join_policy,
            (SELECT count(*)::int FROM alliance_members m WHERE m.alliance_id=a.id) AS member_count,
            vm.role AS viewer_role
       FROM alliances a LEFT JOIN alliance_members vm ON vm.alliance_id=a.id AND vm.user_id=$2
      WHERE a.id=$1 AND (a.is_public=TRUE OR vm.user_id IS NOT NULL)`, [allianceId, viewerUserId]
  );
  if (!result.rowCount) throw new HttpError(404, 'ALLIANCE_NOT_FOUND', 'Alliance not found.');
  const members = await pool.query(
    `SELECT u.username,CASE WHEN COALESCE(p.is_public,TRUE) THEN p.display_name ELSE u.username END AS display_name,
            p.avatar_key,m.role,m.joined_at,m.contribution_points
       FROM alliance_members m JOIN users u ON u.id=m.user_id LEFT JOIN player_profiles p ON p.user_id=u.id
      WHERE m.alliance_id=$1 ORDER BY CASE m.role WHEN 'founder' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END,m.joined_at`, [allianceId]
  );
  const canManage = MANAGER_ROLES.includes(result.rows[0].viewer_role);
  // Founders and officers see the pending applications they decide on; everyone else gets null.
  const pendingApplications = canManage ? await pendingApplicationRows(pool, allianceId) : null;
  return { ...result.rows[0], can_manage: canManage, members: members.rows, pending_applications: pendingApplications };
}

async function pendingApplicationRows(client, allianceId) {
  const result = await client.query(
    `SELECT ap.id,u.username,CASE WHEN COALESCE(p.is_public,TRUE) THEN COALESCE(p.display_name,u.username) ELSE u.username END AS display_name,
            p.avatar_key,e.name AS empire_name,ap.message,ap.created_at,ap.expires_at
       FROM alliance_applications ap JOIN users u ON u.id=ap.applicant_user_id
       LEFT JOIN player_profiles p ON p.user_id=u.id
       LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player'
      WHERE ap.alliance_id=$1 AND ap.status='pending' AND ap.expires_at>now()
      ORDER BY ap.created_at`, [allianceId]
  );
  return result.rows;
}

/** Throws while the player's last alliance departure is less than 24 hours old (finding Y1). */
async function assertRejoinCooldown(client, userId, code = 'ALLIANCE_REJOIN_COOLDOWN') {
  const result = await client.query(
    `SELECT left_at+($2 * interval '1 hour') AS available_at FROM alliance_departures
      WHERE user_id=$1 AND left_at>now()-($2 * interval '1 hour')`, [userId, ALLIANCE_REJOIN_COOLDOWN_HOURS]
  );
  if (!result.rowCount) return;
  const message = code === 'ALLIANCE_REJOIN_COOLDOWN'
    ? `You left an alliance less than ${ALLIANCE_REJOIN_COOLDOWN_HOURS} hours ago. Try again later.`
    : `This player left an alliance less than ${ALLIANCE_REJOIN_COOLDOWN_HOURS} hours ago. Try again later.`;
  throw new HttpError(409, code, message, { availableAt: result.rows[0].available_at });
}

async function recordAllianceDeparture(client, userId, allianceId, reason) {
  await client.query(
    `INSERT INTO alliance_departures(user_id,alliance_id,reason,left_at) VALUES($1,$2,$3,now())
     ON CONFLICT(user_id) DO UPDATE SET alliance_id=EXCLUDED.alliance_id,reason=EXCLUDED.reason,left_at=EXCLUDED.left_at`,
    [userId, allianceId, reason]
  );
}

/** A new member's other pending applications are withdrawn: one player belongs to one alliance. */
async function closeOtherApplications(client, userId) {
  await client.query(
    "UPDATE alliance_applications SET status='withdrawn',responded_at=now() WHERE applicant_user_id=$1 AND status='pending'", [userId]
  );
}

/** Locks the alliance row and returns it with the acting player's role there; founders and officers only. */
async function lockManagedAlliance(client, allianceId, userId, roles = MANAGER_ROLES) {
  const result = await client.query(
    `SELECT a.id,a.member_limit,a.join_policy,a.founder_user_id,m.role
       FROM alliances a LEFT JOIN alliance_members m ON m.alliance_id=a.id AND m.user_id=$2
      WHERE a.id=$1 FOR UPDATE OF a`, [allianceId, userId]
  );
  if (!result.rowCount || !result.rows[0].role) throw new HttpError(404, 'ALLIANCE_NOT_FOUND', 'Alliance not found.');
  if (!roles.includes(result.rows[0].role)) {
    throw new HttpError(403, 'ALLIANCE_PERMISSION_DENIED', roles.length === 1 ? 'Only the founder can do this.' : 'Only founders and officers can do this.');
  }
  return result.rows[0];
}

export async function getMyAlliance(userId) {
  const result = await pool.query('SELECT alliance_id,role,joined_at FROM alliance_members WHERE user_id=$1', [userId]);
  if (!result.rowCount) return null;
  const details = await getAllianceDetails(result.rows[0].alliance_id, userId);
  return { ...details, myRole: result.rows[0].role, joinedAt: result.rows[0].joined_at };
}

export async function joinPublicAlliance(userId, allianceId) {
  return withTransaction(async (client) => {
    await assertHasEmpire(client, userId);
    const existing = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    if (existing.rowCount) throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'Leave your current alliance before joining another.');
    const alliance = await client.query('SELECT id,member_limit,is_public,join_policy FROM alliances WHERE id=$1 FOR UPDATE', [allianceId]);
    if (!alliance.rowCount || !alliance.rows[0].is_public) throw new HttpError(404, 'PUBLIC_ALLIANCE_NOT_FOUND', 'Public alliance not found.');
    if (alliance.rows[0].join_policy !== 'open') throw new HttpError(409, 'ALLIANCE_INVITE_ONLY', 'This alliance is invite-only. Apply to join or ask for an invitation.');
    await assertRejoinCooldown(client, userId);
    const count = await client.query('SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1', [allianceId]);
    if (count.rows[0].count >= alliance.rows[0].member_limit) throw new HttpError(409, 'ALLIANCE_FULL', 'Alliance has reached its member limit.');
    await client.query("INSERT INTO alliance_members(alliance_id,user_id,role) VALUES($1,$2,'member')", [allianceId, userId]);
    await closeOtherApplications(client, userId);
    return { joined: true, allianceId };
  }).catch((error) => {
    if (error.code === '23505') throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'You joined an alliance in another request. Refresh your community panel.');
    throw error;
  });
}

export async function getAllianceInvitations(userId) {
  const result = await pool.query(
    `SELECT i.id,i.created_at,i.expires_at,a.id AS alliance_id,a.name,a.tag,u.username AS inviter_username
       FROM alliance_invites i JOIN alliances a ON a.id=i.alliance_id JOIN users u ON u.id=i.inviter_user_id
      WHERE i.invitee_user_id=$1 AND i.status='pending' AND i.expires_at>now()
      ORDER BY i.created_at DESC`, [userId]
  );
  return result.rows;
}

export async function inviteToAlliance(userId, allianceId, username) {
  return withTransaction(async (client) => {
    const membership = await client.query(
      `SELECT m.role,a.member_limit FROM alliance_members m JOIN alliances a ON a.id=m.alliance_id
        WHERE m.alliance_id=$1 AND m.user_id=$2 FOR UPDATE OF a`, [allianceId, userId]
    );
    if (!membership.rowCount || !['founder','officer'].includes(membership.rows[0].role)) throw new HttpError(403, 'ALLIANCE_PERMISSION_DENIED', 'Only founders and officers can invite players.');
    const target = await findUser(client, username);
    if (target.id === userId) throw new HttpError(400, 'INVALID_INVITEE', 'You cannot invite yourself.');
    await assertHasEmpire(client, target.id);
    const currentMember = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [target.id]);
    if (currentMember.rowCount) throw new HttpError(409, 'PLAYER_ALREADY_IN_ALLIANCE', 'Player is already in an alliance.');
    const count = await client.query('SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1', [allianceId]);
    if (count.rows[0].count >= membership.rows[0].member_limit) throw new HttpError(409, 'ALLIANCE_FULL', 'Alliance has reached its member limit.');
    const existing = await client.query("SELECT id FROM alliance_invites WHERE alliance_id=$1 AND invitee_user_id=$2 AND status='pending' AND expires_at>now()", [allianceId, target.id]);
    if (existing.rowCount) throw new HttpError(409, 'INVITE_ALREADY_PENDING', 'A pending invite already exists.');
    const invite = await client.query(
      `INSERT INTO alliance_invites(alliance_id,inviter_user_id,invitee_user_id) VALUES($1,$2,$3)
       RETURNING id,created_at,expires_at`, [allianceId, userId, target.id]
    );
    return { invite: invite.rows[0], invitee: target.username };
  });
}

export async function respondAllianceInvite(userId, inviteId, action) {
  if (!['accept','decline'].includes(action)) throw new HttpError(400, 'INVALID_ACTION', 'Action must be accept or decline.');
  return withTransaction(async (client) => {
    const invite = await client.query('SELECT * FROM alliance_invites WHERE id=$1 AND invitee_user_id=$2 FOR UPDATE', [inviteId, userId]);
    if (!invite.rowCount || invite.rows[0].status !== 'pending') throw new HttpError(404, 'INVITE_NOT_FOUND', 'Pending alliance invitation not found.');
    if (new Date(invite.rows[0].expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE alliance_invites SET status='expired',responded_at=now() WHERE id=$1", [inviteId]);
      return { expired: true };
    }
    if (action === 'decline') {
      await client.query("UPDATE alliance_invites SET status='declined',responded_at=now() WHERE id=$1", [inviteId]);
      return { status: 'declined' };
    }
    await assertHasEmpire(client, userId);
    const member = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    if (member.rowCount) throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'Leave your current alliance first.');
    await assertRejoinCooldown(client, userId);
    const alliance = await client.query('SELECT member_limit FROM alliances WHERE id=$1 FOR UPDATE', [invite.rows[0].alliance_id]);
    if (!alliance.rowCount) throw new HttpError(404, 'ALLIANCE_NOT_FOUND', 'Alliance no longer exists.');
    const count = await client.query('SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1', [invite.rows[0].alliance_id]);
    if (count.rows[0].count >= alliance.rows[0].member_limit) throw new HttpError(409, 'ALLIANCE_FULL', 'Alliance has reached its member limit.');
    await client.query("INSERT INTO alliance_members(alliance_id,user_id,role) VALUES($1,$2,'member')", [invite.rows[0].alliance_id, userId]);
    await client.query("UPDATE alliance_invites SET status='accepted',responded_at=now() WHERE id=$1", [inviteId]);
    await closeOtherApplications(client, userId);
    return { status: 'accepted', allianceId: invite.rows[0].alliance_id };
  }).catch((error) => {
    if (error.code === '23505') throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'You joined an alliance in another request. Refresh your community panel.');
    throw error;
  });
}

export async function leaveAlliance(userId) {
  return withTransaction(async (client) => {
    const membership = await client.query('SELECT alliance_id,role FROM alliance_members WHERE user_id=$1 FOR UPDATE', [userId]);
    if (!membership.rowCount) throw new HttpError(404, 'ALLIANCE_MEMBERSHIP_NOT_FOUND', 'You are not in an alliance.');
    const { alliance_id: allianceId, role } = membership.rows[0];
    const alliance = await client.query('SELECT founder_user_id FROM alliances WHERE id=$1 FOR UPDATE', [allianceId]);
    await client.query('DELETE FROM alliance_members WHERE alliance_id=$1 AND user_id=$2', [allianceId, userId]);
    await client.query('DELETE FROM alliance_duties WHERE user_id=$1', [userId]);
    await recordAllianceDeparture(client, userId, allianceId, 'left');
    const wasFounder = role === 'founder' || alliance.rows[0]?.founder_user_id === userId;
    let allianceDisbanded = false;
    if (wasFounder) {
      const successor = await client.query(
        `SELECT user_id FROM alliance_members WHERE alliance_id=$1
          ORDER BY CASE role WHEN 'officer' THEN 0 ELSE 1 END,joined_at ASC LIMIT 1 FOR UPDATE`, [allianceId]
      );
      if (successor.rowCount) {
        await client.query("UPDATE alliance_members SET role='founder' WHERE alliance_id=$1 AND user_id=$2", [allianceId, successor.rows[0].user_id]);
        await client.query('UPDATE alliances SET founder_user_id=$2,updated_at=now() WHERE id=$1', [allianceId, successor.rows[0].user_id]);
      } else {
        await client.query('DELETE FROM alliances WHERE id=$1', [allianceId]);
        allianceDisbanded = true;
      }
    }
    return { left: true, allianceDisbanded, rejoinAvailableAt: new Date(Date.now() + ALLIANCE_REJOIN_COOLDOWN_HOURS * 3_600_000).toISOString() };
  });
}

/** Sets an alliance open (anyone may join) or invite-only. Founder only. */
export async function updateAllianceSettings(userId, allianceId, input) {
  const joinPolicy = String(input?.joinPolicy ?? '');
  if (!ALLIANCE_JOIN_POLICIES.includes(joinPolicy)) throw new HttpError(400, 'INVALID_JOIN_POLICY', 'joinPolicy must be open or invite_only.');
  return withTransaction(async (client) => {
    await lockManagedAlliance(client, allianceId, userId, ['founder']);
    await client.query('UPDATE alliances SET join_policy=$2,updated_at=now() WHERE id=$1', [allianceId, joinPolicy]);
    // An alliance that opens takes members directly, so its pending applications have nothing left to decide.
    if (joinPolicy === 'open') {
      await client.query("UPDATE alliance_applications SET status='expired',responded_at=now() WHERE alliance_id=$1 AND status='pending'", [allianceId]);
    }
    return { allianceId, joinPolicy };
  });
}

/** Applies to join an invite-only alliance; a founder or officer decides. */
export async function applyToAlliance(userId, allianceId, input = {}) {
  const message = String(input?.message ?? '').trim();
  if (message.length > 280) throw new HttpError(400, 'INVALID_APPLICATION_MESSAGE', 'Message must be 280 characters or fewer.');
  return withTransaction(async (client) => {
    await assertHasEmpire(client, userId);
    await lockPlayerScope(client, 'alliance-application', userId);
    const existing = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [userId]);
    if (existing.rowCount) throw new HttpError(409, 'ALREADY_IN_ALLIANCE', 'Leave your current alliance before applying to another.');
    const alliance = await client.query('SELECT id,member_limit,is_public,join_policy FROM alliances WHERE id=$1 FOR UPDATE', [allianceId]);
    if (!alliance.rowCount || !alliance.rows[0].is_public) throw new HttpError(404, 'PUBLIC_ALLIANCE_NOT_FOUND', 'Public alliance not found.');
    if (alliance.rows[0].join_policy === 'open') throw new HttpError(409, 'ALLIANCE_IS_OPEN', 'This alliance is open. Join it directly.');
    await assertRejoinCooldown(client, userId);
    const count = await client.query('SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1', [allianceId]);
    if (count.rows[0].count >= alliance.rows[0].member_limit) throw new HttpError(409, 'ALLIANCE_FULL', 'Alliance has reached its member limit.');
    await client.query(
      "UPDATE alliance_applications SET status='expired',responded_at=now() WHERE applicant_user_id=$1 AND status='pending' AND expires_at<=now()", [userId]
    );
    const pending = await client.query(
      "SELECT alliance_id FROM alliance_applications WHERE applicant_user_id=$1 AND status='pending'", [userId]
    );
    if (pending.rows.some((row) => row.alliance_id === allianceId)) throw new HttpError(409, 'APPLICATION_ALREADY_PENDING', 'You already applied to this alliance.');
    if (pending.rowCount >= MAX_PENDING_ALLIANCE_APPLICATIONS) {
      throw new HttpError(409, 'APPLICATION_LIMIT', `You can have at most ${MAX_PENDING_ALLIANCE_APPLICATIONS} pending alliance applications.`, { limit: MAX_PENDING_ALLIANCE_APPLICATIONS });
    }
    const application = await client.query(
      `INSERT INTO alliance_applications(alliance_id,applicant_user_id,message) VALUES($1,$2,$3)
       RETURNING id,alliance_id,message,status,created_at,expires_at`, [allianceId, userId, message]
    );
    return { application: application.rows[0] };
  });
}

/** The player's own pending applications. */
export async function listMyAllianceApplications(userId) {
  const result = await pool.query(
    `SELECT ap.id,ap.alliance_id,a.name,a.tag,ap.message,ap.status,ap.created_at,ap.expires_at
       FROM alliance_applications ap JOIN alliances a ON a.id=ap.alliance_id
      WHERE ap.applicant_user_id=$1 AND ap.status='pending' AND ap.expires_at>now()
      ORDER BY ap.created_at DESC`, [userId]
  );
  return result.rows;
}

export async function withdrawAllianceApplication(userId, applicationId) {
  const result = await pool.query(
    `UPDATE alliance_applications SET status='withdrawn',responded_at=now()
      WHERE id=$1 AND applicant_user_id=$2 AND status='pending' RETURNING id`, [applicationId, userId]
  );
  if (!result.rowCount) throw new HttpError(404, 'APPLICATION_NOT_FOUND', 'Pending alliance application not found.');
  return { withdrawn: true, applicationId };
}

/** Pending applications to an alliance, for its founder and officers. */
export async function listAllianceApplications(userId, allianceId) {
  return withTransaction(async (client) => {
    await lockManagedAlliance(client, allianceId, userId);
    return pendingApplicationRows(client, allianceId);
  });
}

export async function respondAllianceApplication(userId, allianceId, applicationId, action) {
  if (!['accept', 'decline'].includes(action)) throw new HttpError(400, 'INVALID_ACTION', 'Action must be accept or decline.');
  return withTransaction(async (client) => {
    const alliance = await lockManagedAlliance(client, allianceId, userId);
    const found = await client.query(
      "SELECT * FROM alliance_applications WHERE id=$1 AND alliance_id=$2 AND status='pending' FOR UPDATE", [applicationId, allianceId]
    );
    if (!found.rowCount) throw new HttpError(404, 'APPLICATION_NOT_FOUND', 'Pending alliance application not found.');
    const application = found.rows[0];
    if (new Date(application.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE alliance_applications SET status='expired',responded_at=now() WHERE id=$1", [applicationId]);
      return { status: 'expired', applicationId };
    }
    if (action === 'decline') {
      await client.query(
        "UPDATE alliance_applications SET status='declined',decided_by_user_id=$2,responded_at=now() WHERE id=$1", [applicationId, userId]
      );
      return { status: 'declined', applicationId };
    }
    const applicantId = application.applicant_user_id;
    const member = await client.query('SELECT alliance_id FROM alliance_members WHERE user_id=$1', [applicantId]);
    if (member.rowCount) throw new HttpError(409, 'APPLICANT_IN_ALLIANCE', 'This player has already joined an alliance.');
    await assertRejoinCooldown(client, applicantId, 'APPLICANT_REJOIN_COOLDOWN');
    const count = await client.query('SELECT count(*)::int AS count FROM alliance_members WHERE alliance_id=$1', [allianceId]);
    if (count.rows[0].count >= alliance.member_limit) throw new HttpError(409, 'ALLIANCE_FULL', 'Alliance has reached its member limit.');
    await client.query("INSERT INTO alliance_members(alliance_id,user_id,role) VALUES($1,$2,'member')", [allianceId, applicantId]);
    await closeOtherApplications(client, applicantId);
    await client.query(
      "UPDATE alliance_applications SET status='accepted',decided_by_user_id=$2,responded_at=now() WHERE id=$1", [applicationId, userId]
    );
    return { status: 'accepted', applicationId };
  }).catch((error) => {
    if (error.code === '23505') throw new HttpError(409, 'APPLICANT_IN_ALLIANCE', 'This player has already joined an alliance.');
    throw error;
  });
}

async function lockedMember(client, allianceId, username) {
  const target = await findUser(client, username);
  const member = await client.query('SELECT user_id,role FROM alliance_members WHERE alliance_id=$1 AND user_id=$2 FOR UPDATE', [allianceId, target.id]);
  if (!member.rowCount) throw new HttpError(404, 'ALLIANCE_MEMBER_NOT_FOUND', 'This player is not a member of your alliance.');
  return { ...member.rows[0], username: target.username };
}

/** Removes a member. Founders remove officers and members; officers remove members only. */
export async function kickAllianceMember(userId, allianceId, username) {
  return withTransaction(async (client) => {
    const actor = await lockManagedAlliance(client, allianceId, userId);
    const target = await lockedMember(client, allianceId, username);
    if (target.user_id === userId) throw new HttpError(400, 'CANNOT_KICK_SELF', 'Leave the alliance instead of removing yourself.');
    if (target.role === 'founder' || (actor.role === 'officer' && target.role !== 'member')) {
      throw new HttpError(403, 'ALLIANCE_PERMISSION_DENIED', 'Officers can remove members only, and nobody can remove the founder.');
    }
    await client.query('DELETE FROM alliance_members WHERE alliance_id=$1 AND user_id=$2', [allianceId, target.user_id]);
    await client.query('DELETE FROM alliance_duties WHERE user_id=$1', [target.user_id]);
    await recordAllianceDeparture(client, target.user_id, allianceId, 'kicked');
    return { removed: true, username: target.username };
  });
}

/** Promotes a member to officer or demotes an officer to member. Founder only. */
export async function setAllianceMemberRole(userId, allianceId, username, roleInput) {
  const role = String(roleInput ?? '');
  if (!['officer', 'member'].includes(role)) throw new HttpError(400, 'INVALID_ROLE', 'Role must be officer or member.');
  return withTransaction(async (client) => {
    await lockManagedAlliance(client, allianceId, userId, ['founder']);
    const target = await lockedMember(client, allianceId, username);
    if (target.role === 'founder') throw new HttpError(409, 'CANNOT_CHANGE_FOUNDER_ROLE', 'The founder role cannot be changed here.');
    await client.query('UPDATE alliance_members SET role=$3 WHERE alliance_id=$1 AND user_id=$2', [allianceId, target.user_id, role]);
    return { username: target.username, role };
  });
}

/** The value given over the value asked, in NPC reference values (RESOURCE_VALUE). */
export function playerTradeRatio(giveResource, giveAmount, wantResource, wantAmount) {
  return (Number(giveAmount) * RESOURCE_VALUE[giveResource]) / (Number(wantAmount) * RESOURCE_VALUE[wantResource]);
}

export function playerTradeRatioAllowed(giveResource, giveAmount, wantResource, wantAmount) {
  const ratio = playerTradeRatio(giveResource, giveAmount, wantResource, wantAmount);
  return Number.isFinite(ratio) && ratio >= PLAYER_TRADE_MIN_RATIO - 1e-9 && ratio <= PLAYER_TRADE_MAX_RATIO + 1e-9;
}

function ratioError(status) {
  return new HttpError(status, 'TRADE_RATIO_OUT_OF_BAND', 'The offer must ask between a third and three times the value it gives, at reference prices.', {
    minRatio: PLAYER_TRADE_MIN_RATIO, maxRatio: PLAYER_TRADE_MAX_RATIO, resourceValues: RESOURCE_VALUE
  });
}

/** Only an account at least a day old, or an empire at Empire Level 3, posts or accepts player offers. */
async function assertPlayerTradeEligible(client, userId) {
  const result = await client.query(
    `SELECT u.created_at<=now()-($2 * interval '1 hour') AS old_enough,COALESCE(e.empire_level,1) AS empire_level
       FROM users u LEFT JOIN empires e ON e.user_id=u.id AND e.owner_type='player' WHERE u.id=$1`,
    [userId, PLAYER_TRADE_MIN_ACCOUNT_HOURS]
  );
  const row = result.rows[0];
  if (row && (row.old_enough || Number(row.empire_level) >= PLAYER_TRADE_MIN_EMPIRE_LEVEL)) return;
  throw new HttpError(403, 'TRADE_NOT_ELIGIBLE', 'Player trading opens once your account is a day old or your empire reaches Empire Level 3.', {
    minAccountAgeHours: PLAYER_TRADE_MIN_ACCOUNT_HOURS, minEmpireLevel: PLAYER_TRADE_MIN_EMPIRE_LEVEL
  });
}

function resourceValue(planet, resource) { return Number(planet[RESOURCE_COLUMNS[resource].balance]); }
function resourceCapacity(planet, resource) { return Number(planet[RESOURCE_COLUMNS[resource].capacity]); }

export async function createPlayerTradeOffer(userId, input, idempotencyHeader) {
  const key = validateIdempotencyKey(idempotencyHeader);
  const planetId = uuidField(input.planetId, 'planetId');
  const giveResource = String(input.giveResource || '');
  const wantResource = String(input.wantResource || '');
  const giveColumn = validateResource(giveResource, 'giveResource');
  const wantColumn = validateResource(wantResource, 'wantResource');
  if (giveResource === wantResource) throw new HttpError(400, 'SAME_TRADE_RESOURCE', 'Give and want resources must be different.');
  const giveAmount = Number(input.giveAmount);
  const wantAmount = Number(input.wantAmount);
  if (!Number.isSafeInteger(giveAmount) || giveAmount < 1 || giveAmount > 1_000_000_000) throw new HttpError(400, 'INVALID_GIVE_AMOUNT', 'Give amount must be a positive integer.');
  if (!Number.isSafeInteger(wantAmount) || wantAmount < 1 || wantAmount > 1_000_000_000) throw new HttpError(400, 'INVALID_WANT_AMOUNT', 'Want amount must be a positive integer.');
  const expiresHours = Number(input.expiresHours ?? 24);
  if (!Number.isInteger(expiresHours) || expiresHours < 1 || expiresHours > 72) throw new HttpError(400, 'INVALID_TRADE_EXPIRY', 'Trade expiry must be 1–72 hours.');
  if (!playerTradeRatioAllowed(giveResource, giveAmount, wantResource, wantAmount)) throw ratioError(400);
  const replayOf = (existing) => {
    const samePayload = existing.seller_planet_id === planetId && existing.give_resource === giveResource
      && Number(existing.give_amount) === giveAmount && existing.want_resource === wantResource && Number(existing.want_amount) === wantAmount;
    if (!samePayload) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different trade offer.');
    return { offer: existing, replayed: true };
  };
  return withTransaction(async (client) => {
    // The per-player lock comes before the replay check, so a concurrent request with the same key waits here and
    // then sees the first one's offer instead of failing on the unique index (finding D2).
    await lockPlayerScope(client, 'player-trade-offer', userId);
    const replay = await client.query('SELECT * FROM player_trade_offers WHERE seller_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (replay.rowCount) return replayOf(replay.rows[0]);
    await assertPlayerTradeEligible(client, userId);
    const open = await client.query(
      "SELECT count(*)::int AS count FROM player_trade_offers WHERE seller_user_id=$1 AND status='open' AND expires_at>now()", [userId]
    );
    // Plan item Y1: a Guild Factor or higher lists more offers.
    const offerLimit = MAX_OPEN_TRADE_OFFERS + await merchantListingBonus(client, userId);
    if (open.rows[0].count >= offerLimit) throw new HttpError(409, 'TRADE_OFFER_LIMIT', `You can have at most ${offerLimit} open trade offers.`, { limit: offerLimit });
    const planetResult = await client.query(
      `SELECT p.*,e.id AS owner_empire_id FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Trade source planet not found.');
    let planet = planetResult.rows[0];
    // settlePlanetEconomy returns only the updated planets row, so preserve the joined owner ID first.
    const sellerEmpireId = planet.owner_empire_id;
    const settled = await settlePlanetEconomy(client, planet);
    planet = settled.planet;
    if (resourceValue(planet, giveResource) < giveAmount) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', 'Not enough resources to reserve this offer.', { resource: giveResource });
    await client.query(`UPDATE planets SET ${giveColumn.balance}=${giveColumn.balance}-$2 WHERE id=$1`, [planet.id, giveAmount]);
    const offer = await client.query(
      `INSERT INTO player_trade_offers(seller_user_id,seller_empire_id,seller_planet_id,give_resource,give_amount,want_resource,want_amount,idempotency_key,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+($9 * interval '1 hour')) RETURNING *`,
      [userId, sellerEmpireId, planet.id, giveResource, giveAmount, wantResource, wantAmount, key, expiresHours]
    );
    return { offer: offer.rows[0], replayed: false };
  });
}

export async function listPlayerTradeOffers(userId, limit = 50) {
  const safeLimit = Math.max(10, Math.min(100, Number(limit) || 50));
  const result = await pool.query(
    `SELECT o.id,o.give_resource,o.give_amount,o.want_resource,o.want_amount,o.expires_at,o.created_at,
            u.username AS seller_username,
            CASE WHEN COALESCE(pp.is_public,TRUE) THEN pp.display_name ELSE u.username END AS seller_display_name,
            e.name AS seller_empire,pl.name AS seller_planet,pp.avatar_key
       FROM player_trade_offers o JOIN users u ON u.id=o.seller_user_id
       LEFT JOIN player_profiles pp ON pp.user_id=u.id LEFT JOIN empires e ON e.id=o.seller_empire_id
       JOIN planets pl ON pl.id=o.seller_planet_id
      WHERE o.status='open' AND o.expires_at>now() AND o.seller_user_id<>$1
        AND NOT EXISTS (
          SELECT 1 FROM player_relationships r
           WHERE r.status='blocked' AND r.user_low=LEAST(o.seller_user_id,$1::uuid) AND r.user_high=GREATEST(o.seller_user_id,$1::uuid))
      ORDER BY o.created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function listMyPlayerTradeOffers(userId, limit = 50) {
  const safeLimit = Math.max(10, Math.min(100, Number(limit) || 50));
  const result = await pool.query(
    `SELECT id,give_resource,give_amount,want_resource,want_amount,status,expires_at,created_at
       FROM player_trade_offers WHERE seller_user_id=$1 AND status IN ('open','accepted','cancelled','expired')
      ORDER BY created_at DESC LIMIT $2`, [userId, safeLimit]
  );
  return result.rows;
}

export async function acceptPlayerTradeOffer(userId, offerIdInput, buyerPlanetIdInput, idempotencyHeader) {
  const key = validateIdempotencyKey(idempotencyHeader);
  const offerId = uuidField(offerIdInput, 'offerId');
  const buyerPlanetId = uuidField(buyerPlanetIdInput, 'planetId');
  const replayOf = (receipt) => {
    if (receipt.offer_id !== offerId) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for another trade.');
    return { receipt, replayed: true };
  };
  const result = await withTransaction(async (client) => {
    // Lock before the replay check: a concurrent request with the same key then sees the first receipt (finding D2).
    await lockPlayerScope(client, 'player-trade-accept', userId);
    const replay = await client.query('SELECT * FROM player_trade_receipts WHERE buyer_user_id=$1 AND idempotency_key=$2', [userId, key]);
    if (replay.rowCount) return replayOf(replay.rows[0]);
    const offerResult = await client.query('SELECT * FROM player_trade_offers WHERE id=$1 FOR UPDATE', [offerId]);
    if (!offerResult.rowCount) throw new HttpError(404, 'TRADE_OFFER_NOT_FOUND', 'Trade offer not found.');
    const offer = offerResult.rows[0];
    if (offer.seller_user_id === userId) throw new HttpError(400, 'OWN_TRADE_OFFER', 'You cannot accept your own offer.');
    if (offer.status !== 'open') throw new HttpError(409, 'TRADE_NOT_OPEN', 'This offer is no longer open.');
    if (await isBlockedPair(client, userId, offer.seller_user_id)) throw new HttpError(403, 'PLAYER_BLOCKED', 'You cannot trade with this player.');
    await assertPlayerTradeEligible(client, userId);
    // An offer posted before the band existed is still held to it.
    if (!playerTradeRatioAllowed(offer.give_resource, offer.give_amount, offer.want_resource, offer.want_amount)) throw ratioError(409);
    if (new Date(offer.expires_at).getTime() <= Date.now()) {
      await client.query("UPDATE player_trade_offers SET status='expired' WHERE id=$1", [offerId]);
      await client.query(
        `INSERT INTO player_trade_refunds(offer_id,user_id,preferred_planet_id,resource,original_amount,remaining_amount)
         VALUES($1,$2,$3,$4,$5,$5) ON CONFLICT(offer_id) DO NOTHING`,
        [offer.id, offer.seller_user_id, offer.seller_planet_id, offer.give_resource, offer.give_amount]
      );
      return { expired: true };
    }
    const planetIds = [offer.seller_planet_id, buyerPlanetId].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const planetsResult = await client.query(
      `SELECT p.*,e.user_id AS owner_user_id,e.id AS owner_empire_id
         FROM planets p JOIN empires e ON e.id=p.empire_id
        WHERE p.id=ANY($1::uuid[]) ORDER BY p.id FOR UPDATE OF p`, [planetIds]
    );
    const sellerPlanet = planetsResult.rows.find((planet) => planet.id === offer.seller_planet_id);
    const buyerPlanet = planetsResult.rows.find((planet) => planet.id === buyerPlanetId);
    if (!sellerPlanet || sellerPlanet.owner_user_id !== offer.seller_user_id) throw new HttpError(409, 'SELLER_PLANET_UNAVAILABLE', 'Seller destination planet is unavailable.');
    if (!buyerPlanet || buyerPlanet.owner_user_id !== userId) throw new HttpError(404, 'BUYER_PLANET_NOT_FOUND', 'Choose one of your own planets to receive the trade.');
    const sellerSettled = (await settlePlanetEconomy(client, sellerPlanet)).planet;
    const buyerSettled = (await settlePlanetEconomy(client, buyerPlanet)).planet;
    const give = RESOURCE_COLUMNS[offer.give_resource];
    const want = RESOURCE_COLUMNS[offer.want_resource];
    if (resourceValue(buyerSettled, offer.want_resource) < Number(offer.want_amount)) throw new HttpError(409, 'INSUFFICIENT_RESOURCES', `Not enough ${offer.want_resource}.`);
    if (resourceValue(buyerSettled, offer.give_resource) + Number(offer.give_amount) > resourceCapacity(buyerSettled, offer.give_resource)) throw new HttpError(409, 'BUYER_STORAGE_FULL', `Not enough ${offer.give_resource} storage capacity.`);
    if (resourceValue(sellerSettled, offer.want_resource) + Number(offer.want_amount) > resourceCapacity(sellerSettled, offer.want_resource)) throw new HttpError(409, 'SELLER_STORAGE_FULL', `Seller has insufficient ${offer.want_resource} capacity.`);
    await client.query(
      `UPDATE planets SET ${want.balance}=${want.balance}-$2,${give.balance}=${give.balance}+$3 WHERE id=$1`,
      [buyerPlanet.id, offer.want_amount, offer.give_amount]
    );
    await client.query(`UPDATE planets SET ${want.balance}=${want.balance}+$2 WHERE id=$1`, [sellerPlanet.id, offer.want_amount]);
    await client.query("UPDATE player_trade_offers SET status='accepted',accepted_by=$2,accepted_at=now() WHERE id=$1", [offer.id, userId]);
    const receipt = await client.query(
      `INSERT INTO player_trade_receipts(offer_id,seller_user_id,buyer_user_id,buyer_planet_id,give_resource,give_amount,want_resource,want_amount,idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [offer.id, offer.seller_user_id, userId, buyerPlanet.id, offer.give_resource, offer.give_amount, offer.want_resource, offer.want_amount, key]
    );
    return { receipt: receipt.rows[0], replayed: false };
  });
  if (result.expired) throw new HttpError(410, 'TRADE_OFFER_EXPIRED', 'Offer expired. The reserved resources are available as a refund claim.');
  return result;
}

async function createTradeRefund(client, offer) {
  await client.query(
    `INSERT INTO player_trade_refunds(offer_id,user_id,preferred_planet_id,resource,original_amount,remaining_amount)
     VALUES($1,$2,$3,$4,$5,$5) ON CONFLICT(offer_id) DO NOTHING`,
    [offer.id, offer.seller_user_id, offer.seller_planet_id, offer.give_resource, offer.give_amount]
  );
}

export async function cancelPlayerTradeOffer(userId, offerId) {
  return withTransaction(async (client) => {
    const offer = await client.query('SELECT * FROM player_trade_offers WHERE id=$1 FOR UPDATE', [offerId]);
    if (!offer.rowCount || offer.rows[0].seller_user_id !== userId) throw new HttpError(404, 'TRADE_OFFER_NOT_FOUND', 'Your open trade offer was not found.');
    if (offer.rows[0].status !== 'open') throw new HttpError(409, 'TRADE_NOT_OPEN', 'This offer is no longer open.');
    await client.query("UPDATE player_trade_offers SET status='cancelled' WHERE id=$1", [offerId]);
    await createTradeRefund(client, offer.rows[0]);
    return { cancelled: true, refundPending: true };
  });
}

export async function expirePlayerTradeOffers(client) {
  const due = await client.query(
    `SELECT * FROM player_trade_offers WHERE status='open' AND expires_at<=now()
      ORDER BY expires_at LIMIT 50 FOR UPDATE SKIP LOCKED`
  );
  for (const offer of due.rows) {
    await client.query("UPDATE player_trade_offers SET status='expired' WHERE id=$1", [offer.id]);
    await createTradeRefund(client, offer);
  }
  return due.rowCount;
}

export async function getPlayerTradeRefunds(userId) {
  const result = await pool.query(
    `SELECT r.id,r.offer_id,r.resource,r.original_amount,r.remaining_amount,r.created_at,p.name AS preferred_planet
       FROM player_trade_refunds r LEFT JOIN planets p ON p.id=r.preferred_planet_id
      WHERE r.user_id=$1 AND r.remaining_amount>0 ORDER BY r.created_at DESC`, [userId]
  );
  return result.rows;
}

export async function claimPlayerTradeRefund(userId, refundIdInput, planetIdInput) {
  const refundId = uuidField(refundIdInput, 'refundId');
  const planetId = uuidField(planetIdInput, 'planetId');
  return withTransaction(async (client) => {
    const refund = await client.query('SELECT * FROM player_trade_refunds WHERE id=$1 AND user_id=$2 FOR UPDATE', [refundId, userId]);
    if (!refund.rowCount || Number(refund.rows[0].remaining_amount) <= 0) throw new HttpError(404, 'REFUND_NOT_FOUND', 'No pending refund found.');
    const planetResult = await client.query(
      `SELECT p.* FROM planets p JOIN empires e ON e.id=p.empire_id WHERE p.id=$1 AND e.user_id=$2 AND e.owner_type='player' FOR UPDATE OF p`, [planetId, userId]
    );
    if (!planetResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your own planets.');
    const planet = (await settlePlanetEconomy(client, planetResult.rows[0])).planet;
    const columns = RESOURCE_COLUMNS[refund.rows[0].resource];
    const transfer = calculateTransfer({ current: planet[columns.balance], capacity: planet[columns.capacity], amount: refund.rows[0].remaining_amount });
    if (transfer.moved <= 0) throw new HttpError(409, 'STORAGE_FULL', 'There is no storage capacity available for this refund.');
    await client.query(`UPDATE planets SET ${columns.balance}=${columns.balance}+$2 WHERE id=$1`, [planet.id, transfer.moved]);
    await client.query(
      `UPDATE player_trade_refunds SET remaining_amount=remaining_amount-$2,
         completed_at=CASE WHEN remaining_amount-$2=0 THEN now() ELSE NULL END WHERE id=$1`, [refundId, transfer.moved]
    );
    return { claimed: transfer.moved, remaining: transfer.remaining, resource: refund.rows[0].resource };
  });
}

/**
 * Plan item O9: rankings aggregate every player empire, so each process keeps a result for a minute instead of
 * running the aggregate on every request. A board a minute old is fine for a leaderboard.
 */
export const RANKINGS_CACHE_MS = 60_000;
const rankingsCache = new Map();

export async function getRankings(category = 'empire', limit = 50, { useCache = true, now = Date.now() } = {}) {
  const safeCategory = ['empire','colonies','research','industry'].includes(category) ? category : 'empire';
  const safeLimit = Math.max(10, Math.min(100, Number(limit) || 50));
  const cacheKey = `${safeCategory}:${safeLimit}`;
  const cached = rankingsCache.get(cacheKey);
  if (useCache && cached && now - cached.at < RANKINGS_CACHE_MS) return cached.value;
  const value = await queryRankings(safeCategory, safeLimit);
  rankingsCache.set(cacheKey, { at: now, value });
  return value;
}

async function queryRankings(safeCategory, safeLimit) {
  const orderBy = {
    empire: 'score DESC', colonies: 'colony_count DESC,score DESC',
    research: 'research_levels DESC,score DESC', industry: 'building_levels DESC,score DESC'
  }[safeCategory];
  const result = await pool.query(
    `WITH colony_counts AS (
       SELECT empire_id, count(*)::int AS colony_count FROM planets GROUP BY empire_id
     ), building_sums AS (
       SELECT p.empire_id, sum(b.level)::int AS building_levels
         FROM buildings b JOIN planets p ON p.id=b.planet_id GROUP BY p.empire_id
     ), research_sums AS (
       SELECT empire_id, sum(level)::int AS research_levels FROM technologies GROUP BY empire_id
     ), player_stats AS (
       SELECT e.id,e.name,e.prestige_points,u.username,pf.display_name,pf.avatar_key,
              COALESCE(cc.colony_count,0) AS colony_count,
              COALESCE(bs.building_levels,0) AS building_levels,
              COALESCE(rs.research_levels,0) AS research_levels
         FROM empires e JOIN users u ON u.id=e.user_id
         LEFT JOIN player_profiles pf ON pf.user_id=u.id
         LEFT JOIN colony_counts cc ON cc.empire_id=e.id
         LEFT JOIN building_sums bs ON bs.empire_id=e.id
         LEFT JOIN research_sums rs ON rs.empire_id=e.id
        WHERE e.owner_type='player' AND e.public_visibility=TRUE AND COALESCE(pf.is_public,TRUE)=TRUE
     ), scored AS (
       SELECT *, (prestige_points + colony_count*250 + building_levels*20 + research_levels*50)::bigint AS score FROM player_stats
     )
     SELECT row_number() OVER (ORDER BY ${orderBy},lower(username))::int AS rank,
            id AS empire_id,name AS empire_name,username,COALESCE(display_name,username) AS display_name,
            avatar_key,prestige_points,colony_count,building_levels,research_levels,score
       FROM scored ORDER BY ${orderBy},lower(username) LIMIT $1`, [safeLimit]
  );
  return { category: safeCategory, rankings: result.rows };
}

export function socialConstants() {
  return { maxAllianceMembers: MAX_ALLIANCE_MEMBERS, resources: RESOURCE_KEYS, avatars: AVATAR_KEYS };
}
