// ORVANTA client · Sector control, operations and mega projects.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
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
    $('sectorCards').innerHTML=sectors.map(s=>{
      const leaders=(s.influence_leaders||[]).slice(0,3).map(x=>`${esc(x.tag)} ${fmt(x.points)}`).join(' · ')||'No influence recorded';
      const controller=s.controller_tag?`${esc(s.controller_tag)} · ${esc(s.controller_name)}`:'Unclaimed';
      return `<article class="card"><div class="row"><h3>${esc(s.display_name)}</h3><span class="tag">${esc(t('sectors.systems','{count} systems',{count:fmt(s.system_count)}))}</span></div><p class="small">Controller: <b>${controller}</b></p><p class="muted small">Colonies: ${fmt(s.colony_count)} · Influence: ${leaders}</p>${s.isControlledByMyAlliance?'<span class="green small">Controlled by your alliance</span>':''}</article>`;
    }).join('')||emptyState(t('sectors.none','No sectors are available.'));
    $('sectorOperationList').innerHTML=(operations.operations||[]).map(o=>`<article class="card"><div class="row"><b>${esc(o.operation_type.toUpperCase())} · ${esc(o.sector_name)}</b><span class="tag">${esc(o.status.toUpperCase())}</span></div><p class="muted small">${esc(t('fleet.returnsBy','Fleet returns'))} ${whenHtml(o.completes_at)} · Fuel: ${fmt(o.fuel_cost)} plasma</p>${o.outcome?`<p class="small">Influence earned: <b class="gold">${fmt(o.influence_awarded)}</b></p>`:''}</article>`).join('')||emptyState(t('sectors.noOperations','No sector operations yet.'));
    setHtmlKeepingInputs($('megaProjectList'),(projects.projects||[]).map(project=>{
      const req=project.requirements||{},fund=project.funded||{};
      const pct=Math.min(100,Math.floor(['metal','nanite','plasma','data'].reduce((sum,k)=>sum+(Number(fund[k]||0)/Math.max(1,Number(req[k]||0))),0)/4*100));
      const effect=({galactic_gate:'20% faster sector operations',orbital_shipyard:'10% faster ship production in sector',research_array:'10% faster research in sector'})[project.project_type]||'';
      const contributionInputs=project.canContribute?`<div class="grid2">${['metal','nanite','plasma','data'].map(k=>`<div><label for="mega-resource-${esc(project.id)}-${k}">${k}</label><input id="mega-resource-${esc(project.id)}-${k}" type="number" min="0" max="1000000" value="0" data-mega-resource="${k}"></div>`).join('')}</div><button data-mega-contribute="${esc(project.id)}" aria-label="${esc(t('sectors.contributeNamed','Contribute resources from {planet} to the {project}',{planet:currentPlanet()?.name||'',project:project.project_type.replaceAll('_',' ')}))}" style="margin-top:8px">${esc(t('sectors.contributeFrom','Contribute from {planet}',{planet:currentPlanet()?.name||''}))}</button>`:(project.isMyAlliance&&project.status==='funding'&&!project.sector_held?'<p class="muted small">Your alliance lost this sector. Retake it to keep funding the project.</p>':'');
      return `<article class="card" data-mega-card="${esc(project.id)}"><div class="row"><h3>${esc(project.project_type.replaceAll('_',' ').toUpperCase())}</h3><span class="tag">${esc(project.status.toUpperCase())}</span></div><p class="muted small">${esc(project.alliance_tag)} · ${esc(project.sector_name)}</p><p class="small">${effect}</p><div class="bar"><i style="width:${pct}%"></i></div><p class="muted small">Funding progress: ${pct}% · Contributors: ${fmt(project.contribution_count)}</p><p class="muted small">${['metal','nanite','plasma','data'].map(k=>`${k}: ${fmt(fund[k]||0)} / ${fmt(req[k]||0)}`).join(' · ')}</p>${project.status==='building'?`<p class="small">${esc(t('sectors.constructionCompletes','Construction completes'))} ${whenHtml(project.completes_at)}</p>`:''}${contributionInputs}</article>`;
    }).join('')||emptyState(t('sectors.noProjects','No megastructure projects announced. Your alliance must control a sector before its officers can start one.')));
    $('seasonRankings').innerHTML=(rankings.entries||[]).map(row=>`<div class="row"><span><b>#${fmt(row.rank)}</b> ${esc(row.display_name||row.name||row.tag)} ${row.isMe||row.isMyAlliance?'<span class="tag">YOU</span>':''}</span><b class="gold">${fmt(row.score)} pts</b></div>`).join('')||emptyState(t('sectors.noScores','No seasonal scores yet. Complete sector operations or support an alliance megaproject.'));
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
  try{const sectorKey=$('megaProjectSector').value;if(!sectorKey){throw new Error('Your alliance must control a sector first.');}await api('/api/megastructures',{method:'POST',body:JSON.stringify({sectorKey,projectType:$('megaProjectType').value})});toast(t('sectors.announced','Alliance megaproject announced. Members can now contribute.'));await renderSectors();}catch(error){toast(error.message,true)}
}
async function contributeMegaProject(projectId){
  try{const card=document.querySelector(`[data-mega-card="${CSS.escape(projectId)}"]`);const resources={};card.querySelectorAll('[data-mega-resource]').forEach(input=>{const value=Number(input.value||0);if(!Number.isSafeInteger(value)||value<0){throw new Error('Resource contribution must be a non-negative integer.');}resources[input.dataset.megaResource]=value;});const result=await api(`/api/megastructures/${encodeURIComponent(projectId)}/contributions`,{method:'POST',idempotent:true,body:JSON.stringify({planetId:currentPlanet().id,resources})});toast(result.ready?t('sectors.funded','Project fully funded; construction has started.'):t('sectors.contributed','Alliance contribution recorded.'));clearTouched(card);await refresh();if(state.tab!=='sectors'){await renderSectors();}}catch(error){toast(error.message,true)}
}
