import test from 'node:test';
import { clientSource } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  NPC_CONTRACTS, getNpcContractDefinitions, validateContractFleet, evaluateNpcContract
} from '../src/npc-contract-catalog.js';

const migration = await readFile(new URL('../migrations/007_npc_pve_contracts.sql', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
const html = await clientSource();
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const contractSource = await readFile(new URL('../src/npc-contract-catalog.js', import.meta.url), 'utf8');
const contractService = await readFile(new URL('../src/npc-contracts.js', import.meta.url), 'utf8');
const claimMigration = await readFile(new URL('../migrations/008_npc_pve_reward_claims.sql', import.meta.url), 'utf8');
const apiDocs = await readFile(new URL('../docs/API.md', import.meta.url), 'utf8');

function fleetFor(contractKey) {
  return { ...NPC_CONTRACTS[contractKey].minimumShips };
}


test('API imports NPC contract definitions from the catalog module', () => {
  assert.match(server, /import \{ NPC_CONTRACTS \} from '\.\/npc-contract-catalog\.js';/);
  assert.doesNotMatch(server, /claimNpcReward, NPC_CONTRACTS \} from '\.\/npc-contracts\.js'/);
});

test('NPC PvE board contains nine authored contracts from the three starter NPCs (two open, one at tier 3)', () => {
  const definitions = getNpcContractDefinitions();
  assert.equal(definitions.length, 9);
  assert.deepEqual([...new Set(definitions.map((x) => x.npcHandle))].sort((a, b) => a.localeCompare(b)), [
    'asterion_compact', 'helion_exchange', 'veyra_survey_union'
  ]);
  assert.equal(definitions.filter((x) => x.npcHandle === 'asterion_compact').length, 3);
  assert.equal(definitions.filter((x) => x.npcHandle === 'helion_exchange').length, 3);
  assert.equal(definitions.filter((x) => x.npcHandle === 'veyra_survey_union').length, 3);
  assert.equal(definitions.filter((x) => x.minTier === 1).length, 6);
});

test('NPC contracts are static authored data and do not connect to an external AI service', () => {
  assert.match(contractSource, /Object\.freeze\(\{/);
  assert.doesNotMatch(contractSource, /fetch\(|https:\/\/api\.|openai|anthropic|llm/i);
  assert.match(server, /externalAiConnected: false/);
  assert.match(readme, /No external AI, LLM or autonomous NPC planner/);
});

test('all contract rewards use only supported stored resources and valid distances', () => {
  for (const contract of Object.values(NPC_CONTRACTS)) {
    assert.ok(contract.distance >= 1 && contract.distance <= 10);
    assert.ok(contract.operationSeconds >= 60);
    for (const key of Object.keys(contract.rewards)) assert.ok(['metal', 'nanite', 'plasma', 'data'].includes(key));
    for (const key of Object.keys(contract.minimumShips)) assert.ok(['spark', 'falcon', 'lance', 'bastion', 'wayfarer'].includes(key));
  }
});

test('contract fleet validator enforces minimum ships and the PvE fleet cap', () => {
  assert.deepEqual(validateContractFleet(NPC_CONTRACTS.asterion_convoy_escort, { spark: 1 }).manifest, { spark: 1 });
  assert.throws(() => validateContractFleet(NPC_CONTRACTS.asterion_convoy_escort, { spark: 0, lance: 1 }), /at least 1 Spark/);
  assert.throws(() => validateContractFleet(NPC_CONTRACTS.asterion_convoy_escort, { spark: 101 }), /at most 100 ships/);
  assert.throws(() => validateContractFleet(NPC_CONTRACTS.veyra_ancient_ruins, { spark: 1 }), /at least 1 Wayfarer/);
});

test('authored non-combat outcomes are deterministic for a stable seed', () => {
  const input = { ships: fleetFor('asterion_convoy_escort'), seed: 120045 };
  const first = evaluateNpcContract('asterion_convoy_escort', input);
  const second = evaluateNpcContract('asterion_convoy_escort', input);
  assert.deepEqual(first, second);
  assert.ok(first.rewardFactor >= 0 && first.rewardFactor <= 1);
  assert.deepEqual(first.survivors, { spark: 1 });
  assert.deepEqual(first.losses, { spark: 0 });
});

test('scripted combat contracts use the deterministic shared combat simulator', () => {
  const input = { ships: fleetFor('asterion_pirate_checkpoint'), seed: 58201 };
  const first = evaluateNpcContract('asterion_pirate_checkpoint', input);
  const second = evaluateNpcContract('asterion_pirate_checkpoint', input);
  assert.deepEqual(first, second);
  assert.ok(['attacker_won', 'defender_won', 'draw', 'mutual_destruction'].includes(first.battleOutcome));
  assert.ok(first.rounds >= 0 && first.rounds <= 6);
  const survivorCount = Object.values(first.survivors).reduce((a, b) => a + b, 0);
  const lossCount = Object.values(first.losses).reduce((a, b) => a + b, 0);
  assert.equal(survivorCount + lossCount, 2);
});

test('all six contract templates can be evaluated using their minimum fleet and server seed', () => {
  for (const [key, contract] of Object.entries(NPC_CONTRACTS)) {
    const result = evaluateNpcContract(key, { ships: fleetFor(key), seed: 73519 });
    assert.equal(typeof result.success, 'boolean');
    assert.ok(result.rewardFactor >= 0 && result.rewardFactor <= 1);
    assert.ok(result.narrative.length > 20);
    assert.ok(Object.values(result.survivors).every((n) => Number.isInteger(n) && n >= 0));
    assert.deepEqual(Object.keys(result.losses).sort((a, b) => a.localeCompare(b)), Object.keys(contract.minimumShips).sort((a, b) => a.localeCompare(b)));
  }
});

test('PVE migration stores ownership, reserved manifests, deterministic result and idempotency', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS npc_pve_missions/);
  assert.match(migration, /owner_user_id UUID NOT NULL/);
  assert.match(migration, /ship_manifest JSONB NOT NULL/);
  assert.match(migration, /enemy_manifest JSONB NOT NULL/);
  assert.match(migration, /seed BIGINT NOT NULL/);
  assert.match(migration, /request_hash CHAR\(64\) NOT NULL/);
  assert.match(migration, /UNIQUE\(owner_user_id,idempotency_key\)/);
  assert.match(migration, /WHERE status='active'/);
});

test('authenticated API exposes NPC contract board, launch, history and detail routes', () => {
  for (const route of ['/api/npc/contracts', '/api/npc/contracts/missions']) assert.ok(server.includes(route));
  assert.match(server, /npcContractLaunchMatch/);
  assert.match(server, /startNpcContract\(user\.id/);
  assert.match(worker, /processDueNpcPveMissions/);
  assert.match(worker, /processDueNpcPveMissions\(client, 25, isolated\)/);
});

test('browser client exposes the NPC Missions panel and contract launch handlers', () => {
  assert.match(html, /data-tab="npc-contracts"/);
  assert.match(html, /data-panel="npc-contracts"/);
  for (const id of ['npcContractBoard', 'npcContractMissions', 'refreshNpcContractsBtn']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /function renderNpcContracts\(/);
  assert.match(html, /function launchNpcContractFromCard\(/);
  assert.match(html, /maximum of 100 ships per mission/);
});


test('Helion raider interception is winnable with the minimum fleet across a seeded balance sample', () => {
  const contract = NPC_CONTRACTS.helion_raider_intercept;
  let wins = 0;
  let totalLosses = 0;
  for (let seed = 1; seed <= 500; seed += 1) {
    const result = evaluateNpcContract('helion_raider_intercept', { ships: contract.minimumShips, seed });
    if (result.battleOutcome === 'attacker_won') wins += 1;
    totalLosses += Object.values(result.losses).reduce((sum, value) => sum + value, 0);
  }
  assert.ok(wins / 500 >= 0.90, `Expected at least 90% wins, got ${(wins / 500 * 100).toFixed(1)}%`);
  assert.ok(totalLosses / 500 > 0, 'The mission should carry a meaningful but manageable fleet risk.');
});

test('NPC mission reward overflow is escrowed and can be claimed in partial amounts', async () => {
  assert.match(claimMigration, /CREATE TABLE IF NOT EXISTS npc_pve_reward_claims/);
  assert.match(claimMigration, /UNIQUE/);
  assert.match(contractService, /grantLoot\(client, \{[^}]*claimTable: 'npc_pve_reward_claims'/);
  const spoils = await readFile(new URL('../src/battle-spoils.js', import.meta.url), 'utf8');
  assert.match(spoils, /npc_pve_reward_claims: 'mission_id'/);
  assert.match(spoils, /INSERT INTO \$\{claimTable\}/);
  assert.match(contractService, /export async function listNpcRewardClaims/);
  assert.match(contractService, /export function claimNpcReward/);
  assert.match(contractService, /claimResourceGrant\(userId, claimId, planetId, \{\s*table: 'npc_pve_reward_claims'/);
  const gameService = await readFile(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(gameService, /export async function claimResourceGrant/);
  assert.match(gameService, /STORAGE_FULL/);
  assert.match(gameService, /claimed_at=CASE WHEN \$7=0 THEN now\(\) ELSE NULL END/);
});

test('reward claim routes are authenticated and documented', () => {
  assert.match(server, /GET' && path === '\/api\/npc\/contracts\/reward-claims'/);
  assert.match(server, /npcRewardClaimMatch/);
  assert.match(html, /id="npcContractRewardClaims"/);
  assert.match(html, /data-claim-npc-reward/);
  assert.match(html, /function claimNpcReward\(/);
  assert.match(apiDocs, /NPC PvE Fleet Contracts/);
  assert.match(apiDocs, /npc\/contracts\/reward-claims/);
});
