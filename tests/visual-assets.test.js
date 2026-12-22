import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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
const sectorsUi=read('public/js/sectors.js');
const tradeUi=read('public/js/trade.js');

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
const npcTypes=['asterion_compact','helion_exchange','veyra_survey_union'];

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

test('three scripted NPC faction emblems are scalable, unique and within budget',()=>{
  const labels=new Set();
  for(const type of npcTypes){
    const path='public/icons/npcs/npc-'+type+'.svg';
    assert.ok(existsSync(resolve(root,path)),'missing NPC faction art: '+path);
    const svg=read(path);
    assert.ok(svg.includes('viewBox="0 0 512 512"'),'NPC faction art must use a 512-unit viewBox: '+type);
    assert.ok(svg.includes('<title>'),'NPC faction art must include a title: '+type);
    assert.ok(svg.includes('aria-label='),'NPC faction art must expose an SVG label: '+type);
    assert.ok(Buffer.byteLength(svg,'utf8')<=8192,'NPC faction art exceeds the 8 KiB budget: '+type);
    const label=svg.match(/aria-label="([^"]+)"/)?.[1];
    assert.ok(label&&!labels.has(label),'NPC faction labels must be present and unique: '+type);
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
  assert.equal(assetManifest.assets.length,68,'manifest should cover 37 interface symbols, six planet illustrations, six ship illustrations, nine building illustrations, seven technology illustrations and three NPC faction illustrations');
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
  assert.equal(assetManifest.assets.filter(asset=>asset.category==='npc-illustration').length,3);
  for(const type of npcTypes) assert.ok(byId.has('npc-art-'+type),'asset manifest missing NPC faction illustration: '+type);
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
      }else if(asset.category==='ship-illustration'||asset.category==='building-illustration'||asset.category==='research-illustration'||asset.category==='npc-illustration'){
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

test('browser E2E clicks a populated star-map point and verifies the matching system card',()=>{
  assert.ok(browserE2E.includes('point.dispatchEvent(new MouseEvent("click"'));
  assert.ok(browserE2E.includes('card.dataset.systemCoordinates===coordinates'));
  assert.ok(browserE2E.includes('map-selected system card to enter the viewport'));
  assert.ok(browserE2E.includes('cardVisibleCheck'));
  assert.ok(browserE2E.includes('targetVisible'));
  assert.ok(browserE2E.includes('populated galaxy map point navigates to its corresponding system card'));
  assert.ok(browserE2E.includes('metrics.touchTargets < 1'));
  assert.ok(browserE2E.includes('metrics.minTouchWidth < 44'));
  assert.ok(browserE2E.includes('metrics.minTouchHeight < 44'));
  assert.ok(browserE2E.includes('metrics.overlappingTargets'),'mobile galaxy hit regions must not overlap');
});

test('browser E2E verifies sector atlas detail buttons and destination-card navigation on desktop and mobile',()=>{
  assert.ok(browserE2E.includes('const captureSectorAtlasScreenshot = async (viewport)'));
  assert.ok(browserE2E.includes('nine Haven Reach atlas sectors'));
  assert.ok(browserE2E.includes('metrics.cells !== 9'));
  assert.ok(browserE2E.includes('metrics.jumpButtons !== 9'));
  assert.ok(browserE2E.includes('metrics.minButtonWidth < 44'));
  assert.ok(browserE2E.includes('metrics.minButtonHeight < 44'));
  assert.ok(browserE2E.includes('button.click()'));
  assert.ok(browserE2E.includes('sector-detail-card.is-atlas-target'));
  assert.ok(browserE2E.includes('sector detail card to enter the viewport'));
  assert.ok(browserE2E.includes('sectorCardVisibleCheck'));
  assert.ok(browserE2E.includes('targetVisible'));
  assert.ok(browserE2E.includes("captureSectorAtlasScreenshot('desktop')"));
  assert.ok(browserE2E.includes("captureSectorAtlasScreenshot('mobile')"));
  assert.ok(browserE2E.includes("capturePanelScreenshot(viewport, 'sector-atlas')"));
});

test('scripted NPC directory uses faction-specific artwork with a local sprite fallback',()=>{
  assert.ok(galaxy.includes('const NPC_ART_TYPES=new Set('));
  assert.ok(galaxy.includes('function npcArtUrl(handle)'));
  assert.ok(galaxy.includes('function npcArtMarkup(npc)'));
  assert.ok(galaxy.includes('npcArtMarkup(npc)'));
  assert.ok(galaxy.includes('#npcDirectory .npc-art-image'));
  assert.ok(galaxy.includes("classList.add('is-fallback')"));
  for(const type of npcTypes) assert.ok(galaxy.includes(type+':')||galaxy.includes("'"+type+"'"),'NPC handle missing from faction artwork mapping: '+type);
  for(const selector of ['.npc-art-frame','.npc-art-image','.npc-card:hover .npc-art-image','.npc-art-asterion_compact','.npc-art-helion_exchange','.npc-art-veyra_survey_union','prefers-reduced-motion:reduce']){
    assert.ok(css.includes(selector),'missing NPC faction visual styling: '+selector);
  }
});

test('browser E2E verifies and captures all three NPC faction emblems on desktop and mobile',()=>{
  assert.ok(browserE2E.includes('const captureNpcFactionScreenshot = async (viewport)'));
  assert.ok(browserE2E.includes('three scripted NPC faction emblems'));
  assert.ok(browserE2E.includes('image.naturalWidth > 0'));
  assert.ok(browserE2E.includes("captureNpcFactionScreenshot('desktop')"));
  assert.ok(browserE2E.includes("captureNpcFactionScreenshot('mobile')"));
  assert.ok(browserE2E.includes("capturePanelScreenshot(viewport, 'npc-factions')"));
});

test('NPC trade markets show faction identity, supply-demand roles and home-system routes',()=>{
  assert.ok(tradeUi.includes('function tradeMarketTone(market)'));
  assert.ok(tradeUi.includes("const isSupply=m.produces.includes(g.key),isDemand=m.demands.includes(g.key)"));
  assert.ok(tradeUi.includes("class=\"trade-market-good trade-market-good--${flow}\""));
  assert.ok(tradeUi.includes('data-trade-good='));
  assert.ok(tradeUi.includes("fmtDec(g.price)} KE"));
  assert.ok(tradeUi.includes('tradeMarketTone(m)'));
  assert.ok(tradeUi.includes('m.offset.x*scale'));
  assert.ok(tradeUi.includes('m.offset.y*scale'));
  assert.ok(tradeUi.includes('trade-route-spoke--'));
  assert.ok(tradeUi.includes('trade-route-market--'));
  assert.ok(tradeUi.includes('trade-route-home-halo'));
  for(const selector of ['#tradeMarkets>.trade-market-card--helion','.trade-market-card--asterion','.trade-market-card--veyra','.trade-market-card--free-port','.trade-market-good--supply .trade-market-flow','.trade-market-good--demand .trade-market-flow','#tradeRouteMap .trade-route-orbits circle','#tradeRouteMap .trade-route-spokes .trade-route-spoke','#tradeRouteMap .trade-route-home','.trade-market-distance']){
    assert.ok(css.includes(selector),'missing trade market identity/route styling: '+selector);
  }
  for(const key of ['trade.mapTitle','trade.mapDescription','trade.marketSupply','trade.marketDemand','trade.marketNeutral','trade.marketSupplies','trade.marketWants','trade.marketOpen','trade.marketLocked','trade.perUnit','trade.distanceFromHome']){
    assert.equal(i18n.split("'"+key+"':").length-1,2,'trade translation must exist in English and Turkish: '+key);
  }
});


test('NPC market secondary labels meet WCAG AA contrast over every faction tint',()=>{
  const hexToRgb=hex=>[0,2,4].map(offset=>parseInt(hex.slice(1+offset,3+offset),16));
  const rgbToHex=rgb=>'#'+rgb.map(channel=>Math.round(channel).toString(16).padStart(2,'0')).join('');
  const blend=(foreground,background,opacity)=>{
    const a=hexToRgb(foreground),b=hexToRgb(background);
    return rgbToHex(a.map((channel,index)=>channel*opacity+b[index]*(1-opacity)));
  };
  const luminance=hex=>{
    const channels=hexToRgb(hex).map(channel=>{
      const value=channel/255;
      return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4;
    });
    return 0.2126*channels[0]+0.7152*channels[1]+0.0722*channels[2];
  };
  const contrast=(foreground,background)=>{
    const values=[luminance(foreground),luminance(background)].sort((a,b)=>b-a);
    return (values[0]+0.05)/(values[1]+0.05);
  };
  const ruleColor=selector=>{
    const start=css.indexOf(selector+'{');
    assert.notEqual(start,-1,'missing CSS rule: '+selector);
    const end=css.indexOf('}',start);
    return css.slice(start,end).match(/color:(#[0-9a-f]{6})/i)?.[1];
  };
  const standing=ruleColor('.trade-market-standing');
  const distance=ruleColor('.trade-market-distance');
  const unit=ruleColor('.trade-market-price>span');
  assert.ok(standing&&distance&&unit,'secondary market label colors must be explicit');
  const accents=['#70d4cb','#dca96b','#a9a2ff','#a7bfd3'];
  const surfaces=accents.map(accent=>({name:accent,color:blend(accent,'#10263b',0.18)}));
  const lockedRuleStart=css.indexOf('#tradeMarkets>.trade-market-card--locked{');
  assert.notEqual(lockedRuleStart,-1,'locked market needs its own visual treatment');
  const lockedRuleEnd=css.indexOf('}',lockedRuleStart);
  const lockedRule=css.slice(lockedRuleStart,lockedRuleEnd);
  assert.ok(!lockedRule.includes('opacity:'),'locked market must not fade its text with group opacity');
  assert.ok(lockedRule.includes('--trade-market-accent:#64798d'),'locked market accent must remain muted');
  surfaces.push({name:'locked Free Port',color:blend('#64798d','#0e1b2a',0.12)});
  for(const surface of surfaces){
    for(const [label,color] of [['standing',standing],['distance',distance],['unit',unit]]){
      assert.ok(contrast(color,surface.color)>=4.5, label+' contrast falls below WCAG AA on '+surface.name);
    }
  }
});

test('NPC trade market cards render supply, demand, neutral and lock states safely',()=>{
  const sandbox={
    t:(key,fallback,params={})=>Object.entries(params).reduce((value,[name,replacement])=>value.replaceAll('{'+name+'}',String(replacement)),fallback),
    srv:(_key,fallback)=>fallback,
    esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;"),
    fmtDec:value=>Number(value).toFixed(2)
  };
  runInNewContext(tradeUi,sandbox);
  const market={
    key:'helion_bazaar',name:'Helion <script>',npcHandle:'helion_exchange',distance:3,
    open:true,minEmpireLevel:1,standing:'Stranger',
    produces:['nanite_gel'],demands:['data_cores'],
    goods:[
      {key:'ore_concentrate',name:'Ore Concentrate',price:4.05},
      {key:'nanite_gel',name:'Nanite Gel',price:5.56},
      {key:'data_cores',name:'Data Cores',price:18.66},
      {key:'plasma_cells',name:'Plasma Cells',price:10.17}
    ]
  };
  const markup=sandbox.tradeMarketCard(market);
  assert.match(markup,/trade-market-card--helion/);
  assert.match(markup,/MARKET OPEN/);
  assert.match(markup,/SUPPLIES[\s\S]*nanite_gel/);
  assert.match(markup,/WANTS[\s\S]*data_cores/);
  assert.match(markup,/trade-market-good--supply/);
  assert.match(markup,/trade-market-good--demand/);
  assert.match(markup,/trade-market-good--neutral/);
  assert.match(markup,/4\.05 KE[\s\S]*PER UNIT/);
  assert.ok(!markup.includes('<script>'),'market names must be escaped before entering HTML');
  const locked=sandbox.tradeMarketCard({...market,open:false,minEmpireLevel:4});
  assert.match(locked,/trade-market-card--locked/);
  assert.match(locked,/LOCKED · LEVEL 4/);
  const freePort=sandbox.tradeMarketCard({...market,key:'drift_free_port',name:'Drift Free Port',npcHandle:null,standing:null,open:false,minEmpireLevel:4});
  assert.match(freePort,/trade-market-card--free-port/);
  assert.match(freePort,/Free port · no standing/);
  assert.match(freePort,/LOCKED · LEVEL 4/);
});

test('NPC trade route map uses API offsets and exposes an accessible market network',()=>{
  const sandbox={
    t:(_key,fallback)=>fallback,
    srv:(_key,fallback)=>fallback,
    esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;"),
    fmtDec:value=>Number(value).toFixed(2)
  };
  runInNewContext(tradeUi,sandbox);
  const markets=[
    {key:'helion_bazaar',name:'Helion Bazaar',npcHandle:'helion_exchange',open:true,offset:{x:3,y:0}},
    {key:'asterion_foundry',name:'Asterion Ring',npcHandle:'asterion_compact',open:true,offset:{x:-1,y:4}},
    {key:'veyra_outpost',name:'Veyra <Outpost>',npcHandle:'veyra_survey_union',open:true,offset:{x:-5,y:-4}},
    {key:'drift_free_port',name:'Drift Free Port',npcHandle:null,open:false,offset:{x:8,y:-5}}
  ];
  const markup=sandbox.tradeRouteMap({markets});
  assert.match(markup,/<svg[^>]+role="img"[^>]+aria-label=/);
  assert.equal((markup.match(/class="trade-route-orbit"/g)||[]).length,3);
  assert.equal((markup.match(/class="trade-route-spoke /g)||[]).length,4);
  assert.equal((markup.match(/class="trade-route-market /g)||[]).length,4);
  assert.match(markup,/trade-route-market--helion/);
  assert.match(markup,/trade-route-market--asterion/);
  assert.match(markup,/trade-route-market--veyra/);
  assert.match(markup,/trade-route-market--free-port is-locked/);
  assert.match(markup,/&lt;Outpost&gt;/);
  assert.match(markup,/x2="114" y2="90"/);
  assert.match(markup,/x2="82" y2="58"/);
  assert.match(markup,/trade-route-home-halo/);
});

test('browser E2E captures four trade markets, their 20 prices and the home route network on desktop and mobile',()=>{
  assert.ok(browserE2E.includes('const captureTradeMarketScreenshot = async (viewport)'));
  assert.ok(browserE2E.includes('document.querySelectorAll("#tradeMarkets .trade-market-card").length === 4'));
  assert.ok(browserE2E.includes('metrics.goods !== 20'));
  assert.ok(browserE2E.includes('metrics.supplyRows < 4'));
  assert.ok(browserE2E.includes('metrics.demandRows < 4'));
  assert.ok(browserE2E.includes('metrics.routeNodes !== 4'));
  assert.ok(browserE2E.includes('metrics.routeSpokes !== 4'));
  assert.ok(browserE2E.includes("captureTradeMarketScreenshot('desktop')"));
  assert.ok(browserE2E.includes("captureTradeMarketScreenshot('mobile')"));
  assert.ok(browserE2E.includes("capturePanelScreenshot(viewport, 'trade-route-map')"));
  assert.ok(browserE2E.includes("capturePanelScreenshot(viewport, 'trade-markets')"));
  assert.ok(browserE2E.includes('previousElementSibling?.scrollIntoView({block:"start"'),'trade screenshot must include the market section heading');
});

test('nearby galaxy renders a coordinate-based star map with bilingual legend',()=>{
  assert.ok(galaxy.includes('function galaxyMapMarkup(systems,counts)'));
  assert.ok(galaxy.includes('galaxyMapMarkup(galaxy.systems||[],galaxy.counts)'));
  assert.ok(galaxy.includes('Number(system.x)')&&galaxy.includes('Number(system.y)'),'map points must use real system coordinates');
  assert.ok(galaxy.includes("const kind=isCurrent?'current':hasPlayer?'player':hasNpc?'npc':'quiet'"));
  for(const selector of ['.galaxy-map-card','.galaxy-map-svg','.galaxy-map-point--current','.galaxy-map-point--player','.galaxy-map-point--npc','.galaxy-map-point--quiet','.galaxy-map-legend']){
    assert.ok(css.includes(selector),'missing galaxy map presentation style: '+selector);
  }
  for(const key of ['galaxy.map.aria','galaxy.map.kicker','galaxy.map.legend.current','galaxy.map.legend.empty','galaxy.map.legend.npc','galaxy.map.legend.player','galaxy.map.point','galaxy.map.summary','galaxy.map.title','galaxy.unknownSystem']){
    assert.equal(i18n.split("'"+key+"':").length-1,2,'translation must exist in English and Turkish: '+key);
  }
});

test('populated galaxy map points provide accessible navigation to their matching system cards',()=>{
  assert.ok(galaxy.includes('const cardCoordinates=new Set('));
  assert.ok(galaxy.includes('const coarsePointer=window.matchMedia?.(
  assert.ok(galaxy.includes('data-pointer-mode="${coarsePointer?\\'coarse\\':\\'fine\\'}"'),'rendered SVG must expose the pointer mode used to choose touch targets');\'(pointer: coarse)\').matches===true'));
  assert.ok(galaxy.includes('const touchTargetCoordinates=new Set()'));
  assert.ok(galaxy.includes('const touchTargetRadius=27/mapPixelsPerUnit'));
  assert.ok(galaxy.includes('Math.max(Math.abs(x-otherX),Math.abs(y-otherY))*mapPixelsPerUnit>=56'),'mobile hit-target bounding boxes must not overlap on either axis');
  assert.ok(galaxy.includes('galaxy-map-touch-target'));
  assert.ok(galaxy.includes('data-galaxy-jump='));
  assert.ok(galaxy.includes('data-system-coordinates='));
  assert.ok(galaxy.includes('function bindGalaxyMapNavigation()'));
  assert.ok(galaxy.includes("point.addEventListener('click',jumpToSystem)"));
  assert.ok(galaxy.includes("event.key==='Enter'||event.key===' '"));
  assert.ok(galaxy.includes("card.scrollIntoView({behavior:reduceMotion?'auto':'smooth'"));
  assert.ok(galaxy.includes("card.classList.add('is-map-target')"));
  assert.ok(galaxy.includes('bindGalaxyMapNavigation();'));
  assert.ok(galaxy.includes('role="button" tabindex="0" focusable="true"'));
  assert.ok(galaxy.includes('role="group" aria-label='));
  for(const selector of ['.galaxy-map-point--interactive','.galaxy-map-touch-target','.galaxy-map-touch-target:focus-visible','.galaxy-map-touch-hint','.system-card.is-map-target','@keyframes galaxy-map-target-pulse','prefers-reduced-motion:reduce']){
    assert.ok(css.includes(selector),'missing interactive galaxy navigation style: '+selector);
  }
  for(const key of ['galaxy.map.openAction','galaxy.map.openPoint','galaxy.map.touchHint']) assert.equal(i18n.split("'"+key+"':").length-1,2,'translation must exist in English and Turkish: '+key);
});

test('browser E2E validates and captures the scrolled galaxy map on desktop and mobile',()=>{
  assert.ok(browserE2E.includes('const captureGalaxyMapScreenshot = async (viewport)'));
  assert.ok(browserE2E.includes('svg?.dataset.pointerMode===mode'),'mobile map assertion must wait for a fresh pointer-mode render');
  assert.ok(browserE2E.includes('nearby galaxy map points'));
  assert.ok(browserE2E.includes('metrics.points < 1'));
  assert.ok(browserE2E.includes("captureGalaxyMapScreenshot('desktop')"));
  assert.ok(browserE2E.includes("captureGalaxyMapScreenshot('mobile')"));
  assert.ok(browserE2E.includes("capturePanelScreenshot(viewport, 'galaxy-map')"));
});

test('Haven Reach sector control atlas maps all nine sectors into a bilingual 3x3 grid',()=>{
  assert.ok(sectorsUi.includes('const SECTOR_ATLAS_LAYOUT=['));
  assert.ok(sectorsUi.includes('function sectorAtlasMarkup(sectors)'));
  assert.ok(sectorsUi.includes('sectorAtlasMarkup(sectors)+sectors.map'));
  assert.ok(sectorsUi.includes('function bindSectorAtlasNavigation()'));
  assert.ok(sectorsUi.includes('data-sector-jump='));
  assert.ok(sectorsUi.includes('class="card sector-detail-card" data-sector-detail='));
  assert.ok(sectorsUi.includes("button.addEventListener('click',jumpToSector)"));
  assert.ok(sectorsUi.includes('card.scrollIntoView({behavior:reduceMotion?\'auto\':\'smooth\''));
  assert.ok(sectorsUi.includes("card.classList.add('is-atlas-target')"));
  assert.ok(sectorsUi.includes('bindSectorAtlasNavigation();'));
  const sectorKeys=['haven-nw','haven-n','haven-ne','haven-w','haven-core','haven-e','haven-sw','haven-s','haven-se'];
  for(const key of sectorKeys) assert.ok(sectorsUi.includes("'"+key+"'"),'sector atlas is missing fixed sector: '+key);
  assert.ok(sectorsUi.includes("const status=sector.isControlledByMyAlliance?'mine':sector.controller_tag?'held':'open'"),'sector cells must reflect the current alliance controller');
  for(const marker of ['sector-atlas-cell--${status}','sector-atlas-position','sector-atlas-metrics','sector-atlas-legend']){
    assert.ok(sectorsUi.includes(marker),'missing sector atlas status/metadata markup: '+marker);
  }
  for(const selector of ['#sectorCards .sector-atlas-card','.sector-atlas-grid','.sector-atlas-cell--mine','.sector-atlas-cell--held','.sector-atlas-cell--open','.sector-atlas-legend','.sector-atlas-jump','.sector-detail-card.is-atlas-target','@keyframes sector-atlas-target-pulse','prefers-reduced-motion:reduce']){
    assert.ok(css.includes(selector),'missing sector atlas presentation style: '+selector);
  }
  for(const key of ['sectors.map.aria','sectors.map.colonies','sectors.map.kicker','sectors.map.leading','sectors.map.legend.held','sectors.map.legend.mine','sectors.map.legend.open','sectors.map.position.core','sectors.map.status.held','sectors.map.status.mine','sectors.map.status.open','sectors.map.summary','sectors.map.title','sectors.map.openAction','sectors.map.openNamed','sectors.map.unavailable','sectors.map.unclaimed']){
    assert.equal(i18n.split("'"+key+"':").length-1,2,'translation must exist in English and Turkish: '+key);
  }
});

test('resource, building and ship cards render their contextual artwork',()=>{
  for(const marker of ['resource-heading','resourceIcons[key]','buildingArtMarkup(key)',"shipArtMarkup(key,'card')",'colony-planet-art']){
    assert.ok(empire.includes(marker),'missing contextual icon rendering: '+marker);
  }
});