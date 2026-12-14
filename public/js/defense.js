// ORVANTA client · Planetary defense, alliance support and wreckage salvage.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
// Metal, nanite and plasma in one line, zeros included, so reserved and remaining amounts line up.
function resourceLine(values){return ['metal','nanite','plasma'].map(k=>`${fmt(values?.[k]||0)} ${unitName(k)}`).join(' · ')}
const defenseNames={};
function defenseName(key){return defenseNames[key]||String(key).replaceAll('_',' ')}
async function renderDefense(){
  try{
    const p=currentPlanet();
    if(!p){return;}
    const [catalog,planet,eligible,deployments]=await Promise.all([
      api('/api/defense/catalog'),api(`/api/defense/planet?planetId=${encodeURIComponent(p.id)}`),
      api('/api/alliances/defense-eligible-planets'),api('/api/alliances/defense-deployments')
    ]);
    $('supportOriginPlanet').value=planetLabel(p);
    for(const d of catalog.defenses||[]){defenseNames[d.key]=d.name;}
    const counts=Object.fromEntries((planet.defenses||[]).map(d=>[d.key,Number(d.quantity||0)]));
    setHtmlKeepingInputs($('defenseCards'),(catalog.defenses||[]).map(d=>`<article class="card"><div class="row"><h3>${esc(d.name)}</h3><span class="tag">${esc(t('defense.built','{count} built',{count:fmt(counts[d.key]||0)}))}</span></div><p class="muted small">${esc(t('defense.stats','Hull {hull} · Shield {shield} · Attack {attack}',{hull:fmt(d.hull),shield:fmt(d.shield),attack:fmt(d.attack)}))}<br>${esc(t('defense.costs','Costs / unit: {costs}',{costs:resourceLine(d.costs)}))}<br>${esc(t('defense.buildTime','Build time / unit: {duration} · Limit {limit}',{duration:fmtDuration(d.buildSeconds),limit:fmt(d.maxPerPlanet)}))}</p><div class="row"><label for="defense-qty-${esc(d.key)}">${esc(t('fleet.quantity','Quantity'))}</label><input id="defense-qty-${esc(d.key)}" type="number" min="1" max="100" value="1" data-defense-qty="${esc(d.key)}" style="max-width:110px"><button data-build-defense="${esc(d.key)}" aria-label="${esc(t('defense.buildNamed','Start building {name} on {planet}',{name:d.name,planet:p.name}))}" ${(counts[d.key]||0)>=d.maxPerPlanet||!!planet.activeJob?'disabled':''}>${esc(t('defense.start','Start construction'))}</button></div></article>`).join('')||emptyState(t('defense.none','No defense structures configured.')));
    $('defenseJobs').innerHTML=(planet.jobs||[]).map(j=>`<div class="row"><span><b>${fmt(j.quantity)} ${esc(defenseName(j.defense_key))}</b><br><span class="muted">${esc(t('common.completes','Completes'))} ${whenHtml(j.completes_at)}</span></span><span class="tag">${esc(statusText(j.status))}</span></div>`).join('')||emptyState(t('defense.noJobs','No active defense construction on {planet}.',{planet:p.name}));
    const allies=eligible.planets||[];
    setOptions($('supportHostPlanet'),`<option value="">${esc(allies.length?t('defense.chooseAlly','Choose an ally planet…'):t('defense.joinAlliance','Join an alliance to see eligible planets'))}</option>`+allies.map(a=>`<option value="${esc(a.planet_id)}">${esc(a.display_name||a.username)} · ${esc(a.empire_name)} — ${esc(a.planet_name)} (${a.system_x}:${a.system_y}:${a.planet_slot})</option>`).join(''));
    $('supportHostPlanet').disabled=!allies.length;
    lockButton($('deploySupportBtn'),!allies.length);
    $('supportDeployments').innerHTML=(deployments.deployments||[]).map(d=>{
      const when=d.status==='outbound'&&d.arrives_at?`${esc(t('defense.arrival','Arrival'))} ${whenHtml(d.arrives_at)}`:d.status==='returning'&&d.return_at?`${esc(t('defense.return','Return'))} ${whenHtml(d.return_at)}`:'';
      const recall=d.donor_user_id===state.user.id&&d.status==='active'?`<button data-recall-support="${esc(d.id)}" aria-label="${esc(t('defense.recallNamed','Recall the support fleet at {planet}',{planet:d.host_planet_name}))}">${esc(t('defense.recall','Recall support fleet'))}</button>`:'';
      return `<article class="card"><div class="row"><b>${esc(d.donor_empire_name)} → ${esc(d.host_empire_name)}</b><span class="tag">${esc(statusTag(d.status))}</span></div><p class="muted small">${esc(d.origin_planet_name)} → ${esc(d.host_planet_name)}<br>${esc(t('combat.ships','Ships'))}: ${esc(fmtAmounts(d.ships_remaining))}<br>${when}</p>${recall}</article>`;
    }).join('')||emptyState(t('defense.noDeployments','No alliance defense deployments. Join an alliance and select an ally planet to send support.'));
    document.querySelectorAll('[data-build-defense]').forEach(b=>{b.onclick=()=>buildDefense(b.dataset.buildDefense);});
    document.querySelectorAll('[data-recall-support]').forEach(b=>{b.onclick=()=>recallAllianceSupport(b.dataset.recallSupport);});
  }catch(e){loadFailed('defenseCards',e,renderDefense)}
}
async function buildDefense(defenseKey){
  try{const p=currentPlanet();const input=document.querySelector(`[data-defense-qty="${CSS.escape(defenseKey)}"]`);const quantity=Number(input?.value||1);const result=await api('/api/defense/build',{method:'POST',body:JSON.stringify({planetId:p.id,defenseKey,quantity})});toast(t('defense.started','Defense construction started · {duration}',{duration:fmtDuration(result.durationSeconds)}));clearTouched($('defenseCards'));await refresh();if(state.tab!=='defense'){await renderDefense();}}catch(e){toast(e.message,true)}
}
async function deployAllianceSupport(){
  try{
    const p=currentPlanet();const hostPlanetId=$('supportHostPlanet').value;
    if(!hostPlanetId){throw new Error(t('defense.chooseAllyError','Choose an ally planet.'));}
    const ships={spark:Number($('supportSpark').value||0),falcon:Number($('supportFalcon').value||0),lance:Number($('supportLance').value||0),bastion:Number($('supportBastion').value||0),wayfarer:Number($('supportWayfarer').value||0)};
    if(!Object.values(ships).some(n=>n>0)){throw new Error(t('ships.chooseOne','Choose at least one ship.'));}
    if(Object.values(ships).reduce((a,b)=>a+b,0)>100){throw new Error(t('defense.maxShips','Alliance support is limited to 100 ships.'));}
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const r=await api('/api/alliances/defense-deployments',{method:'POST',idempotent:true,body:JSON.stringify({hostPlanetId,originPlanetId:p.id,ships})});
    toast(t('defense.supportSent','Defense support dispatched · arrives in {duration}',{duration:fmtDuration(r.arrivalSeconds)}));
    await refresh();if(state.tab!=='defense'){await renderDefense();}
  }catch(e){toast(e.message,true)}
}
async function recallAllianceSupport(id){try{const r=await api(`/api/alliances/defense-deployments/${id}/recall`,{method:'POST',body:'{}'});toast(t('defense.returning','Support fleet returning · back in {duration}',{duration:fmtDuration(r.returnSeconds)}));await renderDefense()}catch(e){toast(e.message,true)}}
async function renderWreckage(){
  try{
    const [fields,missions,claims]=await Promise.all([api('/api/wreckage?radius=40'),api('/api/wreckage/missions?limit=40'),api('/api/wreckage/claims')]);
    $('wreckageCards').innerHTML=(fields.fields||[]).map(f=>`<article class="card"><div class="row"><h3>${esc(t('wreckage.field','Debris field · {source}',{source:t('wreckage.source.'+f.source_type,String(f.source_type).replaceAll('_',' ')).toLocaleUpperCase(locale())}))}</h3><span class="tag">${esc(t('wreckage.dist','DIST {distance}',{distance:fmt(f.distance)}))}</span></div><p class="muted small">${esc(t('wreckage.coords','Coordinates {x}:{y}',{x:f.system_x,y:f.system_y}))}<br>${esc(t('wreckage.available','Available: {amounts}',{amounts:resourceLine({metal:f.metal_remaining,nanite:f.nanite_remaining,plasma:f.plasma_remaining})}))}<br>${esc(t('wreckage.reserved','Reserved by other fleets: {amounts}',{amounts:resourceLine({metal:f.reserved_metal,nanite:f.reserved_nanite,plasma:f.reserved_plasma})}))}<br>${esc(t('wreckage.expires','Expires'))} ${whenHtml(f.expires_at)}</p><button data-start-salvage="${esc(f.id)}" aria-label="${esc(t('wreckage.sendNamed','Send a salvage fleet to the field at {coords}',{coords:`${f.system_x}:${f.system_y}`}))}">${esc(t('wreckage.send','Send salvage fleet from {planet}',{planet:currentPlanet()?.name||''}))}</button></article>`).join('')||emptyState(t('wreckage.none','No active wreckage in range. Battles and some exploration events create debris fields.'));
    $('salvageMissionList').innerHTML=(missions.missions||[]).map(m=>`<article class="card"><div class="row"><b>${esc(t('wreckage.operation','Salvage operation'))}</b><span class="tag">${esc(statusTag(m.status))}</span></div><p class="muted small">${esc(t('combat.ships','Ships'))}: ${esc(fmtAmounts(m.ship_manifest))}<br>${esc(t('wreckage.reservedCargo','Reserved cargo: {amounts}',{amounts:resourceLine({metal:m.reserved_metal,nanite:m.reserved_nanite,plasma:m.reserved_plasma})}))}<br>${m.status==='active'?`${esc(t('wreckage.returns','Returns'))} ${whenHtml(m.completes_at)}`:m.outcome?esc(t('wreckage.recovered','Recovered: {amounts}',{amounts:resourceLine(m.outcome.recovered)})):''}</p></article>`).join('')||emptyState(t('wreckage.noMissions','No salvage missions yet.'));
    $('salvageClaims').innerHTML=(claims.claims||[]).map(c=>{const what=fmtAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma||0});return `<article class="card"><div class="row"><b>${esc(t('wreckage.materials','Recovered materials'))}</b><span class="tag">${esc(t('common.claimable','CLAIMABLE'))}</span></div><p class="muted small">${esc(what)}</p><button data-claim-salvage="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></article>`}).join('')||emptyState(t('wreckage.noClaims','No unclaimed salvage. Overflow is preserved here until storage is available.'));
    document.querySelectorAll('[data-start-salvage]').forEach(b=>{b.onclick=()=>launchSalvage(b.dataset.startSalvage);});
    document.querySelectorAll('[data-claim-salvage]').forEach(b=>{b.onclick=()=>claimSalvage(b.dataset.claimSalvage);});
  }catch(e){loadFailed('wreckageCards',e,renderWreckage)}
}
async function launchSalvage(wreckageId){
  try{
    const p=currentPlanet();
    const ships={spark:Number($('salvageSpark').value||0),lance:Number($('salvageLance').value||0),bastion:Number($('salvageBastion').value||0),wayfarer:Number($('salvageWayfarer').value||0)};
    if(ships.wayfarer<1){throw new Error(t('wreckage.needWayfarer','At least one Wayfarer is required.'));}
    if(Object.values(ships).reduce((a,b)=>a+b,0)>100){throw new Error(t('wreckage.maxShips','A salvage fleet is limited to 100 ships.'));}
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const r=await api('/api/wreckage/salvage',{method:'POST',idempotent:true,body:JSON.stringify({wreckageId,originPlanetId:p.id,ships})});
    toast(t('wreckage.sent','Salvage fleet dispatched · back in {duration}',{duration:fmtDuration(r.durationSeconds)}));
    await refresh();if(state.tab!=='wreckage'){await renderWreckage();}
  }catch(e){toast(e.message,true)}
}
async function claimSalvage(claimId){try{const p=currentPlanet();const r=await api(`/api/wreckage/claims/${claimId}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(r.completed?t('wreckage.claimed','Salvage claimed to {planet}.',{planet:p.name}):t('wreckage.claimedPart','Storage was reached; remaining salvage is still claimable.'));await refresh();if(state.tab!=='wreckage'){await renderWreckage();}}catch(e){toast(e.message,true)}}
