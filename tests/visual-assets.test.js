import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const read=(path)=>readFileSync(resolve(root,path),'utf8');
const sprite=read('public/icons/orvanta-sprite.svg');
const html=read('public/index.html');
const empire=read('public/js/empire.js');
const app=read('public/js/app.js');

const requiredIcons=[
  'nav-overview','nav-buildings','nav-research','nav-fleet','nav-combat','nav-explore',
  'nav-npc-contracts','nav-pirates','nav-trade','nav-diplomacy','nav-science','nav-defense',
  'nav-wreckage','nav-galaxy','nav-sectors','nav-community','nav-store',
  'resource-metal','resource-nanite','resource-plasma','resource-data','resource-energy',
  'building-deep_bore','building-nanite_hive','building-star_siphon','building-energy_core',
  'building-codex','building-slipway','building-memory_core','building-storage_sphere',
  'building-orbital_ring','ship-spark','ship-falcon','ship-lance','ship-bastion','ship-wayfarer','ship-seed_ark'
];
const planetTypes=['terran','volcanic','oceanic','glacial','arid','exotic'];

test('all navigation, resource, building and ship symbols exist in the shared SVG sprite',()=>{
  for(const name of requiredIcons){
    assert.ok(sprite.includes('<symbol id="'+name+'"'), 'missing SVG symbol: '+name);
  }
  const navReferences=[...html.matchAll(/orvanta-sprite\.svg#([^"']+)/g)].map((match)=>match[1]);
  assert.equal(navReferences.length,17,'all primary navigation entries should use the SVG sprite');
  for(const name of navReferences){assert.ok(requiredIcons.includes(name),'unknown navigation icon: '+name);}
});

test('all six original planet illustrations exist as scalable, clipped SVGs',()=>{
  for(const type of planetTypes){
    const path='public/icons/planet-'+type+'.svg';
    assert.ok(existsSync(resolve(root,path)),'missing planet art: '+path);
    const svg=read(path);
    assert.ok(svg.includes('viewBox="0 0 512 512"'),'planet art must use a scalable 512-unit viewBox: '+type);
    assert.ok(svg.includes('<clipPath'),'planet surface must be clipped to its sphere: '+type);
  }
});

test('planet creation preview and active planet art are wired to supported planet types',()=>{
  assert.ok(html.includes('id="planetPreviewImage"'));
  assert.ok(html.includes('id="planetArtwork"'));
  assert.ok(app.includes('planetPreviewImage'));
  assert.ok(app.includes('showPlanetTypeText();'));
  assert.ok(empire.includes('function planetArtUrl(key)'));
  assert.ok(empire.includes('planetImage.src=planetArtUrl(planetVisual)'));
  for(const type of planetTypes){
    assert.ok(empire.includes("'"+type+"'"),'planet type missing from renderer: '+type);
  }
});

test('resource, building and ship cards render their contextual artwork',()=>{
  for(const marker of ['resource-heading','resourceIcons[key]','building-'+"'"+'+key','ship-'+"'"+'+key','colony-planet-art']){
    assert.ok(empire.includes(marker),'missing contextual icon rendering: '+marker);
  }
});