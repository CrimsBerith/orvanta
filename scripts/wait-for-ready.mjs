import { createStagingTarget } from './staging-url.mjs';

const baseUrl = String(process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const stagingTarget = createStagingTarget(baseUrl);
const timeoutMs = Number(process.env.READY_TIMEOUT_MS || 90_000);
const intervalMs = Number(process.env.READY_INTERVAL_MS || 1_000);
const deadline = Date.now() + timeoutMs;
let lastStatus = 'not contacted';

while (Date.now() < deadline) {
  try {
    const headers = process.env.HEALTH_DETAILS_TOKEN ? { 'x-health-token': process.env.HEALTH_DETAILS_TOKEN } : {};
    const response = await fetch(stagingTarget.apiUrl('/api/health/ready'), { headers, signal: AbortSignal.timeout(4_000) });
    const payload = await response.json().catch(() => ({}));
    lastStatus = JSON.stringify({ status: response.status, readiness: payload.status || '', reason: payload.reason || '' });
    if (response.ok && payload.status === 'ready') {
      console.log(`ORVANTA readiness confirmed at ${stagingTarget.baseUrl}`);
      console.log(JSON.stringify({ version: payload.version, latestMigration: payload.latestMigration, workerFresh: payload.workerFresh, enabledNpcCivilizations: payload.enabledNpcCivilizations, npcMode: payload.npcMode, externalAiConnected: payload.externalAiConnected, paymentMode: payload.paymentMode }, null, 2));
      process.exit(0);
    }
  } catch (error) {
    lastStatus = JSON.stringify(error.message);
  }
  await new Promise((resolve) => setTimeout(resolve, intervalMs));
}

console.error(`ORVANTA did not become ready within ${timeoutMs} ms. Last status: ${lastStatus}`);
process.exit(1);
