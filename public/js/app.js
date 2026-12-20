// ORVANTA client · Sign-in, empire creation, button wiring, polling and start-up. Loaded last.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const NO_EMPIRE=new Set(['EMPIRE_NOT_FOUND','EMPIRE_REQUIRED']);
async function afterAuth(){
  const me=await api('/api/me');state.user=me.user;
  try{
    state.empire=await api('/api/empire');
    state.wallet={wallet:state.empire.wallet};
    state.planetId=null;restorePlanetChoice();
    showGame();renderPlanetSelect();renderEmpire();
    activateTab(state.tab);
  }catch(e){
    if(NO_EMPIRE.has(e.code)){showEmpireChoice();}else{throw e;}
  }
  $('orbits').textContent=fmt(state.empire?.wallet?.balance||0);
}
$('registerBtn').onclick=async()=>{try{const r=await api('/api/auth/register',{method:'POST',body:JSON.stringify({email:$('regEmail').value,username:$('regUsername').value,password:$('regPassword').value})});state.user=r.user;showEmpireChoice();toast(t('auth.created','Account created. Choose your homeworld.'))}catch(e){toast(e.message,true)}};
$('loginBtn').onclick=async()=>{try{const r=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email:$('loginEmail').value,password:$('loginPassword').value})});state.user=r.user;await afterAuth();toast(t('auth.welcomeBack','Welcome back.'))}catch(e){toast(e.message,true)}};
$('createEmpireBtn').onclick=async()=>{try{const result=await api('/api/empire',{method:'POST',body:JSON.stringify({name:$('empireName').value,planetType:$('planetType').value})});toast(t('create.founded','Empire founded on {type}',{type:planetTypeName(result.planet.planet_type)}));await afterAuth()}catch(e){toast(e.message,true)}};
$('logoutBtn').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'})}catch{}finally{state.user=null;state.empire=null;state.wallet=null;state.planetId=null;showAuth()}};
$('sendExpeditionBtn').onclick=sendExpedition;
$('refreshGalaxyBtn').onclick=renderGalaxy;
$('refreshCombatBtn').onclick=renderCombat;
$('refreshNpcContractsBtn').onclick=renderNpcContracts;
$('refreshDefenseBtn').onclick=renderDefense;
$('refreshWreckageBtn').onclick=renderWreckage;
$('refreshSectorsBtn').onclick=renderSectors;
$('launchSectorOperationBtn').onclick=launchSectorOperation;
$('createMegaProjectBtn').onclick=createMegaProject;
$('seasonRankCategory').onchange=renderSectors;
$('deploySupportBtn').onclick=deployAllianceSupport;
$('launchAttackBtn').onclick=launchPvpAttack;
$('fleetTemplateSelect').onchange=applyFleetTemplate;
$('saveFleetTemplateBtn').onclick=saveFleetTemplate;
$('deleteFleetTemplateBtn').onclick=deleteFleetTemplate;
$('peaceToggleBtn').onclick=togglePeaceMode;
$('toastClose').onclick=dismissToast;
$('planetSelect').onchange=()=>selectPlanet($('planetSelect').value);
$('nav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){activateTab(b.dataset.tab);}});
const PLANET_TYPE_TEXT={terran:'Balanced development; houses 8% more people.',volcanic:'+10% metal; harsh to live on, houses 8% fewer people.',oceanic:'+10% data; 5% less metal.',glacial:'+10% plasma; costly to live on, houses 8% fewer people.',arid:'+10% nanites; population grows 5% slower.',exotic:'Research specialization; 5% less metal.'};
function showPlanetTypeText(){
  const key=$('planetType').value;
  if(PLANET_TYPE_TEXT[key]){$('planetDescription').textContent=t('planetType.'+key+'.desc',PLANET_TYPE_TEXT[key]);}
  const safeKey=Object.hasOwn(PLANET_TYPE_TEXT,key)?key:'terran';
  const image=$('planetPreviewImage');
  if(image){image.src='/icons/planet-'+safeKey+'.svg';image.dataset.planetType=safeKey;}
  const title=$('planetPreviewName');
  if(title){title.textContent=typeof planetTypeName==='function'?planetTypeName(safeKey):safeKey;}
}
$('planetType').onchange=showPlanetTypeText;
showPlanetTypeText();
// Called by i18n.js after a language change: numbers, dates and labels drawn by scripts follow the new language.
function onLanguageChanged(){if(state.user&&state.empire){renderPlanetSelect();renderEmpire();void renderActiveTab();}else if(!state.user){showAuth();}else if($('planetDescription').dataset.tInitDone||$('planetType').dataset.touched){showPlanetTypeText();}}
void (async()=>{try{await afterAuth()}catch{showAuth()}})();

// Polling: every 15 s while the page is visible. A hidden tab does not poll; it refreshes as soon as it is shown again.
const POLL_MS=15000;
let lastRefreshAt=Date.now();
async function pollOnce(){
  if(document.hidden||!state.user||!state.empire){return;}
  try{await refresh();lastRefreshAt=Date.now();}catch(e){console.warn(e);}
}
setInterval(()=>{if(Date.now()-lastRefreshAt>=POLL_MS-500){void pollOnce();}},POLL_MS);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastRefreshAt>3000){void pollOnce();}});
