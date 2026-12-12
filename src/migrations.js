import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

// Migration versions in the order they are applied (file names without .sql).
export function listMigrationVersions(dir = migrationsDir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => name.replace(/\.sql$/i, ''));
}

// Migration files wrap themselves in BEGIN/COMMIT for manual psql use. The migrator strips that
// wrapper so the file and its schema_migrations row commit in one transaction.
export function unwrapTransaction(sql) {
  const match = /^\s*BEGIN\s*;([\s\S]*?)COMMIT\s*;\s*$/i.exec(sql);
  return match ? match[1] : sql;
}
