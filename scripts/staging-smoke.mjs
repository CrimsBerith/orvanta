import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { createStagingTarget } from './staging-url.mjs';

const baseUrl = String(process.env.BASE_URL || '').replace(/\/$/, '');
if (!baseUrl) throw new Error('BASE_URL is required, e.g. https://staging.example.com');
if (process.env.ORVANTA_STAGING_SMOKE_CONFIRM !== 'YES') {
  throw new Error('Refusing to create test accounts. Set ORVANTA_STAGING_SMOKE_CONFIRM=YES and use an isolated staging database. Accounts are intentionally not deleted by this script.');
}
const stagingTarget = createStagingTarget(baseUrl);

const runId = randomBytes(5).toString('hex');
const password = `Orvanta-Smoke-${randomBytes(18).toString('base64url')}!`;
const suffix = runId.slice(0, 8);
const userA = { username: `orv${suffix}a`, email: `orv${suffix}a@example.test`, password };
const userB = { username: `orv${suffix}b`, email: `orv${suffix}b@example.test`, password };
const checks = [];

function record(name, detail = 'PASS') {
  checks.push({ name, detail });
  console.log(`PASS ${name}${detail === 'PASS' ? '' : ` — ${detail}`}`);
}

async function request(path, { user = null, method = 'GET', body, headers = {}, expected = 200 } = {}) {
  const requestHeaders = { accept: 'application/json', ...headers };
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  if (method !== 'GET' && method !== 'HEAD') requestHeaders.origin = stagingTarget.origin;
  if (user?.cookie) requestHeaders.cookie = user.cookie;
  const response = await fetch(stagingTarget.apiUrl(path), {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000)
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (response.status !== expected) {
    throw new Error(`${method} ${path}: expected HTTP ${expected}, received ${response.status}: ${JSON.stringify(payload).slice(0, 800)}`);
  }
  return { response, payload };
}

async function register(user) {
  const { response, payload } = await request('/api/auth/register', { method: 'POST', body: user, expected: 201 });
  const cookieCandidates = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') || ''];
  const setCookie = cookieCandidates.find((value) => value.startsWith('orvanta_session='));
  assert.ok(setCookie, 'registration must set an HttpOnly session cookie');
  user.cookie = setCookie.split(';', 1)[0];
  user.id = payload.user?.id;
  assert.ok(user.id, 'registration must return a user id');
  return payload;
}

async function createEmpire(user, name, planetType) {
  const { payload } = await request('/api/empire', { user, method: 'POST', body: { name, planetType }, expected: 201 });
  assert.ok(payload.planet?.id, 'empire creation must return a home planet');
  user.planetId = payload.planet.id;
  const snapshot = await request('/api/empire', { user });
  assert.ok(Array.isArray(snapshot.payload.planets) && snapshot.payload.planets.length >= 1);
  return snapshot.payload;
}

const start = Date.now();
try {
  const live = await request('/api/health/live');
  assert.equal(live.payload.status, 'alive');
  record('API liveness');

  // Production hides readiness details unless the operator token is sent.
  const healthHeaders = process.env.HEALTH_DETAILS_TOKEN ? { 'x-health-token': process.env.HEALTH_DETAILS_TOKEN } : {};
  const ready = await request('/api/health/ready', { headers: healthHeaders });
  assert.equal(ready.payload.status, 'ready');
  assert.equal(ready.payload.npcMode, 'scripted');
  assert.equal(ready.payload.externalAiConnected, false);
  assert.equal(ready.payload.enabledNpcCivilizations, 3);
  record('Database, migrations, worker and three-scripted-NPC readiness');

  await register(userA);
  await register(userB);
  record('Two independent player registrations and sessions');

  const empireA = await createEmpire(userA, `Alpha ${suffix}`, 'terran');
  const empireB = await createEmpire(userB, `Beta ${suffix}`, 'volcanic');
  record('Two empires and home planets created');

  const meA = await request('/api/me', { user: userA });
  const meB = await request('/api/me', { user: userB });
  assert.equal(meA.payload.user.username, userA.username);
  assert.equal(meB.payload.user.username, userB.username);
  record('Session isolation between two accounts');

  const npcs = await request('/api/galaxy/npcs', { user: userA });
  assert.equal(npcs.payload.npcs?.length, 3, 'only three scripted starter NPCs should be visible');
  const npcInbox = await request('/api/npcs/inbox', { user: userA });
  assert.ok(npcInbox.payload.messages?.length >= 1, 'new player should receive scripted welcome messages');
  const contracts = await request('/api/npc/contracts', { user: userA });
  assert.equal(contracts.payload.contracts?.length, 9, 'nine fixed PvE contracts should be listed');
  assert.equal(contracts.payload.contracts.filter((contract) => !contract.tierLocked).length, 6, 'six contracts are open to a new player, three wait for Partner standing');
  const npcMission = await request('/api/npc/contracts/asterion_convoy_escort/launch', {
    user: userA, method: 'POST', expected: 201, headers: { 'idempotency-key': `smoke-${suffix}-npc-pve-1` },
    body: { originPlanetId: userA.planetId, ships: { spark: 1 } }
  });
  assert.ok(npcMission.payload.mission?.id, 'NPC PvE launch must reserve a fleet and create a mission');
  const npcMissionReplay = await request('/api/npc/contracts/asterion_convoy_escort/launch', {
    user: userA, method: 'POST', expected: 200, headers: { 'idempotency-key': `smoke-${suffix}-npc-pve-1` },
    body: { originPlanetId: userA.planetId, ships: { spark: 1 } }
  });
  assert.equal(npcMissionReplay.payload.mission?.id, npcMission.payload.mission.id);
  assert.equal(npcMissionReplay.payload.replayed, true);
  const npcMissions = await request('/api/npc/contracts/missions', { user: userA });
  assert.ok(npcMissions.payload.missions?.some((mission) => mission.id === npcMission.payload.mission.id && mission.status === 'active'));
  record('Three NPC neighbors, onboarding inbox, nine PvE contracts (six open) and idempotent fleet launch');
  const pirates = await request('/api/pirates', { user: userA });
  assert.equal(pirates.payload.nests?.length, 5, 'five pirate nests should be listed');
  assert.equal(pirates.payload.nests.filter((nest) => !nest.locked).length, 2, 'two nests are open to a new player');
  record('Five pirate nests, two open to a new empire');

  await request('/api/social/friends/requests', { user: userA, method: 'POST', body: { username: userB.username }, expected: 201 });
  await request('/api/social/friends/respond', { user: userB, method: 'POST', body: { username: userA.username, action: 'accept' }, expected: 200 });
  const friends = await request('/api/social/friends', { user: userA });
  assert.ok(friends.payload.friends?.some((friend) => friend.username === userB.username));
  record('Friend request and acceptance');

  const messageKey = `smoke-${suffix}-message-1`;
  const messageBody = { toUsername: userB.username, body: `ORVANTA staging smoke ${suffix}` };
  const firstMessage = await request('/api/social/messages', { user: userA, method: 'POST', body: messageBody, headers: { 'idempotency-key': messageKey }, expected: 201 });
  const replayMessage = await request('/api/social/messages', { user: userA, method: 'POST', body: messageBody, headers: { 'idempotency-key': messageKey }, expected: 200 });
  assert.equal(firstMessage.payload.message.id, replayMessage.payload.message.id);
  assert.equal(replayMessage.payload.replayed, true);
  const conversation = await request(`/api/social/messages/${encodeURIComponent(userA.username)}?limit=10`, { user: userB });
  assert.ok(conversation.payload.messages?.some((item) => item.id === firstMessage.payload.message.id));
  record('Friend messaging and idempotent replay without duplicate message');

  const alliance = await request('/api/alliances', {
    user: userA, method: 'POST', expected: 201,
    body: { name: `Alpha Union ${suffix}`, tag: `A${suffix.slice(0, 3).toUpperCase()}`, description: 'Disposable closed-alpha smoke-test alliance.' }
  });
  const allianceId = alliance.payload.alliance?.id;
  assert.ok(allianceId);
  const invite = await request(`/api/alliances/${allianceId}/invites`, { user: userA, method: 'POST', body: { username: userB.username }, expected: 201 });
  const inviteId = invite.payload.invite?.id;
  assert.ok(inviteId);
  const joined = await request(`/api/alliances/invitations/${inviteId}/respond`, { user: userB, method: 'POST', body: { action: 'accept' }, expected: 200 });
  assert.equal(joined.payload.status, 'accepted');
  const myAllianceB = await request('/api/alliances/me', { user: userB });
  assert.equal(myAllianceB.payload.alliance?.id, allianceId);
  record('Alliance creation, invitation and second-player membership');

  const offersBefore = await request('/api/market/player-offers', { user: userB });
  const trade = await request('/api/market/player-offers', {
    user: userA, method: 'POST', expected: 201, headers: { 'idempotency-key': `smoke-${suffix}-offer-1` },
    body: { planetId: userA.planetId, giveResource: 'metal', giveAmount: 100, wantResource: 'nanite', wantAmount: 100, expiresHours: 24 }
  });
  const offerId = trade.payload.offer?.id;
  assert.ok(offerId);
  const publicOffers = await request('/api/market/player-offers', { user: userB });
  assert.ok(publicOffers.payload.offers?.some((offer) => offer.id === offerId));
  const acceptKey = `smoke-${suffix}-accept-1`;
  const accepted = await request(`/api/market/player-offers/${offerId}/accept`, {
    user: userB, method: 'POST', expected: 201, headers: { 'idempotency-key': acceptKey }, body: { planetId: userB.planetId }
  });
  const acceptedReplay = await request(`/api/market/player-offers/${offerId}/accept`, {
    user: userB, method: 'POST', expected: 200, headers: { 'idempotency-key': acceptKey }, body: { planetId: userB.planetId }
  });
  assert.equal(accepted.payload.receipt?.id, acceptedReplay.payload.receipt?.id);
  assert.equal(acceptedReplay.payload.replayed, true);

  const raceOffer = await request('/api/market/player-offers', {
    user: userA, method: 'POST', expected: 201, headers: { 'idempotency-key': `smoke-${suffix}-offer-race` },
    body: { planetId: userA.planetId, giveResource: 'metal', giveAmount: 50, wantResource: 'nanite', wantAmount: 50, expiresHours: 24 }
  });
  const raceOfferId = raceOffer.payload.offer?.id;
  assert.ok(raceOfferId);
  const raceAttempts = await Promise.allSettled([
    request(`/api/market/player-offers/${raceOfferId}/accept`, { user: userB, method: 'POST', expected: 201, headers: { 'idempotency-key': `smoke-${suffix}-race-a` }, body: { planetId: userB.planetId } }),
    request(`/api/market/player-offers/${raceOfferId}/accept`, { user: userB, method: 'POST', expected: 201, headers: { 'idempotency-key': `smoke-${suffix}-race-b` }, body: { planetId: userB.planetId } })
  ]);
  const raceSuccesses = raceAttempts.filter((result) => result.status === 'fulfilled');
  const raceFailures = raceAttempts.filter((result) => result.status === 'rejected');
  assert.equal(raceSuccesses.length, 1, 'exactly one concurrent acceptance should win');
  assert.equal(raceFailures.length, 1, 'the second concurrent acceptance should be rejected');
  assert.match(String(raceFailures[0].reason?.message || ''), /received 409/);
  record('Player trade escrow, idempotency replay and concurrent double-accept protection');

  const sectors = await request('/api/sectors', { user: userA });
  assert.ok((Array.isArray(sectors.payload) ? sectors.payload : sectors.payload.sectors)?.length >= 9);
  await request('/api/universe/current', { user: userA });
  await request('/api/rankings?category=empire&limit=10', { user: userA });
  await request('/api/combat/targets?limit=10', { user: userA });
  record('Sectors, permanent universe, rankings and PvP target read paths');

  const report = {
    status: 'PASS',
    baseUrl,
    runId: suffix,
    durationMs: Date.now() - start,
    checks,
    accountsCreated: [userA.username, userB.username],
    note: 'Disposable accounts and test data remain in the target database. Use an isolated staging database or reset it after the run.'
  };
  console.log('\nSTAGING SMOKE RESULT');
  console.log(JSON.stringify(report, null, 2));
  if (process.env.REPORT_PATH) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });
  }
} catch (error) {
  console.error('\nSTAGING SMOKE FAILED');
  console.error(JSON.stringify(error.stack || error.message));
  console.error(`Disposable accounts created so far: ${userA.id ? userA.username : '(none)'}, ${userB.id ? userB.username : '(none)'}`);
  process.exitCode = 1;
}
