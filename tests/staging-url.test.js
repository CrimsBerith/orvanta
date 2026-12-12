import test from 'node:test';
import assert from 'node:assert/strict';
import { createStagingTarget } from '../scripts/staging-url.mjs';

test('staging target supports localhost HTTP and HTTPS path prefixes', () => {
  const local = createStagingTarget('http://127.0.0.1:3000');
  assert.equal(local.apiUrl('/api/health/ready').href, 'http://127.0.0.1:3000/api/health/ready');

  const remote = createStagingTarget('https://staging.example.com/orvanta');
  assert.equal(remote.apiUrl('/api/auth/register').href, 'https://staging.example.com/orvanta/api/auth/register');
  assert.equal(remote.origin, 'https://staging.example.com');
});

test('staging target rejects unsafe base URLs and API path escapes', () => {
  assert.throws(() => createStagingTarget('http://staging.example.com'), /HTTPS/);
  assert.throws(() => createStagingTarget('https://user:pass@staging.example.com'), /credentials/);
  assert.throws(() => createStagingTarget('https://staging.example.com?token=secret'), /credentials/);
  assert.throws(() => createStagingTarget('https://staging.example.com#fragment'), /credentials/);

  const target = createStagingTarget('https://staging.example.com/orvanta');
  assert.throws(() => target.apiUrl('//attacker.example/api/health'), /start with \/api\//);
  assert.throws(() => target.apiUrl('/api/../admin'), /escapes/);
});
