#!/usr/bin/env node
// Prints the balance metrics from the game event log. Reads DATABASE_URL like the server.
import { pool } from '../src/db.js';
import { getBalanceMetrics, formatMetricsReport } from '../src/metrics.js';

const index = process.argv.indexOf('--days');
const days = index === -1 ? 7 : Number(process.argv[index + 1]);
if (!Number.isSafeInteger(days) || days < 1 || days > 365) {
  console.error('--days needs a whole number from 1 to 365.');
  process.exit(2);
}

try {
  const until = new Date();
  const metrics = await getBalanceMetrics(pool, { since: new Date(until.getTime() - days * 86_400_000), until });
  console.log(process.argv.includes('--json') ? JSON.stringify(metrics, null, 2) : formatMetricsReport(metrics));
} finally {
  await pool.end();
}
