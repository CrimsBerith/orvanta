// ORVANTA client · Discovery chains (plan item D1), shown on the Explore screen.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const CHAIN_NPC_NAMES={asterion_compact:'Asterion Compact',helion_exchange:'Helion Exchange',veyra_survey_union:'Veyra Survey Union'};
function chainMinutes(seconds){return fmtDuration(seconds)}
function chainRewardText(reward){return fmtAmounts(reward,'')}
// Chain story texts are fixed server data (src/data/discovery-chains.json), matched to their translation by wording.
function chainText(text){return srv(null,text)}
function chainCard(c){
  const tag=c.status==='done'?t('chains.doneTag','DONE'):t('chains.stepTag','STEP {step} / {total}',{step:Math.min(c.step+1,c.totalSteps),total:c.totalSteps});
  const head=`<div class="row"><h3>${esc(chainText(c.title))}</h3><span class="tag">${esc(tag)}</span></div><div class="small muted">${esc(CHAIN_NPC_NAMES[c.npc]||c.npc)} · ${esc(t('chains.tier','tier {tier}',{tier:c.tier}))}</div>`;
  const last=c.history&&c.history.length?c.history[c.history.length-1]:null;
  const lastLine=last?`<p class="small">${esc(chainText(last.text))} <span class="green">+${esc(chainRewardText(last.reward))}</span></p>`:'';
  let body='';
  if(c.status==='available'){
    body=`<p class="small muted">${esc(chainText(c.intro))}</p>`+(c.unlocked?`<button data-chain-start="${esc(c.key)}" aria-label="${esc(t('chains.startNamed','Start chain: {title}',{title:chainText(c.title)}))}">${esc(t('chains.start','Start chain'))}</button>`:(c.requiresResearch?`<p class="small muted">${esc(t('chains.opensResearch','Opens at {tech} research level {level}.',{tech:researchInfo[c.requiresResearch.technology]||c.requiresResearch.technology,level:c.requiresResearch.level}))}</p>`:`<p class="small muted">${esc(t('chains.opensLevel','Opens at Empire level {level}.',{level:c.unlockLevel}))}</p>`));
  }else if(c.status==='done'){
    body=`${lastLine}<p class="small gold">${esc(t('chains.artifactFound','Artifact found: {name}',{name:c.artifact.name}))} · ${esc(srv('srv.artifact.'+c.artifact.key+'.effect',c.artifact.effect))}</p>`;
  }else{
    const cur=c.current;
    body=`${lastLine}<p class="small"><b>${esc(chainText(cur.title))}</b> · ${esc(chainText(cur.briefing))}</p>`;
    // A leg can be flown by a Spark or a Wayfarer from the selected planet; both burn the same fuel.
    if(c.phase==='ready'){
      const from=currentPlanet()?.name||'';
      body+=`<p class="small muted">${esc(t('chains.legInfo','{duration} · {fuel} plasma · from {planet}',{duration:chainMinutes(cur.seconds),fuel:fmt(c.fuel),planet:from}))}</p><div class="actions">${['spark','wayfarer'].map(ship=>`<button data-chain-dispatch="${esc(c.key)}" data-chain-ship="${ship}" aria-label="${esc(t('chains.sendNamed','Send a {ship} on {chain}',{ship:shipInfo[ship],chain:chainText(c.title)}))}">${esc(t('chains.send','Send a {ship}',{ship:shipInfo[ship]}))}</button>`).join('')}</div>`;
    }
    if(c.phase==='traveling'){body+=`<p class="small muted">${esc(t('chains.scoutReturns','The scout returns'))} ${whenHtml(Date.now()+Number(cur.secondsLeft||0)*1000)}.</p>`;}
    if(c.phase==='deciding'){body+=`<p class="small">${esc(chainText(cur.eventText))}</p><div class="actions"><button data-chain-choose="${esc(c.key)}" data-choice="careful">${esc(chainText(cur.choices.careful.label))}</button><button data-chain-choose="${esc(c.key)}" data-choice="bold">${esc(chainText(cur.choices.bold.label))} · ${Math.round(cur.choices.bold.chance*100)}%</button></div>`;}
  }
  return `<article class="card" data-chain-card="${esc(c.key)}">${head}${body}</article>`;
}
async function renderChains(){
  try{
    const result=await api('/api/chains');
    $('chainCount').textContent=t('chains.count','{active} / {limit} active',{active:result.active,limit:result.activeLimit});
    $('chainList').innerHTML=(result.chains||[]).map(chainCard).join('')||emptyState(t('chains.none','No discovery chains yet.'));
    document.querySelectorAll('[data-chain-start]').forEach(b=>{b.onclick=()=>chainAction(b.dataset.chainStart,'start',{});});
    document.querySelectorAll('[data-chain-dispatch]').forEach(b=>{b.onclick=()=>chainAction(b.dataset.chainDispatch,'dispatch',{planetId:currentPlanet().id,shipKey:b.dataset.chainShip||'spark'});});
    document.querySelectorAll('[data-chain-choose]').forEach(b=>{b.onclick=()=>chainAction(b.dataset.chainChoose,'choose',{planetId:currentPlanet().id,choice:b.dataset.choice});});
  }catch(error){loadFailed('chainList',error,renderChains)}
  await renderArtifacts();
}
async function chainAction(key,action,body){
  try{
    const result=await api(`/api/chains/${encodeURIComponent(key)}/${action}`,{method:'POST',body:JSON.stringify(body)});
    if(action==='start'){toast(t('chains.started','Chain started. Send a scout to begin.'));}
    if(action==='dispatch'){toast(t('chains.dispatched','Scout sent · back in {duration}',{duration:chainMinutes(result.seconds)}));}
    if(action==='choose'){toast(result.result.finale?t('chains.complete','Chain complete · {artifact} found',{artifact:result.result.artifact.name}):chainText(result.result.text));}
    await refresh();if(state.tab!=='explore'){await renderChains();}
  }catch(error){toast(error.message,true)}
}

// Artifacts (plan item D3): a finished chain's artifact can be equipped, three at most.
function artifactCard(a,full){
  const tag=a.equipped?t('artifacts.equippedTag','EQUIPPED'):(a.found?t('artifacts.foundTag','FOUND'):t('artifacts.notFoundTag','NOT FOUND'));
  let action=`<p class="small muted">${esc(t('artifacts.finish','Finish {chain} to find it.',{chain:chainText(a.chainTitle)}))}</p>`;
  if(a.equipped){action=`<button data-artifact-unequip="${esc(a.key)}" aria-label="${esc(t('artifacts.takeOffNamed','Take off {name}',{name:a.name}))}">${esc(t('artifacts.takeOff','Take off'))}</button>`;}
  else if(a.found){action=full?`<p class="small muted">${esc(t('artifacts.full','All slots are in use. Take one off first.'))}</p>`:`<button data-artifact-equip="${esc(a.key)}" aria-label="${esc(t('artifacts.equipNamed','Equip {name}',{name:a.name}))}">${esc(t('artifacts.equip','Equip'))}</button>`;}
  return `<article class="card" data-artifact-card="${esc(a.key)}"><div class="row"><h3>${esc(a.name)}</h3><span class="tag">${esc(tag)}</span></div><p class="small gold">${esc(srv('srv.artifact.'+a.key+'.effect',a.effect))}</p>${action}</article>`;
}
async function renderArtifacts(){
  try{
    const result=await api('/api/artifacts');
    const full=result.equippedCount>=result.maxEquipped;
    $('artifactCount').textContent=t('artifacts.count','{count} / {max} equipped',{count:result.equippedCount,max:result.maxEquipped});
    $('artifactList').innerHTML=(result.artifacts||[]).map(a=>artifactCard(a,full)).join('')||emptyState(t('artifacts.none','No artifacts yet. Each finished discovery chain finds one.'));
    document.querySelectorAll('[data-artifact-equip]').forEach(b=>{b.onclick=()=>artifactAction(b.dataset.artifactEquip,'equip');});
    document.querySelectorAll('[data-artifact-unequip]').forEach(b=>{b.onclick=()=>artifactAction(b.dataset.artifactUnequip,'unequip');});
  }catch(error){loadFailed('artifactList',error,renderArtifacts)}
}
async function artifactAction(key,action){
  try{
    await api(`/api/artifacts/${encodeURIComponent(key)}/${action}`,{method:'POST',body:'{}'});
    toast(action==='equip'?t('artifacts.equipped','Artifact equipped.'):t('artifacts.takenOff','Artifact taken off.'));
    await renderArtifacts();
  }catch(error){toast(error.message,true)}
}
