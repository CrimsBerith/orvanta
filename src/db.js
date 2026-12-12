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
  application_name: `orvanta-v${VERSION}`
});

export async function withTransaction(fn) {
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
