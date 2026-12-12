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

// Account lockout: after LOGIN_MAX_FAILURES wrong passwords within LOGIN_FAILURE_WINDOW_MINUTES the account
// refuses sign-in for LOGIN_LOCK_MINUTES. A successful sign-in resets the counter.
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_FAILURE_WINDOW_MINUTES = 15;
export const LOGIN_LOCK_MINUTES = 15;

export function isLoginLocked(user, now = new Date()) {
  return Boolean(user?.login_locked_until && new Date(user.login_locked_until).getTime() > new Date(now).getTime());
}

/** Records one failed password attempt atomically and returns the updated lock state. */
export async function recordFailedLogin(client, userId) {
  const result = await client.query(
    `UPDATE users SET
       failed_login_count = CASE
         WHEN last_failed_login_at IS NULL OR last_failed_login_at < now() - ($2 * interval '1 minute') THEN 1
         ELSE failed_login_count + 1 END,
       last_failed_login_at = now()
     WHERE id=$1
     RETURNING failed_login_count`,
    [userId, LOGIN_FAILURE_WINDOW_MINUTES]
  );
  const count = Number(result.rows[0]?.failed_login_count || 0);
  if (count < LOGIN_MAX_FAILURES) return { failedCount: count, locked: false };
  const locked = await client.query(
    `UPDATE users SET login_locked_until=now()+($2 * interval '1 minute'), failed_login_count=0
      WHERE id=$1 RETURNING login_locked_until`,
    [userId, LOGIN_LOCK_MINUTES]
  );
  return { failedCount: count, locked: true, lockedUntil: locked.rows[0]?.login_locked_until || null };
}

export async function clearFailedLogins(client, userId) {
  await client.query(
    `UPDATE users SET failed_login_count=0,last_failed_login_at=NULL,login_locked_until=NULL
      WHERE id=$1 AND (failed_login_count<>0 OR last_failed_login_at IS NOT NULL OR login_locked_until IS NOT NULL)`,
    [userId]
  );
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
    `SELECT u.id, u.email, u.username, u.status, s.id AS session_id
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)]
  );
  if (!result.rowCount || result.rows[0].status !== 'active') throw new HttpError(401, 'SESSION_INVALID', 'Session expired or invalid.');
  void pool.query('UPDATE sessions SET last_seen_at = now() WHERE id = $1', [result.rows[0].session_id]).catch(() => {});
  return result.rows[0];
}

export async function destroySession(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)]);
}
