// ORVANTA client · Overview, buildings, research, fleet and colonies: the empire screens and their actions.
// Every screen here shows the selected planet (core.js currentPlanet()) and every action is sent from it.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const buildingInfo={deep_bore:['Deep Bore','Metal output'],nanite_hive:['Nanite Hive','Nanite output'],star_siphon:['Star Siphon','Plasma output'],energy_core:['Energy Core','Energy production'],codex:['Codex','Unlocks research'],slipway:['Slipway','Ship production'],memory_core:['Memory Core','Data production'],storage_sphere:['Storage Sphere','Storage for every resource'],orbital_ring:['Orbital Ring','Orbital operations'],robotics_bay:['Robotics Bay','Faster building construction'],nanite_foundry:['Nanite Foundry','Halves building and ship time per level'],terraformer:['Terraformer','Adds planet building fields']};
const researchInfo={alloy_science:'Alloy Science',plasma_containment:'Plasma Containment',quantum_mind:'Quantum Mind',drydock_doctrine:'Drydock Doctrine',star_atlas:'Star Atlas',far_listening:'Far Listening',overseer_ai:'Overseer AI',energy_technology:'Energy Technology',astrophysics:'Astrophysics',hyperspace_technology:'Hyperspace Technology'};
const researchBranches=[['Industry','builders',{alloy_science:'+2% metal and 1% faster building per level',plasma_containment:'+2% plasma per level, 4% less expedition fuel',energy_technology:'Unlocks the Terraformer at level 12'}],['Quantum','researchers',{quantum_mind:'5% faster research and +2% data per level'}],['Military','raiders',{drydock_doctrine:'Ships build 3% faster per level',hyperspace_technology:'Unlocks the Jump Gate at level 7'}],['Exploration','explorers',{star_atlas:'Expeditions return 3% sooner per level',far_listening:'Expeditions bring back 4% more per level',astrophysics:'Unlocks colonies and progressively opens orbital positions'}],['Artificial Intelligence','idle players',{overseer_ai:'+1% to every resource per level'}]];
const shipInfo={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer',seed_ark:'Seed Ark',singularity_engine:'Singularity Engine'};
const shipRoles={spark:'Scout · light and cheap',falcon:'Skirmisher · hits Lances 50% harder',lance:'Breaker · hits Bastions 50% harder',bastion:'Line ship · hits Falcons 50% harder',wayfarer:'Hauler · salvages wreckage',seed_ark:'Founds a colony',singularity_engine:'Moon breaker · starts Moon Destruction missions'};
const moonBuildingInfo={lunar_base:'Lunar Base',robotics_factory:'Robotics Factory',slipway:'Shipyard',sensor_phalanx:'Sensor Phalanx',jump_gate:'Jump Gate'};
const moonBuildingRequirements={lunar_base:{},robotics_factory:{lunar_base:1},slipway:{lunar_base:1},sensor_phalanx:{lunar_base:1,codex:3},jump_gate:{lunar_base:1,hyperspace_technology:7}};
const colonyRoles={mining:'Mining · more metal and nanites',research:'Research · much more data',shipyard:'Shipyard · ships build 25% faster',trade:'Trade · a little more of everything'};
// Building, ship and technology names are proper nouns and stay as they are; their descriptions are translated.
function buildingName(key){return buildingInfo[key]?.[0]||String(key).replaceAll('_',' ')}
function buildingDesc(key){return t('building.'+key+'.desc',buildingInfo[key]?.[1]||'')}
function techEffectText(key,fallback){return t('tech.'+key+'.effect',fallback)}
function branchName(name){return t('research.branch.'+name.replace(/\s+/g,''),name)}
function branchPath(path){return t('research.path.'+path.replace(/\s+/g,''),path)}
function shipRole(key){return t('ship.role.'+key,shipRoles[key]||'')}
function colonyRoleName(key){return t('colony.role.'+key,colonyRoles[key]||key)}
function colonyRoleShort(key){return t('colony.roleShort.'+key,String(key||'')).toLocaleUpperCase(locale())}
function planetTypeName(key){return t('planetType.'+key,String(key||''))}

function renderColonies(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p||!$('colonyPanel')){return;}
  const r=e.colonyRights||{used:0,total:1};
  const colonies=planetList().filter(x=>!isHomePlanet(x));
  const roleOptions=(sel)=>Object.keys(colonyRoles).map(k=>`<option value="${k}" ${k===sel?'selected':''}>${esc(colonyRoleName(k))}</option>`).join('');
  const list=colonies.map(c=>{
    const role=c.pending_role
      ?`<div class="small">${esc(t('colony.roleChanging','Changing to {role}',{role:colonyRoleShort(c.pending_role)}))} · ${whenHtml(c.role_change_at)}</div>`
      :`<div class="row"><select aria-label="${esc(t('colony.newRoleFor','New role for {name}',{name:c.name}))}" id="colony-role-${esc(c.id)}" data-role-select="${esc(c.id)}">${roleOptions(c.colony_role)}</select><button data-role-set="${esc(c.id)}" aria-label="${esc(t('colony.changeRoleOf','Change the role of {name}',{name:c.name}))}">${esc(t('colony.changeRole','Change role'))}</button></div>`;
    const pick=c.id===p.id?`<span class="tag">${esc(t('planet.shown','SHOWN'))}</span>`:`<button data-select-planet="${esc(c.id)}" aria-label="${esc(t('planet.showNamed','Show {name}',{name:c.name}))}">${esc(t('planet.show','Show'))}</button>`;
    return `<div class="card"><div class="row"><h3>${esc(c.name)}</h3><span class="tag">${esc(colonyRoleShort(c.colony_role))}</span></div><div class="row"><span class="muted small">${c.system_x}:${c.system_y}:${c.planet_slot} · ${esc(planetTypeName(c.planet_type))}</span>${pick}</div>${role}</div>`;
  }).join('');
  const flights=(e.colonyMissions||[]).filter(m=>m.status==='outbound').map(m=>`<div class="row"><span>${esc(t('colony.arkTo','Seed Ark → {coords} · {name}',{coords:`${m.system_x}:${m.system_y}:${m.planet_slot}`,name:m.name}))}</span><span class="small muted">${esc(t('colony.arrives','Arrives'))} ${whenHtml(m.arrives_at)}</span></div>`).join('');
  const arks=Number((p.ships||[]).find(s=>s.ship_key==='seed_ark')?.quantity||0);
  setHtmlKeepingInputs($('colonyPanel'),`<div class="small muted">${esc(t('colony.rights','{used} / {total} colony rights used · {arks} Seed Ark at {planet}',{used:fmt(r.used),total:fmt(r.total),arks:fmt(arks),planet:p.name}))}</div>${list}${flights}<div class="grid2"><div><label for="colonyX">${esc(t('colony.systemX','System X'))}</label><input id="colonyX" type="number" value="${p.system_x}"></div><div><label for="colonyY">${esc(t('colony.systemY','System Y'))}</label><input id="colonyY" type="number" value="${p.system_y}"></div><div><label for="colonySlot">${esc(t('colony.slot','Slot (1–15)'))}</label><input id="colonySlot" type="number" min="1" max="15" value="1"></div><div><label for="colonyName">${esc(t('colony.name','Colony name'))}</label><input id="colonyName" maxlength="32" value="${esc(home()?.name.replace(/ Prime$/,'')||p.name)} ${esc(romanColony(colonies.length+2))}"></div><div><label for="colonyRole">${esc(t('colony.role','Role'))}</label><select id="colonyRole">${roleOptions('mining')}</select></div></div><button id="launchColonyBtn" ${arks<1||r.used>=r.total?'disabled':''}>${esc(t('colony.launch','Launch Seed Ark from {planet}',{planet:p.name}))}</button>`);
  $('launchColonyBtn').onclick=launchColony;
  document.querySelectorAll('[data-role-set]').forEach(b=>{b.onclick=()=>changeRole(b.dataset.roleSet,document.querySelector(`[data-role-select="${CSS.escape(b.dataset.roleSet)}"]`).value);});
  document.querySelectorAll('#colonyPanel [data-select-planet]').forEach(b=>{b.onclick=()=>selectPlanet(b.dataset.selectPlanet);});
}
function selectColonyCandidate(systemX,systemY,slot){
  const x=$('colonyX'),y=$('colonyY'),position=$('colonySlot');
  if(!x||!y||!position){toast(t('colony.candidateUnavailable','Open Fleet & Colonies and try again.'),true);return;}
  x.value=String(systemX);y.value=String(systemY);position.value=String(slot);
  activateTab('fleet');
  toast(t('colony.candidateSelected','Selected {x}:{y}:{slot}. Set the colony name and role, then launch your Seed Ark.',{x:systemX,y:systemY,slot}));
}
function romanColony(n){return ['I','II','III','IV','V','VI','VII','VIII','IX','X'][n-1]||String(n)}
async function launchColony(){try{const p=currentPlanet();const r=await api('/api/colonies',{method:'POST',body:JSON.stringify({originPlanetId:p.id,systemX:Number($('colonyX').value),systemY:Number($('colonyY').value),slot:Number($('colonySlot').value),name:$('colonyName').value,role:$('colonyRole').value})});toast(t('colony.launched','Seed Ark launched · arrives in {duration}',{duration:fmtDuration(r.flightSeconds)}));clearTouched($('colonyPanel'));await refresh()}catch(e){toast(e.message,true)}}
async function changeRole(planetId,role){try{const r=await api(`/api/planets/${planetId}/role`,{method:'POST',body:JSON.stringify({role})});toast(t('colony.roleChangesIn','Role changes in {duration}',{duration:fmtDuration(r.changeSeconds)}));await refresh()}catch(e){toast(e.message,true)}}

const unlockNames={second_build_line:'A second build line',second_colony_right:'A second colony right',extra_fleet_slot:'One more combat fleet',five_queue_slots:'Five construction queue slots'};
const pathNames={combat:'Combat',build:'Building',quest:'Quests',trade:'Trade',diplomacy:'Diplomacy',science:'Science'};
function renderEmpireLevel(){
  const g=state.empire?.empireProgress;
  if(!g){$('empireLevel').innerHTML='';return;}
  const maxed=g.nextLevelXp==null;const span=maxed?1:Math.max(1,g.nextLevelXp-g.levelStartXp);const into=Math.max(0,g.xp-g.levelStartXp);
  const paths=Object.entries(pathNames).map(([k,v])=>`${t('empire.path.'+k,v)} ${fmt(g.byPath?.[k]||0)}`).join(' · ');
  const toNext=maxed?t('empire.maxed','Highest level reached'):t('empire.toNext','{points} points to level {level}',{points:fmt(Math.max(0,g.nextLevelXp-g.xp)),level:g.level+1});
  const unlock=g.next?t('empire.nextUnlock','Next unlock at level {level}: {name}',{level:g.next.level,name:t('empire.unlock.'+g.next.key,unlockNames[g.next.key]||g.next.label)}):t('empire.allUnlocked','Every unlock is open.');
  $('empireLevel').innerHTML=`<div class="row"><h2>${esc(t('empire.level','Empire Level {level}',{level:g.level}))}</h2><span class="tag">${esc(t('empire.points','{points} points',{points:fmt(g.xp)}))}</span></div><progress max="${span}" value="${maxed?span:into}" style="width:100%" aria-label="${esc(t('empire.progressLabel','Progress to the next Empire Level'))}"></progress><div class="small muted">${esc(toNext)} · ${esc(paths)}</div><div class="small" style="margin-top:6px">${esc(unlock)}</div><div class="small muted">${esc(t('empire.levelHint','Fighting, building, quests, trade, diplomacy and science all fill the same level.'))}</div>`;
}
function awayText(m){return fmtDuration(Number(m||0)*60)}
// The return report's lines are composed on the server; each carries a kind, and its text is shown as sent
// (translated only when the whole line is a known catalog text).
function renderReturnReport(){
  const r=state.empire?.returnReport,box=$('returnReport');
  if(!r?.show){box.style.display='none';box.innerHTML='';return;}
  const change=Object.entries(r.resources||{}).map(([k,v])=>`${v>0?'+':''}${fmt(v)} ${unitName(k)}`).join(' · ');
  box.style.display='';
  box.innerHTML=`<div class="row"><h2>${esc(t('report.title','While you were away'))}</h2><span class="tag">${esc(awayText(r.awayMinutes))}</span></div>${change?`<div class="small">${esc(t('report.planets','Your planets: {change}',{change}))}</div>`:''}${r.lines.map(l=>`<div class="small" data-report-kind="${esc(l.kind)}">${esc(srv(null,l.text))}</div>`).join('')}<div class="row" style="margin-top:8px"><span></span><button id="returnReportSeenBtn">${esc(t('report.seen','Got it'))}</button></div>`;
  $('returnReportSeenBtn').onclick=acknowledgeReturnReport;
}
async function acknowledgeReturnReport(){try{await api('/api/return-report/seen',{method:'POST',body:'{}'});await refresh()}catch(e){toast(e.message,true)}}

const taskKindNames={build:'Building',fleet:'Fleet',explore:'Exploration',trade:'Trade',diplomacy:'Diplomacy',science:'Science'};
function renderTaskBoard(){
  const b=state.empire?.taskBoard;
  if(!b){$('taskBoard').innerHTML='';return;}
  const next=b.nextTaskAt?` ${esc(t('tasks.nextTask','Next task'))} ${whenHtml(b.nextTaskAt)}.`:'';
  const guide=guideCard(b.guide);
  const tasks=b.tasks.map(task=>{
    const title=srv('srv.task.'+task.key,task.title);
    return `<div class="row"><span>${task.taster?`<span class="tag">${esc(t('tasks.newPath','NEW PATH'))}</span> `:''}${esc(title)}<span class="small muted"> · ${esc(t('tasks.kind.'+task.kind,taskKindNames[task.kind]||task.kind))} · ${fmt(task.progress)} / ${fmt(task.target)} · ${esc(t('tasks.reward','reward {hours} h of output',{hours:task.rewardHours}))}</span></span><button data-claim-task="${esc(task.id)}" aria-label="${esc(t('tasks.claimNamed','Claim task: {title}',{title}))}" ${task.ready?'':'disabled'}>${task.ready?esc(t('common.claim','Claim')):esc(t('common.inProgress','In progress'))}</button></div>`;
  }).join('');
  const empty=!tasks&&!guide?emptyState(t('tasks.empty','No tasks right now. New tasks arrive over time; nothing here expires.')):'';
  $('taskBoard').innerHTML=`<div class="row"><h2>${esc(t('tasks.title','Task board'))}</h2><span class="tag">${b.tasks.length} / ${b.max}</span></div><p class="muted small">${esc(t('tasks.intro','Tasks wait here until you finish them. Nothing expires and there is no daily streak.'))}${next} ${esc(t('tasks.rewardsTo','Rewards go to {planet}.',{planet:currentPlanet()?.name||''}))}</p>`+guide+tasks+empty;
  document.querySelectorAll('[data-claim-task]').forEach(btn=>{btn.onclick=()=>claimTask(btn.dataset.claimTask,currentPlanet()?.id);});
  const gc=$('guideClaimBtn');if(gc){gc.onclick=()=>claimGuideStep(currentPlanet()?.id);}
  const gs=$('guideSkipBtn');if(gs){gs.onclick=skipGuide;}
}
function guideCard(g){
  if(!g||g.status!=='open'||!g.current){return'';}
  const c=g.current,r=c.reward;
  const reward=t('guide.rewardLine','reward {metal} metal, {nanite} nanites, {plasma} plasma',{metal:fmt(r.metal),nanite:fmt(r.nanite),plasma:fmt(r.plasma)})+(r.data?t('guide.rewardData',', {data} data',{data:fmt(r.data)}):'');
  return`<div class="panel" id="guideCard" style="margin:8px 0"><div class="row"><b>${esc(t('guide.title','First steps · {step} / {total}',{step:g.step+1,total:g.total}))}</b><button id="guideSkipBtn">${esc(t('guide.skip','Skip guide'))}</button></div><div>${esc(srv(`srv.guide.${c.key}.title`,c.title))}</div><div class="small muted">${esc(srv(`srv.guide.${c.key}.hint`,c.hint))}</div><div class="row"><span class="small">${fmt(c.progress)} / ${fmt(c.target)} · ${esc(reward)}</span><button id="guideClaimBtn" ${c.ready?'':'disabled'}>${c.ready?esc(t('common.claim','Claim')):esc(t('common.inProgress','In progress'))}</button></div></div>`;
}
function rewardText(reward){return t('reward.basic','{metal} metal, {nanite} nanites, {plasma} plasma',{metal:fmt(reward?.metal),nanite:fmt(reward?.nanite),plasma:fmt(reward?.plasma)})}
async function claimGuideStep(planetId){try{const r=await api('/api/guide/claim',{method:'POST',body:JSON.stringify({planetId})});toast(t('guide.reward','Guide reward: {reward}',{reward:rewardText(r.reward)}));await refresh()}catch(e){toast(e.message,true)}}
async function skipGuide(){try{await api('/api/guide/skip',{method:'POST',body:'{}'});toast(t('guide.skipped','Guide skipped'));await refresh()}catch(e){toast(e.message,true)}}
async function claimTask(taskId,planetId){try{const r=await api(`/api/tasks/${taskId}/claim`,{method:'POST',body:JSON.stringify({planetId})});toast(t('tasks.rewardToast','Task reward: {reward}',{reward:rewardText(r.reward)}));await refresh()}catch(e){toast(e.message,true)}}
function upkeepText(u){
  if(!u?.active){return'';}
  const parts=[];
  if(u.shipPlasma>0){parts.push(t('upkeep.ships','ships {plasma} plasma/h',{plasma:fmt(u.shipPlasma)}));}
  if(u.adminShare>0){parts.push(t('upkeep.admin','colony administration {share}',{share:fmtPercent(u.adminShare)}));}
  return parts.length?` · ${t('upkeep.label','Upkeep: {parts}',{parts:parts.join(', ')})}`:'';
}

async function doMoonBuild(moonId){
  try{
    const buildingKey=$('moonBuildingKey').value;
    const result=await api(`/api/moons/${moonId}/buildings`,{method:'POST',body:JSON.stringify({buildingKey})});
    toast(t('moon.buildStarted','{name} construction started · {duration}',{name:moonBuildingInfo[buildingKey]||buildingKey,duration:fmtDuration(result.durationSeconds)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function doMoonShip(moonId){
  try{
    const shipKey=$('moonShipKey').value;
    const quantity=Number($('moonShipQuantity').value||1);
    if(!Number.isInteger(quantity)||quantity<1||quantity>100){throw new Error(t('fleet.quantityRange','Choose between 1 and 100 ships.'));}
    const result=await api(`/api/moons/${moonId}/ships`,{method:'POST',body:JSON.stringify({shipKey,quantity})});
    toast(t('moon.shipStarted','{count} {name} queued · {duration}',{count:fmt(quantity),name:shipInfo[shipKey]||shipKey,duration:fmtDuration(result.durationSeconds)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function doMoonDefense(moonId){
  try{
    const defenseKey=$('moonDefenseKey').value;
    const quantity=Number($('moonDefenseQuantity').value||1);
    if(!Number.isInteger(quantity)||quantity<1||quantity>100){throw new Error(t('fleet.quantityRange','Choose between 1 and 100.'));}
    const result=await api(`/api/moons/${moonId}/defenses`,{method:'POST',body:JSON.stringify({defenseKey,quantity})});
    toast(t('moon.defenseStarted','{count} {name} defense queued · {duration}',{count:fmt(quantity),name:result.job?.defense_key||defenseKey,duration:fmtDuration(result.durationSeconds)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function doMoonJump(moonId){
  try{
    const destinationMoonId=$('moonGateDestination').value;
    const shipKey=$('moonGateShip').value;
    const quantity=Number($('moonGateQuantity').value||1);
    if(!destinationMoonId){throw new Error(t('moon.noDestinations','No other owned moons are available.'));}
    if(!Number.isInteger(quantity)||quantity<1||quantity>500){throw new Error(t('moon.gateQuantityRange','Choose between 1 and 500 ships.'));}
    const result=await api(`/api/moons/${moonId}/jump-gate`,{method:'POST',body:JSON.stringify({destinationMoonId,ships:{[shipKey]:quantity}})});
    toast(t('moon.jumpComplete','{count} {name} transferred instantly · cooldown {duration}',{count:fmt(quantity),name:shipInfo[shipKey]||shipKey,duration:fmtDuration(result.cooldownSeconds?.origin||0)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function doMoonPhalanx(moonId){
  try{
    const targetPlanetId=$('moonPhalanxTarget').value;
    if(!targetPlanetId){throw new Error(t('moon.choosePhalanxTarget','Choose a planet to scan.'));}
    const result=await api(`/api/moons/${moonId}/phalanx-scans`,{method:'POST',body:JSON.stringify({targetPlanetId})});
    const rows=(result.movements||[]).map(m=>{
      const ships=Object.entries(m.ships||{}).filter(([,count])=>Number(count)>0).map(([key,count])=>esc((shipInfo[key]||key)+' ×'+fmt(count))).join(' · ');
      const type=String(m.type||'fleet').replaceAll('_',' ');
      return '<div class="row small"><span>'+esc(type)+' · '+esc(m.status)+'</span><span>'+ships+'</span><span class="muted">'+whenHtml(m.nextEventAt)+'</span></div>';
    }).join('');
    $('moonPhalanxResult').innerHTML='<div class="small muted">'+esc(t('moon.scanComplete','Scanned {planet} at {coords} · range {distance}/{range} · cost {cost} Plasma',{planet:result.target.name,coords:result.target.systemX+':'+result.target.systemY,distance:result.distance,range:result.range,cost:fmt(result.scanCost)}))+'</div>'+(rows||'<div class="small muted">'+esc(t('moon.noMovements','No visible fleet movements.'))+'</div>');
    toast(t('moon.scanDone','Sensor Phalanx scan complete.'));
  }catch(e){toast(e.message,true)}
}
async function doMoonTransport(moonId){
  try{
    const destination=$('moonTransportDestination').value;
    const [kind,destinationId]=String(destination).split(':');
    if(!destinationId||!['planet','moon'].includes(kind)){throw new Error(t('moon.chooseDestination','Choose a destination planet or moon.'));}
    const shipKey=$('moonTransportShip').value;
    const quantity=Number($('moonTransportQuantity').value||1);
    if(!Number.isInteger(quantity)||quantity<1||quantity>500){throw new Error(t('moon.gateQuantityRange','Choose between 1 and 500 ships.'));}
    const cargo=Object.fromEntries(['metal','nanite','plasma','data'].map(key=>[key,Number($('moonCargo_'+key).value||0)]));
    if(Object.values(cargo).some(value=>!Number.isSafeInteger(value)||value<0)||Object.values(cargo).every(value=>value===0)){throw new Error(t('moon.cargoRequired','Enter at least one whole, non-negative cargo amount.'));}
    const body={originMoonId:moonId,ships:{[shipKey]:quantity},cargo};
    if(kind==='planet'){body.targetPlanetId=destinationId;}else{body.targetMoonId=destinationId;}
    const result=await api('/api/moon-transports',{method:'POST',body:JSON.stringify(body)});
    toast(t('moon.transportStarted','Transport launched · {duration} · fuel {fuel}',{duration:fmtDuration(result.flightSeconds),fuel:fmt(result.fuelCost)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function claimMoonOverflow(claimId){
  try{
    const planetId=$('moonClaimPlanet_'+claimId).value;
    if(!planetId){throw new Error(t('moon.chooseClaimPlanet','Choose a planet for the overflow cargo.'));}
    const result=await api(`/api/moon-transport-claims/${claimId}/claim`,{method:'POST',body:JSON.stringify({planetId})});
    toast(t('moon.claimed','Overflow cargo claimed to {planet}.',{planet:state.empire?.planets?.find(p=>p.id===planetId)?.name||planetId}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function renderMoonPanel(planet){
  const panel=$('moonPanel');
  if(!panel){return;}
  if(!planet?.moon){panel.style.display='none';panel.innerHTML='';return;}
  const planetId=planet.id;
  panel.style.display='';
  try{
    const [data,defenseCatalog]=await Promise.all([api(`/api/moons/${planet.moon.id}`),api('/api/defense/catalog')]);
    if(currentPlanet()?.id!==planetId){return;}
    const moon=data.moon||{};
    const levels=Object.fromEntries((data.buildings||[]).map(x=>[x.building_key,Number(x.level)]));
    const techs=data.technologies||{};
    const buildingOptions=Object.entries(moonBuildingInfo).map(([key,name])=>{
      const missing=Object.entries(moonBuildingRequirements[key]||{}).find(([required,level])=>Number(levels[required]??techs[required]??0)<level);
      const reason=missing?t('moon.requires','Requires {name} level {level}',{name:moonBuildingInfo[missing[0]]||missing[0].replaceAll('_',' '),level:missing[1]}):'';
      const disabled=Boolean(data.activeBuildingJob)||Number(data.fields?.available||0)<1||Boolean(missing);
      return `<option value="${key}" ${disabled?'disabled':''}>${esc(name)} · L${levels[key]||0}${reason?' · '+esc(reason):''}</option>`;
    }).join('');
    const resources=['metal','nanite','plasma','data'].map(key=>`<div class="resource"><span>${esc(t('resource.label.'+key,key))}</span><b>${fmt(moon.resources?.[key]||0)}</b><div class="muted small">${esc(t('moon.capacity','Capacity {amount}',{amount:fmt(moon.capacities?.[key]||0)}))}</div></div>`).join('');
    const facilities=Object.entries(moonBuildingInfo).map(([key,name])=>`<div class="row"><span>${esc(name)}</span><b>${esc(t('common.levelTag','LV {level}',{level:levels[key]||0}))}</b></div>`).join('');
    const ships=(data.ships||[]).map(x=>`<div class="row"><span>${esc(shipInfo[x.ship_key]||x.ship_key)}</span><b>${fmt(x.quantity)}</b></div>`).join('')||`<div class="small muted">${esc(t('moon.noShips','No ships stationed on this moon yet.'))}</div>`;
    const defenses=(data.defenses||[]).map(x=>`<div class="row"><span>${esc(x.defense_key.replaceAll('_',' '))}</span><b>${fmt(x.quantity)}</b></div>`).join('')||`<div class="small muted">${esc(t('moon.noDefenses','No defences stationed on this moon yet.'))}</div>`;
    const activeJobs=(data.activeShipJobs||[]).map(x=>`<div class="row small"><span>${esc(shipInfo[x.ship_key]||x.ship_key)} ×${fmt(x.quantity)}</span><span class="muted">${whenHtml(x.completes_at)}</span></div>`).join('');
    const busy=Boolean(data.activeBuildingJob);
    const shipyard=Number(levels.slipway||0);
    const shipOptions=Object.entries(shipInfo).map(([key,name])=>`<option value="${key}">${esc(name)}</option>`).join('');
    const defenseOptions=(defenseCatalog.defenses||[]).map(d=>`<option value="${esc(d.key)}">${esc(d.name)}</option>`).join('');
    const destinationMoons=(state.empire?.planets||[]).filter(x=>x.moon&&x.moon.id!==moon.id);
    const gateShips=(data.ships||[]).filter(x=>Number(x.quantity)>0);
    const gateReadyAt=Date.parse(moon.jumpGateReadyAt||'')||0;
    const gateWait=Math.max(0,gateReadyAt-Date.now());
    const gateStatus=Number(levels.jump_gate||0)<1?t('moon.notReady','Not built'):gateWait>0?t('moon.recharging','Ready in {duration}',{duration:fmtDuration(gateWait/1000)}):t('moon.ready','Ready');
    const gateEnabled=Number(levels.jump_gate||0)>0&&Number(techs.hyperspace_technology||0)>=7&&destinationMoons.length>0&&gateShips.length>0&&!gateWait;
    const phalanxTargets=(data.phalanxTargets||[]).map(x=>({value:x.id,label:t('moon.phalanxTargetOption','{name} · {coords} · {empire}',{name:x.name,coords:x.systemX+':'+x.systemY+':'+x.slot,empire:x.empireName||''})}));
    const transportShips=(data.ships||[]).filter(x=>Number(x.quantity)>0);
    const transportDestinations=(state.empire?.planets||[]).flatMap(x=>[
      {value:'planet:'+x.id,label:t('moon.planetDestination','Planet · {name}',{name:x.name})},
      ...(x.moon?[{value:'moon:'+x.moon.id,label:t('moon.moonDestination','Moon · {name}',{name:x.moon.name})}]:[])
    ]).filter(x=>x.value!=='moon:'+moon.id);
    const transportMissionRows=(data.activeTransports||[]).map(x=>{
      const status=x.status==='returning'?t('moon.transportReturning','Returning'):t('moon.transportOutbound','Outbound');
      const next=x.status==='returning'?x.returns_at:x.arrives_at;
      return '<div class="row small"><span>'+esc(status)+'</span><span class="muted">'+whenHtml(next)+'</span></div>';
    }).join('')||'<div class="small muted">'+esc(t('moon.noTransports','No active transports.'))+'</div>';
    const claimRows=(data.transportClaims||[]).map(x=>{
      const cargo=Object.entries(x.resources||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>t('moon.cargoLine','{amount} {resource}',{amount:fmt(v),resource:t('resource.label.'+k,k)})).join(' · ');
      const planetOptions=(state.empire?.planets||[]).map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('');
      return '<div class="card"><div class="small">'+esc(cargo)+'</div><div class="row" style="margin-top:8px"><select id="moonClaimPlanet_'+esc(x.id)+'">'+planetOptions+'</select><button data-moon-claim="'+esc(x.id)+'">'+esc(t('moon.claimOverflow','Claim overflow'))+'</button></div></div>';
    }).join('')||'<div class="small muted">'+esc(t('moon.noClaims','No overflow cargo waiting to be claimed.'))+'</div>';

    panel.innerHTML=`<div class="row"><div><h2>${esc(t('moon.title','Lunar outpost · {name}',{name:moon.name||planet.moon.name}))}</h2><div class="muted small">${esc(t('moon.coordinates','Parent {planet} · {coords}',{planet:moon.parentPlanetName||planet.name,coords:`${moon.systemX}:${moon.systemY}:${moon.slot}`}))} · ${esc(t('moon.diameter','{km} km diameter',{km:fmt(moon.diameterKm)}))}</div></div><span class="tag">${esc(t('moon.fields','Fields {used}/{capacity} · {available} free',{used:fmt(data.fields?.used||0),capacity:fmt(data.fields?.capacity||0),available:fmt(data.fields?.available||0)}))}</span></div>
      <div class="resources" style="margin-top:10px">${resources}</div>
      <div class="grid2" style="margin-top:12px">
        <div class="card"><h3>${esc(t('moon.facilities','Moon facilities'))}</h3>${facilities}<div class="small muted">${busy?esc(t('moon.constructionBusy','Construction in progress')):esc(t('moon.constructionReady','Construction queue available'))}</div><label for="moonBuildingKey" class="small">${esc(t('moon.buildStructure','Build structure'))}</label><select id="moonBuildingKey">${buildingOptions}</select><button id="moonBuildBtn" ${busy||Number(data.fields?.available||0)<1?'disabled':''}>${esc(t('moon.startConstruction','Start construction'))}</button></div>
        <div class="card"><h3>${esc(t('moon.shipyard','Moon shipyard'))}</h3>${ships}${activeJobs}<div class="small muted">${esc(t('moon.shipyardLanes','{lanes} shipyard lane(s)',{lanes:fmt(shipyard)}))}</div><label for="moonShipKey" class="small">${esc(t('moon.shipType','Ship type'))}</label><select id="moonShipKey">${shipOptions}</select><label for="moonShipQuantity" class="small">${esc(t('moon.quantity','Quantity'))}</label><input id="moonShipQuantity" type="number" min="1" max="100" value="1"><button id="moonShipBtn" ${shipyard<1?'disabled':''}>${esc(t('moon.buildShips','Queue ships'))}</button></div>
      </div>
      <div class="grid2" style="margin-top:10px">
        <div class="card"><h3>${esc(t('moon.defenses','Moon defenses'))}</h3>${defenses}${data.activeDefenseJob?`<div class="small muted">${esc(t('moon.defenseInProgress','Defense construction is in progress'))}</div>`:''}<label for="moonDefenseKey" class="small">${esc(t('moon.defenseType','Defense structure'))}</label><select id="moonDefenseKey">${defenseOptions}</select><label for="moonDefenseQuantity" class="small">${esc(t('moon.defenseQuantity','Quantity'))}</label><input id="moonDefenseQuantity" type="number" min="1" max="100" value="1"><button id="moonDefenseBtn" ${Number(levels.slipway||0)<1||Boolean(data.activeDefenseJob)?'disabled':''}>${esc(t('moon.buildDefense','Build defenses'))}</button></div>
        <div class="card"><h3>${esc(t('moon.jumpGate','Jump Gate'))}</h3><div class="small muted">${esc(t('moon.jumpGateStatus','Jump Gate status: {status}',{status:gateStatus}))}</div><label for="moonGateDestination" class="small">${esc(t('moon.gateDestination','Destination moon'))}</label><select id="moonGateDestination">${destinationMoons.map(x=>`<option value="${esc(x.moon.id)}">${esc(x.moon.name)} · ${esc(x.name)}</option>`).join('')}</select><label for="moonGateShip" class="small">${esc(t('moon.gateShip','Ships to transfer'))}</label><select id="moonGateShip">${gateShips.map(x=>`<option value="${esc(x.ship_key)}">${esc(shipInfo[x.ship_key]||x.ship_key)} · ${fmt(x.quantity)} available</option>`).join('')}</select><label for="moonGateQuantity" class="small">${esc(t('moon.gateQuantity','Quantity'))}</label><input id="moonGateQuantity" type="number" min="1" max="500" value="1"><button id="moonGateBtn" ${gateEnabled?'':'disabled'}>${esc(t('moon.transferShips','Transfer ships instantly'))}</button>${!destinationMoons.length?`<div class="small muted">${esc(t('moon.noDestinations','No other owned moons are available.'))}</div>`:''}</div>
      </div>
      <div class="grid2" style="margin-top:10px">
        <div class="card"><h3>${esc(t('moon.transport','Moon cargo transport'))}</h3><div class="small muted">${esc(t('moon.transportHint','Send stationed ships and cargo from this moon to one of your planets or moons. Plasma fuel is charged separately.'))}</div><label for="moonTransportDestination" class="small">${esc(t('moon.transportDestination','Destination'))}</label><select id="moonTransportDestination">${transportDestinations.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join('')}</select><label for="moonTransportShip" class="small">${esc(t('moon.transportShip','Transport ship'))}</label><select id="moonTransportShip">${transportShips.map(x=>'<option value="'+esc(x.ship_key)+'">'+esc(shipInfo[x.ship_key]||x.ship_key)+' · '+fmt(x.quantity)+' available</option>').join('')}</select><label for="moonTransportQuantity" class="small">${esc(t('moon.quantity','Quantity'))}</label><input id="moonTransportQuantity" type="number" min="1" max="500" value="1">${['metal','nanite','plasma','data'].map(k=>'<label for="moonCargo_'+k+'" class="small">'+esc(t('resource.label.'+k,k))+'</label><input id="moonCargo_'+k+'" type="number" min="0" step="1" value="0">').join('')}<button id="moonTransportBtn" ${transportShips.length&&transportDestinations.length?'':'disabled'}>${esc(t('moon.launchTransport','Launch transport'))}</button><div class="divider"></div><h3>${esc(t('moon.activeTransports','Active transports'))}</h3>${transportMissionRows}</div>
        <div class="card"><h3>${esc(t('moon.overflowClaims','Overflow cargo claims'))}</h3><div class="small muted">${esc(t('moon.overflowHint','Cargo that did not fit at arrival can be claimed to any of your planets.'))}</div>${claimRows}</div>
      </div>
      <div class="card" style="margin-top:10px"><h3>${esc(t('moon.phalanxTitle','Sensor Phalanx'))}</h3><div class="small muted">${esc(t('moon.phalanxHint','Scan visible fleet movements around this moon. The scan costs 5,000 Plasma and never reveals cargo.'))}</div><div class="small muted">${esc(t('moon.phalanxRange','Level {level} · range {range} systems',{level:levels.sensor_phalanx||0,range:fmt(data.phalanxRange||0)}))}</div><label for="moonPhalanxTarget" class="small">${esc(t('moon.phalanxTarget','Planet to scan'))}</label><select id="moonPhalanxTarget">${phalanxTargets.map(x=>'<option value="'+esc(x.value)+'">'+esc(x.label)+'</option>').join('')}</select><button id="moonPhalanxScanBtn" ${Number(levels.sensor_phalanx||0)>0&&phalanxTargets.length?'':'disabled'}>${esc(t('moon.scan','Scan planet'))}</button><div id="moonPhalanxResult" class="stack" style="margin-top:8px">${Number(levels.sensor_phalanx||0)<1?esc(t('moon.phalanxRequired','Build a Sensor Phalanx to scan planets.')):(!phalanxTargets.length?esc(t('moon.noPhalanxTargets','No public planets are in range.')):'')}</div></div>`;
    
    $('moonBuildBtn').onclick=()=>doMoonBuild(moon.id);
    $('moonShipBtn').onclick=()=>doMoonShip(moon.id);
    $('moonDefenseBtn').onclick=()=>doMoonDefense(moon.id);
    $('moonGateBtn').onclick=()=>doMoonJump(moon.id);
    $('moonTransportBtn').onclick=()=>doMoonTransport(moon.id);
    $('moonPhalanxScanBtn').onclick=()=>doMoonPhalanx(moon.id);
    document.querySelectorAll('[data-moon-claim]').forEach(btn=>{btn.onclick=()=>claimMoonOverflow(btn.dataset.moonClaim);});
  }catch(e){
    if(currentPlanet()?.id!==planetId){return;}
    panel.innerHTML=`<div class="row"><h2>${esc(t('moon.title','Lunar outpost · {name}',{name:planet.moon.name}))}</h2><span class="tag">${esc(t('common.unavailable','Unavailable'))}</span></div><p class="small muted">${esc(e.message||t('moon.loadFailed','Moon data could not be loaded.'))}</p>`;
  }
}
function renderEmpire(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const rates=p.production?.netRatesPerHour||p.production?.ratesPerHour||{};
  $('planetKind').textContent=isHomePlanet(p)?t('planet.homeworld','HOMEWORLD'):t('planet.colonyRole','COLONY · {role}',{role:colonyRoleShort(p.colony_role)});
  $('planetName').innerHTML='<span class="planet-dot"></span>'+esc(p.name);
  const pop=p.production?.population;
  const workforce=pop?` / ${fmt(pop.cap)} · ${t('planet.workforce','workforce +{share}% output',{share:fmtDec((pop.workforce-1)*100,1)})}`:'';
  const field=p.fields||null;
  const fieldPercent=field&&field.capacity>0?Math.max(0,Math.min(100,field.reserved/field.capacity*100)):0;
  const planetFacts=[p.diameter_km? t('planet.diameter','Diameter {km} km',{km:fmt(p.diameter_km)}):'',Number.isFinite(Number(p.temperature_c))?t('planet.temperature','Maximum temperature {c} °C',{c:fmt(p.temperature_c)}):''].filter(Boolean).join(' · ');
  const environment=p.gravity_milli_g!=null?'<div class="small muted">'+esc([
    t('planet.gravity','Gravity {g} g',{g:fmtDec(Number(p.gravity_milli_g)/1000,2)}),
    t('planet.atmosphere','Atmosphere: {type}',{type:t('planet.atmosphere.'+p.atmosphere_type,p.atmosphere_type)}),
    t('planet.toxicity','Toxicity {value}/100',{value:fmt(p.toxicity_index)}),
    t('planet.usableArea','Usable area {value}%',{value:fmt(p.usable_area_pct)}),
    t('planet.affinity','M {metal}% · N {nanite}% · P {plasma}% · D {data}%',{metal:fmtDec(Number(p.metal_affinity_bp||10000)/100,1),nanite:fmtDec(Number(p.nanite_affinity_bp||10000)/100,1),plasma:fmtDec(Number(p.plasma_affinity_bp||10000)/100,1),data:fmtDec(Number(p.data_affinity_bp||10000)/100,1)})
  ].join(' · '))+'</div>':'';
  const fieldFacts=field?'<div class="small muted">'+esc(t('planet.fields','Building fields {reserved}/{capacity} · {available} available',{reserved:fmt(field.reserved),capacity:fmt(field.capacity),available:fmt(field.available)}))+'</div><div role="meter" aria-label="'+esc(t('planet.fields','Building fields {reserved}/{capacity} · {available} available',{reserved:fmt(field.reserved),capacity:fmt(field.capacity),available:fmt(field.available)}))+'" aria-valuemin="0" aria-valuemax="'+Number(field.capacity)+'" aria-valuenow="'+Number(field.reserved)+'" style="height:5px;background:var(--line);border-radius:8px;overflow:hidden;margin-top:4px"><span style="display:block;height:100%;width:'+fieldPercent+'%;background:var(--accent)"></span></div>':'';
  const moonFacts=p.moon?t('planet.moon','Moon: {name} · {km} km diameter',{name:p.moon.name,km:fmt(p.moon.diameterKm)}):t('planet.noMoon','No moon formed');
  $('planetMeta').innerHTML='<div>'+esc(t('planet.coordinates','Coordinates')+' '+p.system_x+':'+p.system_y+':'+p.planet_slot+' · '+t('planet.population','Population')+' '+fmt(p.population)+workforce+upkeepText(p.production?.upkeep))+'</div>'+(planetFacts?'<div class="small muted">'+esc(planetFacts)+'</div>':'')+environment+fieldFacts+'<div class="small muted">'+esc(moonFacts)+'</div>';
  $('planetTypeBadge').textContent=planetTypeName(p.planet_type).toLocaleUpperCase(locale());
  $('orbits').textContent=fmt(e.wallet?.balance);
  const resources=[['metal','Metal'],['nanite','Nanites'],['plasma','Plasma'],['data','Data'],['energy_balance','Energy balance']];
  $('resourceCards').innerHTML=resources.map(([key,label])=>`<div class="resource"><span>${esc(t('resource.label.'+key,label))}</span><b>${fmt(p[key])}</b><div class="muted small">${key==='energy_balance'?esc(t('resource.energyBalance','Production − demand')):esc(t('resource.perHour','{amount} / hour',{amount:fmt(rates[key]||0)}))}</div></div>`).join('');
  renderBuildQueue(p);renderReturnReport();renderEmpireLevel();renderTaskBoard();
  const rj=e.activeResearchJob;
  $('researchStatus').innerHTML=rj?`${esc(researchInfo[rj.technology_key]||rj.technology_key)} → ${esc(t('common.levelShort','L{level}',{level:rj.target_level}))}<div class="small muted">${esc(t('common.completes','Completes'))} ${whenHtml(rj.completes_at)}</div>`:esc(t('research.none','No active research.'));
  const ex=e.expeditions||[];
  $('expeditionList').innerHTML=ex.slice(0,4).map(x=>`<div class="row" data-expedition-type="${esc(x.mission_type)}"><span>${esc(t('srv.expedition.'+x.mission_type,x.mission_type.replaceAll('_',' ')))} · ${esc(x.destination_code)}${x.status==='active'&&x.completes_at?` <span class="small muted">· ${esc(t('expedition.returns','returns'))} ${whenHtml(x.completes_at)}</span>`:''}</span><span class="tag">${esc(statusText(x.status))}</span></div>${x.outcome?`<div class="muted small">${esc(srv(null,x.outcome.narrative||''))}</div>`:''}`).join('')||esc(t('expedition.none','No expeditions yet.'));
  renderStorageHint();renderEnergyGrid();renderBuildingCards();renderResearchCards();renderFleet();renderColonies();renderPlanetNames();void renderMoonPanel(p);void renderMoonDestructionPanel(p);
  void renderNpcInbox();
}
// Static labels that name the planet actions are sent from.
function renderPlanetNames(){
  const name=currentPlanet()?.name||'';
  document.querySelectorAll('[data-planet-name]').forEach(el=>{el.textContent=name;});
}

function renderEnergyGrid(){
  const p=currentPlanet();const prod=p?.production;
  if(!prod?.energyPriority){$('energyGrid').innerHTML='';return;}
  const order=prod.energyPriority,stopped=new Set(prod.stoppedBuildings||[]);
  $('energyGrid').innerHTML=`<div class="row"><b>${esc(t('energy.title','Energy grid'))}</b><span class="muted">${esc(t('energy.used','{used} used / {total} generated · {demand} demanded',{used:fmt(prod.energyUsed),total:fmt(prod.energyProduction),demand:fmt(prod.energyDemand)}))}</span></div>`+order.map((key,i)=>{const efficiency=Number(prod.energyEfficiencyByBuilding?.[key]??(stopped.has(key)?0:1));const status=efficiency<=0?` <span class="tag">${esc(t('energy.stopped','Stopped: not enough energy'))}</span>`:efficiency<1?` <span class="tag">${esc(t('energy.partial','Reduced to {percent}%',{percent:Math.round(efficiency*100)}))}</span>`:'';return `<div class="row"><span>${i+1}. ${esc(buildingName(key))}${status}</span><span><button data-grid-up="${i}" ${i===0?'disabled':''} aria-label="${esc(t('energy.moveUp','Move {name} up',{name:buildingName(key)}))}"><span aria-hidden="true">↑</span></button> <button data-grid-down="${i}" ${i===order.length-1?'disabled':''} aria-label="${esc(t('energy.moveDown','Move {name} down',{name:buildingName(key)}))}"><span aria-hidden="true">↓</span></button></span></div>`}).join('');
  const move=(i,d)=>{const next=[...order];[next[i],next[i+d]]=[next[i+d],next[i]];return saveEnergyPriority(next)};
  document.querySelectorAll('[data-grid-up]').forEach(b=>{b.onclick=()=>move(Number(b.dataset.gridUp),-1);});
  document.querySelectorAll('[data-grid-down]').forEach(b=>{b.onclick=()=>move(Number(b.dataset.gridDown),1);});
}
async function saveEnergyPriority(order){try{const p=currentPlanet();await api(`/api/planets/${p.id}/energy-priority`,{method:'POST',body:JSON.stringify({order})});toast(t('energy.saved','Energy order saved'));await refresh()}catch(e){toast(e.message,true)}}
function queueFull(p){return (p.buildQueue||[]).length>=(p.buildQueueSlots||3)}
function renderBuildQueue(p){
  const q=p.buildQueue||(p.activeBuildingJob?[p.activeBuildingJob]:[]);
  const slots=p.buildQueueSlots||3;
  $('buildStatus').innerHTML=q.length?q.map((j,i)=>`<div class="row"><span>${i+1}. ${esc(buildingName(j.building_key))} → ${esc(t('common.levelShort','L{level}',{level:j.target_level}))}<span class="small muted"> · ${j.status==='active'?esc(t('common.completes','Completes')):esc(t('common.estimated','Estimated'))} ${whenHtml(j.completes_at)}</span></span><button data-cancel-build="${esc(j.id)}" aria-label="${esc(t('build.cancelNamed','Cancel {name} level {level}',{name:buildingName(j.building_key),level:j.target_level}))}">${esc(t('common.cancel','Cancel'))}</button></div>`).join('')+`<div class="small muted">${esc(t('build.queueInfo','{used} / {slots} queue slots',{used:q.length,slots}))} · ${esc((p.buildLines||1)===1?t('build.oneLine','1 build line'):t('build.lines','{count} build lines run at once',{count:p.buildLines}))} · ${esc(t('build.cancelRefunds','cancelling refunds the full cost'))}</div>`:esc(t('build.none','No active construction.'));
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
  $('buildingCards').innerHTML=Object.entries(buildingInfo).map(([key,[name]])=>{const desc=buildingDesc(key);const level=Number(p.buildings.find(b=>b.building_key===key)?.level||0);const disabled=queueFull(p);return `<article class="card"><div class="row"><h3>${esc(name)}</h3><span class="tag">${esc(t('common.levelTag','LV {level}',{level}))}</span></div><p class="muted small">${esc(desc)}</p><button data-build="${key}" aria-label="${esc(t('build.upgradeNamed','Upgrade {name} to level {level}',{name,level:level+1}))}" ${disabled?'disabled':''}>${esc(t('build.upgradeTo','Upgrade to {level}',{level:level+1}))}</button></article>`}).join('');
  document.querySelectorAll('#buildingCards [data-build]').forEach(b=>{b.onclick=()=>doBuild(b.dataset.build);});
}
function renderResearchCards(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const levels=Object.fromEntries(e.technologies.map(x=>[x.technology_key,Number(x.level)]));
  $('researchCards').innerHTML=researchBranches.map(([branch,path,techs])=>Object.entries(techs).map(([key,effect])=>{const level=levels[key]||0;return `<article class="card"><div class="row"><h3>${esc(researchInfo[key])}</h3><span class="tag">${esc(t('common.levelTag','LV {level}',{level}))}</span></div><p class="small"><b>${esc(branchName(branch))}</b> · ${esc(t('research.helps','helps {path}',{path:branchPath(path)}))}</p><p class="muted small">${esc(techEffectText(key,effect))}</p><button data-research="${key}" aria-label="${esc(t('research.startNamed','Research {name} level {level}',{name:researchInfo[key],level:level+1}))}" ${e.activeResearchJob?'disabled':''}>${esc(t('research.level','Research level {level}',{level:level+1}))}</button></article>`}).join('')).join('');
  document.querySelectorAll('[data-research]').forEach(b=>{b.onclick=()=>doResearch(b.dataset.research);});
}
async function doMoonDestruction(originPlanetId){
  try{
    const moonId=$('moonDestructionTarget').value;
    const quantity=Number($('moonDestructionQuantity').value||1);
    const max=Number($('moonDestructionQuantity').max||0);
    if(!moonId){throw new Error(t('moon.destructionChooseTarget','Choose a public player moon to target.'));}
    if(!Number.isInteger(quantity)||quantity<1||quantity>500||quantity>max){throw new Error(t('moon.destructionQuantityRange','Choose a whole number up to your available Singularity Engines (maximum 500).'));}
    const result=await api('/api/moon-destruction',{method:'POST',body:JSON.stringify({originPlanetId,moonId,ships:{singularity_engine:quantity}})});
    toast(t('moon.destructionStarted','Moon Destruction fleet launched · {distance} steps · arrives in {duration} · fuel {fuel}',{distance:result.distance,duration:fmtDuration(result.flightSeconds),fuel:fmt(result.fuelCost)}));
    await refresh();
  }catch(e){toast(e.message,true)}
}
async function renderMoonDestructionPanel(planet){
  const panel=$('moonDestructionPanel');
  if(!panel){return;}
  if(!planet){panel.style.display='none';panel.innerHTML='';return;}
  panel.style.display='';
  const planetId=planet.id;
  const available=Number((planet.ships||[]).find(x=>x.ship_key==='singularity_engine')?.quantity||0);
  try{
    const [targetResult,historyResult]=await Promise.all([
      available>0?api('/api/moon-destruction/targets?originPlanetId='+encodeURIComponent(planetId)):Promise.resolve({targets:[]}),
      api('/api/moon-destruction/missions?limit=10')
    ]);
    if(currentPlanet()?.id!==planetId){return;}
    const targets=targetResult.targets||[];
    const missions=historyResult.missions||[];
    const options=targets.map(x=>'<option value="'+esc(x.moonId)+'">'+esc(x.moonName)+' · '+esc(x.planetName)+' · '+esc(x.systemX+':'+x.systemY+':'+x.slot)+' · '+esc(x.empireName)+' · '+fmt(x.diameterKm)+' km · '+fmt(x.distance)+' '+esc(t('moon.destructionSteps','steps'))+'</option>').join('');
    const missionRows=missions.map(m=>{
      const status=m.status==='outbound'?t('moon.destructionOutbound','Outbound'):m.status==='returning'?t('moon.destructionReturning','Returning'):t('moon.destructionCompleted','Completed');
      const eventAt=m.status==='outbound'?m.arrivesAt:m.status==='returning'?m.returnsAt:m.resolvedAt;
      const result=m.targetMoonDestroyed?t('moon.destructionResultDestroyed','Moon destroyed'):m.battleOutcome?t('moon.destructionResultSurvived','Moon survived this attempt'):m.reason?t('moon.destructionResultStopped','Mission stopped: {reason}',{reason:m.reason}):'';
      return '<article class="card"><div class="row"><b>'+esc(m.targetMoonName||t('moon.destructionUnknownMoon','Moon no longer exists'))+' · '+esc(m.targetPlanetName||'')+'</b><span class="tag">'+esc(status)+'</span></div><div class="small muted">'+esc(m.originPlanetName||'')+' → '+esc(m.targetPlanetName||'')+' · '+fmtDuration(m.flightSeconds)+' · '+fmt(m.fuelCost)+' Plasma</div>'+(result?'<div class="small">'+esc(result)+'</div>':'')+(m.status==='returning'?'<div class="small muted">'+esc(t('moon.destructionReturningShips','Returning ships: {count}',{count:fmt(m.returningShipCount)}))+'</div>':'')+(eventAt?'<div class="small muted">'+esc(t('moon.destructionNextEvent','Next event'))+' '+whenHtml(eventAt)+'</div>':'')+'</article>';
    }).join('')||'<div class="small muted">'+esc(t('moon.noDestructionMissions','No Moon Destruction missions yet.'))+'</div>';
    const launchForm=available>0
      ?'<p class="muted small">'+esc(t('moon.destructionHint','Send Singularity Engines from this planet to attempt to destroy a visible enemy player moon. Normal PvP eligibility, peace, protection, alliance, fleet-slot and daily incoming limits apply. Ships and Plasma fuel are reserved at launch.'))+'</p><label for="moonDestructionTarget" class="small">'+esc(t('moon.destructionTarget','Enemy moon'))+'</label><select id="moonDestructionTarget">'+options+'</select><label for="moonDestructionQuantity" class="small">'+esc(t('moon.destructionQuantity','Singularity Engines'))+'</label><input id="moonDestructionQuantity" type="number" min="1" max="'+Math.min(500,available)+'" value="1"><div class="small muted">'+esc(t('moon.destructionRisk','The defender receives an incoming-mission warning. Moon survival and attacker ship loss are resolved by the server on arrival.'))+'</div><button id="moonDestructionLaunchBtn" style="margin-top:10px" '+(targets.length?'':'disabled')+'>'+esc(t('moon.launchDestruction','Launch Moon Destruction'))+'</button>'+(targets.length?'':'<p class="small muted">'+esc(t('moon.noDestructionTargets','No public player moons are within 40 coordinate steps of this planet.'))+'</p>')
      :'<p class="small muted">'+esc(t('moon.destructionNeedShip','Build a Singularity Engine at a Slipway to launch Moon Destruction missions.'))+'</p>';
    panel.innerHTML='<div class="row"><h3>'+esc(t('moon.destructionTitle','Moon Destruction mission'))+'</h3><span class="tag">'+esc(t('moon.destructionAvailable','{count} Singularity Engines available',{count:fmt(available)}))+'</span></div>'+launchForm+'<div class="divider"></div><div class="row"><h3>'+esc(t('moon.destructionHistory','Moon Destruction history'))+'</h3><span class="tag">'+fmt(missions.length)+'</span></div><div class="stack">'+missionRows+'</div>';
    const launchButton=$('moonDestructionLaunchBtn');
    if(launchButton){launchButton.onclick=()=>doMoonDestruction(planet.id);}
  }catch(e){
    if(currentPlanet()?.id!==planetId){return;}
    panel.innerHTML='<div class="row"><h3>'+esc(t('moon.destructionTitle','Moon Destruction mission'))+'</h3><span class="tag">'+esc(t('common.unavailable','Unavailable'))+'</span></div><p class="small muted">'+esc(e.message||t('moon.destructionLoadFailed','Moon targets could not be loaded.'))+'</p>';
  }
}
function renderFleet(){
  const p=currentPlanet();
  if(!p){return;}
  $('shipInventory').innerHTML=(p.ships||[]).map(s=>`<div class="card"><div class="row"><h3>${esc(shipInfo[s.ship_key]||s.ship_key)}</h3><b>${fmt(s.quantity)}</b></div><div class="muted small">${esc(t('fleet.availableAt','Available at {planet}',{planet:p.name}))}</div></div>`).join('')||`<div class="muted">${esc(t('fleet.noShipsAt','No ships at {planet}.',{planet:p.name}))}</div>`;
  setHtmlKeepingInputs($('shipCards'),Object.entries(shipInfo).map(([key,name])=>`<article class="card"><h3>${esc(name)}</h3><p class="small" data-ship-role="${key}">${esc(shipRole(key))}</p><p class="muted small">${esc(t('fleet.buildHint','Build 1–100 ships at once. A Slipway is required.'))}</p><div class="row"><label for="ship-qty-${key}" class="small">${esc(t('fleet.quantity','Quantity'))}</label><input id="ship-qty-${key}" type="number" min="1" max="100" value="1" style="max-width:90px"><button data-ship="${key}" aria-label="${esc(t('fleet.buildNamed','Build {name}',{name}))}">${esc(t('fleet.build','Build'))}</button></div></article>`).join(''));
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
