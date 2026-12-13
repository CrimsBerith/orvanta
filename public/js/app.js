// ORVANTA client · Sign-in, empire creation, button wiring and start-up. Loaded last.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
async function afterAuth(){const me=await api('/api/me');state.user=me.user;try{state.empire=await api('/api/empire');state.wallet=await api('/api/wallet');showGame();renderEmpire();}catch(e){if(e.message.includes('Create your empire'))showEmpireChoice();else throw e} $('orbits').textContent=fmt(state.empire?.wallet?.balance||state.wallet?.wallet?.balance||0);}
$('registerBtn').onclick=async()=>{try{const r=await api('/api/auth/register',{method:'POST',body:JSON.stringify({email:$('regEmail').value,username:$('regUsername').value,password:$('regPassword').value})});state.user=r.user;showEmpireChoice();toast('Account created. Choose your homeworld.')}catch(e){toast(e.message,true)}};
$('loginBtn').onclick=async()=>{try{const r=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email:$('loginEmail').value,password:$('loginPassword').value})});state.user=r.user;await afterAuth();toast('Welcome back.')}catch(e){toast(e.message,true)}};
$('createEmpireBtn').onclick=async()=>{try{const result=await api('/api/empire',{method:'POST',body:JSON.stringify({name:$('empireName').value,planetType:$('planetType').value})});toast(`Empire founded on ${result.planet.planet_type}`);await afterAuth()}catch(e){toast(e.message,true)}};
$('logoutBtn').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST',body:'{}'})}finally{state.user=null;state.empire=null;showAuth()}};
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
$('nav').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)activateTab(b.dataset.tab)});
$('planetType').onchange=()=>{$('planetDescription').textContent=({terran:'Balanced development; houses 8% more people.',volcanic:'+10% metal; harsh to live on, houses 8% fewer people.',oceanic:'+10% data; 5% less metal.',glacial:'+10% plasma; costly to live on, houses 8% fewer people.',arid:'+10% nanites; population grows 5% slower.',exotic:'Research specialization; 5% less metal.'})[$('planetType').value]};
void (async()=>{try{await afterAuth()}catch{showAuth()}})();
setInterval(async()=>{if(state.user&&state.empire){try{await refresh()}catch(e){console.warn(e)}}},15000);
