// Plan item E3: newcomer protection, its power threshold and the soft period after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PROTECTION_DAYS, PROTECTION_POWER_THRESHOLD, SOFT_PERIOD_DAYS, DAILY_INCOMING_LIMIT, SOFT_DAILY_INCOMING_LIMIT,
  PLUNDER_RATE, SOFT_PLUNDER_RATE, isProtected, hasOutgrownProtection, protectionPhase, dailyIncomingLimit, plunderRate
} from '../src/protection.js';
import { calculateBattleCargo, calculatePvpEligibility } from '../src/combat-engine.js';
import { simulateProfile } from '../src/economy-sim.js';

const now = new Date('2026-12-13T12:00:00Z');
const days = (n) => new Date(now.getTime() + n * 86_400_000).toISOString();

test('protection lasts until its end time unless the power score reaches the threshold', () => {
  assert.equal(PROTECTION_DAYS, 7);
  assert.equal(isProtected({ protectionUntil: days(3), powerScore: 5_000, now }), true);
  assert.equal(isProtected({ protectionUntil: days(3), powerScore: PROTECTION_POWER_THRESHOLD - 1, now }), true);
  assert.equal(isProtected({ protectionUntil: days(3), powerScore: PROTECTION_POWER_THRESHOLD, now }), false);
  assert.equal(hasOutgrownProtection({ protectionUntil: days(3), powerScore: PROTECTION_POWER_THRESHOLD, now }), true);
  assert.equal(isProtected({ protectionUntil: days(-1), powerScore: 10, now }), false);
  assert.equal(hasOutgrownProtection({ protectionUntil: days(-1), powerScore: 99_999, now }), false);
  assert.equal(isProtected({ protectionUntil: null, powerScore: 10, now }), false);
});

test('the soft period runs 7 days from the end of protection, then the empire is open', () => {
  assert.equal(SOFT_PERIOD_DAYS, 7);
  assert.equal(protectionPhase({ protectionUntil: days(2), powerScore: 100, now }).phase, 'protected');
  assert.equal(protectionPhase({ protectionUntil: days(-2), powerScore: 100, now }).phase, 'soft');
  assert.equal(protectionPhase({ protectionUntil: days(-6.9), powerScore: 100, now }).phase, 'soft');
  assert.equal(protectionPhase({ protectionUntil: days(-7.1), powerScore: 100, now }).phase, 'open');
  assert.equal(protectionPhase({ protectionUntil: null, powerScore: 100, now }).phase, 'open');
  // Outgrown before the window closed: the soft week counts from now.
  const outgrown = protectionPhase({ protectionUntil: days(4), powerScore: PROTECTION_POWER_THRESHOLD + 1, now });
  assert.equal(outgrown.phase, 'soft');
  assert.equal(outgrown.softUntil, days(7));
});

test('the soft period halves the daily incoming limit and the plunder', () => {
  assert.equal(dailyIncomingLimit('open'), DAILY_INCOMING_LIMIT);
  assert.equal(dailyIncomingLimit('soft'), SOFT_DAILY_INCOMING_LIMIT);
  assert.equal(SOFT_DAILY_INCOMING_LIMIT * 2, DAILY_INCOMING_LIMIT);
  assert.equal(plunderRate('open'), PLUNDER_RATE);
  assert.equal(plunderRate('soft'), SOFT_PLUNDER_RATE);
  const battle = { defenderResources: { metal: 10_000, nanite: 10_000, plasma: 0, data: 0 }, attackerSurvivors: { bastion: 10 }, attackerLosses: {}, defenderLosses: {} };
  assert.equal(calculateBattleCargo(battle).plunder.metal, 1_000);
  assert.equal(calculateBattleCargo({ ...battle, plunderShare: SOFT_PLUNDER_RATE }).plunder.metal, 500);
  assert.equal(calculateBattleCargo({ ...battle, plunderShare: 0.5 }).plunder.metal, 1_000, 'never more than the normal rate');
  assert.equal(calculateBattleCargo({ ...battle, plunderShare: 'bad' }).plunder.metal, 0);
});

test('an outgrown defender can be attacked even inside the 7 days', () => {
  const base = { attackerScore: 12_000, defenderProtectionUntil: days(3), now };
  assert.equal(calculatePvpEligibility({ ...base, defenderScore: 11_000 }).reason, 'NEW_PLAYER_PROTECTION');
  assert.equal(calculatePvpEligibility({ ...base, defenderScore: PROTECTION_POWER_THRESHOLD }).allowed, true);
});

test('an active player outgrows protection within the week and a passive player keeps all 7 days', () => {
  const scoreOn = (profile) => simulateProfile(profile, { days: 7 }).days.map((day) => {
    const techs = Object.values(day.techs).reduce((sum, level) => sum + level, 0);
    const ships = Object.values(day.ships).reduce((sum, count) => sum + count, 0);
    return day.buildingLevels * 100 + techs * 150 + ships * 5;
  });
  for (const profile of ['warrior', 'architect', 'explorer']) {
    const reached = scoreOn(profile).findIndex((score) => score >= PROTECTION_POWER_THRESHOLD);
    assert.ok(reached >= 3 && reached <= 6, `${profile} leaves protection on day ${reached + 1}`);
  }
  assert.ok(scoreOn('passive').every((score) => score < PROTECTION_POWER_THRESHOLD));
});

test('launching ends the attacker\'s protection only with consent, and new empires get 7 days', async () => {
  const combat = await readFile(new URL('../src/combat.js', import.meta.url), 'utf8');
  assert.match(combat, /input\.endProtection !== true/);
  assert.match(combat, /'ATTACKER_PROTECTED'/);
  assert.match(combat, /endProtection\(client, attackerEmpire, 'pvp_attack'\)/);
  assert.match(combat, /dailyIncomingLimit\(targetPhase\.phase\)/);
  assert.match(combat, /plunderShare: plunderRate\(/);
  assert.doesNotMatch(combat, /72-hour|72 hours/);
  const migration = await readFile(new URL('../migrations/028_newcomer_protection.sql', import.meta.url), 'utf8');
  assert.match(migration, /SET DEFAULT \(now\(\) \+ interval '7 days'\)/);
  const client = await readFile(new URL('../public/js/combat.js', import.meta.url), 'utf8');
  assert.match(client, /endsYourProtection/);
  assert.match(client, /body\.endProtection=true/);
});
