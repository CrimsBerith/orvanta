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
const css=read('public/css/app.css');
const galaxy=read('public/js/galaxy-store.js');
const i18n=read('public/js/i18n.js');
const browserE2E=read('scripts/browser-e2e.mjs');
const assetManifest=JSON.parse(read('public/icons/asset-manifest.json'));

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
const shipTypes=['spark','falcon','lance','bastion','wayfarer','seed_ark'];
const buildingTypes=['deep_bore','nanite_hive','star_siphon','energy_core','codex','slipway','memory_core','storage_sphere','orbital_ring'];
const researchTypes=['alloy_science','plasma_containment','quantum_mind','drydock_doctrine','star_atlas','far_listening','overseer_ai'];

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

test('six original spacecraft illustrations are scalable, unique and separately stored',()=>{
  const labels=new Set();
  for(const type of shipTypes){
    const path='public/icons/ships/ship-'+type+'.svg';
    assert.ok(existsSync(resolve(root,path)),'missing spacecraft artwork: '+path);
    const svg=read(path);
    assert.ok(svg.includes('viewBox="0 0 512 512"'),'spacecraft artwork must use a 512-unit viewBox: '+type);
    assert.ok(svg.includes('aria-label='),'spacecraft artwork must identify its illustration: '+type);
    assert.ok(svg.includes('<title>'),'spacecraft artwork must include a title: '+type);
    assert.ok(Buffer.byteLength(svg,'utf8')<=8192,'spacecraft artwork exceeds the 8 KiB budget: '+type);
    const label=svg.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(label&&!labels.has(label),'spacecraft labels must be present and unique: '+type);
    labels.add(label);
  }
});

test('nine original building illustrations are scalable, distinct and within budget',()=>{
  const labels=new Set();
  for(const type of buildingTypes){
    const path='public/icons/buildings/building-'+type+'.svg';
    assert.ok(existsSync(resolve(root,path)),'missing building art: '+path);
    const svg=read(path);
    assert.ok(svg.includes('viewBox="0 0 512 512"'),'building art must use a 512-unit viewBox: '+type);
    assert.ok(svg.includes('<title>'),'building art must include a title: '+type);
    assert.ok(svg.includes('aria-label='),'building art must expose an SVG label: '+type);
    assert.ok(Buffer.byteLength(svg,'utf8')<=8192,'building art exceeds the 8 KiB budget: '+type);
    const label=svg.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(label&&!labels.has(label),'building labels must be present and unique: '+type);
    labels.add(label);
    const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
    assert.equal(new Set(ids).size,ids.length,'SVG IDs must be unique within: '+type);
    for(const [,id] of svg.matchAll(/url\(#([^)]*)\)/g)) assert.ok(ids.includes(id),'missing SVG reference '+id+' in '+type);
  }
});

test('seven original technology illustrations are scalable, distinct and within budget',()=>{
  const labels=new Set();
  for(const type of researchTypes){
    const path='public/icons/research/research-'+type+'.svg';
    assert.ok(existsSync(resolve(root,path)),'missing research art: '+path);
    const svg=read(path);
    assert.ok(svg.includes('viewBox="0 0 512 512"'),'research art must use a 512-unit viewBox: '+type);
    assert.ok(svg.includes('<title>'),'research art must include a title: '+type);
    assert.ok(svg.includes('aria-label='),'research art must expose an SVG label: '+type);
    assert.ok(Buffer.byteLength(svg,'utf8')<=8192,'research art exceeds the 8 KiB budget: '+type);
    const label=svg.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(label&&!labels.has(label),'research labels must be present and unique: '+type);
    labels.add(label);
    const ids=[...svg.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
    assert.equal(new Set(ids).size,ids.length,'SVG IDs must be unique within: '+type);
    for(const [,id] of svg.matchAll(/url\(#([^)]*)\)/g)) assert.ok(ids.includes(id),'missing SVG reference '+id+' in '+type);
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


test('asset manifest covers every local SVG symbol and planet illustration within its byte budget',()=>{
  assert.equal(assetManifest.manifestVersion,1);
  assert.equal(assetManifest.designSystem,'Obsidian Aurora');
  assert.equal(assetManifest.assets.length,65,'manifest should cover 37 interface symbols, six planet illustrations, six ship illustrations, nine building illustrations and seven technology illustrations');
  const ids=assetManifest.assets.map(asset=>asset.id);
  assert.equal(new Set(ids).size,ids.length,'asset IDs must be unique');
  const byId=new Map(assetManifest.assets.map(asset=>[asset.id,asset]));
  for(const name of requiredIcons){
    assert.ok(byId.has(name),'asset manifest missing symbol: '+name);
  }
  for(const type of planetTypes){
    assert.ok(byId.has('planet-'+type),'asset manifest missing planet: '+type);
  }
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='navigation').length,17);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='resource').length,5);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='building').length,9);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='ship').length,6);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='planet-illustration').length,6);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='ship-illustration').length,6);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='building-illustration').length,9);
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='research-illustration').length,7);
  for(const type of researchTypes) assert.ok(byId.has('research-art-'+type),'asset manifest missing research illustration: '+type);
  for(const type of buildingTypes) assert.ok(byId.has('building-art-'+type),'asset manifest missing building illustration: '+type);
  for(const type of shipTypes) assert.ok(byId.has('ship-art-'+type),'asset manifest missing spacecraft illustration: '+type);
  const spriteBytes=Buffer.byteLength(sprite,'utf8');
  assert.ok(spriteBytes<=assetManifest.sprite.maxBytes,'shared SVG sprite exceeds its declared byte budget');
  for(const asset of assetManifest.assets){
    assert.ok(asset.path.startsWith('/icons/'),'asset paths must be local: '+asset.id);
    assert.ok(!asset.path.includes('..'),'asset paths must not traverse directories: '+asset.id);
    assert.equal(asset.decorative,true,'these icons/artworks must remain decorative: '+asset.id);
    assert.equal(asset.altText,'','adjacent labels provide the accessible name: '+asset.id);
    const localPath='public/'+asset.path.slice(1).split('#')[0];
    assert.ok(existsSync(resolve(root,localPath)),'asset file is missing: '+localPath);
    if(asset.symbolId){
      assert.ok(sprite.includes('<symbol id="'+asset.symbolId+'"'),'sprite symbol is missing: '+asset.id);
      assert.ok(asset.path.endsWith('#'+asset.symbolId),'symbol reference must resolve to its declared ID: '+asset.id);
      assert.ok(spriteBytes<=asset.maxBytes,'sprite symbol budget exceeded: '+asset.id);
    }else{
      const svg=read(localPath);
      assert.ok(svg.includes('viewBox="0 0 512 512"'),'illustrations must use a 512-unit viewBox: '+asset.id);
      assert.ok(Buffer.byteLength(svg,'utf8')<=asset.maxBytes,'illustration exceeds its declared byte budget: '+asset.id);
      if(asset.category==='planet-illustration'){
        assert.ok(svg.includes('<clipPath'),'planet surface must be clipped to its sphere: '+asset.id);
      }else if(asset.category==='ship-illustration'||asset.category==='building-illustration'||asset.category==='research-illustration'){
        assert.ok(svg.includes('aria-label='),'illustration must be named: '+asset.id);
        assert.ok(svg.includes('<title>'),'illustration must include a title: '+asset.id);
      }else{
        assert.fail('unrecognized non-symbol asset category: '+asset.category);
      }
    }
  }
});

test('ship inventory and production cards use original ship art with sprite fallback and reduced-motion styling',()=>{
  assert.ok(empire.includes('const SHIP_ART_TYPES=new Set(Object.keys(shipInfo))'));
  assert.ok(empire.includes('function shipArtUrl(key)'));
  assert.ok(empire.includes('function shipArtMarkup('));
  assert.ok(empire.includes("shipArtMarkup(s.ship_key,'inventory')"));
  assert.ok(empire.includes("shipArtMarkup(key,'card')"));
  assert.ok(empire.includes("classList.add('is-fallback')"));
  const shipInfoSource=empire.split('const shipInfo=')[1]?.split(';')[0]||'';
  for(const type of shipTypes) assert.ok(shipInfoSource.includes(type+':'),'ship type missing from renderer: '+type);
  for(const selector of ['.ship-art-frame','.ship-art-frame--card','.ship-art-frame--inventory','.ship-card:hover .ship-art-image','prefers-reduced-motion:reduce']){
    assert.ok(css.includes(selector),'missing ship art interaction style: '+selector);
  }
});

test('building cards use original illustrations with sprite fallback and reduced-motion styling',()=>{
  assert.ok(empire.includes('const BUILDING_ART_TYPES=new Set(Object.keys(buildingInfo))'));
  assert.ok(empire.includes('function buildingArtUrl(key)'));
  assert.ok(empire.includes('function buildingArtMarkup(key)'));
  assert.ok(empire.includes('buildingArtMarkup(key)'));
  assert.ok(empire.includes("classList.add('is-fallback')"));
  const buildingInfoSource=empire.split('const buildingInfo=')[1]?.split(';')[0]||'';
  for(const type of buildingTypes) assert.ok(buildingInfoSource.includes(type+':'),'building type missing from renderer: '+type);
  for(const selector of ['.building-art-frame','.building-art-image','.building-card:hover .building-art-image','prefers-reduced-motion:reduce']) assert.ok(css.includes(selector),'missing building art interaction style: '+selector);
});

test('research cards use unique technology artwork with sprite fallback and reduced-motion styling',()=>{
  assert.ok(empire.includes('const RESEARCH_ART_TYPES=new Set(Object.keys(researchInfo))'));
  assert.ok(empire.includes('function researchArtUrl(key)'));
  assert.ok(empire.includes('function researchArtMarkup(key)'));
  assert.ok(empire.includes('researchArtMarkup(key)'));
  assert.ok(empire.includes("classList.add('is-fallback')"));
  const researchInfoSource=empire.split('const researchInfo=')[1]?.split(';')[0]||'';
  for(const type of researchTypes) assert.ok(researchInfoSource.includes(type+':'),'research type missing from renderer: '+type);
  for(const selector of ['.research-art-frame','.research-art-image','.research-card:hover .research-art-image','prefers-reduced-motion:reduce']) assert.ok(css.includes(selector),'missing research art interaction style: '+selector);
});


test('Haven Reach atlas plots real galaxy coordinates and exposes ownership legend',()=>{
  assert.ok(html.includes('id="galaxyMap"'),'galaxy panel must include the map mount');
  assert.ok(galaxy.includes('function galaxyMapMarkup(galaxy)'),'galaxy map renderer must be present');
  assert.ok(galaxy.includes("$('galaxyMap').innerHTML=galaxyMapMarkup(galaxy)"),'galaxy map must render from the fetched galaxy payload');
  assert.ok(galaxy.includes('const systems=Array.isArray(galaxy?.systems)?galaxy.systems:[]'),'atlas must use API systems');
  assert.ok(galaxy.includes('Number(system.x)')&&galaxy.includes('Number(system.y)'),'atlas must plot actual system X/Y coordinates');
  assert.ok(galaxy.includes('Number(center.x)')&&galaxy.includes('Number(center.y)'),'atlas must centre on the returned home coordinates');
  assert.ok(galaxy.includes('Number(galaxy?.radius)||12'),'atlas must respect the API radius');
  assert.ok(galaxy.includes('rx=158,ry=158'),'atlas must preserve equal scale on both coordinate axes');
  assert.ok(galaxy.includes("planet.empire?.ownerType==='player'"),'player systems need a distinct marker');
  assert.ok(galaxy.includes("planet.empire?.isNpc||planet.empire?.ownerType==='npc'"),'scripted NPC systems need a distinct marker');
  assert.ok(galaxy.includes('hasPlayer&&hasNpc'),'systems with both player and NPC empires need a shared marker');
  assert.ok(galaxy.includes("const isHome=x===Number(center.x)&&y===Number(center.y)"),'home system must have a distinct marker');
  assert.ok(galaxy.includes('galaxy-map-node--${kind}'),'map nodes must expose ownership classes');
  assert.ok(browserE2E.includes("waitFor(()=>visible('#galaxyMap .galaxy-map-svg')"),'mobile E2E must wait for the rendered atlas');
  assert.ok(browserE2E.includes('scrollIntoView({block:"center"})'),'mobile E2E must scroll the atlas into the viewport before capture');
  assert.ok(browserE2E.includes("capturePanelScreenshot('mobile','galaxy-atlas')"),'CI must save a dedicated mobile atlas screenshot');
  assert.ok(browserE2E.includes("noOverflow('Mobile Galaxy atlas',390)"),'mobile atlas capture must verify horizontal overflow');
  for(const selector of ['.galaxy-map-shell','.galaxy-map-svg','.galaxy-map-node--home','.galaxy-map-node--player','.galaxy-map-node--npc','.galaxy-map-node--shared','.galaxy-map-legend','.galaxy-map-legend-dot--shared','@media(max-width:560px)','prefers-reduced-motion:reduce']){
    assert.ok(css.includes(selector),'missing galaxy atlas presentation rule: '+selector);
  }
  for(const key of ['galaxy.mapTitle','galaxy.mapSummary','galaxy.mapLabel','galaxy.mapNode','galaxy.mapLegendHome','galaxy.mapLegendPlayers','galaxy.mapLegendNpc','galaxy.mapLegendShared','galaxy.mapLegendUnclaimed','galaxy.mapLegendEmpty']){
    assert.equal(i18n.split("'"+key+"'").length-1,2,'English and Turkish translations must both exist: '+key);
  }
});

test('resource, building and ship cards render their contextual artwork',()=>{
  for(const marker of ['resource-heading','resourceIcons[key]','buildingArtMarkup(key)',"shipArtMarkup(key,'card')",'colony-planet-art']){
    assert.ok(empire.includes(marker),'missing contextual icon rendering: '+marker);
  }
});