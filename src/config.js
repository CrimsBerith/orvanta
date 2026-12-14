import { loadEnvFile } from 'node:process';
import { parseTrustedProxies } from './client-ip.js';

try { loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }

const nodeEnv = process.env.NODE_ENV || 'development';
const trustedProxies = parseTrustedProxies(process.env.TRUSTED_PROXY_IPS);
const paymentMode = process.env.PAYMENT_MODE || (nodeEnv === 'production' ? 'disabled' : 'simulated');

export const config = Object.freeze({
  nodeEnv,
  port: Number(process.env.PORT || 3000),
  appOrigin: process.env.APP_ORIGIN || (nodeEnv === 'production' ? '' : 'http://localhost:3000'),
  databaseUrl: process.env.DATABASE_URL || (nodeEnv === 'production' ? '' : 'postgres://orvanta:orvanta_dev_password@localhost:5432/orvanta'),
  sessionTtlDays: Math.max(1, Math.min(30, Number(process.env.SESSION_TTL_DAYS || 14))),
  cookieSecure: String(process.env.COOKIE_SECURE || (nodeEnv === 'production')).toLowerCase() === 'true',
  // Exact IP addresses of reverse proxies whose X-Forwarded-For header may be trusted. Empty: use the socket address.
  trustedProxies: Object.freeze(trustedProxies.valid),
  invalidTrustedProxies: Object.freeze(trustedProxies.invalid),
  runWorkerInApi: String(process.env.RUN_WORKER_IN_API || 'false').toLowerCase() === 'true',
  paymentMode,
  // Optional shared secret: with it, /api/health/ready returns worker, migration and payment details in production.
  healthDetailsToken: process.env.HEALTH_DETAILS_TOKEN || '',
  // Sign-ups allowed per client address per hour, and how old an account must be before player trading.
  // CI and local test runs loosen both; production refuses a looser trade age (see getRuntimeConfigErrors).
  registerLimitPerHour: Math.max(1, Math.min(1000, Number(process.env.REGISTER_LIMIT_PER_HOUR || 3))),
  playerTradeMinAccountHours: Math.max(0, Math.min(720, Number(process.env.PLAYER_TRADE_MIN_ACCOUNT_HOURS ?? 24))),
  simulatedPayments: nodeEnv !== 'production' && paymentMode === 'simulated' && String(process.env.ALLOW_SIMULATED_PAYMENTS).toLowerCase() === 'true'
});

export function getRuntimeConfigErrors(value = config) {
  const errors = [];
  if (!['development', 'test', 'production'].includes(value.nodeEnv)) errors.push('NODE_ENV must be development, test or production.');
  if (value.nodeEnv === 'production' && value.playerTradeMinAccountHours < 24) errors.push('PLAYER_TRADE_MIN_ACCOUNT_HOURS must be at least 24 in production.');
  if (value.nodeEnv === 'production' && value.registerLimitPerHour > 10) errors.push('REGISTER_LIMIT_PER_HOUR must be 10 or lower in production.');
  if (!Number.isSafeInteger(value.port) || value.port < 1 || value.port > 65535) errors.push('PORT must be an integer between 1 and 65535.');
  if (!Number.isFinite(value.sessionTtlDays) || value.sessionTtlDays < 1 || value.sessionTtlDays > 30) errors.push('SESSION_TTL_DAYS must be between 1 and 30.');
  if (value.invalidTrustedProxies?.length) errors.push(`TRUSTED_PROXY_IPS contains invalid IP addresses: ${value.invalidTrustedProxies.join(', ')}.`);
  if (value.databaseUrl && !/^postgres(?:ql)?:\/\//i.test(value.databaseUrl)) errors.push('DATABASE_URL must use PostgreSQL.');

  if (value.nodeEnv === 'production') {
    if (!value.databaseUrl) errors.push('DATABASE_URL is required in production.');
    let origin;
    try { origin = new URL(value.appOrigin); } catch { errors.push('APP_ORIGIN must be a valid absolute URL in production.'); }
    if (origin && origin.protocol !== 'https:') errors.push('APP_ORIGIN must use HTTPS in production.');
    if (origin && (origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password)) errors.push('APP_ORIGIN must contain only the scheme, host and optional port (no path, query or credentials).');
    if (!value.cookieSecure) errors.push('COOKIE_SECURE must be true in production.');
    if (value.runWorkerInApi) errors.push('RUN_WORKER_IN_API must be false in production; run a separate worker process.');
    if (value.simulatedPayments || value.paymentMode === 'simulated') errors.push('Simulated payments are forbidden in production.');
    if (value.paymentMode !== 'disabled') errors.push('Real payments remain disabled until a verified provider adapter is configured.');
  }

  if (value.nodeEnv !== 'production' && value.paymentMode === 'simulated' && value.simulatedPayments !== true && process.env.ALLOW_SIMULATED_PAYMENTS === 'true') {
    errors.push('Simulated payments are enabled inconsistently; check ALLOW_SIMULATED_PAYMENTS.');
  }
  return errors;
}

export function validateRuntimeConfig(value = config) {
  const errors = getRuntimeConfigErrors(value);
  if (errors.length) {
    const error = new Error(`Invalid ORVANTA runtime configuration:\n- ${errors.join('\n- ')}`);
    error.code = 'INVALID_RUNTIME_CONFIG';
    throw error;
  }
  return true;
}
