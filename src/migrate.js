import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pool } from './db.js';
import { validateRuntimeConfig } from './config.js';
import { listMigrationVersions, migrationsDir, unwrapTransaction } from './migrations.js';

validateRuntimeConfig();
const MIGRATION_LOCK = [1329749590, 2];
let client;
let locked = false;
try {
  client = await pool.connect();
  await client.query('SELECT pg_advisory_lock($1,$2)', MIGRATION_LOCK);
  locked = true;
  await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  for (const version of listMigrationVersions()) {
    const existing = await client.query('SELECT version FROM schema_migrations WHERE version=$1', [version]);
    if (existing.rowCount) {
      console.log(`Migration ${version} already applied.`);
      continue;
    }
    const sql = await readFile(resolve(migrationsDir, `${version}.sql`), 'utf8');
    // The migration and its version row commit together, so a crash cannot leave one without the other.
    await client.query('BEGIN');
    try {
      await client.query(unwrapTransaction(sql));
      await client.query('INSERT INTO schema_migrations(version) VALUES($1) ON CONFLICT DO NOTHING', [version]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    }
    console.log(`Applied migration ${version}.`);
  }
} catch (error) {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
} finally {
  if (client && locked) {
    try { await client.query('SELECT pg_advisory_unlock($1,$2)', MIGRATION_LOCK); } catch { /* connection may already be gone */ }
  }
  client?.release();
  await pool.end();
}
