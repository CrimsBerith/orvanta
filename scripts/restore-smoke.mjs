// Restore smoke test. `seed` creates a canary player on the source API before the backup;
// `verify` signs in as that player on an API started against the restored database and
// checks that the restored game state is the one that was backed up.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const mode = process.argv[2];
const baseUrl = String(process.env.BASE_URL || '').replace(/\/$/, '');
const canaryPath = process.env.CANARY_PATH || 'artifacts/restore-canary.json';
if (!['seed', 'verify'].includes(mode)) throw new Error('Usage: node scripts/restore-smoke.mjs seed|verify');
if (!baseUrl) throw new Error('BASE_URL is required.');
if (process.env.ORVANTA_RESTORE_SMOKE_CONFIRM !== 'YES') throw new Error('Set ORVANTA_RESTORE_SMOKE_CONFIRM=YES against disposable staging or CI databases only.');
const { hostname, protocol } = new URL(baseUrl);
if (protocol === 'http:' && !['localhost', '127.0.0.1'].includes(hostname)) throw new Error('Remote restore smoke tests require HTTPS.');

async function call(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(method === 'GET' ? {} : { origin: baseUrl }), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000)
  });
  const setCookie = (response.headers.getSetCookie?.() || []).find((value) => value.startsWith('orvanta_session='));
  return { status: response.status, retryAfter: response.headers.get('retry-after'), json: await response.json().catch(() => null), cookie: setCookie?.split(';', 1)[0] };
}

if (mode === 'seed') {
  const tag = randomBytes(4).toString('hex');
  const canary = { email: `restore-${tag}@example.test`, username: `restore${tag}`, password: `Orvanta-Restore-${randomBytes(18).toString('base64url')}!`, empireName: `Restore ${tag}` };
  let registered;
  // Earlier CI steps may have used up the sign-up rate limit; wait it out rather than fail.
  for (let attempt = 0; attempt < 12; attempt += 1) {
    registered = await call('/api/auth/register', { method: 'POST', body: { email: canary.email, username: canary.username, password: canary.password } });
    if (registered.status !== 429) break;
    await new Promise((resolve) => setTimeout(resolve, Math.max(1, Number(registered.retryAfter || 10)) * 1000));
  }
  assert.equal(registered.status, 201, `canary registration failed with ${registered.status}`);
  const empire = await call('/api/empire', { method: 'POST', cookie: registered.cookie, body: { name: canary.empireName, planetType: 'terran' } });
  assert.equal(empire.status, 201, `canary empire creation failed with ${empire.status}`);
  const snapshot = await call('/api/empire', { cookie: registered.cookie });
  canary.planetId = snapshot.json?.planets?.[0]?.id;
  assert.ok(canary.planetId, 'canary has no planet');
  // The password is a throwaway for a disposable database; the file stays private to this run.
  await writeFile(canaryPath, `${JSON.stringify(canary)}\n`, { mode: 0o600 });
  console.log('RESTORE CANARY SEEDED: one disposable player with an empire was created before the backup.');
} else {
  const canary = JSON.parse(await readFile(canaryPath, 'utf8'));
  const ready = await call('/api/health/ready');
  assert.equal(ready.json?.status, 'ready', `restored API is not ready: ${JSON.stringify(ready.json)}`);
  const login = await call('/api/auth/login', { method: 'POST', body: { email: canary.email, password: canary.password } });
  assert.equal(login.status, 200, `canary sign-in on the restored database failed with ${login.status}`);
  const snapshot = await call('/api/empire', { cookie: login.cookie });
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.json?.empire?.name, canary.empireName, 'restored empire name differs');
  assert.equal(snapshot.json?.planets?.[0]?.id, canary.planetId, 'restored planet differs');
  console.log('RESTORE SMOKE PASS: the canary player signed in on the restored database and found the same empire and planet.');
}
