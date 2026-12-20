import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css=readFileSync(resolve(process.cwd(),'public/css/app.css'),'utf8');
function token(name){
  const match=css.match(new RegExp('--'+name+':\\s*(#[0-9a-fA-F]{6})'));
  assert.ok(match,'missing six-digit theme token --'+name);
  return match[1];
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
    'state-success','state-warning','state-danger','state-info',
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