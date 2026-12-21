// ORVANTA client · Overview, buildings, research, fleet and colonies: the empire screens and their actions.
// Every screen here shows the selected planet (core.js currentPlanet()) and every action is sent from it.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const buildingInfo={deep_bore:['Deep Bore','Metal output'],nanite_hive:['Nanite Hive','Nanite output'],star_siphon:['Star Siphon','Plasma output'],energy_core:['Energy Core','Energy production'],codex:['Codex','Unlocks research'],slipway:['Slipway','Ship production'],memory_core:['Memory Core','Data production'],storage_sphere:['Storage Sphere','Storage for every resource'],orbital_ring:['Orbital Ring','Orbital operations']};
const researchInfo={alloy_science:'Alloy Science',plasma_containment:'Plasma Containment',quantum_mind:'Quantum Mind',drydock_doctrine:'Drydock Doctrine',star_atlas:'Star Atlas',far_listening:'Far Listening',overseer_ai:'Overseer AI'};
const researchBranches=[['Industry','builders',{alloy_science:'+2% metal and 1% faster building per level',plasma_containment:'+2% plasma per level, 4% less expedition fuel'}],['Quantum','researchers',{quantum_mind:'5% faster research and +2% data per level'}],['Military','raiders',{drydock_doctrine:'Ships build 3% faster per level'}],['Exploration','explorers',{star_atlas:'Expeditions return 3% sooner per level',far_listening:'Expeditions bring back 4% more per level'}],['Artificial Intelligence','idle players',{overseer_ai:'+1% to every resource per level'}]];
const shipInfo={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer',seed_ark:'Seed Ark'};
const shipRoles={spark:'Scout · light and cheap',falcon:'Skirmisher · hits Lances 50% harder',lance:'Breaker · hits Bastions 50% harder',bastion:'Line ship · hits Falcons 50% harder',wayfarer:'Hauler · salvages wreckage',seed_ark:'Founds a colony'};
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
const PLANET_ART_TYPES=new Set(['terran','volcanic','oceanic','glacial','arid','exotic']);
const GAME_ICON_NAMES=new Set(['nav-overview','nav-buildings','nav-research','nav-fleet','nav-combat','nav-explore','nav-npc-contracts','nav-pirates','nav-trade','nav-diplomacy','nav-science','nav-defense','nav-wreckage','nav-galaxy','nav-sectors','nav-community','nav-store','resource-metal','resource-nanite','resource-plasma','resource-data','resource-energy','building-deep_bore','building-nanite_hive','building-star_siphon','building-energy_core','building-codex','building-slipway','building-memory_core','building-storage_sphere','building-orbital_ring','ship-spark','ship-falcon','ship-lance','ship-bastion','ship-wayfarer','ship-seed_ark']);
function gameIcon(name,extraClass='game-icon'){
  const safeName=GAME_ICON_NAMES.has(name)?name:'nav-overview';
  return `<svg class="${extraClass}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="/icons/orvanta-sprite.svg#${safeName}"></use></svg>`;
}
function planetArtUrl(key){const safeKey=PLANET_ART_TYPES.has(key)?key:'terran';return `/icons/planet-${safeKey}.svg`;}
const SHIP_ART_TYPES=new Set(Object.keys(shipInfo));
function shipArtUrl(key){const safeKey=SHIP_ART_TYPES.has(key)?key:'spark';return `/icons/ships/ship-${safeKey}.svg`;}
function shipArtMarkup(key,variant='card'){
  const safeKey=SHIP_ART_TYPES.has(key)?key:'spark';
  const size=variant==='inventory'?64:84;
  return `<span class="ship-art-frame ship-art-frame--${variant} ship-art-${safeKey}" aria-hidden="true">${gameIcon('ship-'+safeKey,'ship-art-fallback')}<img class="ship-art-image" src="${shipArtUrl(safeKey)}" alt="" aria-hidden="true" loading="lazy" decoding="async" width="${size}" height="${size}" draggable="false"></span>`;
}


const BUILDING_ART_TYPES=new Set(Object.keys(buildingInfo));
function buildingArtUrl(key){const safeKey=BUILDING_ART_TYPES.has(key)?key:'deep_bore';return `/icons/buildings/building-${safeKey}.svg`;}
function buildingArtMarkup(key){
  const safeKey=BUILDING_ART_TYPES.has(key)?key:'deep_bore';
  return `<span class="building-art-frame building-art-${safeKey}" aria-hidden="true">${gameIcon('building-'+safeKey,'building-art-fallback')}<img class="building-art-image" src="${buildingArtUrl(safeKey)}" alt="" aria-hidden="true" loading="lazy" decoding="async" width="72" height="72" draggable="false"></span>`;
}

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
    return `<article class="card colony-card"><div class="colony-heading"><img class="colony-planet-art" src="${planetArtUrl(c.planet_type)}" alt="" aria-hidden="true" loading="lazy" decoding="async" width="54" height="54"><div class="colony-heading-copy"><div class="row"><h3>${esc(c.name)}</h3><span class="tag">${esc(colonyRoleShort(c.colony_role))}</span></div><div class="muted small">${c.system_x}:${c.system_y}:${c.planet_slot} · ${esc(planetTypeName(c.planet_type))}</div></div></div><div class="row colony-actions">${pick}</div>${role}</article>`;
  }).join('');
  const flights=(e.colonyMissions||[]).filter(m=>m.status==='outbound').map(m=>`<div class="row"><span>${esc(t('colony.arkTo','Seed Ark → {coords} · {name}',{coords:`${m.system_x}:${m.system_y}:${m.planet_slot}`,name:m.name}))}</span><span class="small muted">${esc(t('colony.arrives','Arrives'))} ${whenHtml(m.arrives_at)}</span></div>`).join('');
  const arks=Number((p.ships||[]).find(s=>s.ship_key==='seed_ark')?.quantity||0);
  setHtmlKeepingInputs($('colonyPanel'),`<div class="small muted">${esc(t('colony.rights','{used} / {total} colony rights used · {arks} Seed Ark at {planet}',{used:fmt(r.used),total:fmt(r.total),arks:fmt(arks),planet:p.name}))}</div>${list}${flights}<div class="grid2"><div><label for="colonyX">${esc(t('colony.systemX','System X'))}</label><input id="colonyX" type="number" value="${p.system_x}"></div><div><label for="colonyY">${esc(t('colony.systemY','System Y'))}</label><input id="colonyY" type="number" value="${p.system_y}"></div><div><label for="colonySlot">${esc(t('colony.slot','Slot (1–8)'))}</label><input id="colonySlot" type="number" min="1" max="8" value="1"></div><div><label for="colonyName">${esc(t('colony.name','Colony name'))}</label><input id="colonyName" maxlength="32" value="${esc(home()?.name.replace(/ Prime$/,'')||p.name)} ${esc(romanColony(colonies.length+2))}"></div><div><label for="colonyRole">${esc(t('colony.role','Role'))}</label><select id="colonyRole">${roleOptions('mining')}</select></div></div><button id="launchColonyBtn" ${arks<1||r.used>=r.total?'disabled':''}>${esc(t('colony.launch','Launch Seed Ark from {planet}',{planet:p.name}))}</button>`);
  $('launchColonyBtn').onclick=launchColony;
  document.querySelectorAll('[data-role-set]').forEach(b=>{b.onclick=()=>changeRole(b.dataset.roleSet,document.querySelector(`[data-role-select="${CSS.escape(b.dataset.roleSet)}"]`).value);});
  document.querySelectorAll('#colonyPanel [data-select-planet]').forEach(b=>{b.onclick=()=>selectPlanet(b.dataset.selectPlanet);});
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

function renderEmpire(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const rates=p.production?.netRatesPerHour||p.production?.ratesPerHour||{};
  const planetVisual=PLANET_ART_TYPES.has(p.planet_type)?p.planet_type:'terran';
  const planetHero=document.querySelector('.planet-hero');
  const planetImage=$('planetArtwork');
  if(planetHero){planetHero.dataset.planetType=planetVisual;}
  if(planetImage&&planetImage.dataset.planetType!==planetVisual){planetImage.src=planetArtUrl(planetVisual);planetImage.dataset.planetType=planetVisual;}
  $('planetKind').textContent=isHomePlanet(p)?t('planet.homeworld','HOMEWORLD'):t('planet.colonyRole','COLONY · {role}',{role:colonyRoleShort(p.colony_role)});
  $('planetName').innerHTML='<span class="planet-dot"></span>'+esc(p.name);
  const pop=p.production?.population;
  const workforce=pop?` / ${fmt(pop.cap)} · ${t('planet.workforce','workforce +{share}% output',{share:fmtDec((pop.workforce-1)*100,1)})}`:'';
  $('planetMeta').textContent=`${t('planet.coordinates','Coordinates')} ${p.system_x}:${p.system_y}:${p.planet_slot} · ${t('planet.population','Population')} ${fmt(p.population)}${workforce}${upkeepText(p.production?.upkeep)}`;
  $('planetTypeBadge').textContent=planetTypeName(p.planet_type).toLocaleUpperCase(locale());
  $('orbits').textContent=fmt(e.wallet?.balance);
  renderResourceBar(p,rates);
  renderBuildQueue(p);renderReturnReport();renderEmpireLevel();renderTaskBoard();
  const rj=e.activeResearchJob;
  $('researchStatus').innerHTML=rj?`${esc(researchInfo[rj.technology_key]||rj.technology_key)} → ${esc(t('common.levelShort','L{level}',{level:rj.target_level}))}<div class="small muted">${esc(t('common.completes','Completes'))} ${whenHtml(rj.completes_at)}</div>`:esc(t('research.none','No active research.'));
  const ex=e.expeditions||[];
  $('expeditionList').innerHTML=ex.slice(0,4).map(x=>`<div class="row" data-expedition-type="${esc(x.mission_type)}"><span>${esc(t('srv.expedition.'+x.mission_type,x.mission_type.replaceAll('_',' ')))} · ${esc(x.destination_code)}${x.status==='active'&&x.completes_at?` <span class="small muted">· ${esc(t('expedition.returns','returns'))} ${whenHtml(x.completes_at)}</span>`:''}</span><span class="tag">${esc(statusText(x.status))}</span></div>${x.outcome?`<div class="muted small">${esc(srv(null,x.outcome.narrative||''))}</div>`:''}`).join('')||esc(t('expedition.none','No expeditions yet.'));
  renderStorageHint();renderEnergyGrid();renderBuildingCards();renderResearchCards();renderFleet();renderColonies();renderPlanetNames();
  void renderNpcInbox();
}
// The resource bar sits above every screen, as in classic browser strategy games: stock, output per hour and how
// full storage is. Stock counts up each second from the server's figure and stops at the storage cap; the next
// refresh replaces it with the server's own number.
const RESOURCE_BAR=[['metal','Metal'],['nanite','Nanites'],['plasma','Plasma'],['data','Data']];
const resourceIcons={metal:'resource-metal',nanite:'resource-nanite',plasma:'resource-plasma',data:'resource-data',energy_balance:'resource-energy'};
const resourceLive={at:0,stock:{},rates:{},caps:{}};
function renderResourceBar(p,rates){
  resourceLive.at=Date.now();
  const prod=p.production||{};
  const items=RESOURCE_BAR.map(([key,label])=>{
    const stock=Number(p[key]||0),cap=Number(p[key+'_capacity']||0),rate=Number(rates[key]||0);
    resourceLive.stock[key]=stock;resourceLive.rates[key]=rate;resourceLive.caps[key]=cap;
    const share=cap>0?Math.min(1,stock/cap):0;
    const title=cap>0?t('resource.stockOf','{amount} of {capacity} stored',{amount:fmt(stock),capacity:fmt(cap)}):'';
    return `<div class="resource" data-resource="${key}" title="${esc(title)}"><div class="resource-heading">${gameIcon(resourceIcons[key])}<span>${esc(t('resource.label.'+key,label))}</span></div><b data-res-amount="${key}" class="${share>=1?'is-full':''}">${fmt(stock)}</b><div class="resource-rate small">${esc(t('resource.perHour','{amount} / hour',{amount:(rate>0?'+':'')+fmt(rate)}))}</div>${cap>0?`<div class="resource-meter" aria-hidden="true"><i data-res-meter="${key}" style="width:${(share*100).toFixed(1)}%"></i></div>`:''}</div>`;
  });
  const balance=Number(p.energy_balance||0);
  // How much of the grid's output is drawn; a full bar means every unit of energy is in use.
  const produced=Number(prod.energyProduction||0),drawn=Number(prod.energyUsed??prod.energyDemand??0);
  const energyMeter=produced>0?`<div class="resource-meter" aria-hidden="true"><i style="width:${(Math.min(1,drawn/produced)*100).toFixed(1)}%"></i></div>`:'';
  const energyTitle=prod.energyProduction!=null?t('resource.energyOf','{produced} produced, {used} used',{produced:fmt(prod.energyProduction),used:fmt(prod.energyUsed??prod.energyDemand)}):'';
  items.push(`<div class="resource" data-resource="energy_balance" title="${esc(energyTitle)}"><div class="resource-heading">${gameIcon(resourceIcons.energy_balance)}<span>${esc(t('resource.label.energy_balance','Energy balance'))}</span></div><b class="${balance<0?'danger':''}">${fmt(balance)}</b><div class="resource-rate small">${esc(t('resource.energyBalance','Production − demand'))}</div>${energyMeter}</div>`);
  $('resourceCards').innerHTML=items.join('');
}
function tickResourceBar(){
  if(document.hidden||!resourceLive.at){return;}
  const hours=(Date.now()-resourceLive.at)/3_600_000;
  for(const [key] of RESOURCE_BAR){
    const el=document.querySelector(`[data-res-amount="${key}"]`);
    if(!el){continue;}
    const cap=resourceLive.caps[key],start=resourceLive.stock[key],rate=resourceLive.rates[key];
    // Stock already at or over the cap stays as it is; production only fills free storage.
    const value=rate>0&&cap>0&&start<cap?Math.min(cap,start+rate*hours):start;
    const text=fmt(Math.floor(value));
    if(el.textContent!==text){el.textContent=text;}
    el.classList.toggle('is-full',cap>0&&value>=cap);
    const meter=document.querySelector(`[data-res-meter="${key}"]`);
    if(meter&&cap>0){meter.style.width=`${(Math.min(1,value/cap)*100).toFixed(1)}%`;}
  }
}
setInterval(tickResourceBar,1000);
// Static labels that name the planet actions are sent from.
function renderPlanetNames(){
  const name=currentPlanet()?.name||'';
  document.querySelectorAll('[data-planet-name]').forEach(el=>{el.textContent=name;});
}

function renderEnergyGrid(){
  const p=currentPlanet();const prod=p?.production;
  if(!prod?.energyPriority){$('energyGrid').innerHTML='';return;}
  const order=prod.energyPriority,stopped=new Set(prod.stoppedBuildings||[]);
  $('energyGrid').innerHTML=`<div class="row"><b>${esc(t('energy.title','Energy grid'))}</b><span class="muted">${esc(t('energy.used','{used} / {total} used · top runs first',{used:fmt(prod.energyUsed),total:fmt(prod.energyProduction)}))}</span></div>`+order.map((key,i)=>`<div class="row"><span>${i+1}. ${esc(buildingName(key))}${stopped.has(key)?` <span class="tag">${esc(t('energy.stopped','Stopped: not enough energy'))}</span>`:''}</span><span><button data-grid-up="${i}" ${i===0?'disabled':''} aria-label="${esc(t('energy.moveUp','Move {name} up',{name:buildingName(key)}))}"><span aria-hidden="true">↑</span></button> <button data-grid-down="${i}" ${i===order.length-1?'disabled':''} aria-label="${esc(t('energy.moveDown','Move {name} down',{name:buildingName(key)}))}"><span aria-hidden="true">↓</span></button></span></div>`).join('');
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
// Cost, time and any missing requirement of a building's next level, from the server's nextUpgrades. A cost the
// planet cannot pay yet is marked, as in classic strategy games; the server still decides.
const UPGRADE_RESOURCES=['metal','nanite','plasma','data'];
function upgradeDetails(p,key){
  const next=p.nextUpgrades?.[key];
  if(!next){return '';}
  if(next.maxed){return `<p class="upgrade-note small">${esc(t('build.maxLevel','Highest level reached'))}</p>`;}
  const costs=UPGRADE_RESOURCES.filter(r=>Number(next.costs?.[r])>0).map(r=>{const short=Number(p[r]||0)<Number(next.costs[r]);return `<li class="${short?'is-short':''}" title="${esc(resourceTitle(r))}">${gameIcon(resourceIcons[r])}<span class="visually-hidden">${esc(resourceTitle(r))}</span>${fmt(next.costs[r])}</li>`}).join('');
  const req=next.requirement?`<p class="upgrade-note small danger">${esc(t('build.requires','Requires {name} level {level}',{name:buildingInfo[next.requirement.key]?buildingName(next.requirement.key):(researchInfo[next.requirement.key]||next.requirement.key),level:next.requirement.required}))}</p>`:'';
  return `<div class="upgrade-details"><ul class="upgrade-costs" aria-label="${esc(t('build.costLabel','Cost of the next level'))}">${costs}</ul><p class="upgrade-time small">${esc(t('build.duration','Takes {duration}',{duration:fmtDuration(next.seconds)}))}</p>${req}</div>`;
}
function renderBuildingCards(){
  const p=currentPlanet();
  if(!p){return;}
  $('buildingCards').innerHTML=Object.entries(buildingInfo).map(([key,[name]])=>{const desc=buildingDesc(key);const level=Number(p.buildings.find(b=>b.building_key===key)?.level||0);const disabled=queueFull(p);return `<article class="card building-card"><div class="game-card-heading">${buildingArtMarkup(key)}<div class="game-card-heading-copy"><div class="row"><h3>${esc(name)}</h3><span class="tag">${esc(t('common.levelTag','LV {level}',{level}))}</span></div><p class="muted small">${esc(desc)}</p></div></div>${upgradeDetails(p,key)}<button data-build="${key}" aria-label="${esc(t('build.upgradeNamed','Upgrade {name} to level {level}',{name,level:level+1}))}" ${disabled?'disabled':''}>${esc(t('build.upgradeTo','Upgrade to {level}',{level:level+1}))}</button></article>`}).join('');
  document.querySelectorAll('#buildingCards [data-build]').forEach(b=>{b.onclick=()=>doBuild(b.dataset.build);});
  document.querySelectorAll('#buildingCards .building-art-image').forEach(img=>{img.addEventListener('error',()=>img.closest('.building-art-frame')?.classList.add('is-fallback'),{once:true});});
}
function renderResearchCards(){
  const e=state.empire,p=currentPlanet();
  if(!e||!p){return;}
  const levels=Object.fromEntries(e.technologies.map(x=>[x.technology_key,Number(x.level)]));
  $('researchCards').innerHTML=researchBranches.map(([branch,path,techs])=>Object.entries(techs).map(([key,effect])=>{const level=levels[key]||0;return `<article class="card research-card"><div class="game-card-heading"><span class="game-icon-tile">${gameIcon('nav-research')}</span><div class="game-card-heading-copy"><div class="row"><h3>${esc(researchInfo[key])}</h3><span class="tag">${esc(t('common.levelTag','LV {level}',{level}))}</span></div><p class="small"><b>${esc(branchName(branch))}</b> · ${esc(t('research.helps','helps {path}',{path:branchPath(path)}))}</p></div></div><p class="muted small">${esc(techEffectText(key,effect))}</p><button data-research="${key}" aria-label="${esc(t('research.startNamed','Research {name} level {level}',{name:researchInfo[key],level:level+1}))}" ${e.activeResearchJob?'disabled':''}>${esc(t('research.level','Research level {level}',{level:level+1}))}</button></article>`}).join('')).join('');
  document.querySelectorAll('[data-research]').forEach(b=>{b.onclick=()=>doResearch(b.dataset.research);});
}
function renderFleet(){
  const p=currentPlanet();
  if(!p){return;}
  $('shipInventory').innerHTML=(p.ships||[]).map(s=>`<div class="card ship-inventory-card"><div class="game-card-heading">${shipArtMarkup(s.ship_key,'inventory')}<div class="game-card-heading-copy"><div class="row"><h3>${esc(shipInfo[s.ship_key]||s.ship_key)}</h3><b class="ship-count">${fmt(s.quantity)}</b></div><div class="muted small">${esc(t('fleet.availableAt','Available at {planet}',{planet:p.name}))}</div></div></div></div>`).join('')||`<div class="muted">${esc(t('fleet.noShipsAt','No ships at {planet}.',{planet:p.name}))}</div>`;
  setHtmlKeepingInputs($('shipCards'),Object.entries(shipInfo).map(([key,name])=>`<article class="card ship-card"><div class="game-card-heading">${shipArtMarkup(key,'card')}<div class="game-card-heading-copy"><h3>${esc(name)}</h3><p class="small" data-ship-role="${key}">${esc(shipRole(key))}</p></div></div><p class="muted small">${esc(t('fleet.buildHint','Build 1–100 ships at once. A Slipway is required.'))}</p><div class="row"><label for="ship-qty-${key}" class="small">${esc(t('fleet.quantity','Quantity'))}</label><input id="ship-qty-${key}" type="number" min="1" max="100" value="1" style="max-width:90px"><button data-ship="${key}" aria-label="${esc(t('fleet.buildNamed','Build {name}',{name}))}">${esc(t('fleet.build','Build'))}</button></div></article>`).join(''));
  document.querySelectorAll('[data-ship]').forEach(b=>{b.onclick=()=>doShip(b.dataset.ship);});
  document.querySelectorAll('#shipInventory .ship-art-image,#shipCards .ship-art-image').forEach(img=>{
    img.addEventListener('error',()=>img.closest('.ship-art-frame')?.classList.add('is-fallback'),{once:true});
  });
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
