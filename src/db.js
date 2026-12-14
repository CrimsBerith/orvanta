import pg from 'pg';
import { config } from './config.js';
import { VERSION } from './version.js';

const { Pool } = pg;
export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS || 5_000),
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 15_000),
  query_timeout: Number(process.env.DB_QUERY_TIMEOUT_MS || 20_000),
  // Plan item D3: a request waits at most a few seconds for a row lock instead of holding a pool slot until the
  // statement timeout, and a transaction left open by a stuck request is ended by the server.
  lock_timeout: Number(process.env.DB_LOCK_TIMEOUT_MS || 3_000),
  idle_in_transaction_session_timeout: Number(process.env.DB_IDLE_IN_TRANSACTION_TIMEOUT_MS || 30_000),
  application_name: `orvanta-v${VERSION}`
});

/** Deadlock and serialization failures: PostgreSQL rolled the transaction back and it is safe to run it again. */
const RETRYABLE_CODES = new Set(['40P01', '40001']);
const TRANSACTION_ATTEMPTS = 2;

export function isRetryableTransactionError(error) {
  return RETRYABLE_CODES.has(error?.code);
}

/**
 * Runs `fn` in one transaction. A deadlock or serialization failure is retried once with a fresh transaction
 * (plan item D3), so `fn` must do nothing outside the database that cannot run twice.
 */
export async function withTransaction(fn, { attempts = TRANSACTION_ATTEMPTS } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await runTransaction(fn);
    } catch (error) {
      if (attempt >= attempts || !isRetryableTransactionError(error)) throw error;
      // A short random pause so the two sides of a deadlock do not meet again at once.
      await new Promise((resolve) => setTimeout(resolve, 10 + Math.floor(Math.random() * 40)));
    }
  }
}

async function runTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* connection may already be gone */ }
    throw error;
  } finally {
    client.release();
  }
}
