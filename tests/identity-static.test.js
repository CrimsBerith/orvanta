// Orvanta's own names replaced the old resource, building, ship, defense and technology names in A0.
// These checks keep the old names from creeping back into game code and the client.
import test from 'node:test';
import { clientFiles } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { BUILDINGS, TECHNOLOGIES, SHIPS } from '../src/catalog.js';
import { DEFENSE_STRUCTURES } from '../src/defense-catalog.js';
import { RESOURCE_KEYS } from '../src/economy.js';

const OLD_WORDS = /\b(crystal|isotope|metal_extractor|crystal_synthesizer|isotope_extractor|solar_array|research_lab|data_archive|orbital_dock|missile_battery|orbital_turret|shield_generator|drone_swarm|advanced_metallurgy|stellar_cartography|deep_space_scanning|quantum_computing|fusion_technology|interceptor|frigate)\b/i;

async function sources() {
  const files = (await readdir(new URL('../src/', import.meta.url))).filter((name) => name.endsWith('.js')).map((name) => `src/${name}`);
  return [...files, ...(await clientFiles())];
}

test('catalogs use the Orvanta keys', () => {
  assert.deepEqual(RESOURCE_KEYS, ['metal', 'nanite', 'plasma', 'data']);
  assert.deepEqual(Object.keys(BUILDINGS).sort((a, b) => a.localeCompare(b)), ['codex', 'deep_bore', 'energy_core', 'memory_core', 'nanite_factory', 'nanite_hive', 'orbital_ring', 'robotics_factory', 'slipway', 'star_siphon', 'storage_sphere', 'terraformer']);
  assert.deepEqual(Object.keys(SHIPS).sort((a, b) => a.localeCompare(b)), ['bastion', 'falcon', 'lance', 'seed_ark', 'singularity_engine', 'spark', 'wayfarer']);
  assert.deepEqual(Object.keys(DEFENSE_STRUCTURES).sort((a, b) => a.localeCompare(b)), ['aegis_dome', 'sentinel', 'swarm_drones', 'thorn_battery']);
  assert.deepEqual(Object.keys(TECHNOLOGIES).sort((a, b) => a.localeCompare(b)), ['alloy_science', 'astrophysics', 'drydock_doctrine', 'energy_technology', 'far_listening', 'hyperspace_technology', 'overseer_ai', 'plasma_containment', 'quantum_mind', 'star_atlas']);
});

test('game code and client carry none of the old resource or structure names', async () => {
  for (const file of await sources()) {
    const text = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      const hit = OLD_WORDS.exec(line);
      assert.equal(hit, null, `${file}:${index + 1} still says "${hit?.[0]}"`);
    });
  }
});
