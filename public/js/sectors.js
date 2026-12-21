// ORVANTA client · Sector control, operations and mega projects.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const megaEffects={galactic_gate:'20% faster sector operations',orbital_shipyard:'10% faster ship production in sector',research_array:'10% faster research in sector'};
function megaName(type){return t('srv.mega.'+type,String(type||'').replaceAll('_',' '))}

const SECTOR_ATLAS_LAYOUT=[
  [['haven-nw','nw'],['haven-n','n'],['haven-ne','ne']],
  [['haven-w','w'],['haven-core','core'],['haven-e','e']],
  [['haven-sw','sw'],['haven-s','s'],['haven-se','se']]
];
function sectorAtlasMarkup(sectors){
  const entries=Array.isArray(sectors)?sectors:[];
  if(!entries.length){return'';}
  const byKey=new Map(entries.map(sector=>[sector.sector_key,sector]));
  const controlled=entries.filter(sector=>sector.isControlledByMyAlliance).length;
  const cells=SECTOR_ATLAS_LAYOUT.flat().map(([key,position])=>{
    const sector=byKey.get(key);
    if(!sector){return `<div class="sector-atlas-cell sector-atlas-cell--missing" role="listitem"><span class="sector-atlas-position">${esc(position.toUpperCase())}</span><span class="sector-atlas-missing">${esc(t('sectors.map.unavailable','Unavailable'))}</span></div>`;}
    const status=sector.isControlledByMyAlliance?'mine':sector.controller_tag?'held':'open';
    const statusLabel=t('sectors.map.status.'+status,status==='mine'?'ALLIED':status==='held'?'HELD':'OPEN');
    const controller=sector.controller_tag||t('sectors.map.unclaimed','Unclaimed');
    const leading=(sector.influence_leaders||[])[0];
    const influence=leading?t('sectors.map.leading','Top influence: {tag} · {points}',{tag:leading.tag,points:fmt(leading.points)}):t('sectors.noInfluence','No influence recorded');
    return `<article class="sector-atlas-cell sector-atlas-cell--${status} sector-atlas-cell--${position}" role="listitem" aria-label="${esc(sector.display_name)} · ${esc(statusLabel)}">
      <div class="sector-atlas-cell-head"><span class="sector-atlas-position">${esc(t('sectors.map.position.'+position,position.toUpperCase()))}</span><span class="sector-atlas-status">${esc(statusLabel)}</span></div>
      <h4>${esc(sector.display_name)}</h4>
      <div class="sector-atlas-controller">${esc(controller)}</div>
      <div class="sector-atlas-metrics"><span>${esc(t('sectors.systems','{count} systems',{count:fmt(sector.system_count)}))}</span><span>${esc(t('sectors.map.colonies','{count} colonies',{count:fmt(sector.colony_count)}))}</span></div>
      <p class="sector-atlas-influence">${esc(influence)}</p>
      <button class="sector-atlas-jump" type="button" data-sector-jump="${esc(key)}" aria-label="${esc(t('sectors.map.openNamed','View details for {name}',{name:sector.display_name}))}">${esc(t('sectors.map.openAction','View details'))}</button>
    </article>`;
  }).join('');
  const title=t('sectors.map.title','Sector control atlas');
  const summary=t('sectors.map.summary','{controlled} / {total} sectors controlled by your alliance',{controlled:fmt(controlled),total:fmt(entries.length)});
  return `<section class="sector-atlas-card" aria-label="${esc(t('sectors.map.aria','Haven Reach control grid with nine sectors'))}">
    <div class="sector-atlas-heading"><div><span class="sector-atlas-kicker">${esc(t('sectors.map.kicker','HAVEN REACH · SECTOR CONTROL'))}</span><h3>${esc(title)}</h3></div><span class="sector-atlas-summary">${esc(summary)}</span></div>
    <div class="sector-atlas-grid" role="list" aria-label="${esc(title)}">${cells}</div>
    <div class="sector-atlas-legend">
      <span class="sector-atlas-legend-item"><i class="sector-atlas-legend-dot is-mine"></i>${esc(t('sectors.map.legend.mine','Controlled by your alliance'))}</span>
      <span class="sector-atlas-legend-item"><i class="sector-atlas-legend-dot is-held"></i>${esc(t('sectors.map.legend.held','Controlled by another alliance'))}</span>
      <span class="sector-atlas-legend-item"><i class="sector-atlas-legend-dot is-open"></i>${esc(t('sectors.map.legend.open','Unclaimed'))}</span>
    </div>
  </section>`;
}

function bindSectorAtlasNavigation(){
  document.querySelectorAll('#sectorCards .sector-atlas-jump[data-sector-jump]').forEach(button=>{
    const jumpToSector=()=>{
      const sectorKey=button.dataset.sectorJump;
      const card=Array.from(document.querySelectorAll('#sectorCards .sector-detail-card')).find(item=>item.dataset.sectorDetail===sectorKey);
      if(!card){return;}
      const reduceMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'center',inline:'nearest'});
      if(!reduceMotion){
        card.classList.remove('is-atlas-target');
        void card.offsetWidth;
        card.classList.add('is-atlas-target');
        card.addEventListener('animationend',()=>card.classList.remove('is-atlas-target'),{once:true});
      }
    };
    button.addEventListener('click',jumpToSector);
  });
}

async function renderSectors(){
  try{
    const [overview,operations,projects,season,rankings]=await Promise.all([
      api('/api/sectors'),api('/api/sectors/operations'),api('/api/megastructures'),api('/api/seasons/current'),api('/api/seasons/leaderboard?category='+encodeURIComponent($('seasonRankCategory').value||'players'))
    ]);
    const sectors=overview.sectors||[];
    const options=sectors.map(s=>`<option value="${esc(s.sector_key)}">${esc(s.display_name)}</option>`).join('');
    setOptions($('sectorOperationTarget'),options);
    setOptions($('megaProjectSector'),sectors.filter(s=>s.isControlledByMyAlliance).map(s=>`<option value="${esc(s.sector_key)}">${esc(s.display_name)}</option>`).join('')||`<option value="">${esc(t('sectors.noneControlled','No sector controlled by your alliance'))}</option>`);
    $('seasonTag').textContent=season.season?t('sectors.seasonLeft','{name} · {duration} left',{name:season.season.name,duration:fmtDuration(Math.max(0,Number(season.season.seconds_remaining||0)))}):t('sectors.noSeason','NO ACTIVE SEASON');
    $('sectorCards').innerHTML=sectorAtlasMarkup(sectors)+sectors.map(s=>{
      const leaders=(s.influence_leaders||[]).slice(0,3).map(x=>`${esc(x.tag)} ${fmt(x.points)}`).join(' · ')||esc(t('sectors.noInfluence','No influence recorded'));
      const controller=s.controller_tag?`${esc(s.controller_tag)} · ${esc(s.controller_name)}`:esc(t('galaxy.unclaimed','Unclaimed'));
      return `<article class="card sector-detail-card" data-sector-detail="${esc(s.sector_key)}"><div class="row"><h3>${esc(s.display_name)}</h3><span class="tag">${esc(t('sectors.systems','{count} systems',{count:fmt(s.system_count)}))}</span></div><p class="small">${esc(t('sectors.controller','Controller:'))} <b>${controller}</b></p><p class="muted small">${esc(t('sectors.colonies','Colonies: {count}',{count:fmt(s.colony_count)}))} · ${esc(t('sectors.influence','Influence:'))} ${leaders}</p>${s.isControlledByMyAlliance?`<span class="green small">${esc(t('sectors.controlled','Controlled by your alliance'))}</span>`:''}</article>`;
    }).join('')||emptyState(t('sectors.none','No sectors are available.'));
    bindSectorAtlasNavigation();
    $('sectorOperationList').innerHTML=(operations.operations||[]).map(o=>`<article class="card"><div class="row"><b>${esc(t('sectors.op.'+o.operation_type,o.operation_type).toLocaleUpperCase(locale()))} · ${esc(o.sector_name)}</b><span class="tag">${esc(statusTag(o.status))}</span></div><p class="muted small">${esc(t('fleet.returnsBy','Fleet returns'))} ${whenHtml(o.completes_at)} · ${esc(t('sectors.fuel','Fuel: {amount} plasma',{amount:fmt(o.fuel_cost)}))}</p>${o.outcome?`<p class="small">${esc(t('sectors.influenceEarned','Influence earned:'))} <b class="gold">${fmt(o.influence_awarded)}</b></p>`:''}</article>`).join('')||emptyState(t('sectors.noOperations','No sector operations yet.'));
    setHtmlKeepingInputs($('megaProjectList'),(projects.projects||[]).map(project=>{
      const req=project.requirements||{},fund=project.funded||{};
      const pct=Math.min(100,Math.floor(['metal','nanite','plasma','data'].reduce((sum,k)=>sum+(Number(fund[k]||0)/Math.max(1,Number(req[k]||0))),0)/4*100));
      const effect=megaEffects[project.project_type]?esc(t('sectors.effect.'+project.project_type,megaEffects[project.project_type])):'';
      const contributionInputs=project.canContribute?`<div class="grid2">${['metal','nanite','plasma','data'].map(k=>`<div><label for="mega-resource-${esc(project.id)}-${k}">${esc(resourceTitle(k))}</label><input id="mega-resource-${esc(project.id)}-${k}" type="number" min="0" max="1000000" value="0" data-mega-resource="${k}"></div>`).join('')}</div><button data-mega-contribute="${esc(project.id)}" aria-label="${esc(t('sectors.contributeNamed','Contribute resources from {planet} to the {project}',{planet:currentPlanet()?.name||'',project:megaName(project.project_type)}))}" style="margin-top:8px">${esc(t('sectors.contributeFrom','Contribute from {planet}',{planet:currentPlanet()?.name||''}))}</button>`:(project.isMyAlliance&&project.status==='funding'&&!project.sector_held?`<p class="muted small">${esc(t('sectors.lostSector','Your alliance lost this sector. Retake it to keep funding the project.'))}</p>`:'');
      return `<article class="card" data-mega-card="${esc(project.id)}"><div class="row"><h3>${esc(megaName(project.project_type).toLocaleUpperCase(locale()))}</h3><span class="tag">${esc(statusTag(project.status))}</span></div><p class="muted small">${esc(project.alliance_tag)} · ${esc(project.sector_name)}</p><p class="small">${effect}</p><div class="bar"><i style="width:${pct}%"></i></div><p class="muted small">${esc(t('sectors.funding','Funding progress: {percent}% · Contributors: {count}',{percent:pct,count:fmt(project.contribution_count)}))}</p><p class="muted small">${['metal','nanite','plasma','data'].map(k=>`${esc(resourceTitle(k))}: ${fmt(fund[k]||0)} / ${fmt(req[k]||0)}`).join(' · ')}</p>${project.status==='building'?`<p class="small">${esc(t('sectors.constructionCompletes','Construction completes'))} ${whenHtml(project.completes_at)}</p>`:''}${contributionInputs}</article>`;
    }).join('')||emptyState(t('sectors.noProjects','No megastructure projects announced. Your alliance must control a sector before its officers can start one.')));
    $('seasonRankings').innerHTML=(rankings.entries||[]).map(row=>`<div class="row"><span><b>#${fmt(row.rank)}</b> ${esc(row.display_name||row.name||row.tag)} ${row.isMe||row.isMyAlliance?`<span class="tag">${esc(t('sectors.youTag','YOU'))}</span>`:''}</span><b class="gold">${esc(t('sectors.points','{score} pts',{score:fmt(row.score)}))}</b></div>`).join('')||emptyState(t('sectors.noScores','No seasonal scores yet. Complete sector operations or support an alliance megaproject.'));
    document.querySelectorAll('[data-mega-contribute]').forEach(button=>{button.onclick=()=>contributeMegaProject(button.dataset.megaContribute);});
  }catch(error){loadFailed('sectorCards',error,renderSectors)}
}
async function launchSectorOperation(){
  try{
    const ships={};
    for(const key of ['spark','falcon','lance','bastion','wayfarer']){const n=Number($('sector'+key[0].toUpperCase()+key.slice(1)).value||0);if(!Number.isInteger(n)||n<0||n>500){throw new Error(t('sectors.invalidQuantity','Invalid {ship} quantity.',{ship:shipInfo[key]}));}if(n>0){ships[key]=n;}}
    if(!Object.keys(ships).length){throw new Error(t('ships.chooseOne','Choose at least one ship.'));}
    if(Object.values(ships).reduce((a,b)=>a+b,0)>1000){throw new Error(t('sectors.maxShips','A sector operation may contain at most 1,000 ships.'));}
    const p=currentPlanet();
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const result=await api('/api/sectors/operations',{method:'POST',idempotent:true,body:JSON.stringify({originPlanetId:p.id,sectorKey:$('sectorOperationTarget').value,operationType:$('sectorOperationType').value,ships})});
    toast(t('sectors.launched','Sector operation launched · back in {duration} · {fuel} plasma',{duration:fmtDuration(result.durationSeconds),fuel:fmt(result.fuelCost)}));await refresh();if(state.tab!=='sectors'){await renderSectors();}
  }catch(error){toast(error.message,true)}
}
async function createMegaProject(){
  try{const sectorKey=$('megaProjectSector').value;if(!sectorKey){throw new Error(t('sectors.needSector','Your alliance must control a sector first.'));}await api('/api/megastructures',{method:'POST',body:JSON.stringify({sectorKey,projectType:$('megaProjectType').value})});toast(t('sectors.announced','Alliance megaproject announced. Members can now contribute.'));await renderSectors();}catch(error){toast(error.message,true)}
}
async function contributeMegaProject(projectId){
  try{const card=document.querySelector(`[data-mega-card="${CSS.escape(projectId)}"]`);const resources={};card.querySelectorAll('[data-mega-resource]').forEach(input=>{const value=Number(input.value||0);if(!Number.isSafeInteger(value)||value<0){throw new Error(t('sectors.badContribution','Resource contribution must be a non-negative integer.'));}resources[input.dataset.megaResource]=value;});const result=await api(`/api/megastructures/${encodeURIComponent(projectId)}/contributions`,{method:'POST',idempotent:true,body:JSON.stringify({planetId:currentPlanet().id,resources})});toast(result.ready?t('sectors.funded','Project fully funded; construction has started.'):t('sectors.contributed','Alliance contribution recorded.'));clearTouched(card);await refresh();if(state.tab!=='sectors'){await renderSectors();}}catch(error){toast(error.message,true)}
}
