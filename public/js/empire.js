// ORVANTA client · Overview, buildings, research, fleet and colonies: the empire screens and their actions.
// Every screen here shows the selected planet (core.js currentPlanet()) and every action is sent from it.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const buildingInfo={deep_bore:['Deep Bore','Metal output'],nanite_hive:['Nanite Hive','Nanite output'],star_siphon:['Star Siphon','Plasma output'],energy_core:['Energy Core','Energy production'],codex:['Codex','Unlocks research'],slipway:['Slipway','Ship production'],memory_core:['Memory Core','Data production'],storage_sphere:['Storage Sphere','Storage for every resource'],orbital_ring:['Orbital Ring','Orbital operations']};
const researchInfo={alloy_science:'Alloy Science',plasma_containment:'Plasma Containment',quantum_mind:'Quantum Mind',drydock_doctrine:'Drydock Doctrine',star_atlas:'Star Atlas',far_listening:'Far Listening',overseer_ai:'Overseer AI'};
const researchBranches=[['Industry','builders',{alloy_science:'+2% metal and 1% faster building per level',plasma_containment:'+2% plasma per level, 4% less expedition fuel'}],['Quantum','researchers',{quantum_mind:'5% faster research and +2% data per level'}],['Military','raiders',{drydock_doctrine:'Ships build 3% faster per level'}],['Exploration','explorers',{star_atlas:'Expeditions return 3% sooner per level',far_listening:'Expeditions bring back 4% more per level'}],['Artificial Intelligence','idle players',{overseer_ai:'+1% to every resource per level'}]];
const shipInfo={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer',seed_ark:'Seed Ark'};
const shipRoles={spark:'Scout · light and cheap',falcon:'Skirmisher · hits Lances 50% harder',lance:'Breaker · hits Bastions 50% harder',bastion:'Line ship · hits Falcons 50% harder',wayfarer:'Hauler · salvages wreckage',seed_ark:'Founds a colony'};
const colonyRoles={mining:'Mining · more metal and nanites',research:'Research · much more data',shipyard:'Shipyard · ships build 25% faster',trade:'Trade · a little more of everything'};
function buildingName(key){return buildingInfo[key]?.[0]||String(key).replaceAll('_',' ')}

function renderColonies(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p||!$('colonyPanel')){return;}
  const r=e.colonyRights||{used:0,total:1};
  const colonies=planetList().filter(x=>!isHomePlanet(x));
  const roleOptions=(sel)=>Object.entries(colonyRoles).map(([k,v])=>`<option value="${k}" ${k===sel?'selected':''}>${esc(v)}</option>`).join('');
  const list=colonies.map(c=>{
    const role=c.pending_role
      ?`<div class="small">${esc(t('colony.roleChanging','Changing to {role}',{role:c.pending_role}))} · ${whenHtml(c.role_change_at)}</div>`
      :`<div class="row"><select aria-label="${esc(t('colony.newRoleFor','New role for {name}',{name:c.name}))}" id="colony-role-${esc(c.id)}" data-role-select="${esc(c.id)}">${roleOptions(c.colony_role)}</select><button data-role-set="${esc(c.id)}" aria-label="${esc(t('colony.changeRoleOf','Change the role of {name}',{name:c.name}))}">${esc(t('colony.changeRole','Change role'))}</button></div>`;
    const pick=c.id===p.id?`<span class="tag">${esc(t('planet.shown','SHOWN'))}</span>`:`<button data-select-planet="${esc(c.id)}" aria-label="${esc(t('planet.showNamed','Show {name}',{name:c.name}))}">${esc(t('planet.show','Show'))}</button>`;
    return `<div class="card"><div class="row"><h3>${esc(c.name)}</h3><span class="tag">${esc((c.colony_role||'').toUpperCase())}</span></div><div class="row"><span class="muted small">${c.system_x}:${c.system_y}:${c.planet_slot} · ${esc(c.planet_type)}</span>${pick}</div>${role}</div>`;
  }).join('');
  const flights=(e.colonyMissions||[]).filter(m=>m.status==='outbound').map(m=>`<div class="row"><span>${esc(t('colony.arkTo','Seed Ark → {coords} · {name}',{coords:`${m.system_x}:${m.system_y}:${m.planet_slot}`,name:m.name}))}</span><span class="small muted">${esc(t('colony.arrives','Arrives'))} ${whenHtml(m.arrives_at)}</span></div>`).join('');
  const arks=Number((p.ships||[]).find(s=>s.ship_key==='seed_ark')?.quantity||0);
  setHtmlKeepingInputs($('colonyPanel'),`<div class="small muted">${esc(t('colony.rights','{used} / {total} colony rights used · {arks} Seed Ark at {planet}',{used:r.used,total:r.total,arks:fmt(arks),planet:p.name}))}</div>${list}${flights}<div class="grid2"><div><label for="colonyX">${esc(t('colony.systemX','System X'))}</label><input id="colonyX" type="number" value="${p.system_x}"></div><div><label for="colonyY">${esc(t('colony.systemY','System Y'))}</label><input id="colonyY" type="number" value="${p.system_y}"></div><div><label for="colonySlot">${esc(t('colony.slot','Slot (1–8)'))}</label><input id="colonySlot" type="number" min="1" max="8" value="1"></div><div><label for="colonyName">${esc(t('colony.name','Colony name'))}</label><input id="colonyName" maxlength="32" value="${esc(home()?.name.replace(/ Prime$/,'')||p.name)} ${esc(romanColony(colonies.length+2))}"></div><div><label for="colonyRole">${esc(t('colony.role','Role'))}</label><select id="colonyRole">${roleOptions('mining')}</select></div></div><button id="launchColonyBtn" ${arks<1||r.used>=r.total?'disabled':''}>${esc(t('colony.launch','Launch Seed Ark from {planet}',{planet:p.name}))}</button>`);
  $('launchColonyBtn').onclick=launchColony;
  document.querySelectorAll('[data-role-set]').forEach(b=>{b.onclick=()=>changeRole(b.dataset.roleSet,document.querySelector(`[data-role-select="${CSS.escape(b.dataset.roleSet)}"]`).value);});
  document.querySelectorAll('#colonyPanel [data-select-planet]').forEach(b=>{b.onclick=()=>selectPlanet(b.dataset.selectPlanet);});
}
function romanColony(n){return ['I','II','III','IV','V','VI','VII','VIII','IX','X'][n-1]||String(n)}
async function launchColony(){try{const p=currentPlanet();const r=await api('/api/colonies',{method:'POST',body:JSON.stringify({originPlanetId:p.id,systemX:Number($('colonyX').value),systemY:Number($('colonyY').value),slot:Number($('colonySlot').value),name:$('colonyName').value,role:$('colonyRole').value})});toast(t('colony.launched','Seed Ark launched · arrives in {duration}',{duration:fmtDuration(r.flightSeconds)}));clearTouched($('colonyPanel'));await refresh()}catch(e){toast(e.message,true)}}
async function changeRole(planetId,role){try{const r=await api(`/api/planets/${planetId}/role`,{method:'POST',body:JSON.stringify({role})});toast(t('colony.roleChangesIn','Role changes in {duration}',{duration:fmtDuration(r.changeSeconds)}));await refresh()}catch(e){toast(e.message,true)}}

const unlockNames={second_build_line:'A second build line',second_colony_right:'A second colony right',extra_fleet_slot:'One more combat fleet',five_queue_slots:'Five construction queue slots'};
const pathNames={combat:'Combat',build:'Building',quest:'Quests',trade:'Trade',diplomacy:'Diplomacy',science:'Science'};
function renderEmpireLevel(){const g=state.empire?.empireProgress;if(!g){$('empireLevel').innerHTML='';return}const maxed=g.nextLevelXp==null;const span=maxed?1:Math.max(1,g.nextLevelXp-g.levelStartXp);const into=Math.max(0,g.xp-g.levelStartXp);$('empireLevel').innerHTML=`<div class="row"><h2>Empire Level ${g.level}</h2><span class="tag">${fmt(g.xp)} points</span></div><progress max="${span}" value="${maxed?span:into}" style="width:100%" aria-label="Progress to the next Empire Level"></progress><div class="small muted">${maxed?'Highest level reached':`${fmt(Math.max(0,g.nextLevelXp-g.xp))} points to level ${g.level+1}`} · ${Object.entries(pathNames).map(([k,v])=>`${v} ${fmt(g.byPath?.[k]||0)}`).join(' · ')}</div><div class="small" style="margin-top:6px">${g.next?`Next unlock at level ${g.next.level}: ${esc(unlockNames[g.next.key]||g.next.label)}`:'Every unlock is open.'}</div><div class="small muted">Fighting, building, quests, trade, diplomacy and science all fill the same level.</div>`}
const resourceNames={metal:'metal',nanite:'nanites',plasma:'plasma',data:'data'};
function awayText(m){return fmtDuration(Number(m||0)*60)}
function renderReturnReport(){const r=state.empire?.returnReport,box=$('returnReport');if(!r?.show){box.style.display='none';box.innerHTML='';return}const change=Object.entries(r.resources||{}).map(([k,v])=>`${v>0?'+':''}${fmt(v)} ${resourceNames[k]||k}`).join(' · ');box.style.display='';box.innerHTML=`<div class="row"><h2>While you were away</h2><span class="tag">${esc(awayText(r.awayMinutes))}</span></div>${change?`<div class="small">Your planets: ${esc(change)}</div>`:''}${r.lines.map(l=>`<div class="small" data-report-kind="${esc(l.kind)}">${esc(l.text)}</div>`).join('')}<div class="row" style="margin-top:8px"><span></span><button id="returnReportSeenBtn">Got it</button></div>`;$('returnReportSeenBtn').onclick=acknowledgeReturnReport}
async function acknowledgeReturnReport(){try{await api('/api/return-report/seen',{method:'POST',body:'{}'});await refresh()}catch(e){toast(e.message,true)}}

const taskKindNames={build:'Building',fleet:'Fleet',explore:'Exploration',trade:'Trade',diplomacy:'Diplomacy',science:'Science'};
function renderTaskBoard(){
  const b=state.empire?.taskBoard;
  if(!b){$('taskBoard').innerHTML='';return;}
  const next=b.nextTaskAt?` ${esc(t('tasks.nextTask','Next task'))} ${whenHtml(b.nextTaskAt)}.`:'';
  const guide=guideCard(b.guide);
  const tasks=b.tasks.map(task=>`<div class="row"><span>${task.taster?'<span class="tag">NEW PATH</span> ':''}${esc(task.title)}<span class="small muted"> · ${esc(taskKindNames[task.kind]||task.kind)} · ${fmt(task.progress)} / ${fmt(task.target)} · ${esc(t('tasks.reward','reward {hours} h of output',{hours:task.rewardHours}))}</span></span><button data-claim-task="${esc(task.id)}" aria-label="${esc(t('tasks.claimNamed','Claim task: {title}',{title:task.title}))}" ${task.ready?'':'disabled'}>${task.ready?esc(t('common.claim','Claim')):esc(t('common.inProgress','In progress'))}</button></div>`).join('');
  const empty=!tasks&&!guide?emptyState(t('tasks.empty','No tasks right now. New tasks arrive over time; nothing here expires.')):'';
  $('taskBoard').innerHTML=`<div class="row"><h2>${esc(t('tasks.title','Task board'))}</h2><span class="tag">${b.tasks.length} / ${b.max}</span></div><p class="muted small">${esc(t('tasks.intro','Tasks wait here until you finish them. Nothing expires and there is no daily streak.'))}${next} ${esc(t('tasks.rewardsTo','Rewards go to {planet}.',{planet:currentPlanet()?.name||''}))}</p>`+guide+tasks+empty;
  document.querySelectorAll('[data-claim-task]').forEach(btn=>{btn.onclick=()=>claimTask(btn.dataset.claimTask,currentPlanet()?.id);});
  const gc=$('guideClaimBtn');if(gc){gc.onclick=()=>claimGuideStep(currentPlanet()?.id);}
  const gs=$('guideSkipBtn');if(gs){gs.onclick=skipGuide;}
}
function guideCard(g){if(!g||g.status!=='open'||!g.current){return'';}const c=g.current,r=c.reward;return`<div class="panel" id="guideCard" style="margin:8px 0"><div class="row"><b>First steps · ${g.step+1} / ${g.total}</b><button id="guideSkipBtn">Skip guide</button></div><div>${esc(c.title)}</div><div class="small muted">${esc(c.hint)}</div><div class="row"><span class="small">${fmt(c.progress)} / ${fmt(c.target)} · reward ${fmt(r.metal)} metal, ${fmt(r.nanite)} nanites, ${fmt(r.plasma)} plasma${r.data?`, ${fmt(r.data)} data`:''}</span><button id="guideClaimBtn" ${c.ready?'':'disabled'}>${c.ready?esc(t('common.claim','Claim')):esc(t('common.inProgress','In progress'))}</button></div></div>`}
function rewardText(reward){return t('reward.basic','{metal} metal, {nanite} nanites, {plasma} plasma',{metal:fmt(reward?.metal),nanite:fmt(reward?.nanite),plasma:fmt(reward?.plasma)})}
async function claimGuideStep(planetId){try{const r=await api('/api/guide/claim',{method:'POST',body:JSON.stringify({planetId})});toast(t('guide.reward','Guide reward: {reward}',{reward:rewardText(r.reward)}));await refresh()}catch(e){toast(e.message,true)}}
async function skipGuide(){try{await api('/api/guide/skip',{method:'POST',body:'{}'});toast(t('guide.skipped','Guide skipped'));await refresh()}catch(e){toast(e.message,true)}}
async function claimTask(taskId,planetId){try{const r=await api(`/api/tasks/${taskId}/claim`,{method:'POST',body:JSON.stringify({planetId})});toast(t('tasks.rewardToast','Task reward: {reward}',{reward:rewardText(r.reward)}));await refresh()}catch(e){toast(e.message,true)}}
function upkeepText(u){if(!u?.active){return'';}const parts=[];if(u.shipPlasma>0){parts.push(`ships ${fmt(u.shipPlasma)} plasma/h`);}if(u.adminShare>0){parts.push(`colony administration ${Math.round(u.adminShare*100)}%`);}return parts.length?` · Upkeep: ${parts.join(', ')}`:''}

function renderEmpire(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const rates=p.production?.netRatesPerHour||p.production?.ratesPerHour||{};
  $('planetKind').textContent=isHomePlanet(p)?t('planet.homeworld','HOMEWORLD'):t('planet.colonyRole','COLONY · {role}',{role:String(p.colony_role||'').toUpperCase()});
  $('planetName').innerHTML='<span class="planet-dot"></span>'+esc(p.name);
  const pop=p.production?.population;
  $('planetMeta').textContent=`${t('planet.coordinates','Coordinates')} ${p.system_x}:${p.system_y}:${p.planet_slot} · ${t('planet.population','Population')} ${fmt(p.population)}${pop?` / ${fmt(pop.cap)} · workforce +${((pop.workforce-1)*100).toFixed(1)}% output`:''}${upkeepText(p.production?.upkeep)}`;
  $('planetTypeBadge').textContent=p.planet_type.toUpperCase();
  $('orbits').textContent=fmt(e.wallet?.balance);
  const resources=[['metal','Metal'],['nanite','Nanites'],['plasma','Plasma'],['data','Data'],['energy_balance','Energy balance']];
  $('resourceCards').innerHTML=resources.map(([key,label])=>`<div class="resource"><span>${esc(t('resource.label.'+key,label))}</span><b>${fmt(p[key])}</b><div class="muted small">${key==='energy_balance'?esc(t('resource.energyBalance','Production − demand')):esc(t('resource.perHour','{amount} / hour',{amount:fmt(rates[key]||0)}))}</div></div>`).join('');
  renderBuildQueue(p);renderReturnReport();renderEmpireLevel();renderTaskBoard();
  const rj=e.activeResearchJob;
  $('researchStatus').innerHTML=rj?`${esc(researchInfo[rj.technology_key]||rj.technology_key)} → L${rj.target_level}<div class="small muted">${esc(t('common.completes','Completes'))} ${whenHtml(rj.completes_at)}</div>`:esc(t('research.none','No active research.'));
  const ex=e.expeditions||[];
  $('expeditionList').innerHTML=ex.slice(0,4).map(x=>`<div class="row"><span>${esc(x.mission_type)} · ${esc(x.destination_code)}${x.status==='active'&&x.completes_at?` <span class="small muted">· ${esc(t('expedition.returns','returns'))} ${whenHtml(x.completes_at)}</span>`:''}</span><span class="tag">${esc(x.status)}</span></div>${x.outcome?`<div class="muted small">${esc(x.outcome.narrative||'')}</div>`:''}`).join('')||esc(t('expedition.none','No expeditions yet.'));
  renderStorageHint();renderEnergyGrid();renderBuildingCards();renderResearchCards();renderFleet();renderColonies();renderPlanetNames();
  void renderNpcInbox();
}
// Static labels that name the planet actions are sent from.
function renderPlanetNames(){
  const name=currentPlanet()?.name||'';
  document.querySelectorAll('[data-planet-name]').forEach(el=>{el.textContent=name;});
}

const gridNames={deep_bore:'Deep Bore',nanite_hive:'Nanite Hive',star_siphon:'Star Siphon',memory_core:'Memory Core'};
function renderEnergyGrid(){
  const p=currentPlanet();const prod=p?.production;
  if(!prod?.energyPriority){$('energyGrid').innerHTML='';return;}
  const order=prod.energyPriority,stopped=new Set(prod.stoppedBuildings||[]);
  $('energyGrid').innerHTML=`<div class="row"><b>${esc(t('energy.title','Energy grid'))}</b><span class="muted">${esc(t('energy.used','{used} / {total} used · top runs first',{used:fmt(prod.energyUsed),total:fmt(prod.energyProduction)}))}</span></div>`+order.map((key,i)=>`<div class="row"><span>${i+1}. ${esc(gridNames[key]||key)}${stopped.has(key)?` <span class="tag">${esc(t('energy.stopped','Stopped: not enough energy'))}</span>`:''}</span><span><button data-grid-up="${i}" ${i===0?'disabled':''} aria-label="${esc(t('energy.moveUp','Move {name} up',{name:gridNames[key]||key}))}"><span aria-hidden="true">↑</span></button> <button data-grid-down="${i}" ${i===order.length-1?'disabled':''} aria-label="${esc(t('energy.moveDown','Move {name} down',{name:gridNames[key]||key}))}"><span aria-hidden="true">↓</span></button></span></div>`).join('');
  const move=(i,d)=>{const next=[...order];[next[i],next[i+d]]=[next[i+d],next[i]];return saveEnergyPriority(next)};
  document.querySelectorAll('[data-grid-up]').forEach(b=>{b.onclick=()=>move(Number(b.dataset.gridUp),-1);});
  document.querySelectorAll('[data-grid-down]').forEach(b=>{b.onclick=()=>move(Number(b.dataset.gridDown),1);});
}
async function saveEnergyPriority(order){try{const p=currentPlanet();await api(`/api/planets/${p.id}/energy-priority`,{method:'POST',body:JSON.stringify({order})});toast(t('energy.saved','Energy order saved'));await refresh()}catch(e){toast(e.message,true)}}
function queueFull(p){return (p.buildQueue||[]).length>=(p.buildQueueSlots||3)}
function renderBuildQueue(p){
  const q=p.buildQueue||(p.activeBuildingJob?[p.activeBuildingJob]:[]);
  const slots=p.buildQueueSlots||3;
  $('buildStatus').innerHTML=q.length?q.map((j,i)=>`<div class="row"><span>${i+1}. ${esc(buildingName(j.building_key))} → L${j.target_level}<span class="small muted"> · ${j.status==='active'?esc(t('common.completes','Completes')):esc(t('common.estimated','Estimated'))} ${whenHtml(j.completes_at)}</span></span><button data-cancel-build="${esc(j.id)}" aria-label="${esc(t('build.cancelNamed','Cancel {name} level {level}',{name:buildingName(j.building_key),level:j.target_level}))}">${esc(t('common.cancel','Cancel'))}</button></div>`).join('')+`<div class="small muted">${q.length} / ${slots} queue slots · ${(p.buildLines||1)===1?'1 build line':`${p.buildLines} build lines run at once`} · cancelling refunds the full cost</div>`:esc(t('build.none','No active construction.'));
  document.querySelectorAll('[data-cancel-build]').forEach(b=>{b.onclick=()=>cancelBuild(b.dataset.cancelBuild);});
}
async function cancelBuild(jobId){try{const p=currentPlanet();await api(`/api/planets/${p.id}/building-jobs/${jobId}/cancel`,{method:'POST',body:'{}'});toast(t('build.cancelled','Construction cancelled and refunded'));await refresh()}catch(e){toast(e.message,true)}}
function renderStorageHint(){
  const p=currentPlanet();const rates=p?.production?.ratesPerHour||{};
  const hours=['metal','nanite','plasma'].filter(k=>Number(rates[k])>0).map(k=>Number(p[k+'_capacity'])/Number(rates[k]));
  const low=hours.length?Math.min(...hours):Infinity;
  if(!(low<16)){$('storageHint').innerHTML='';return;}
  $('storageHint').innerHTML=`<div class="row"><span>${esc(t('storage.hint','Storage fills in {duration} of production. Upgrade the Storage Sphere to hold 16 h.',{duration:fmtDuration(low*3600)}))}</span><button data-build="storage_sphere" ${queueFull(p)?'disabled':''}>${esc(t('storage.upgrade','Upgrade Storage Sphere'))}</button></div>`;
  document.querySelectorAll('#storageHint [data-build]').forEach(b=>{b.onclick=()=>doBuild(b.dataset.build);});
}
function renderBuildingCards(){
  const p=currentPlanet();
  if(!p){return;}
  $('buildingCards').innerHTML=Object.entries(buildingInfo).map(([key,[name,desc]])=>{const level=Number(p.buildings.find(b=>b.building_key===key)?.level||0);const disabled=queueFull(p);return `<article class="card"><div class="row"><h3>${esc(name)}</h3><span class="tag">LV ${level}</span></div><p class="muted small">${esc(desc)}</p><button data-build="${key}" aria-label="${esc(t('build.upgradeNamed','Upgrade {name} to level {level}',{name,level:level+1}))}" ${disabled?'disabled':''}>${esc(t('build.upgradeTo','Upgrade to {level}',{level:level+1}))}</button></article>`}).join('');
  document.querySelectorAll('#buildingCards [data-build]').forEach(b=>{b.onclick=()=>doBuild(b.dataset.build);});
}
function renderResearchCards(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const levels=Object.fromEntries(e.technologies.map(x=>[x.technology_key,Number(x.level)]));
  $('researchCards').innerHTML=researchBranches.map(([branch,path,techs])=>Object.entries(techs).map(([key,effect])=>{const level=levels[key]||0;return `<article class="card"><div class="row"><h3>${esc(researchInfo[key])}</h3><span class="tag">LV ${level}</span></div><p class="small"><b>${esc(branch)}</b> · helps ${esc(path)}</p><p class="muted small">${esc(effect)}</p><button data-research="${key}" aria-label="${esc(t('research.startNamed','Research {name} level {level}',{name:researchInfo[key],level:level+1}))}" ${e.activeResearchJob?'disabled':''}>${esc(t('research.level','Research level {level}',{level:level+1}))}</button></article>`}).join('')).join('');
  document.querySelectorAll('[data-research]').forEach(b=>{b.onclick=()=>doResearch(b.dataset.research);});
}
function renderFleet(){
  const p=currentPlanet();
  if(!p){return;}
  $('shipInventory').innerHTML=(p.ships||[]).map(s=>`<div class="card"><div class="row"><h3>${esc(shipInfo[s.ship_key]||s.ship_key)}</h3><b>${fmt(s.quantity)}</b></div><div class="muted small">${esc(t('fleet.availableAt','Available at {planet}',{planet:p.name}))}</div></div>`).join('')||`<div class="muted">${esc(t('fleet.noShipsAt','No ships at {planet}.',{planet:p.name}))}</div>`;
  setHtmlKeepingInputs($('shipCards'),Object.entries(shipInfo).map(([key,name])=>`<article class="card"><h3>${esc(name)}</h3><p class="small" data-ship-role="${key}">${esc(shipRoles[key]||'')}</p><p class="muted small">${esc(t('fleet.buildHint','Build 1–100 ships at once. A Slipway is required.'))}</p><div class="row"><label for="ship-qty-${key}" class="small">${esc(t('fleet.quantity','Quantity'))}</label><input id="ship-qty-${key}" type="number" min="1" max="100" value="1" style="max-width:90px"><button data-ship="${key}" aria-label="${esc(t('fleet.buildNamed','Build {name}',{name}))}">${esc(t('fleet.build','Build'))}</button></div></article>`).join(''));
  document.querySelectorAll('[data-ship]').forEach(b=>{b.onclick=()=>doShip(b.dataset.ship);});
}

let refreshInFlight=null;
async function refresh(){
  // A poll that starts while another refresh runs waits for it instead of sending a second request.
  if(refreshInFlight){await refreshInFlight.catch(()=>{});}
  refreshInFlight=(async()=>{
    const e=await api('/api/empire');
    state.empire=e;state.wallet={...(state.wallet||{}),wallet:e.wallet};
    $('orbits').textContent=fmt(e.wallet?.balance);
    renderPlanetSelect();renderEmpire();
  })();
  try{await refreshInFlight;}finally{refreshInFlight=null;}
  await renderActiveTab();
}
async function doBuild(key){try{const p=currentPlanet();const result=await api(`/api/planets/${p.id}/buildings`,{method:'POST',body:JSON.stringify({buildingKey:key})});toast(t('build.started','Construction started · {duration}',{duration:fmtDuration(result.durationSeconds)}));log(t('build.log','Started {name} construction on {planet}',{name:buildingName(key),planet:p.name}));await refresh()}catch(e){toast(e.message,true)}}
async function doResearch(key){try{const p=currentPlanet();const result=await api('/api/research',{method:'POST',body:JSON.stringify({planetId:p.id,technologyKey:key})});toast(t('research.started','Research started · {duration}',{duration:fmtDuration(result.durationSeconds)}));log(t('research.log','Started {name} research',{name:researchInfo[key]||key}));await refresh()}catch(e){toast(e.message,true)}}
async function doShip(key){
  try{
    const p=currentPlanet();
    const quantity=Number($(`ship-qty-${key}`)?.value||1);
    if(!Number.isInteger(quantity)||quantity<1||quantity>100){throw new Error(t('fleet.quantityRange','Choose between 1 and 100 ships.'));}
    const result=await api(`/api/planets/${p.id}/ship-jobs`,{method:'POST',body:JSON.stringify({shipKey:key,quantity})});
    toast(t('fleet.started','Ship production started · {count} {name} · {duration}',{count:fmt(quantity),name:shipInfo[key]||key,duration:fmtDuration(result.durationSeconds)}));
    clearTouched($('shipCards'));
    await refresh();
  }catch(e){toast(e.message,true)}
}
