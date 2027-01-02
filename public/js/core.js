// ORVANTA client · Shared state, DOM and API helpers, formatters, the selected planet and screen switching.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const state={user:null,empire:null,tab:'overview',catalog:null,wallet:null,galaxy:null,npcs:[],planetId:null};
const $=(id)=>document.getElementById(id);
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---- Numbers, durations and times, in the chosen language's format ----
function locale(){return currentLanguage==='tr'?'tr-TR':'en-US'}
const fmt=(n)=>Number(n||0).toLocaleString(locale(),{maximumFractionDigits:0});
function fmtDec(n,digits=2){return Number(n||0).toLocaleString(locale(),{minimumFractionDigits:digits,maximumFractionDigits:digits})}
function fmtPercent(share){return `${fmt(Math.round(Number(share||0)*100))}%`}
function fmtDuration(seconds){
  let s=Math.max(0,Math.round(Number(seconds)||0));
  if(s<60){return t('time.seconds','{s} s',{s});}
  const d=Math.floor(s/86400);s-=d*86400;
  const h=Math.floor(s/3600);s-=h*3600;
  const m=Math.floor(s/60);const sec=s-m*60;
  if(d){return h?t('time.daysHours','{d} d {h} h',{d,h}):t('time.days','{d} d',{d});}
  if(h){return m?t('time.hoursMinutes','{h} h {m} min',{h,m}):t('time.hours','{h} h',{h});}
  if(sec&&m<10){return t('time.minutesSeconds','{m} min {s} s',{m,s:sec});}
  return t('time.minutes','{m} min',{m});
}
function fmtClock(date){return date.toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'})}
function fmtDateTime(value){const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString(locale(),{dateStyle:'medium',timeStyle:'short'})}
// "in 3 h 12 min · 14:05", or "in 2 d 3 h · Dec 16, 14:05" when the moment is not today; "5 min ago" for the past.
function fmtWhenText(value,now=Date.now()){
  const d=new Date(value);
  if(Number.isNaN(d.getTime())){return '—';}
  const diff=Math.round((d.getTime()-now)/1000);
  const rel=Math.abs(diff)<5?t('time.now','now'):diff>0?t('time.in','in {duration}',{duration:fmtDuration(diff)}):t('time.ago','{duration} ago',{duration:fmtDuration(-diff)});
  const today=d.toDateString()===new Date(now).toDateString();
  const at=today?fmtClock(d):`${d.toLocaleDateString(locale(),{month:'short',day:'numeric'})}, ${fmtClock(d)}`;
  return `${rel} · ${at}`;
}
// A live countdown: the ticker below keeps its text current and refreshes the game when it reaches zero.
function whenHtml(value){
  const d=new Date(value);
  if(Number.isNaN(d.getTime())){return '—';}
  return `<time datetime="${esc(d.toISOString())}" data-countdown="${esc(d.toISOString())}" data-future="${d.getTime()>Date.now()?'1':'0'}" title="${esc(fmtDateTime(d))}">${esc(fmtWhenText(d))}</time>`;
}
function tickCountdowns(){
  if(document.hidden){return;}
  const now=Date.now();let due=false;
  document.querySelectorAll('[data-countdown]').forEach(el=>{
    const at=new Date(el.dataset.countdown).getTime();
    const text=fmtWhenText(el.dataset.countdown,now);
    if(el.textContent!==text){el.textContent=text;}
    if(el.dataset.future==='1'&&at<=now){due=true;}
    el.dataset.future=at>now?'1':'0';
  });
  if(due){scheduleRefresh();}
}
setInterval(tickCountdowns,1000);
let scheduledRefresh=null;
function scheduleRefresh(delay=1500){
  if(scheduledRefresh||!state.user||!state.empire){return;}
  scheduledRefresh=setTimeout(async()=>{scheduledRefresh=null;if(document.hidden||!state.user||!state.empire){return;}try{await refresh()}catch(e){console.warn(e)}},delay);
}

// ---- Resource and ship amounts ----
const RESOURCE_LABELS={metal:'metal',nanite:'nanites',plasma:'plasma',data:'data',energy:'energy'};
function unitName(key){
  if(Object.hasOwn(shipInfo,key)){return shipInfo[key];}
  if(Object.hasOwn(RESOURCE_LABELS,key)){return t('resource.'+key,RESOURCE_LABELS[key]);}
  return String(key).replaceAll('_',' ');
}
// {spark:3,falcon:1} -> "3 Spark · 1 Falcon"; nested groups get their name as a prefix. Replaces raw JSON in reports.
function fmtAmounts(values,empty=t('common.none','None')){
  if(values==null||values===''){return empty;}
  if(typeof values!=='object'){return fmt(values);}
  const parts=[];
  for(const [key,value] of Object.entries(values)){
    if(value&&typeof value==='object'){const inner=fmtAmounts(value,'');if(inner){parts.push(`${unitName(key)}: ${inner}`);}}
    else if(Number(value)>0){parts.push(`${fmt(value)} ${unitName(key)}`);}
  }
  return parts.join(' · ')||empty;
}

// ---- Server text and states in the chosen language ----
// The API answers errors as {error: CODE, message: English}. In English the server's own message is shown; in
// another language the code's translation (err.CODE) is, with the server message as the fallback for unknown codes.
function errorText(code,message,details){
  if(currentLanguage==='en'||!code||!hasText('err.'+code)){return message||code||'';}
  const vars={...(details&&typeof details==='object'?details:{})};
  let text=t('err.'+code,message,vars);
  if(details?.availableAt){text+=' '+t('err.availableAt','Available {when}.',{when:fmtWhenText(details.availableAt)});}
  if(details?.retryAfterSeconds){text+=' '+t('err.retryAfter','Try again in {duration}.',{duration:fmtDuration(details.retryAfterSeconds)});}
  return text;
}
// A status or tag word from the server (active, returning, attacker_won…), translated when the dictionary has it.
function statusText(status){const key=String(status??'');return t('status.'+key,key.replaceAll('_',' '));}
function statusTag(status){return statusText(status).toLocaleUpperCase(locale());}
// Names and texts that come from the server's catalogs (guide steps, tasks, chains, contracts…): by stable key
// when the payload has one, else by the English text; the server's English is the fallback.
function srv(key,english,vars){return serverText(key,english,vars)}
const resourceTitle=(key)=>t('resource.label.'+key,{metal:'Metal',nanite:'Nanites',plasma:'Plasma',data:'Data',energy:'Energy'}[key]||key);

// ---- Notices ----
function toast(message,error=false){
  const box=$('toast');
  $('toastText').textContent=message;
  box.className='toast'+(error?' error':'');
  clearTimeout(toast.timer);
  // Errors stay until dismissed or replaced, so they can be read; other notices fade after a few seconds.
  if(!error){toast.timer=setTimeout(()=>box.classList.add('hidden'),4000);}
}
function dismissToast(){clearTimeout(toast.timer);$('toast').classList.add('hidden');}
function log(message){const row=document.createElement('p');row.textContent=`${fmtClock(new Date())} · ${message}`;$('logItems').prepend(row)}
function emptyState(text){return `<p class="muted small">${esc(text)}</p>`}

// ---- API ----
const SESSION_ENDED=new Set(['AUTH_REQUIRED','SESSION_INVALID']);
// Pending idempotency keys survive a same-tab page reload, so a timed-out action
// cannot be sent with a fresh key before the browser learns whether the server committed it.
const PENDING_IDEMPOTENCY_STORAGE_KEY='orvanta.pending-idempotency.v1';
const pendingIdempotency=new Map();
let idempotencyStorageAvailable=true;
let idempotencyStorageWarningShown=false;
function reportIdempotencyStorageFailure(error){
  idempotencyStorageAvailable=false;
  if(!idempotencyStorageWarningShown&&typeof console!=='undefined'&&typeof console.warn==='function'){
    idempotencyStorageWarningShown=true;
    console.warn('Persistent retry keys are unavailable; retries remain protected only while this page stays open.',error);
  }
}
function newIdempotencyKey(){
  const cryptoApi=globalThis.crypto;
  if(!cryptoApi||typeof cryptoApi.getRandomValues!=='function'){
    throw new Error('Secure random number generation is required for safe moon-action retries.');
  }
  const bytes=new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  const token=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
  return `web-${token}`;
}
function persistPendingIdempotency(){
  if(!idempotencyStorageAvailable){return;}
  try{
    if(pendingIdempotency.size){sessionStorage.setItem(PENDING_IDEMPOTENCY_STORAGE_KEY,JSON.stringify([...pendingIdempotency.entries()].slice(-100)));}
    else{sessionStorage.removeItem(PENDING_IDEMPOTENCY_STORAGE_KEY);}
  }catch(error){reportIdempotencyStorageFailure(error);}
}
function restorePendingIdempotency(){
  if(!idempotencyStorageAvailable){return;}
  try{
    const saved=JSON.parse(sessionStorage.getItem(PENDING_IDEMPOTENCY_STORAGE_KEY)||'[]');
    if(!Array.isArray(saved)){return;}
    for(const entry of saved.slice(0,100)){
      if(Array.isArray(entry)&&entry.length===2&&typeof entry[0]==='string'&&entry[0].length<=4096
        &&typeof entry[1]==='string'&&/^[a-zA-Z0-9._:-]{8,120}$/.test(entry[1])){pendingIdempotency.set(entry[0],entry[1]);}
    }
  }catch(error){reportIdempotencyStorageFailure(error);}
}
restorePendingIdempotency();
function clearPendingIdempotency(){
  pendingIdempotency.clear();
  if(!idempotencyStorageAvailable){return;}
  try{sessionStorage.removeItem(PENDING_IDEMPOTENCY_STORAGE_KEY);}
  catch(error){reportIdempotencyStorageFailure(error);}
}
async function api(path,options={}){
  const {idempotent,...init}=options;
  const headers={'Content-Type':'application/json',...(init.headers||{})};
  let signature=null;
  if(idempotent){
    signature=`${init.method||'GET'} ${path} ${init.body||''}`;
    if(!pendingIdempotency.has(signature)){pendingIdempotency.set(signature,newIdempotencyKey());persistPendingIdempotency();}
    headers['Idempotency-Key']=pendingIdempotency.get(signature);
  }
  let res;
  try{res=await fetch(path,{credentials:'same-origin',...init,headers});}
  catch{
    const error=new Error(t('error.network','The server could not be reached. Check your connection and try again.'));
    error.code='NETWORK_ERROR';error.status=0;throw error;
  }
  const data=await res.json().catch(()=>({}));
  if(!res.ok){
    const error=new Error(errorText(data.error,data.message||data.error||`HTTP ${res.status}`,data.details));
    error.code=data.error||`HTTP_${res.status}`;error.status=res.status;error.details=data.details;
    if(res.status===401&&SESSION_ENDED.has(error.code)){sessionEnded();}
    throw error;
  }
  if(signature){pendingIdempotency.delete(signature);persistPendingIdempotency();}
  return data;
}
function sessionEnded(){
  const wasSignedIn=Boolean(state.user);
  state.user=null;state.empire=null;state.wallet=null;state.planetId=null;
  clearPendingIdempotency();
  showAuth();
  if(wasSignedIn){toast(t('auth.sessionEnded','Your session has ended. Please sign in again.'),true);}
}
// A section that failed to load shows the reason and a retry button instead of a permanent "Loading…".
function loadFailed(target,error,retry){
  const el=typeof target==='string'?$(target):target;
  if(!el||SESSION_ENDED.has(error?.code)){return;}
  el.innerHTML=`<div class="load-error" role="alert"><span class="danger small">${esc(t('load.failed','Could not load this: {message}',{message:error?.message||''}))}</span> <button type="button" data-retry-load>${esc(t('load.retry','Try again'))}</button></div>`;
  el.querySelector('[data-retry-load]').onclick=()=>retry();
}

// ---- Buttons and forms ----
// Every button with an onclick handler is disabled while its handler (and the request it makes) runs, so a
// double click cannot send an action twice. Buttons whose enabled state the game sets use lockButton().
document.addEventListener('click',event=>{
  const button=event.target.closest?.('button');
  if(!button||typeof button.onclick!=='function'){return;}
  event.stopImmediatePropagation();
  if(button.dataset.busy==='1'){return;}
  const handler=button.onclick;
  const wasDisabled=button.disabled;
  button.dataset.busy='1';button.disabled=true;button.setAttribute('aria-busy','true');
  let result;
  try{result=handler.call(button,event);}catch(error){console.warn(error);}
  Promise.resolve(result).catch(error=>console.warn(error)).finally(()=>{
    delete button.dataset.busy;button.removeAttribute('aria-busy');
    button.disabled='locked' in button.dataset?button.dataset.locked==='1':wasDisabled;
  });
},true);
function lockButton(button,locked){if(!button){return;}button.dataset.locked=locked?'1':'0';if(button.dataset.busy!=='1'){button.disabled=Boolean(locked);}}
// Inputs the player has changed are marked, so that a refresh redraws the screen without wiping them.
for(const type of ['input','change']){document.addEventListener(type,event=>{if(event.target.matches?.('input,select,textarea')){event.target.dataset.touched='1';}},true);}
function setHtmlKeepingInputs(el,html){
  if(!el){return;}
  const saved=new Map();
  el.querySelectorAll('input,select,textarea').forEach(input=>{if(input.id&&input.dataset.touched==='1'){saved.set(input.id,input.type==='checkbox'?input.checked:input.value);}});
  const focused=document.activeElement&&el.contains(document.activeElement)?document.activeElement.id:'';
  el.innerHTML=html;
  saved.forEach((value,id)=>{
    const input=document.getElementById(id);
    if(!input||!el.contains(input)||input.disabled){return;}
    if(input.type==='checkbox'){input.checked=value;}
    else if(input.tagName==='SELECT'){if([...input.options].some(o=>o.value===value&&!o.disabled)){input.value=value;}else{return;}}
    else{input.value=value;}
    input.dataset.touched='1';
  });
  if(focused){document.getElementById(focused)?.focus();}
}
// Replaces a select's options and keeps the chosen one when it is still offered.
function setOptions(select,html){
  if(!select){return;}
  const previous=select.value;
  select.innerHTML=html;
  if(previous&&[...select.options].some(o=>o.value===previous&&!o.disabled)){select.value=previous;}
}
function setFieldValue(input,value){if(input&&input.dataset.touched!=='1'){input.value=value;}}
function clearTouched(root){root?.querySelectorAll?.('[data-touched]').forEach(input=>{delete input.dataset.touched;});}
// Asks before a launch that sends a large share of a planet's ships.
function confirmLargeLaunch(ships,available){
  const total=Object.values(ships||{}).reduce((sum,n)=>sum+Number(n||0),0);
  const have=Object.values(available||{}).reduce((sum,n)=>sum+Number(n||0),0);
  const share=have>0?total/have:0;
  if(total<50&&!(total>=10&&share>=0.75)){return true;}
  return confirm(t('confirm.largeLaunch','Send {count} ships ({share} of the ships at {planet})? They are away until the mission returns.',{count:fmt(total),share:fmtPercent(share),planet:currentPlanet()?.name||''}));
}
function shipsAt(planet){return Object.fromEntries((planet?.ships||[]).map(s=>[s.ship_key,Number(s.quantity)]))}

// ---- Planets: the player picks which planet the screens show and act from ----
function planetList(){return state.empire?.planets||[]}
function home(){return planetList().find(p=>p.id===state.empire?.empire?.home_planet_id)||planetList()[0]}
function currentPlanet(){return planetList().find(p=>p.id===state.planetId)||home()}
function isHomePlanet(p){return Boolean(p)&&(p.isHome||p.id===state.empire?.empire?.home_planet_id)}
function planetLabel(p){return p?`${p.name} (${p.system_x}:${p.system_y}:${p.planet_slot})`:''}
function claimLabel(){return t('claim.toPlanet','Claim to {planet}',{planet:currentPlanet()?.name||t('planet.selected','selected planet')})}
function restorePlanetChoice(){
  if(state.planetId&&planetList().some(p=>p.id===state.planetId)){return;}
  let saved=null;try{saved=localStorage.getItem('orvanta.planet')}catch{}
  state.planetId=planetList().some(p=>p.id===saved)?saved:home()?.id||null;
}
function renderPlanetSelect(){
  const select=$('planetSelect');
  if(!select){return;}
  restorePlanetChoice();
  select.innerHTML=planetList().map(p=>`<option value="${esc(p.id)}">${esc(planetLabel(p))}${isHomePlanet(p)?` · ${esc(t('planet.home','home'))}`:''}</option>`).join('');
  select.value=state.planetId||'';
  select.disabled=planetList().length<2;
}
function selectPlanet(id){
  if(!planetList().some(p=>p.id===id)){return;}
  state.planetId=id;
  try{localStorage.setItem('orvanta.planet',id)}catch{}
  renderPlanetSelect();renderEmpire();void renderActiveTab();
}

// ---- Screens ----
function showAuth(){ $('authView').classList.remove('hidden');$('createEmpireView').classList.add('hidden');$('gameView').classList.add('hidden');$('logoutBtn').classList.add('hidden');$('userBadge').textContent=t('top.notSignedIn','Not signed in');}
function showEmpireChoice(){ $('authView').classList.add('hidden');$('createEmpireView').classList.remove('hidden');$('gameView').classList.add('hidden');$('logoutBtn').classList.remove('hidden');$('userBadge').textContent=state.user.username; }
function showGame(){ $('authView').classList.add('hidden');$('createEmpireView').classList.add('hidden');$('gameView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('userBadge').textContent=state.user.username; }
const TAB_RENDERERS={
  store:()=>renderStore(),galaxy:()=>renderGalaxy(),community:()=>renderCommunity(),combat:()=>renderCombat(),
  'npc-contracts':()=>renderNpcContracts(),pirates:()=>renderPirates(),trade:()=>renderTrade(),diplomacy:()=>renderDiplomacy(),
  science:()=>renderScience(),defense:()=>renderDefense(),wreckage:()=>renderWreckage(),sectors:()=>renderSectors(),
  explore:()=>Promise.all([renderExpeditionRewardClaims(),renderChains()])
};
async function renderActiveTab(){const render=TAB_RENDERERS[state.tab];if(render){await render();}}
function activateTab(tab){
  state.tab=tab;
  document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===tab;b.classList.toggle('active',active);if(active){b.setAttribute('aria-current','page');}else{b.removeAttribute('aria-current');}});
  document.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==tab));
  void renderActiveTab();
}
