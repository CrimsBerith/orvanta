// Request rate limits counted in PostgreSQL, so every API instance shares one budget and a restart
// does not reset it. Each (subject, key) pair gets a fixed window that restarts once it has ended.
import { createHash } from 'node:crypto';
import { HttpError } from './errors.js';

const PRUNE_INTERVAL_MS = 60_000;
let lastPruneAt = 0;

export function rateLimitBucket(subject, key) {
  if (!subject || !key) throw new TypeError('Rate limit subject and key are required.');
  return createHash('sha256').update(`${subject}\u0000${key}`).digest('hex');
}

/**
 * Count one request against the bucket and throw 429 once more than `max` arrive within `windowMs`.
 * Returns the current count and when the window ends.
 */
export async function consumeRateLimit(db, { subject, key, max, windowMs }) {
  if (!Number.isSafeInteger(max) || max < 1) throw new TypeError('Rate limit max must be a positive integer.');
  if (!Number.isSafeInteger(windowMs) || windowMs < 1) throw new TypeError('Rate limit window must be a positive integer.');
  const bucket = rateLimitBucket(subject, key);
  const result = await db.query(
    `INSERT INTO api_rate_limits(bucket,hits,window_ends_at) VALUES($1,1,now()+$2*interval '1 millisecond')
     ON CONFLICT(bucket) DO UPDATE SET
       hits=CASE WHEN api_rate_limits.window_ends_at<=now() THEN 1 ELSE api_rate_limits.hits+1 END,
       window_ends_at=CASE WHEN api_rate_limits.window_ends_at<=now() THEN now()+$2*interval '1 millisecond' ELSE api_rate_limits.window_ends_at END
     RETURNING hits,window_ends_at`,
    [bucket, windowMs]
  );
  const { hits, window_ends_at: windowEndsAt } = result.rows[0];
  await pruneExpiredBuckets(db);
  if (hits > max) {
    throw new HttpError(429, 'RATE_LIMITED', 'Too many requests. Try again later.', {
      retryAfterSeconds: Math.max(1, Math.ceil((new Date(windowEndsAt).getTime() - Date.now()) / 1000))
    });
  }
  return { hits, windowEndsAt };
}

async function pruneExpiredBuckets(db) {
  const now = Date.now();
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  await db.query("DELETE FROM api_rate_limits WHERE window_ends_at < now() - interval '5 minutes'");
}
