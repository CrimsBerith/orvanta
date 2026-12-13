// Plan item E6: peace mode rules. Entry waits for protection to end and for 24 hours after leaving;
// an empire in peace neither attacks nor is attacked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEACE_MESSAGES, PEACE_REENTRY_HOURS, inPeace, peaceEntryCheck } from '../src/peace-mode.js';
import { calculatePvpEligibility } from '../src/combat-engine.js';

const now = new Date('2026-12-13T12:00:00Z');
const hoursAgo = (hours) => new Date(now.getTime() - hours * 3_600_000).toISOString();

test('peace mode opens after protection and again 24 hours after leaving', () => {
  assert.equal(PEACE_REENTRY_HOURS, 24);
  assert.equal(inPeace(null), false);
  assert.equal(inPeace(hoursAgo(1)), true);
  assert.deepEqual(peaceEntryCheck({ protectionUntil: hoursAgo(1), now }), { allowed: true, reason: null, availableAt: null });
  const protectedNow = peaceEntryCheck({ protectionUntil: hoursAgo(-5), now });
  assert.equal(protectedNow.reason, 'STILL_PROTECTED');
  assert.equal(protectedNow.availableAt, hoursAgo(-5));
  assert.equal(peaceEntryCheck({ peaceSince: hoursAgo(2), now }).reason, 'ALREADY_IN_PEACE');
  const cooling = peaceEntryCheck({ peaceLeftAt: hoursAgo(23), now });
  assert.equal(cooling.reason, 'PEACE_COOLDOWN');
  assert.equal(cooling.availableAt, hoursAgo(-1));
  assert.equal(peaceEntryCheck({ peaceLeftAt: hoursAgo(24), now }).allowed, true);
  for (const reason of ['ALREADY_IN_PEACE', 'STILL_PROTECTED', 'PEACE_COOLDOWN', 'FLEETS_IN_FLIGHT', 'SECTOR_OPERATIONS_ACTIVE', 'NOT_IN_PEACE']) {
    assert.ok(PEACE_MESSAGES[reason], reason);
  }
});

test('an attack on an empire in peace mode is refused, and so is an attack from one', () => {
  const base = { attackerScore: 1000, defenderScore: 1000, now };
  assert.equal(calculatePvpEligibility(base).allowed, true);
  assert.deepEqual(calculatePvpEligibility({ ...base, defenderInPeace: true }), { allowed: false, reason: 'TARGET_IN_PEACE' });
  assert.deepEqual(calculatePvpEligibility({ ...base, attackerInPeace: true }), { allowed: false, reason: 'ATTACKER_IN_PEACE' });
  assert.equal(calculatePvpEligibility({ ...base, sameAlliance: true, defenderInPeace: true }).reason, 'ALLIED_TARGET');
});
