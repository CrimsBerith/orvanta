import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { pool } from './db.js';
import { HttpError } from './errors.js';

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = 'orvanta_session';

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, nRaw, rRaw, pRaw, salt, expectedHex] = String(stored).split('$');
  const n = Number(nRaw), r = Number(rRaw), p = Number(pRaw);
  if (scheme !== 'scrypt' || !/^[a-f0-9]{32}$/i.test(salt || '') || !/^[a-f0-9]{128}$/i.test(expectedHex || '')) return false;
  // Bound parameters before invoking scrypt so a corrupted/imported hash cannot request unbounded work.
  if (!Number.isSafeInteger(n) || n < 16384 || n > 65536 || (n & (n - 1)) !== 0) return false;
  if (!Number.isSafeInteger(r) || r < 8 || r > 16 || !Number.isSafeInteger(p) || p < 1 || p > 4) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const derived = Buffer.from(await scrypt(password, salt, expected.length, { N: n, r, p, maxmem: 128 * 1024 * 1024 }));
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

// Sign-in lockout: after LOGIN_MAX_FAILURES wrong passwords for one email from one client address within
// LOGIN_FAILURE_WINDOW_MINUTES, that address may not sign in to that email for LOGIN_LOCK_MINUTES. The lock is per
// (email, address), so nobody can lock another player out from their own address (finding O4), and an unknown
// email locks exactly like a known one, so the lock reveals nothing about which emails have accounts.
// A successful sign-in clears the counter for that address.
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_FAILURE_WINDOW_MINUTES = 15;
export const LOGIN_LOCK_MINUTES = 15;

export function isLoginLocked(state, now = new Date()) {
  return Boolean(state?.login_locked_until && new Date(state.login_locked_until).getTime() > new Date(now).getTime());
}

function loginFailureBucket(email, ip) {
  return createHash('sha256').update(`login-failures\u0000${String(email).toLowerCase()}\u0000${ip || 'unknown'}`).digest('hex');
}

/** The lock state of one (email, client address) pair: { failed_login_count, login_locked_until }. */
export async function loginLockState(client, email, ip) {
  const result = await client.query(
    'SELECT hits,window_ends_at FROM api_rate_limits WHERE bucket=$1 AND window_ends_at>now()', [loginFailureBucket(email, ip)]
  );
  const row = result.rows[0];
  if (!row) return { failed_login_count: 0, login_locked_until: null };
  const count = Number(row.hits);
  return { failed_login_count: count, login_locked_until: count >= LOGIN_MAX_FAILURES ? row.window_ends_at : null };
}

/** Records one failed password attempt for (email, address) atomically and returns the updated lock state. */
export async function recordFailedLogin(client, email, ip) {
  const bucket = loginFailureBucket(email, ip);
  const result = await client.query(
    `INSERT INTO api_rate_limits(bucket,hits,window_ends_at) VALUES($1,1,now()+($2 * interval '1 minute'))
     ON CONFLICT(bucket) DO UPDATE SET
       hits=CASE WHEN api_rate_limits.window_ends_at<=now() THEN 1 ELSE api_rate_limits.hits+1 END,
       window_ends_at=CASE WHEN api_rate_limits.window_ends_at<=now() THEN now()+($2 * interval '1 minute') ELSE api_rate_limits.window_ends_at END
     RETURNING hits`,
    [bucket, LOGIN_FAILURE_WINDOW_MINUTES]
  );
  const count = Number(result.rows[0]?.hits || 0);
  if (count < LOGIN_MAX_FAILURES) return { failedCount: count, locked: false };
  // The lock runs a full LOGIN_LOCK_MINUTES from the failure that reached the limit.
  const locked = await client.query(
    `UPDATE api_rate_limits SET window_ends_at=GREATEST(window_ends_at,now()+($2 * interval '1 minute'))
      WHERE bucket=$1 RETURNING window_ends_at`,
    [bucket, LOGIN_LOCK_MINUTES]
  );
  return { failedCount: count, locked: true, lockedUntil: locked.rows[0]?.window_ends_at || null };
}

export async function clearFailedLogins(client, email, ip) {
  await client.query('DELETE FROM api_rate_limits WHERE bucket=$1', [loginFailureBucket(email, ip)]);
}

let dummyHashPromise = null;
/**
 * A real scrypt hash of a random password. Sign-in checks an unknown email against it, so a wrong email costs the
 * same scrypt work as a wrong password and the response time does not reveal which emails have accounts.
 */
export function dummyPasswordHash() {
  dummyHashPromise ??= hashPassword(randomBytes(24).toString('hex'));
  return dummyHashPromise;
}

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf('=');
    if (index < 0) return [part, ''];
    const key = part.slice(0, index);
    try { return [key, decodeURIComponent(part.slice(index + 1))]; }
    catch { return [key, '']; }
  }));
}

export function setSessionCookie(res, token, maxAgeSeconds) {
  const flags = [`${SESSION_COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSeconds}`];
  if (config.cookieSecure) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

export function clearSessionCookie(res) {
  const flags = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (config.cookieSecure) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

export async function createSession(client, userId) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 86400_000);
  await client.query('INSERT INTO sessions(user_id, token_hash, expires_at) VALUES($1,$2,$3)', [userId, hashToken(token), expiresAt]);
  return { token, expiresAt };
}

export async function authenticateRequest(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in.');
  const result = await pool.query(
    `SELECT u.id, u.email, u.username, u.status, s.id AS session_id,
            (s.last_seen_at IS NULL OR s.last_seen_at < now() - interval '5 minutes') AS touch_due
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)]
  );
  if (!result.rowCount || result.rows[0].status !== 'active') throw new HttpError(401, 'SESSION_INVALID', 'Session expired or invalid.');
  // Plan item O10: record activity at most every five minutes, not on every request.
  const { touch_due: touchDue, ...user } = result.rows[0];
  if (touchDue) {
    void pool.query(
      "UPDATE sessions SET last_seen_at = now() WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '5 minutes')",
      [user.session_id]
    ).catch(() => {});
  }
  return user;
}

export async function destroySession(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}
