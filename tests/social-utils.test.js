import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR_KEYS, RESOURCE_COLUMNS, canonicalPair, calculateTransfer,
  normalizeAllianceTag, validateIdempotencyKey, validateProfileInput, validateResource
} from '../src/social-utils.js';

test('canonical player pair is stable regardless of argument order', () => {
  assert.deepEqual(canonicalPair('b-player', 'a-player'), ['a-player', 'b-player']);
  assert.deepEqual(canonicalPair('a-player', 'b-player'), ['a-player', 'b-player']);
});

test('canonical player pair rejects self relationships', () => {
  assert.throws(() => canonicalPair('same', 'same'), { code: 'INVALID_PLAYER_PAIR' });
});

test('only the four game resources are tradable', () => {
  for (const key of ['metal','crystal','isotope','data']) assert.equal(validateResource(key), RESOURCE_COLUMNS[key]);
  assert.throws(() => validateResource('energy'), { code: 'INVALID_RESOURCE' });
  assert.throws(() => validateResource('orbits'), { code: 'INVALID_RESOURCE' });
});

test('refund transfer is partial and never exceeds available capacity', () => {
  assert.deepEqual(calculateTransfer({ current: 90, capacity: 100, amount: 40 }), { moved: 10, remaining: 30, newBalance: 100 });
  assert.deepEqual(calculateTransfer({ current: 40, capacity: 100, amount: 20 }), { moved: 20, remaining: 0, newBalance: 60 });
  assert.deepEqual(calculateTransfer({ current: 100, capacity: 100, amount: 20 }), { moved: 0, remaining: 20, newBalance: 100 });
});

test('idempotency keys are required, bounded and restricted to safe characters', () => {
  assert.equal(validateIdempotencyKey('social:msg-123456'), 'social:msg-123456');
  assert.throws(() => validateIdempotencyKey('short'), { code: 'IDEMPOTENCY_KEY_REQUIRED' });
  assert.throws(() => validateIdempotencyKey('bad key value'), { code: 'IDEMPOTENCY_KEY_REQUIRED' });
});

test('profile input is normalized and limited to known avatar keys', () => {
  const result = validateProfileInput({ displayName: '  Star Pilot  ', bio: '  Hello galaxy  ', avatarKey: 'explorer', isPublic: false });
  assert.deepEqual(result, { displayName: 'Star Pilot', bio: 'Hello galaxy', avatarKey: 'explorer', isPublic: false });
  assert.equal(AVATAR_KEYS.includes(result.avatarKey), true);
  assert.throws(() => validateProfileInput({ displayName: 'x', bio: '', avatarKey: 'admin' }), { code: 'INVALID_DISPLAY_NAME' });
  assert.throws(() => validateProfileInput({ displayName: 'Valid Name', bio: 'x'.repeat(281), avatarKey: 'wanderer' }), { code: 'INVALID_BIO' });
});

test('alliance tags normalize to uppercase and enforce 2–5 alphanumeric characters', () => {
  assert.equal(normalizeAllianceTag(' pact '), 'PACT');
  assert.throws(() => normalizeAllianceTag('P'), { code: 'INVALID_ALLIANCE_TAG' });
  assert.throws(() => normalizeAllianceTag('TOO-LONG'), { code: 'INVALID_ALLIANCE_TAG' });
});
