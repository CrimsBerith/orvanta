import test from 'node:test';
import assert from 'node:assert/strict';
import { relationStatus, scoreNpcInteraction, npcReply, welcomeTransmission } from '../src/npc-policy.js';
import { STARTER_NPC_ROSTER, STARTER_NPC_HANDLES, NPC_PRESENTATION_LABEL } from '../src/npc-roster.js';
import { calculateEscrowRefund } from '../src/npc-market-policy.js';

test('starter neighborhood has exactly three simple NPCs', () => {
  assert.equal(STARTER_NPC_ROSTER.length, 3);
  assert.deepEqual(STARTER_NPC_HANDLES, ['asterion_compact', 'helion_exchange', 'veyra_survey_union']);
  assert.equal(NPC_PRESENTATION_LABEL, 'NPC · SCRIPTED');
  assert.ok(STARTER_NPC_ROSTER.every((npc) => ['neighbor', 'merchant', 'explorer'].includes(npc.role)));
});

test('NPC conversations are fixed authored messages, not generated responses', () => {
  const reply = npcReply('trader', 'greeting', 'Helion Exchange');
  assert.match(reply, /Helion Exchange/);
  assert.match(reply, /Scripted NPC message/);
  assert.match(reply, /fixed|public board|exchange/i);
});

test('each starter NPC sends a practical welcome message', () => {
  const neighbor = welcomeTransmission('industrialist', 'Asterion Compact', 'My Empire');
  const merchant = welcomeTransmission('trader', 'Helion Exchange', 'My Empire');
  const explorer = welcomeTransmission('explorer', 'Veyra Survey Union', 'My Empire');
  assert.match(neighbor.body, /metal and crystal/i);
  assert.match(merchant.body, /fixed prices/i);
  assert.match(explorer.body, /resource survey/i);
  for (const message of [neighbor, merchant, explorer]) {
    assert.match(message.body, /not a human player message/i);
  }
});

test('NPC relationships remain simple and bounded', () => {
  assert.ok(scoreNpcInteraction('trader', 'trade_inquiry') > scoreNpcInteraction('trader', 'greeting'));
  assert.equal(relationStatus(-50), 'hostile');
  assert.equal(relationStatus(42), 'friendly');
  assert.equal(relationStatus(90), 'allied');
});

test('expired NPC market escrow waits safely for storage capacity', () => {
  assert.deepEqual(calculateEscrowRefund({ escrowRemaining: 1000, currentAmount: 9500, capacity: 10000 }), {
    refunded: 500, remaining: 500, fullyRefunded: false, retryRequired: true
  });
});
