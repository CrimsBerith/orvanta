import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/005_player_community.sql', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const social = await readFile(new URL('../src/social.js', import.meta.url), 'utf8');
const html = await clientSource();

test('community migration creates profile, friend, message, alliance and player escrow tables', () => {
  for (const table of ['player_profiles','player_relationships','player_messages','alliances','alliance_members','alliance_invites','player_trade_offers','player_trade_receipts','player_trade_refunds']) {
    assert.match(migration, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
});

test('player relationships enforce canonical pair, explicit states and block ownership', () => {
  assert.match(migration, /CHECK \(user_low < user_high\)/);
  assert.match(migration, /'pending','accepted','declined','blocked'/);
  assert.match(migration, /blocked_by IS NOT NULL/);
});

test('trade escrow supports expiry refunds and idempotent receipt records', () => {
  assert.match(migration, /UNIQUE\(seller_user_id,idempotency_key\)/);
  assert.match(migration, /offer_id UUID NOT NULL UNIQUE/);
  assert.match(migration, /remaining_amount BIGINT NOT NULL/);
  assert.match(social, /expirePlayerTradeOffers/);
  assert.match(social, /claimPlayerTradeRefund/);
});

test('authenticated API exposes profile, friends, messages, alliances, player market and rankings', () => {
  for (const path of [
    '/api/social/me','/api/social/friends','/api/social/friends/requests','/api/social/messages',
    '/api/alliances','/api/alliances/me','/api/market/player-offers','/api/market/player-refunds','/api/rankings'
  ]) assert.ok(server.includes(path), `Missing route ${path}`);
});

test('browser client includes community navigation and handlers for core social workflows', () => {
  for (const feature of ['data-tab="community"','data-panel="community"','renderCommunity','sendPlayerMessage','publishPlayerTrade','foundAlliance','outgoingFriendRequests','data-remove-friend']) {
    assert.ok(html.includes(feature), `Missing community client feature ${feature}`);
  }
});

test('social messaging requires accepted friendship and message idempotency', () => {
  assert.match(social, /assertFriends\(client, userId, peer\.id\)/);
  assert.match(social, /IDEMPOTENCY_CONFLICT/);
});


test('v0.5.1 exposes blocked-player list and profile preview controls', () => {
  assert.match(server, /GET' && path === '\/api\/social\/blocks'/);
  assert.match(social, /export async function getBlockedPlayers/);
  assert.match(html, /data-view-player/);
  assert.match(html, /viewPublicProfile/);
  assert.match(html, /data-unblock-player/);
  assert.match(html, /Block player/);
});

test('starter NPC presentation remains three scripted neighbors with no external AI integration', () => {
  assert.match(html, /three fixed scripted NPC neighbors/i);
  assert.match(html, /No external AI or LLM is connected/i);
  assert.match(server, /externalAiConnected: false/);
  assert.doesNotMatch(html, /ORVANTA AI civilizations/i);
});

test('player trade offer preserves the joined seller empire ID after economy settlement', () => {
  const offerStart = social.indexOf('export async function createPlayerTradeOffer');
  const offerEnd = social.indexOf('export async function listPlayerTradeOffers', offerStart);
  const offerSource = social.slice(offerStart, offerEnd);
  assert.ok(offerStart >= 0 && offerEnd > offerStart, 'Player trade offer implementation must exist');
  assert.match(offerSource, /const sellerEmpireId = planet\.owner_empire_id;[\s\S]*?settlePlanetEconomy\(client, planet\)/);
  assert.match(offerSource, /\[userId, sellerEmpireId, planet\.id, giveResource/);
  assert.doesNotMatch(offerSource, /\[userId, planet\.owner_empire_id, planet\.id, giveResource/);
});
