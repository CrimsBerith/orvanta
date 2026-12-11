import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/004_lite_scripted_npcs.sql', import.meta.url), 'utf8');
const engine = await readFile(new URL('../src/npc-engine.js', import.meta.url), 'utf8');
const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
const galaxy = await readFile(new URL('../src/galaxy.js', import.meta.url), 'utf8');

test('migration keeps exactly the three starter handles active', () => {
  assert.match(migration, /handle IN \('asterion_compact','helion_exchange','veyra_survey_union'\)/);
  assert.match(migration, /enabled=FALSE, is_starter_npc=FALSE/);
  assert.match(migration, /WHERE enabled IS DISTINCT FROM FALSE\s+OR is_starter_npc IS DISTINCT FROM FALSE\s+OR behavior_mode IS DISTINCT FROM 'scripted'/);
  assert.match(migration, /is_starter_npc=TRUE/);
});

test('NPCs are fixed scripted entities and no autonomous empire planner runs', () => {
  assert.match(migration, /behavior_mode='scripted'/);
  assert.match(engine, /processNpcMarketMaintenance/);
  assert.doesNotMatch(engine, /chooseNpcAction|startNpcBuild|startNpcResearch|startNpcExpedition/);
  assert.doesNotMatch(worker, /processNpcDecisions/);
});

test('only active starter NPCs appear in public galaxy and market results', () => {
  assert.match(galaxy, /np\.enabled=TRUE AND np\.is_starter_npc=TRUE/);
  assert.match(galaxy, /NPC_PRESENTATION_LABEL/);
});
