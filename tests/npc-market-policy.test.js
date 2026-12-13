import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { npcPaymentCredit } from '../src/npc-market-policy.js';

test('an NPC stores payment up to its capacity and consumes the rest', () => {
  assert.equal(npcPaymentCredit(0, 1000, 300), 300);
  assert.equal(npcPaymentCredit(900, 1000, 300), 100);
  assert.equal(npcPaymentCredit(1000, 1000, 300), 0);
  assert.equal(npcPaymentCredit(1200, 1000, 300), 0, 'an over-full store never goes further over');
  assert.throws(() => npcPaymentCredit(0, 1000, -1), TypeError);
});

test('restocking adds to escrow instead of overwriting it', async () => {
  const source = await readFile(new URL('../src/npc-engine.js', import.meta.url), 'utf8');
  assert.match(source, /escrow_remaining=escrow_remaining\+\$3/);
  assert.doesNotMatch(source, /STORAGE_CAPACITY_LOW[\s\S]*sellerPayCapacity/);
});

test('reward claims migration keeps expedition overflow and allows a claim to close at zero', async () => {
  const sql = await readFile(new URL('../migrations/013_reward_claims.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS expedition_reward_claims/);
  for (const table of ['fleet_cargo_claims', 'npc_pve_reward_claims', 'wreckage_salvage_claims']) {
    assert.match(sql, new RegExp(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_check;`));
    assert.match(sql, new RegExp(`ADD CONSTRAINT ${table}_open_nonempty\\s+CHECK \\(claimed_at IS NOT NULL OR`));
  }
});

test('salvage wreckage no longer creates map systems', async () => {
  const source = await readFile(new URL('../src/npc-contracts.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /INSERT INTO galaxy_systems/);
  assert.doesNotMatch(source, /SALVAGE-/);
});
