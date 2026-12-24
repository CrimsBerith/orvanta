import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, validateRuntimeConfig } from './config.js';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { errorResponse } from './http-errors.js';
import { VERSION } from './version.js';
import { listMigrationVersions } from './migrations.js';
import { readJson, stringField, integerField, uuidField } from './validation.js';
import { consumeRateLimit } from './rate-limit.js';
import {
  authenticateRequest, clearFailedLogins, clearSessionCookie, createSession, destroySession, dummyPasswordHash, hashPassword,
  isLoginLocked, loginLockState, recordFailedLogin, setSessionCookie, verifyPassword
} from './security.js';
import { resolveClientIp } from './client-ip.js';
import { launchColony, setColonyRole } from './colonies.js';
import {
  getMoonSnapshot, startMoonBuilding, startMoonShipJob, startMoonDefenseJob, scanMoonPhalanx,
  transferShipsThroughJumpGate, startMoonTransport, claimMoonTransportOverflow, listMoonDestructionTargets, listMyMoonDestructionMissions, launchMoonDestruction
} from './moon-game.js';
import { claimTask, getTaskBoard } from './tasks.js';
import { claimGuideStep, getGuide, skipGuide } from './guide-progress.js';
import { chooseChainStep, dispatchChainLeg, listChains, startChain } from './discovery-chains-db.js';
import { listArtifacts, setArtifactEquipped } from './artifacts-db.js';
import { acknowledgeReturnReport } from './return-report-db.js';
import { cancelBuildingJob, createEmpire, getEmpireSnapshot, setEnergyPriority, startBuilding, startResearch, startShipJob, startExpedition, listExpeditionRewardClaims, claimExpeditionReward, listStoreCatalog, getWallet } from './game.js';
import { purchaseStoreProduct, simulateTopup, createCheckoutOrder } from './store.js';
import { startWorker } from './worker.js';
import { cacheControlFor, contentTypeFor, isCompressible, loadStaticFile, renderIndexHtml, sendStaticBody } from './static-files.js';
import { getNearbyGalaxy, getNpcDirectory, getGalaxyFeed, getNpcMarketOffers, getPlayerDirectory, getNpcInbox, markNpcInboxMessageRead } from './galaxy.js';
import { interactWithNpc, acceptNpcMarketOffer } from './npc-engine.js';
import { getNpcContractBoard, startNpcContract, listNpcContractMissions, getNpcContractMission, listNpcRewardClaims, claimNpcReward } from './npc-contracts.js';
import { NPC_CONTRACTS } from './npc-contract-catalog.js';
import { claimPirateReward, getPirateBoard, listPirateRewardClaims, startPirateRaid } from './pirate-raids.js';
import { claimTradeReward, getTradeBoard, listTradeRewardClaims, quoteTradeConvoy, startTradeConvoy } from './trade.js';
import { acceptOffer, bargainOffer, breakTreaty, declineOffer, getAllianceCharter, getDiplomacyBoard, setAllianceDuty, startEnvoy } from './diplomacy.js';
import { getScienceBoard, setSideTech } from './science.js';
import { getNpcReputation } from './npc-reputation-db.js';
import {
  getCombatTargets, launchAttack, recallFleet, listMyFleets, listBattleReports, getBattleReport,
  listCargoClaims, claimFleetCargo, listCombatNotifications, markCombatNotificationRead
} from './combat.js';
import {
  getMyProfile, updateMyProfile, getPublicProfile, getFriendOverview, getBlockedPlayers, requestFriend,
  respondFriendRequest, removeFriend, blockPlayer, unblockPlayer, getConversationList,
  getConversationMessages, markConversationRead, sendPlayerMessage, createAlliance,
  listAlliances, getAllianceDetails, getMyAlliance, getAllianceInvitations,
  inviteToAlliance, respondAllianceInvite, joinPublicAlliance, leaveAlliance, createPlayerTradeOffer,
  listPlayerTradeOffers, listMyPlayerTradeOffers, acceptPlayerTradeOffer, cancelPlayerTradeOffer,
  getPlayerTradeRefunds, claimPlayerTradeRefund, getRankings, updateAllianceSettings, applyToAlliance,
  listMyAllianceApplications, withdrawAllianceApplication, listAllianceApplications, respondAllianceApplication,
  kickAllianceMember, setAllianceMemberRole
} from './social.js';
import { getDefenseCatalog, getPlanetDefense, startDefenseBuild } from './defense.js';
import { listNearbyWreckage, listMySalvageMissions, startSalvageMission, listSalvageClaims, claimSalvageRewards } from './wreckage.js';
import { deployAllianceDefense, listEligibleAllianceDefensePlanets, listAllianceDefenseDeployments, recallAllianceDefense } from './alliance-defense.js';
import { recordSessionStart } from './metrics.js';
import { deleteFleetTemplate, listFleetTemplates, saveFleetTemplate } from './fleet-templates.js';
import { enterPeace, getPeaceStatus, leavePeace } from './peace.js';
import { listSectors, getSectorDetail, listSectorOperations, startSectorOperation, listMegaProjects, createMegaProject, contributeToMegaProject, getUniverseInfo, getUniverseLeaderboard } from './sectors.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicDir = resolve(root, 'public');
// Readiness requires the newest migration shipped with this build, so a new migration needs no code change here.
const REQUIRED_MIGRATION = listMigrationVersions().at(-1);

// Sign-in metrics must never block a sign-in, so a failure here is logged and ignored.
async function logSessionStart(userId) {
  try { await recordSessionStart(pool, userId); }
  catch (error) { console.error('[metrics] could not record sign-in:', error.message); }
}

// Every limit is counted in PostgreSQL (see src/rate-limit.js), so all API instances share it.
// Before sign-in the subject is the client address; after sign-in it is the account.
// Behind a reverse proxy every socket comes from the proxy, so the client address is taken from
// X-Forwarded-For, but only when the proxy is listed in TRUSTED_PROXY_IPS.
function requestClientIp(req) {
  return resolveClientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'], config.trustedProxies);
}

async function rateLimit(req, key, max = 30, windowMs = 60_000, { scope } = {}) {
  const subject = scope || (req.rateLimitUserId ? `user:${req.rateLimitUserId}` : `ip:${requestClientIp(req)}`);
  await consumeRateLimit(pool, { subject, key, max, windowMs });
}

/** A percent-encoded path segment, or 400 for a malformed escape such as %E0%A4 (finding D1). */
function decodePathSegment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, 'INVALID_PATH', 'The request path is not valid.');
  }
}

/** The request target. Only its path and query are used, so a missing or malformed Host header does not matter. */
function parseRequestUrl(target) {
  try {
    return new URL(target || '/', 'http://localhost');
  } catch {
    throw new HttpError(400, 'INVALID_PATH', 'The request path is not valid.');
  }
}

function healthDetailsAllowed(req) {
  if (config.nodeEnv !== 'production') return true;
  const expected = config.healthDetailsToken;
  const given = req.headers['x-health-token'];
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}

function safeEqualOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) {
    if (config.nodeEnv === 'production') throw new HttpError(403, 'ORIGIN_REQUIRED', 'Origin header is required for state-changing requests.');
    return;
  }
  if (origin !== config.appOrigin) throw new HttpError(403, 'ORIGIN_REJECTED', 'Cross-origin request rejected.');
}

async function handleApi(req, res, url) {
  const method = req.method || 'GET';
  const path = url.pathname;
  if (method !== 'GET' && method !== 'HEAD') safeEqualOrigin(req);

  if (method === 'GET' && path === '/api/health/live') {
    return sendJson(res, 200, { status: 'alive', service: 'orvanta-api', version: VERSION });
  }
  if (method === 'GET' && (path === '/api/health/ready' || path === '/api/health')) {
    try {
      await pool.query('SELECT 1');
      const migration = await pool.query('SELECT max(version) AS latest FROM schema_migrations');
      const requiredSchema = await pool.query('SELECT EXISTS(SELECT 1 FROM schema_migrations WHERE version=$1) AS applied', [REQUIRED_MIGRATION]);
      const npcCount = await pool.query("SELECT count(*)::int AS count FROM npc_profiles WHERE enabled=TRUE");
      const heartbeat = await pool.query("SELECT max(last_completed_at) AS last_success FROM service_heartbeats WHERE service_name='game-worker'");
      const latestMigration = migration.rows[0]?.latest || null;
      const workerLastSuccess = heartbeat.rows[0]?.last_success || null;
      const workerFresh = Boolean(workerLastSuccess && Date.now() - new Date(workerLastSuccess).getTime() <= 30_000);
      const schemaCurrent = requiredSchema.rows[0]?.applied === true;
      const ready = schemaCurrent && workerFresh;
      const summary = { status: ready ? 'ready' : 'not_ready', service: 'orvanta-api', version: VERSION, schemaCurrent, workerFresh };
      // Public callers (load balancers, uptime checks) get the verdict only; operators send X-Health-Token.
      if (!healthDetailsAllowed(req)) return sendJson(res, ready ? 200 : 503, summary);
      return sendJson(res, ready ? 200 : 503, {
        ...summary,
        latestMigration, requiredMigration: REQUIRED_MIGRATION, schemaCurrent, workerFresh, workerLastSuccess,
        enabledNpcCivilizations: npcCount.rows[0].count, npcMode: 'scripted', externalAiConnected: false,
        pveContractCount: Object.keys(NPC_CONTRACTS).length,
        paymentMode: config.simulatedPayments ? 'simulated' : 'disabled'
      });
    } catch (error) {
      return sendJson(res, 503, { status: 'not_ready', service: 'orvanta-api', version: VERSION, reason: 'database_or_schema_unavailable' });
    }
  }

  if (method === 'POST' && path === '/api/auth/register') {
    await rateLimit(req, 'register', config.registerLimitPerHour, 60 * 60_000);
    const body = await readJson(req);
    const email = stringField(body.email, 'email', { min: 5, max: 254 }).toLowerCase();
    const username = stringField(body.username, 'username', { min: 3, max: 24, pattern: /^[a-zA-Z0-9_-]+$/ });
    const password = stringField(body.password, 'password', { min: 12, max: 128 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'INVALID_EMAIL', 'Email address is invalid.');
    const passwordHash = await hashPassword(password);
    let result;
    try {
      result = await withTransaction(async (client) => {
        const user = await client.query('INSERT INTO users(email,username,password_hash) VALUES($1,$2,$3) RETURNING id,email,username,created_at', [email, username, passwordHash]);
        await client.query('INSERT INTO player_profiles(user_id,display_name) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING', [user.rows[0].id, username]);
        const session = await createSession(client, user.rows[0].id);
        return { user: user.rows[0], session };
      });
    } catch (error) {
      if (error.code === '23505') throw new HttpError(409, 'ACCOUNT_EXISTS', 'Email or username is already registered.');
      throw error;
    }
    await logSessionStart(result.user.id);
    setSessionCookie(res, result.session.token, config.sessionTtlDays * 86400);
    return sendJson(res, 201, { user: result.user, needsEmpire: true });
  }

  if (method === 'POST' && path === '/api/auth/login') {
    await rateLimit(req, 'login', 12, 60_000);
    const body = await readJson(req);
    const email = stringField(body.email, 'email', { min: 5, max: 254 }).toLowerCase();
    const password = stringField(body.password, 'password', { min: 1, max: 128 });
    // A per-account budget that does not depend on the client address, so rotating addresses does not help. It is
    // high enough that nobody can use it to keep a player out; the lockout below is per (email, address).
    await rateLimit(req, 'login-account', 100, 15 * 60_000, { scope: `account:${email}` });
    const ip = requestClientIp(req);
    const lock = await loginLockState(pool, email, ip);
    if (isLoginLocked(lock)) {
      const retryAfterSeconds = Math.max(1, Math.ceil((new Date(lock.login_locked_until).getTime() - Date.now()) / 1000));
      throw new HttpError(429, 'ACCOUNT_LOCKED', 'Too many failed sign-in attempts. Try again later.', { retryAfterSeconds });
    }
    const result = await pool.query(
      'SELECT id,email,username,password_hash,status FROM users WHERE email=$1', [email]
    );
    const account = result.rows[0];
    // An unknown email still runs scrypt, against a dummy hash, so timing does not reveal which emails exist (O4).
    const passwordOk = await verifyPassword(password, account?.password_hash || await dummyPasswordHash());
    if (!account || account.status !== 'active' || !passwordOk) {
      await recordFailedLogin(pool, email, ip);
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const session = await withTransaction(async (client) => {
      await clearFailedLogins(client, email, ip);
      return createSession(client, account.id);
    });
    await logSessionStart(account.id);
    setSessionCookie(res, session.token, config.sessionTtlDays * 86400);
    return sendJson(res, 200, { user: { id: account.id, email: account.email, username: account.username } });
  }

  if (method === 'POST' && path === '/api/auth/logout') {
    await destroySession(req);
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  const user = await authenticateRequest(req);
  req.rateLimitUserId = user.id;

  if (method === 'GET' && path === '/api/me') {
    return sendJson(res, 200, { user: { id: user.id, email: user.email, username: user.username } });
  }

  // PvP combat: the server owns fleets, travel, eligibility, battle resolution and loot.
  if (method === 'GET' && path === '/api/combat/targets') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 60;
    return sendJson(res, 200, { targets: await getCombatTargets(user.id, limit) });
  }
  if (method === 'GET' && path === '/api/combat/fleets') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 30;
    return sendJson(res, 200, { fleets: await listMyFleets(user.id, limit) });
  }
  if (method === 'POST' && path === '/api/combat/attacks') {
    await rateLimit(req, 'combat-launch', 8, 60_000);
    const body = await readJson(req);
    const result = await launchAttack(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  // Peace mode (plan item E6).
  if (method === 'GET' && path === '/api/combat/peace') {
    return sendJson(res, 200, { peace: await getPeaceStatus(user.id) });
  }
  if (method === 'POST' && (path === '/api/combat/peace/enter' || path === '/api/combat/peace/leave')) {
    await rateLimit(req, 'combat-peace', 10, 60_000);
    await readJson(req);
    return sendJson(res, 200, { peace: path.endsWith('/enter') ? await enterPeace(user.id) : await leavePeace(user.id) });
  }
  // Fleet templates and the commander rank (plan item E5).
  if (method === 'GET' && path === '/api/combat/fleet-templates') {
    return sendJson(res, 200, await listFleetTemplates(user.id));
  }
  if (method === 'POST' && path === '/api/combat/fleet-templates') {
    await rateLimit(req, 'fleet-template', 20, 60_000);
    return sendJson(res, 200, await saveFleetTemplate(user.id, await readJson(req)));
  }
  const fleetTemplateMatch = path.match(/^\/api\/combat\/fleet-templates\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'DELETE' && fleetTemplateMatch) {
    await rateLimit(req, 'fleet-template', 20, 60_000);
    return sendJson(res, 200, await deleteFleetTemplate(user.id, fleetTemplateMatch[1]));
  }
  const recallFleetMatch = path.match(/^\/api\/combat\/fleets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/recall$/i);
  if (method === 'POST' && recallFleetMatch) {
    await rateLimit(req, 'combat-recall', 15, 60_000);
    await readJson(req);
    return sendJson(res, 200, await recallFleet(user.id, recallFleetMatch[1]));
  }
  if (method === 'GET' && path === '/api/combat/reports') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 30;
    return sendJson(res, 200, { reports: await listBattleReports(user.id, limit) });
  }
  const battleReportMatch = path.match(/^\/api\/combat\/reports\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'GET' && battleReportMatch) {
    return sendJson(res, 200, { report: await getBattleReport(user.id, battleReportMatch[1]) });
  }
  if (method === 'GET' && path === '/api/combat/cargo-claims') {
    return sendJson(res, 200, { claims: await listCargoClaims(user.id) });
  }
  const cargoClaimMatch = path.match(/^\/api\/combat\/cargo-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && cargoClaimMatch) {
    await rateLimit(req, 'cargo-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimFleetCargo(user.id, cargoClaimMatch[1], stringField(body.planetId, 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i })));
  }
  if (method === 'GET' && path === '/api/combat/notifications') {
    return sendJson(res, 200, { notifications: await listCombatNotifications(user.id) });
  }
  const combatNotificationMatch = path.match(/^\/api\/combat\/notifications\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/read$/i);
  if (method === 'POST' && combatNotificationMatch) {
    await rateLimit(req, 'combat-notification-read', 60, 60_000);
    await readJson(req);
    return sendJson(res, 200, { notification: await markCombatNotificationRead(user.id, combatNotificationMatch[1]) });
  }

  // Player community: public profiles, friendship, private messages and alliances.
  if (method === 'GET' && path === '/api/social/me') {
    return sendJson(res, 200, { profile: await getMyProfile(user.id) });
  }
  if (method === 'PATCH' && path === '/api/social/me') {
    await rateLimit(req, 'profile-update', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, { profile: await updateMyProfile(user.id, body) });
  }
  const publicProfileMatch = path.match(/^\/api\/social\/profile\/([^/]+)$/);
  if (method === 'GET' && publicProfileMatch) {
    return sendJson(res, 200, { profile: await getPublicProfile(decodePathSegment(publicProfileMatch[1]), user.id) });
  }
  if (method === 'GET' && path === '/api/social/friends') {
    return sendJson(res, 200, await getFriendOverview(user.id));
  }
  if (method === 'POST' && path === '/api/social/friends/requests') {
    await rateLimit(req, 'friend-request', 15, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await requestFriend(user.id, stringField(body.username, 'username', { min: 3, max: 24 })));
  }
  if (method === 'POST' && path === '/api/social/friends/respond') {
    await rateLimit(req, 'friend-respond', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await respondFriendRequest(user.id, stringField(body.username, 'username', { min: 3, max: 24 }), stringField(body.action, 'action', { min: 4, max: 7 })));
  }
  const friendRemoveMatch = path.match(/^\/api\/social\/friends\/([^/]+)$/);
  if (method === 'DELETE' && friendRemoveMatch) {
    await rateLimit(req, 'friend-remove', 20, 60_000);
    return sendJson(res, 200, await removeFriend(user.id, decodePathSegment(friendRemoveMatch[1])));
  }
  if (method === 'GET' && path === '/api/social/blocks') {
    return sendJson(res, 200, { blockedPlayers: await getBlockedPlayers(user.id) });
  }
  if (method === 'POST' && path === '/api/social/blocks') {
    await rateLimit(req, 'player-block', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await blockPlayer(user.id, stringField(body.username, 'username', { min: 3, max: 24 })));
  }
  const unblockMatch = path.match(/^\/api\/social\/blocks\/([^/]+)$/);
  if (method === 'DELETE' && unblockMatch) {
    await rateLimit(req, 'player-unblock', 20, 60_000);
    return sendJson(res, 200, await unblockPlayer(user.id, decodePathSegment(unblockMatch[1])));
  }
  if (method === 'GET' && path === '/api/social/inbox') {
    return sendJson(res, 200, { conversations: await getConversationList(user.id) });
  }
  if (method === 'POST' && path === '/api/social/messages') {
    await rateLimit(req, 'player-message', 30, 60_000);
    const body = await readJson(req);
    const result = await sendPlayerMessage(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const conversationMatch = path.match(/^\/api\/social\/messages\/([^/]+)$/);
  if (method === 'GET' && conversationMatch) {
    return sendJson(res, 200, await getConversationMessages(user.id, decodePathSegment(conversationMatch[1]), url.searchParams.get('limit')));
  }
  if (method === 'POST' && conversationMatch) {
    await rateLimit(req, 'conversation-read', 60, 60_000);
    await readJson(req);
    return sendJson(res, 200, await markConversationRead(user.id, decodePathSegment(conversationMatch[1])));
  }

  // Planetary defense structures are static combat units; they cannot be dispatched as fleets.
  if (method === 'GET' && path === '/api/defense/catalog') {
    return sendJson(res, 200, { defenses: getDefenseCatalog() });
  }
  if (method === 'GET' && path === '/api/defense/planet') {
    const planetId = stringField(url.searchParams.get('planetId'), 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i });
    return sendJson(res, 200, await getPlanetDefense(user.id, planetId));
  }
  if (method === 'POST' && path === '/api/defense/build') {
    await rateLimit(req, 'defense-build', 10, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startDefenseBuild(user.id, body));
  }

  // Persistent wreckage fields can be scanned and salvaged after PvP/PvE battles.
  if (method === 'GET' && path === '/api/wreckage') {
    const radius = url.searchParams.has('radius') ? integerField(Number(url.searchParams.get('radius')), 'radius', { min: 1, max: 40 }) : 20;
    return sendJson(res, 200, { fields: await listNearbyWreckage(user.id, radius) });
  }
  if (method === 'GET' && path === '/api/wreckage/missions') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 30;
    return sendJson(res, 200, { missions: await listMySalvageMissions(user.id, limit) });
  }
  if (method === 'POST' && path === '/api/wreckage/salvage') {
    await rateLimit(req, 'wreckage-salvage', 8, 60_000);
    const body = await readJson(req);
    const result = await startSalvageMission(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  if (method === 'GET' && path === '/api/wreckage/claims') {
    return sendJson(res, 200, { claims: await listSalvageClaims(user.id) });
  }
  const salvageClaimMatch = path.match(/^\/api\/wreckage\/claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && salvageClaimMatch) {
    await rateLimit(req, 'salvage-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimSalvageRewards(user.id, salvageClaimMatch[1], stringField(body.planetId, 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i })));
  }

  // Sector control, alliance megastructures and permanent universe rankings.
  if (method === 'GET' && path === '/api/sectors') {
    return sendJson(res, 200, await listSectors(user.id));
  }
  if (method === 'GET' && path === '/api/sectors/operations') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 30;
    return sendJson(res, 200, { operations: await listSectorOperations(user.id, limit) });
  }
  if (method === 'POST' && path === '/api/sectors/operations') {
    await rateLimit(req, 'sector-operation', 8, 60_000);
    const body = await readJson(req);
    const result = await startSectorOperation(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const sectorDetailMatch = path.match(/^\/api\/sectors\/([a-z0-9-]+)$/i);
  if (method === 'GET' && sectorDetailMatch) {
    return sendJson(res, 200, await getSectorDetail(user.id, sectorDetailMatch[1]));
  }
  if (method === 'GET' && path === '/api/megastructures') {
    const sectorKey = url.searchParams.get('sectorKey');
    return sendJson(res, 200, await listMegaProjects(user.id, sectorKey || null));
  }
  if (method === 'POST' && path === '/api/megastructures') {
    await rateLimit(req, 'mega-project-create', 3, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await createMegaProject(user.id, body));
  }
  const megaContributionMatch = path.match(/^\/api\/megastructures\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/contributions$/i);
  if (method === 'POST' && megaContributionMatch) {
    await rateLimit(req, 'mega-project-contribution', 20, 60_000);
    const body = await readJson(req);
    const result = await contributeToMegaProject(user.id, megaContributionMatch[1], body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  if (method === 'GET' && path === '/api/universe/current') {
    return sendJson(res, 200, { universe: await getUniverseInfo() });
  }
  if (method === 'GET' && path === '/api/universe/leaderboard') {
    const category = url.searchParams.get('category') || 'players';
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 50;
    return sendJson(res, 200, await getUniverseLeaderboard(user.id, category, limit));
  }

  // Alliances: invitations are explicit and one player can belong to one alliance.
  if (method === 'GET' && path === '/api/alliances') {
    return sendJson(res, 200, { alliances: await listAlliances(url.searchParams.get('limit')) });
  }
  if (method === 'POST' && path === '/api/alliances') {
    await rateLimit(req, 'alliance-create', 4, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await createAlliance(user.id, body));
  }
  if (method === 'GET' && path === '/api/alliances/me') {
    return sendJson(res, 200, { alliance: await getMyAlliance(user.id) });
  }
  if (method === 'GET' && path === '/api/alliances/defense-eligible-planets') {
    return sendJson(res, 200, await listEligibleAllianceDefensePlanets(user.id));
  }
  if (method === 'GET' && path === '/api/alliances/defense-deployments') {
    return sendJson(res, 200, { deployments: await listAllianceDefenseDeployments(user.id) });
  }
  if (method === 'POST' && path === '/api/alliances/defense-deployments') {
    await rateLimit(req, 'alliance-defense-deploy', 6, 60_000);
    const body = await readJson(req);
    const result = await deployAllianceDefense(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const allianceDefenseRecallMatch = path.match(/^\/api\/alliances\/defense-deployments\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/recall$/i);
  if (method === 'POST' && allianceDefenseRecallMatch) {
    await rateLimit(req, 'alliance-defense-recall', 10, 60_000);
    await readJson(req);
    return sendJson(res, 200, await recallAllianceDefense(user.id, allianceDefenseRecallMatch[1]));
  }
  if (method === 'GET' && path === '/api/alliances/invitations') {
    return sendJson(res, 200, { invitations: await getAllianceInvitations(user.id) });
  }
  const allianceInviteRespondMatch = path.match(/^\/api\/alliances\/invitations\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/respond$/i);
  if (method === 'POST' && allianceInviteRespondMatch) {
    await rateLimit(req, 'alliance-invite-response', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await respondAllianceInvite(user.id, allianceInviteRespondMatch[1], stringField(body.action, 'action', { min: 4, max: 7 })));
  }
  if (method === 'POST' && path === '/api/alliances/leave') {
    await rateLimit(req, 'alliance-leave', 5, 60_000);
    await readJson(req);
    return sendJson(res, 200, await leaveAlliance(user.id));
  }
  const allianceInviteMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/invites$/i);
  if (method === 'POST' && allianceInviteMatch) {
    await rateLimit(req, 'alliance-invite', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await inviteToAlliance(user.id, allianceInviteMatch[1], stringField(body.username, 'username', { min: 3, max: 24 })));
  }
  const allianceDetailsMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'GET' && allianceDetailsMatch) {
    return sendJson(res, 200, { alliance: await getAllianceDetails(allianceDetailsMatch[1], user.id) });
  }
  const allianceJoinMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/join$/i);
  if (method === 'POST' && allianceJoinMatch) {
    await rateLimit(req, 'alliance-join', 10, 60_000);
    await readJson(req);
    return sendJson(res, 200, await joinPublicAlliance(user.id, allianceJoinMatch[1]));
  }
  // Alliance management (finding Y2): open or invite-only, applications, removing members and officer roles.
  if (method === 'GET' && path === '/api/alliances/applications/mine') {
    return sendJson(res, 200, { applications: await listMyAllianceApplications(user.id) });
  }
  const myApplicationMatch = path.match(/^\/api\/alliances\/applications\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'DELETE' && myApplicationMatch) {
    await rateLimit(req, 'alliance-application', 20, 60_000);
    return sendJson(res, 200, await withdrawAllianceApplication(user.id, myApplicationMatch[1]));
  }
  if (method === 'PATCH' && allianceDetailsMatch) {
    await rateLimit(req, 'alliance-settings', 10, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await updateAllianceSettings(user.id, allianceDetailsMatch[1], body));
  }
  const allianceApplicationsMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/applications$/i);
  if (method === 'GET' && allianceApplicationsMatch) {
    return sendJson(res, 200, { applications: await listAllianceApplications(user.id, allianceApplicationsMatch[1]) });
  }
  if (method === 'POST' && allianceApplicationsMatch) {
    await rateLimit(req, 'alliance-application', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await applyToAlliance(user.id, allianceApplicationsMatch[1], body));
  }
  const allianceApplicationRespondMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/applications\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/respond$/i);
  if (method === 'POST' && allianceApplicationRespondMatch) {
    await rateLimit(req, 'alliance-application-response', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await respondAllianceApplication(
      user.id, allianceApplicationRespondMatch[1], allianceApplicationRespondMatch[2], stringField(body.action, 'action', { min: 4, max: 7 })
    ));
  }
  const allianceMemberKickMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/members\/kick$/i);
  if (method === 'POST' && allianceMemberKickMatch) {
    await rateLimit(req, 'alliance-kick', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await kickAllianceMember(user.id, allianceMemberKickMatch[1], stringField(body.username, 'username', { min: 3, max: 24 })));
  }
  const allianceMemberRoleMatch = path.match(/^\/api\/alliances\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/members\/role$/i);
  if (method === 'POST' && allianceMemberRoleMatch) {
    await rateLimit(req, 'alliance-role', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await setAllianceMemberRole(
      user.id, allianceMemberRoleMatch[1], stringField(body.username, 'username', { min: 3, max: 24 }), stringField(body.role, 'role', { min: 6, max: 7 })
    ));
  }

  // Player market uses resource escrow and claimable refunds; no resource is lost on expiry.
  if (method === 'GET' && path === '/api/market/player-offers/mine') {
    return sendJson(res, 200, { offers: await listMyPlayerTradeOffers(user.id, url.searchParams.get('limit')) });
  }
  if (method === 'GET' && path === '/api/market/player-offers') {
    return sendJson(res, 200, { offers: await listPlayerTradeOffers(user.id, url.searchParams.get('limit')) });
  }
  if (method === 'POST' && path === '/api/market/player-offers') {
    await rateLimit(req, 'player-trade-create', 12, 60_000);
    const body = await readJson(req);
    body.planetId = stringField(body.planetId, 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i });
    const result = await createPlayerTradeOffer(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const playerTradeAcceptMatch = path.match(/^\/api\/market\/player-offers\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/accept$/i);
  if (method === 'POST' && playerTradeAcceptMatch) {
    await rateLimit(req, 'player-trade-accept', 20, 60_000);
    const body = await readJson(req);
    const result = await acceptPlayerTradeOffer(user.id, playerTradeAcceptMatch[1], stringField(body.planetId, 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i }), req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const playerTradeCancelMatch = path.match(/^\/api\/market\/player-offers\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/cancel$/i);
  if (method === 'POST' && playerTradeCancelMatch) {
    await rateLimit(req, 'player-trade-cancel', 20, 60_000);
    await readJson(req);
    return sendJson(res, 200, await cancelPlayerTradeOffer(user.id, playerTradeCancelMatch[1]));
  }
  if (method === 'GET' && path === '/api/market/player-refunds') {
    return sendJson(res, 200, { refunds: await getPlayerTradeRefunds(user.id) });
  }
  const playerTradeRefundMatch = path.match(/^\/api\/market\/player-refunds\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && playerTradeRefundMatch) {
    await rateLimit(req, 'player-trade-refund-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimPlayerTradeRefund(user.id, playerTradeRefundMatch[1], stringField(body.planetId, 'planetId', { min: 36, max: 36, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i })));
  }
  if (method === 'GET' && path === '/api/rankings') {
    return sendJson(res, 200, await getRankings(url.searchParams.get('category') || 'empire', url.searchParams.get('limit')));
  }
  if (method === 'POST' && path === '/api/empire') {
    await rateLimit(req, 'empire-create', 5, 60_000);
    const body = await readJson(req);
    const result = await createEmpire(user.id, body);
    return sendJson(res, 201, result);
  }
  if (method === 'GET' && path === '/api/empire') {
    const result = await getEmpireSnapshot(user.id);
    if (!result) throw new HttpError(404, 'EMPIRE_NOT_FOUND', 'Create your empire first.');
    return sendJson(res, 200, result);
  }
  if (method === 'GET' && path === '/api/store/catalog') {
    return sendJson(res, 200, await listStoreCatalog());
  }
  if (method === 'GET' && path === '/api/wallet') {
    return sendJson(res, 200, await getWallet(user.id));
  }
  if (method === 'GET' && path === '/api/galaxy/nearby') {
    const radius = url.searchParams.has('radius') ? integerField(Number(url.searchParams.get('radius')), 'radius', { min: 2, max: 20 }) : 12;
    return sendJson(res, 200, await getNearbyGalaxy(user.id, radius));
  }
  if (method === 'GET' && path === '/api/galaxy/npcs') {
    return sendJson(res, 200, { npcs: await getNpcDirectory(user.id) });
  }
  // Authored NPC PvE contracts. No external AI or autonomous NPC planner is used.
  if (method === 'GET' && path === '/api/npc/reputation') {
    return sendJson(res, 200, await getNpcReputation(user.id));
  }
  if (method === 'GET' && path === '/api/npc/contracts') {
    return sendJson(res, 200, await getNpcContractBoard(user.id));
  }
  if (method === 'GET' && path === '/api/npc/contracts/missions') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 100 }) : 30;
    return sendJson(res, 200, { missions: await listNpcContractMissions(user.id, limit) });
  }
  if (method === 'GET' && path === '/api/npc/contracts/reward-claims') {
    return sendJson(res, 200, { claims: await listNpcRewardClaims(user.id) });
  }
  const npcRewardClaimMatch = path.match(/^\/api\/npc\/contracts\/reward-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && npcRewardClaimMatch) {
    await rateLimit(req, 'npc-reward-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimNpcReward(user.id, npcRewardClaimMatch[1], body.planetId));
  }
  const npcMissionDetailMatch = path.match(/^\/api\/npc\/contracts\/missions\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'GET' && npcMissionDetailMatch) {
    return sendJson(res, 200, { mission: await getNpcContractMission(user.id, npcMissionDetailMatch[1]) });
  }
  const npcContractLaunchMatch = path.match(/^\/api\/npc\/contracts\/([a-z0-9_-]+)\/launch$/i);
  if (method === 'POST' && npcContractLaunchMatch) {
    await rateLimit(req, 'npc-contract-launch', 8, 60_000);
    const body = await readJson(req);
    const result = await startNpcContract(user.id, npcContractLaunchMatch[1], body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  // Plan item E1: pirate nests, raided as PvE. Raids keep PvP protection.
  if (method === 'GET' && path === '/api/pirates') {
    return sendJson(res, 200, await getPirateBoard(user.id, { originPlanetId: url.searchParams.get('originPlanetId') || null }));
  }
  if (method === 'GET' && path === '/api/pirates/reward-claims') {
    return sendJson(res, 200, { claims: await listPirateRewardClaims(user.id) });
  }
  const pirateClaimMatch = path.match(/^\/api\/pirates\/reward-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && pirateClaimMatch) {
    await rateLimit(req, 'pirate-reward-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimPirateReward(user.id, pirateClaimMatch[1], body.planetId));
  }
  const pirateRaidMatch = path.match(/^\/api\/pirates\/([1-5])\/raid$/);
  if (method === 'POST' && pirateRaidMatch) {
    await rateLimit(req, 'pirate-raid-launch', 8, 60_000);
    const body = await readJson(req);
    const result = await startPirateRaid(user.id, Number(pirateRaidMatch[1]), body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  // Plan item Y1: trade routes between NPC markets.
  if (method === 'GET' && path === '/api/trade') {
    return sendJson(res, 200, await getTradeBoard(user.id));
  }
  if (method === 'POST' && path === '/api/trade/quote') {
    await rateLimit(req, 'trade-quote', 60, 60_000);
    return sendJson(res, 200, await quoteTradeConvoy(user.id, await readJson(req)));
  }
  if (method === 'POST' && path === '/api/trade/convoys') {
    await rateLimit(req, 'trade-convoy-launch', 8, 60_000);
    const body = await readJson(req);
    const result = await startTradeConvoy(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  if (method === 'GET' && path === '/api/trade/reward-claims') {
    return sendJson(res, 200, { claims: await listTradeRewardClaims(user.id) });
  }
  const tradeClaimMatch = path.match(/^\/api\/trade\/reward-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && tradeClaimMatch) {
    await rateLimit(req, 'trade-reward-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimTradeReward(user.id, tradeClaimMatch[1], body.planetId));
  }
  // Plan item Y2: envoys, treaties and alliance duties.
  if (method === 'GET' && path === '/api/diplomacy') {
    return sendJson(res, 200, await getDiplomacyBoard(user.id));
  }
  if (method === 'POST' && path === '/api/diplomacy/envoys') {
    await rateLimit(req, 'diplomacy-envoy', 8, 60_000);
    const body = await readJson(req);
    const result = await startEnvoy(user.id, body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const offerMatch = path.match(/^\/api\/diplomacy\/offers\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/(accept|bargain|decline)$/i);
  if (method === 'POST' && offerMatch) {
    await rateLimit(req, 'diplomacy-offer', 20, 60_000);
    const body = await readJson(req);
    const [, envoyId, action] = offerMatch;
    if (action === 'accept') return sendJson(res, 200, await acceptOffer(user.id, envoyId, body));
    if (action === 'bargain') return sendJson(res, 200, await bargainOffer(user.id, envoyId));
    return sendJson(res, 200, await declineOffer(user.id, envoyId));
  }
  const treatyBreakMatch = path.match(/^\/api\/diplomacy\/treaties\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/break$/i);
  if (method === 'POST' && treatyBreakMatch) {
    await rateLimit(req, 'diplomacy-break', 5, 60_000);
    await readJson(req);
    return sendJson(res, 200, await breakTreaty(user.id, treatyBreakMatch[1]));
  }
  if (method === 'GET' && path === '/api/alliances/charter') {
    return sendJson(res, 200, await getAllianceCharter(user.id));
  }
  if (method === 'POST' && path === '/api/alliances/duty') {
    await rateLimit(req, 'alliance-duty', 10, 60_000);
    return sendJson(res, 200, await setAllianceDuty(user.id, await readJson(req)));
  }
  // Plan item Y3: the science board (what research has given the empire) and side technologies.
  if (method === 'GET' && path === '/api/science') {
    return sendJson(res, 200, await getScienceBoard(user.id));
  }
  const sideTechMatch = path.match(/^\/api\/science\/side-techs\/([a-z_]{2,40})$/);
  if (method === 'POST' && sideTechMatch) {
    await rateLimit(req, 'science-side-tech', 20, 60_000);
    return sendJson(res, 200, await setSideTech(user.id, sideTechMatch[1], await readJson(req)));
  }
  if (method === 'GET' && path === '/api/npcs/inbox') {
    return sendJson(res, 200, { messages: await getNpcInbox(user.id) });
  }
  const npcInboxReadMatch = path.match(/^\/api\/npcs\/inbox\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/read$/i);
  if (method === 'POST' && npcInboxReadMatch) {
    await rateLimit(req, 'npc-inbox-read', 60, 60_000);
    await readJson(req);
    return sendJson(res, 200, { message: await markNpcInboxMessageRead(user.id, npcInboxReadMatch[1]) });
  }
  if (method === 'GET' && path === '/api/galaxy/players') {
    return sendJson(res, 200, { players: await getPlayerDirectory(user.id) });
  }
  if (method === 'GET' && path === '/api/galaxy/feed') {
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 50 }) : 25;
    return sendJson(res, 200, { events: await getGalaxyFeed(user.id, limit) });
  }
  if (method === 'GET' && path === '/api/market/npc-offers') {
    return sendJson(res, 200, { offers: await getNpcMarketOffers(user.id) });
  }
  const npcInteractionMatch = path.match(/^\/api\/npcs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/interactions$/i);
  if (method === 'POST' && npcInteractionMatch) {
    const body = await readJson(req);
    await rateLimit(req, 'npc-interaction', 20, 60_000);
    const result = await interactWithNpc(user.id, npcInteractionMatch[1], body, req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const npcOfferMatch = path.match(/^\/api\/market\/npc-offers\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/accept$/i);
  if (method === 'POST' && npcOfferMatch) {
    const body = await readJson(req);
    await rateLimit(req, 'npc-market-trade', 20, 60_000);
    const quantity = integerField(body.quantity ?? 1, 'quantity', { min: 1, max: 5 });
    const result = await acceptNpcMarketOffer(user.id, npcOfferMatch[1], quantity, req.headers['idempotency-key'], { planetId: body.planetId ?? null });
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  if (method === 'POST' && path === '/api/store/purchases') {
    await rateLimit(req, 'store-purchase', 10, 60_000);
    const body = await readJson(req);
    const idempotencyKey = req.headers['idempotency-key'];
    const result = await purchaseStoreProduct(user.id, { ...body, idempotencyKey });
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  if (method === 'POST' && path === '/api/checkout/session') {
    await rateLimit(req, 'checkout-session', 5, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await createCheckoutOrder(user.id, body));
  }
  const topupMatch = path.match(/^\/api\/dev\/topups\/([a-z]+)$/);
  if (method === 'POST' && topupMatch) {
    await rateLimit(req, 'dev-topup', 5, 60_000);
    const result = await simulateTopup(user.id, topupMatch[1], req.headers['idempotency-key']);
    return sendJson(res, result.replayed ? 200 : 201, result);
  }
  const buildMatch = path.match(/^\/api\/planets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/buildings$/i);
  if (method === 'POST' && buildMatch) {
    await rateLimit(req, 'building-start', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startBuilding(user.id, buildMatch[1], stringField(body.buildingKey, 'buildingKey', { max: 60 })));
  }
  const cancelBuildMatch = path.match(/^\/api\/planets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/building-jobs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/cancel$/i);
  if (method === 'POST' && cancelBuildMatch) {
    await rateLimit(req, 'building-cancel', 30, 60_000);
    return sendJson(res, 200, await cancelBuildingJob(user.id, cancelBuildMatch[1], cancelBuildMatch[2]));
  }
  if (method === 'GET' && path === '/api/tasks') {
    return sendJson(res, 200, await getTaskBoard(user.id));
  }
  if (method === 'POST' && path === '/api/return-report/seen') {
    await rateLimit(req, 'return-report-seen', 30, 60_000);
    return sendJson(res, 200, await acknowledgeReturnReport(user.id));
  }
  if (method === 'GET' && path === '/api/chains') {
    return sendJson(res, 200, await listChains(user.id));
  }
  const chainMatch = path.match(/^\/api\/chains\/([a-z_]{2,40})\/(start|dispatch|choose)$/);
  if (method === 'POST' && chainMatch) {
    await rateLimit(req, 'chain-action', 30, 60_000);
    const body = await readJson(req);
    const [, chainKey, action] = chainMatch;
    if (action === 'start') return sendJson(res, 201, await startChain(user.id, chainKey));
    if (action === 'dispatch') return sendJson(res, 200, await dispatchChainLeg(user.id, chainKey, body.planetId, body.shipKey));
    return sendJson(res, 200, await chooseChainStep(user.id, chainKey, body.choice, body.planetId));
  }
  if (method === 'GET' && path === '/api/artifacts') {
    return sendJson(res, 200, await listArtifacts(user.id));
  }
  const artifactMatch = path.match(/^\/api\/artifacts\/([a-z_]{2,40})\/(equip|unequip)$/);
  if (method === 'POST' && artifactMatch) {
    await rateLimit(req, 'artifact-equip', 30, 60_000);
    return sendJson(res, 200, await setArtifactEquipped(user.id, artifactMatch[1], artifactMatch[2] === 'equip'));
  }
  if (method === 'GET' && path === '/api/guide') {
    return sendJson(res, 200, { guide: await getGuide(user.id) });
  }
  if (method === 'POST' && path === '/api/guide/claim') {
    await rateLimit(req, 'guide-claim', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimGuideStep(user.id, body.planetId));
  }
  if (method === 'POST' && path === '/api/guide/skip') {
    await rateLimit(req, 'guide-skip', 10, 60_000);
    return sendJson(res, 200, await skipGuide(user.id));
  }
  const taskClaimMatch = path.match(/^\/api\/tasks\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && taskClaimMatch) {
    await rateLimit(req, 'task-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimTask(user.id, taskClaimMatch[1], body.planetId));
  }
  if (method === 'POST' && path === '/api/colonies') {
    await rateLimit(req, 'colony-launch', 10, 60_000);
    return sendJson(res, 201, await launchColony(user.id, await readJson(req)));
  }

  const moonMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  if (method === 'GET' && moonMatch) {
    return sendJson(res, 200, await getMoonSnapshot(user.id, moonMatch[1]));
  }
  const moonBuildingMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/buildings$/i);
  if (method === 'POST' && moonBuildingMatch) {
    await rateLimit(req, 'moon-building', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startMoonBuilding(user.id, moonBuildingMatch[1], body.buildingKey, req.headers['idempotency-key']));
  }
  const moonShipMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/ships$/i);
  if (method === 'POST' && moonShipMatch) {
    await rateLimit(req, 'moon-shipyard', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startMoonShipJob(user.id, moonShipMatch[1], body.shipKey, body.quantity, req.headers['idempotency-key']));
  }
  const moonDefenseMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/defenses$/i);
  if (method === 'POST' && moonDefenseMatch) {
    await rateLimit(req, 'moon-defense', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startMoonDefenseJob(user.id, moonDefenseMatch[1], body.defenseKey, body.quantity, req.headers['idempotency-key']));
  }
  const phalanxMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/phalanx-scans$/i);
  if (method === 'POST' && phalanxMatch) {
    await rateLimit(req, 'moon-phalanx', 12, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await scanMoonPhalanx(user.id, phalanxMatch[1], body.targetPlanetId, req.headers['idempotency-key']));
  }
  const jumpGateMatch = path.match(/^\/api\/moons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/jump-gate$/i);
  if (method === 'POST' && jumpGateMatch) {
    await rateLimit(req, 'moon-jump-gate', 12, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await transferShipsThroughJumpGate(user.id, jumpGateMatch[1], body.destinationMoonId, body.ships, req.headers['idempotency-key']));
  }
  if (method === 'POST' && path === '/api/moon-transports') {
    await rateLimit(req, 'moon-transport', 15, 60_000);
    return sendJson(res, 201, await startMoonTransport(user.id, await readJson(req), req.headers['idempotency-key']));
  }
  const moonClaimMatch = path.match(/^\/api\/moon-transport-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && moonClaimMatch) {
    await rateLimit(req, 'moon-transport-claim', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimMoonTransportOverflow(user.id, moonClaimMatch[1], body.planetId, req.headers['idempotency-key']));
  }
  if (method === 'GET' && path === '/api/moon-destruction/missions') {
    await rateLimit(req, 'moon-destruction-missions', 30, 60_000);
    const limit = url.searchParams.has('limit') ? integerField(Number(url.searchParams.get('limit')), 'limit', { min: 5, max: 30 }) : 10;
    return sendJson(res, 200, await listMyMoonDestructionMissions(user.id, limit));
  }
  if (method === 'GET' && path === '/api/moon-destruction/targets') {
    await rateLimit(req, 'moon-destruction-targets', 15, 60_000);
    const originPlanetId = uuidField(url.searchParams.get('originPlanetId'), 'originPlanetId');
    return sendJson(res, 200, await listMoonDestructionTargets(user.id, originPlanetId));
  }
  if (method === 'POST' && path === '/api/moon-destruction') {
    await rateLimit(req, 'moon-destruction', 5, 60_000);
    return sendJson(res, 201, await launchMoonDestruction(user.id, await readJson(req), req.headers['idempotency-key']));
  }
  const roleMatch = path.match(/^\/api\/planets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/role$/i);
  if (method === 'POST' && roleMatch) {
    await rateLimit(req, 'colony-role', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await setColonyRole(user.id, roleMatch[1], body.role));
  }
  const energyPriorityMatch = path.match(/^\/api\/planets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/energy-priority$/i);
  if (method === 'POST' && energyPriorityMatch) {
    await rateLimit(req, 'energy-priority', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await setEnergyPriority(user.id, energyPriorityMatch[1], body.order));
  }
  const shipMatch = path.match(/^\/api\/planets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/ship-jobs$/i);
  if (method === 'POST' && shipMatch) {
    await rateLimit(req, 'ship-job-start', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startShipJob(user.id, shipMatch[1], stringField(body.shipKey, 'shipKey', { max: 40 }), Number(body.quantity)));
  }
  if (method === 'POST' && path === '/api/research') {
    await rateLimit(req, 'research-start', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startResearch(user.id, uuidField(body.planetId, 'planetId'), stringField(body.technologyKey, 'technologyKey', { max: 60 })));
  }
  if (method === 'GET' && path === '/api/expeditions/reward-claims') {
    return sendJson(res, 200, { claims: await listExpeditionRewardClaims(user.id) });
  }
  const expeditionRewardClaimMatch = path.match(/^\/api\/expeditions\/reward-claims\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/claim$/i);
  if (method === 'POST' && expeditionRewardClaimMatch) {
    await rateLimit(req, 'expedition-reward-claim', 30, 60_000);
    const body = await readJson(req);
    return sendJson(res, 200, await claimExpeditionReward(user.id, expeditionRewardClaimMatch[1], body.planetId));
  }
  if (method === 'POST' && path === '/api/expeditions') {
    await rateLimit(req, 'expedition-start', 20, 60_000);
    const body = await readJson(req);
    return sendJson(res, 201, await startExpedition(
      user.id,
      uuidField(body.planetId, 'planetId'),
      stringField(body.missionType, 'missionType', { max: 60 }),
      stringField(body.destinationCode, 'destinationCode', { max: 20 }),
      body.shipKey ? stringField(body.shipKey, 'shipKey', { max: 40 }) : 'spark',
      body.shipCount === undefined ? 1 : Number(body.shipCount)
    ));
  }

  throw new HttpError(404, 'ROUTE_NOT_FOUND', 'API route not found.');
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(404, 'NOT_FOUND', 'Page not found.');
  let file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (file.includes('..') || file.includes('\\')) throw new HttpError(400, 'INVALID_PATH', 'Invalid path.');
  const filePath = resolve(publicDir, file);
  if (!filePath.startsWith(`${publicDir}/`) && filePath !== resolve(publicDir, 'index.html')) throw new HttpError(404, 'NOT_FOUND', 'Page not found.');
  let asset;
  try {
    asset = await loadStaticFile(filePath);
  } catch {
    throw new HttpError(404, 'NOT_FOUND', 'Page not found.');
  }
  // Plan item O20: files come from memory, gzipped when accepted; scripts and styles are cached for a year under
  // their ?v=<content hash> URL, and the page (with its per-request CSP nonce) is never cached.
  const contentType = contentTypeFor(filePath);
  const baseHeaders = { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' };
  if (extname(filePath) === '.html') {
    const html = await renderIndexHtml(asset.body.toString('utf8'), {
      nonce: req.cspNonce, version: VERSION, resolveAsset: (link) => resolve(publicDir, link.slice(1))
    });
    return sendStaticBody(req, res, { headers: { ...baseHeaders, 'Cache-Control': 'no-store' }, body: Buffer.from(html), compressible: true });
  }
  const headers = { ...baseHeaders, 'Cache-Control': cacheControlFor(filePath, url.searchParams.get('v'), asset.hash), ETag: asset.etag };
  if (req.headers['if-none-match'] === asset.etag) {
    res.writeHead(304, isCompressible(filePath) ? { ...headers, Vary: 'Accept-Encoding' } : headers);
    return res.end();
  }
  return sendStaticBody(req, res, { headers, body: asset.body, compressible: isCompressible(filePath), gzipped: asset.gzip });
}

const server = createServer(async (req, res) => {
  const cspNonce = randomBytes(18).toString('base64');
  req.cspNonce = cspNonce;
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-${cspNonce}'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`);
  try {
    const url = parseRequestUrl(req.url);
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else await serveStatic(req, res, url);
  } catch (error) {
    const { status, headers, body } = errorResponse(error);
    if (status >= 500) console.error('[http] request failed:', error);
    if (res.headersSent) res.destroy();
    else {
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      sendJson(res, status, body);
    }
  }
});

validateRuntimeConfig();
const stopWorker = config.runWorkerInApi ? startWorker() : null;
server.listen(config.port, () => {
  console.log(`ORVANTA API v${VERSION} listening on port ${config.port}`);
  console.log(`Payment mode: ${config.simulatedPayments ? 'SIMULATED (no real payments)' : 'disabled'}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  if (stopWorker) await stopWorker();
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
