// ORVANTA client · Shared state, DOM and API helpers, and screen switching.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const state={user:null,empire:null,tab:'overview',catalog:null,wallet:null,galaxy:null,npcs:[]};
const $=(id)=>document.getElementById(id);
const fmt=(n)=>Number(n||0).toLocaleString('en-US');
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(message,error=false){const t=$('toast');t.textContent=message;t.className='toast'+(error?' error':'');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.add('hidden'),3600)}
function log(message){const row=document.createElement('p');row.textContent=`${new Date().toLocaleTimeString()} · ${message}`;$('logItems').prepend(row)}
async function api(path,options={}){const res=await fetch(path,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const data=await res.json().catch(()=>({}));if(!res.ok){throw new Error(data.message||data.error||`HTTP ${res.status}`);}return data}
function showAuth(){ $('authView').classList.remove('hidden');$('createEmpireView').classList.add('hidden');$('gameView').classList.add('hidden');$('logoutBtn').classList.add('hidden');$('userBadge').textContent='Not signed in';}
function showEmpireChoice(){ $('authView').classList.add('hidden');$('createEmpireView').classList.remove('hidden');$('gameView').classList.add('hidden');$('logoutBtn').classList.remove('hidden');$('userBadge').textContent=state.user.username; }
function showGame(){ $('authView').classList.add('hidden');$('createEmpireView').classList.add('hidden');$('gameView').classList.remove('hidden');$('logoutBtn').classList.remove('hidden');$('userBadge').textContent=state.user.username; }
function activateTab(tab){state.tab=tab;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));document.querySelectorAll('[data-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.panel!==tab));if(tab==='store'){void renderStore();}if(tab==='galaxy'){void renderGalaxy();}if(tab==='community'){void renderCommunity();}if(tab==='combat'){void renderCombat();}if(tab==='npc-contracts'){void renderNpcContracts();}if(tab==='pirates'){void renderPirates();}if(tab==='defense'){void renderDefense();}if(tab==='wreckage'){void renderWreckage();}if(tab==='sectors'){void renderSectors();}if(tab==='explore'){void renderExpeditionRewardClaims();void renderChains();}}
