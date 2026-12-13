import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_INVARIANTS, InvariantViolationError, checkWorldInvariants, assertWorldInvariants, invariantChecksEnabled
} from '../src/invariants.js';

test('the invariant list covers the plan and every check is a plain query', () => {
  const keys = WORLD_INVARIANTS.map((invariant) => invariant.key);
  assert.equal(new Set(keys).size, keys.length, 'keys are unique');
  for (const key of ['planet_resources_not_negative', 'planet_resources_within_capacity', 'battle_losses_plus_survivors_equal_sent',
    'closed_claims_are_empty', 'wallet_matches_ledger']) assert.ok(keys.includes(key), `${key} is checked`);
  for (const invariant of WORLD_INVARIANTS) {
    assert.match(invariant.sql.trim(), /^SELECT /);
    assert.doesNotMatch(invariant.sql, /;/);
    assert.ok(invariant.description.endsWith('.'));
  }
});

test('checks run only in test mode', () => {
  assert.equal(invariantChecksEnabled({}), false);
  assert.equal(invariantChecksEnabled({ ORVANTA_CHECK_INVARIANTS: 'true' }), true);
  assert.equal(invariantChecksEnabled({ ORVANTA_CHECK_INVARIANTS: 'TRUE' }), true);
  assert.equal(invariantChecksEnabled({ ORVANTA_CHECK_INVARIANTS: '1' }), false);
});

test('a broken invariant is reported with the offending ids', async () => {
  const queries = [];
  const client = {
    async query(sql) {
      queries.push(sql);
      return sql.includes('metal_capacity') ? { rowCount: 2, rows: [{ id: 'p1' }, { id: 'p2' }] } : { rowCount: 0, rows: [] };
    }
  };
  const violations = await checkWorldInvariants(client);
  assert.equal(queries.length, WORLD_INVARIANTS.length);
  assert.ok(queries.every((sql) => sql.endsWith('LIMIT 5')));
  assert.deepEqual(violations.map((v) => [v.key, v.ids]), [['planet_resources_within_capacity', ['p1', 'p2']]]);

  await assert.rejects(() => assertWorldInvariants(client), (error) => {
    assert.ok(error instanceof InvariantViolationError);
    assert.match(error.message, /planet_resources_within_capacity \(p1, p2\)/);
    assert.equal(error.violations.length, 1);
    return true;
  });
  const clean = { async query() { return { rowCount: 0, rows: [] }; } };
  await assertWorldInvariants(clean);
});
