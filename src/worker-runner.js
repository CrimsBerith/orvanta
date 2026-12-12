import { config, validateRuntimeConfig } from './config.js';
import { pool } from './db.js';
import { startWorker } from './worker.js';
import { VERSION } from './version.js';

validateRuntimeConfig();
const stop = startWorker();
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[worker] received ${signal}; draining current cycle.`);
  await stop();
  await pool.end();
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
console.log(`[worker] ORVANTA v${VERSION} worker started; interval=5000ms; env=${config.nodeEnv}`);
