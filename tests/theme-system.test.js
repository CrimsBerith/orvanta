import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css=readFileSync(resolve(process.cwd(),'public/css/app.css'),'utf8');
const html=readFileSync(resolve(process.cwd(),'public/index.html'),'utf8');
const pwaManifest=JSON.parse(readFileSync(resolve(process.cwd(),'public/manifest.webmanifest'),'utf8'));
function token(name){
  // CSS cascades in source order, so the final declaration is the effective design token.
  const matches=[...css.matchAll(new RegExp('--'+name+':\\s*(#[0-9a-fA-F]{6})','g'))];
  assert.ok(matches.length,'missing six-digit theme token --'+name);
  return matches[matches.length-1][1];
}
function luminance(hex){
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
  return 0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2];
}
function contrast(a,b){
  const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
  return (values[0]+0.05)/(values[1]+0.05);
}

test('Obsidian Aurora defines the complete semantic palette and surface scale',()=>{
  for(const name of [
    'surface-base','surface-raised','surface-elevated','surface-floating',
    'border-subtle','border-default','border-strong',
    'text-primary','text-secondary','text-muted','text-disabled',
    'accent-primary','accent-primary-strong','accent-secondary','accent-violet','accent-economy',
    'state-success','state-warning','state-danger','state-info','text-disabled',
    'resource-metal','resource-nanite','resource-plasma','resource-data','resource-energy'
  ]) token(name);
  assert.match(css,/OBSIDIAn AURORA|OBSIDIAN AURORA/);
  assert.match(css,/radial-gradient\(ellipse at 14% -8%/);
  assert.match(css,/radial-gradient\(ellipse at 92% 18%/);
});

test('primary, secondary and muted text meet WCAG AA against every raised surface',()=>{
  const surfaces=['surface-base','surface-raised','surface-elevated','surface-floating'].map(token);
  for(const foreground of ['text-primary','text-secondary','text-muted']){
    for(const background of surfaces){
      assert.ok(contrast(token(foreground),background)>=4.5,foreground+' must meet 4.5:1 on '+background+'; got '+contrast(token(foreground),background).toFixed(2));
    }
  }
});

test('accent, economy, status and resource colors remain distinguishable on dark surfaces',()=>{
  const surfaces=['surface-base','surface-raised','surface-elevated','surface-floating'].map(token);
  const foregrounds=[
    'accent-primary','accent-primary-strong','accent-secondary','accent-violet','accent-economy',
    'state-success','state-warning','state-danger','state-info',
    'resource-metal','resource-nanite','resource-plasma','resource-data','resource-energy'
  ];
  for(const foreground of foregrounds){
    for(const background of surfaces){
      assert.ok(contrast(token(foreground),background)>=4.5,foreground+' must meet 4.5:1 on '+background+'; got '+contrast(token(foreground),background).toFixed(2));
    }
  }
});

test('the full interface uses the shared palette for controls, cards, navigation and focus',()=>{
  for(const selector of [
    'button:not(:disabled):hover','button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible',
    '.side,.panel','.card,.resource,.system-card,.planet-chip','.nav button.active,.nav button:hover',
    '.tag,.npc-badge','.toast.error,.load-error','.planet-hero','#resourceCards .resource'
  ]) assert.ok(css.includes(selector),'missing theme integration selector: '+selector);
  assert.match(css,/prefers-reduced-motion:reduce/);
});


test('browser chrome and installed PWA use the Obsidian Aurora base surface',()=>{
  const base=token('surface-base').toLowerCase();
  const themeColor=html.match(/<meta\s+name="theme-color"\s+content="(#[0-9a-fA-F]{6})"/i);
  assert.ok(themeColor,'index.html must define a six-digit theme-color');
  assert.equal(themeColor[1].toLowerCase(),base,'browser tab/status-bar color must match --surface-base');
  assert.equal(String(pwaManifest.theme_color).toLowerCase(),base,'PWA theme_color must match --surface-base');
  assert.equal(String(pwaManifest.background_color).toLowerCase(),base,'PWA launch background must match --surface-base');
});

test('disabled action buttons stay readable and coarse-pointer controls meet 44px sizing',()=>{
  const rules=css.slice(css.lastIndexOf('/* VO-011'));
  assert.match(rules,/button:disabled,\s*button:disabled:hover,\s*button:disabled:active\{/);
  assert.match(rules,/opacity:1!important/);
  assert.match(rules,/filter:none!important/);
  assert.match(rules,/background:var\(--surface-floating\)/);
  assert.match(rules,/color:var\(--text-disabled\)/);
  assert.match(rules,/@media\(pointer:coarse\)/);
  assert.match(rules,/button,input,select,textarea\{\s*min-height:44px!important/);
  assert.match(rules,/button\{\s*min-width:44px!important/);
  assert.ok(contrast(token('text-disabled'),token('surface-floating'))>=4.5,'disabled text must meet WCAG AA on the disabled surface');
});

test('Regolith (VO-015) is the effective matte theme and its fonts are self-hosted',()=>{
  assert.equal(token('surface-base').toLowerCase(),'#161c23','the last --surface-base is the Regolith basalt');
  assert.equal(token('accent-primary').toLowerCase(),'#a6cbe3','the last --accent-primary is Regolith ice');
  const layer=css.slice(css.indexOf('/* VO-015'));
  assert.match(layer,/text-shadow:none!important/,'matte surfaces carry no text glow');
  const fonts=[...layer.matchAll(/url\((\/fonts\/[a-z0-9-]+\.woff2)\)/g)].map((m)=>m[1]);
  assert.ok(fonts.length>=10,'Chakra Petch and IBM Plex Sans faces are declared');
  for(const font of new Set(fonts)) assert.ok(readFileSync(resolve(process.cwd(),'public'+font)).length>1000,font+' is in the repository');
  assert.ok(readFileSync(resolve(process.cwd(),'public/fonts/OFL-chakra-petch.txt'),'utf8').includes('Open Font License'));
  assert.ok(readFileSync(resolve(process.cwd(),'public/fonts/OFL-ibm-plex-sans.txt'),'utf8').includes('Open Font License'));
});
