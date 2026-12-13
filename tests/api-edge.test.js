// Unit and static checks for the API edge: error bodies, ID validation and rate-limit coverage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { errorResponse } from '../src/http-errors.js';
import { HttpError } from '../src/errors.js';
import { uuidField } from '../src/validation.js';
import { rateLimitBucket } from '../src/rate-limit.js';

const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');

test('a 500 never echoes a database error code or message', () => {
  const pgError = Object.assign(new Error('invalid input syntax for type uuid: "x"'), { code: '22P02' });
  const { status, body } = errorResponse(pgError);
  assert.equal(status, 500);
  assert.deepEqual(body, { error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' });
  const unavailable = errorResponse(new HttpError(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'inner detail'));
  assert.equal(unavailable.body.error, 'INTERNAL_ERROR');
});

test('client errors keep their code and details, and 429 carries Retry-After', () => {
  const limited = errorResponse(new HttpError(429, 'RATE_LIMITED', 'Too many requests.', { retryAfterSeconds: 42 }));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers['Retry-After'], '42');
  assert.equal(limited.body.error, 'RATE_LIMITED');
  assert.equal(errorResponse(new HttpError(400, 'INVALID_FIELD', 'planetId is invalid.')).body.error, 'INVALID_FIELD');
});

test('uuidField accepts only UUIDs and normalises case', () => {
  assert.equal(uuidField(' 0F8FAD5B-D9CB-469F-A165-70867728950E ', 'planetId'), '0f8fad5b-d9cb-469f-a165-70867728950e');
  for (const bad of ['', 'abc', '0f8fad5b-d9cb-469f-a165', '----', 42, null, undefined, '0f8fad5b-d9cb-469f-a165-70867728950e; DROP']) {
    assert.throws(() => uuidField(bad, 'planetId'), { code: 'INVALID_FIELD' });
  }
});

test('rate-limit buckets are fixed-length hashes, so no address or email is stored', () => {
  const bucket = rateLimitBucket('account:someone@example.test', 'login-account');
  assert.match(bucket, /^[0-9a-f]{64}$/);
  assert.notEqual(bucket, rateLimitBucket('account:someone@example.test', 'login'));
});

test('no route accepts a loose ID pattern', () => {
  assert.doesNotMatch(server, /\[0-9a-f-\]\+/);
  assert.doesNotMatch(server, /stringField\(body\.planetId, 'planetId', \{ max: 64 \}\)/);
});

test('every state-changing route except logout is rate limited', () => {
  const lines = server.split('\n');
  const missing = [];
  lines.forEach((line, index) => {
    if (!/if \(method === '(POST|PATCH|PUT|DELETE)'/.test(line) || line.includes('/api/auth/logout')) return;
    const block = lines.slice(index + 1, index + 4).join('\n');
    if (!block.includes('await rateLimit(req')) missing.push(line.trim());
  });
  assert.deepEqual(missing, []);
});

test('the limiter is shared through PostgreSQL and keyed by account after sign-in', () => {
  assert.doesNotMatch(server, /const attempts = new Map\(\)/);
  assert.match(server, /consumeRateLimit\(pool/);
  assert.match(server, /req\.rateLimitUserId = user\.id/);
});

test('public readiness returns the verdict only; details need the operator token in production', () => {
  assert.match(server, /if \(!healthDetailsAllowed\(req\)\) return sendJson\(res, ready \? 200 : 503, summary\)/);
  assert.match(server, /timingSafeEqual/);
});
