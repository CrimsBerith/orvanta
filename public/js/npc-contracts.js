// ORVANTA client · NPC contracts: the board, missions and reward claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const pveShipNames={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer'};
function contractCategory(category){return t('npc.category.'+category,String(category||'').replaceAll('_',' '))}
async function renderNpcContracts(){
  try{
    const [result,claimResult]=await Promise.all([api('/api/npc/contracts'),api('/api/npc/contracts/reward-claims')]);
    const p=currentPlanet();
    const available=shipsAt(p);
    $('npcReputation').innerHTML=(result.reputation||[]).map(reputationCard).join('')||emptyState(t('npc.noStanding','No standing yet.'));
    setHtmlKeepingInputs($('npcContractBoard'),(result.contracts||[]).map(c=>{
      const enough=Object.entries(c.minimumShips||{}).every(([k,n])=>(available[k]||0)>=n);
      const inputs=Object.entries(pveShipNames).map(([key,label])=>{
        const min=Number(c.minimumShips?.[key]||0),max=Math.min(100,available[key]||0),value=Math.min(max,Math.max(0,min));
        return `<div><label for="pve-${esc(c.key)}-${key}">${esc(t('ships.availableLabel','{ship} · available {count}',{ship:label,count:fmt(max)}))}</label><input id="pve-${esc(c.key)}-${key}" type="number" min="0" max="${max}" value="${value}" data-pve-ship="${key}" ${max===0?'disabled':''}></div>`;
      }).join('');
      const rewards=fmtAmounts(c.rewards,'');
      const enemy=Object.entries(c.enemyShips||{}).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]||k}`).join(' · ')||t('npc.noCombat','No planned combat');
      const locked=!c.canLaunch||!enough;
      return `<article class="card" data-pve-card="${esc(c.key)}"><div class="row"><span class="npc-badge">${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span><span class="tag">${esc(contractCategory(c.category).toLocaleUpperCase(locale()))}${c.minTier>1?' · '+esc(t('pirates.tierTag','TIER {tier}',{tier:c.minTier})):''}</span></div><h3 style="margin-top:9px">${esc(srv('srv.contract.'+c.key+'.title',c.title))}</h3><div class="muted small">${esc(c.npcName)} · ${esc(c.npcTagline?srv('srv.npc.'+c.npcHandle+'.tagline',c.npcTagline):t('npc.starterNeighbor','Starter neighbor'))}</div><p class="small">${esc(srv('srv.contract.'+c.key+'.description',c.description))}</p><div class="small muted">${esc(t('npc.minFleet','Minimum fleet:'))} ${Object.entries(c.minimumShips).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]}`).join(' + ')}<br>${esc(t('npc.opponent','Opponent:'))} ${esc(enemy)}<br>${esc(t('npc.distanceLine','Distance: {distance} · Estimated round trip with minimum fleet: {duration}',{distance:fmt(c.distance),duration:fmtDuration(c.estimatedDurationSeconds)}))}<br>${esc(t('npc.rewardLine','Reward on full success:'))} ${esc(rewards)}<br>${esc(t('npc.dailyLeft','Daily contracts remaining: {left}/{limit}',{left:c.remainingToday,limit:c.dailyLimit}))}</div><div class="divider"></div><div class="grid2">${inputs}</div><button data-launch-npc-contract="${esc(c.key)}" aria-label="${esc(`${contractButtonLabel(c,enough)}: ${srv('srv.contract.'+c.key+'.title',c.title)}`)}" style="margin-top:10px" ${locked?'disabled':''}>${esc(contractButtonLabel(c,enough))}</button></article>`;
    }).join('')||emptyState(t('npc.noContracts','No NPC contracts are available.')));
    $('npcContractMissions').innerHTML=(result.missions||[]).map(m=>{
      const outcome=m.outcome||{};
      const shipLosses=fmtAmounts(outcome.shipLosses);
      const rewards=fmtAmounts(outcome.rewards,t('npc.noReward','No reward'));
      return `<article class="card"><div class="row"><b>${esc(srv('srv.contract.'+m.contract_key+'.title',m.contract_title))}</b><span class="tag">${esc(statusTag(m.status))}</span></div><div class="muted small">${esc(m.npc_handle.replaceAll('_',' '))} · ${esc(contractCategory(m.mission_type))} · ${whenHtml(m.started_at)}</div>${m.status==='active'?`<p class="small">${esc(t('fleet.returnsBy','Fleet returns'))} ${whenHtml(m.completes_at)}.</p>`:`<p class="small"><b>${esc(outcome.title?srv(null,outcome.title):statusText(m.status))}</b><br>${esc(outcome.narrative?srv(null,outcome.narrative):t('npc.resolved','Operation resolved.'))}</p><div class="muted small">${esc(t('pirates.shipLosses','Ship losses:'))} ${esc(shipLosses)}<br>${esc(t('npc.rewards','Rewards:'))} ${esc(rewards)}</div>`}</article>`;
    }).join('')||emptyState(t('npc.noOperations','No operations yet. Choose one of the three NPC neighbors’ contracts above.'));
    $('npcContractRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{
      const summary=fmtAmounts({metal:Number(c.metal),nanite:Number(c.nanite),plasma:Number(c.plasma),data:Number(c.data)},'');
      return `<article class="card"><div class="row"><b>${esc(t('npc.overflow','Mission reward overflow'))}</b><span class="tag">${esc(t('common.claimable','CLAIMABLE'))}</span></div><p class="small muted">${esc(summary)}</p><button data-claim-npc-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what:summary,planet:p?.name||''}))}">${esc(claimLabel())}</button></article>`;
    }).join('')||emptyState(t('npc.noClaims','No unclaimed rewards. Overflow from completed contracts is preserved here.'));
    document.querySelectorAll('[data-launch-npc-contract]').forEach(button=>{button.onclick=()=>launchNpcContractFromCard(button.dataset.launchNpcContract);});
    document.querySelectorAll('[data-claim-npc-reward]').forEach(button=>{button.onclick=()=>claimNpcReward(button.dataset.claimNpcReward);});
  }catch(error){loadFailed('npcContractBoard',error,renderNpcContracts)}
}
function contractButtonLabel(c,enough){
  if(!c.enabled){return t('npc.unavailable','NPC unavailable');}
  if(c.tierLocked){return t('npc.opensAt','Opens at {tier}',{tier:srv(null,c.requiredTierName)});}
  if(!c.canLaunch){return t('npc.limitReached','Contract limit reached');}
  if(!enough){return t('npc.buildShips','Build required ships');}
  return t('npc.launch','Launch contract');
}
// Plan item D2: standing with each starter NPC, its tier and what the tier gives.
function reputationCard(r){
  const perks=[];
  if(r.marketDiscount>0){perks.push(t('npc.perkDiscount','Market {percent}% off',{percent:Math.round(r.marketDiscount*100)}));}
  if(r.extraDailyRuns>0){perks.push(t('npc.perkRuns','+{count} daily run per contract',{count:r.extraDailyRuns}));}
  const next=esc(r.nextTier?t('npc.nextTier','{tier} at {score}',{tier:srv(null,r.nextTier.name),score:fmt(r.nextTier.minScore)}):t('npc.topTier','Top tier reached'));
  const planName=r.modulePlan?srv(null,r.modulePlan.name):'';
  const plan=r.modulePlan?(r.modulePlan.unlocked?`<p class="small gold">${esc(t('npc.planUnlocked','Plan unlocked: {plan}',{plan:planName}))}</p>`:`<p class="small muted">${esc(t('npc.planAtTier','Tier {tier}: {plan} plan',{tier:r.modulePlan.unlockTier,plan:planName}))}</p>`):'';
  return `<article class="card" data-reputation-card="${esc(r.handle)}"><div class="row"><h3>${esc(r.name)}</h3><span class="tag">${esc(t('npc.tierOf','TIER {tier} / {max}',{tier:r.tier,max:r.maxTier}))}</span></div><div class="small"><b>${esc(srv(null,r.tierName))}</b> · ${esc(t('npc.scoreNext','score {score} · next:',{score:fmt(r.score)}))} ${next}</div><div class="bar" style="margin:7px 0"><i style="width:${Math.round(r.progress*100)}%"></i></div><p class="small muted">${perks.length?esc(perks.join(' · ')):esc(t('npc.noPerks','No perks yet. Contracts, chains and contact raise your standing.'))}</p>${plan}</article>`;
}
async function claimNpcReward(claimId){
  try{const p=currentPlanet();const result=await api(`/api/npc/contracts/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?t('npc.claimed','NPC mission rewards claimed to {planet}.',{planet:p.name}):t('npc.claimedPart','Some rewards claimed; the remaining amount stays available.'));await refresh()}catch(error){toast(error.message,true)}
}
async function launchNpcContractFromCard(contractKey){
  try{
    const card=document.querySelector(`[data-pve-card="${CSS.escape(contractKey)}"]`);
    if(!card){throw new Error(t('npc.cardMissing','Contract card not found.'));}
    const ships={};
    card.querySelectorAll('[data-pve-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0){ships[input.dataset.pveShip]=n;}});
    const totalShips=Object.values(ships).reduce((sum,value)=>sum+value,0);
    if(totalShips>100){throw new Error(t('npc.maxShips','NPC contracts allow a maximum of 100 ships per mission.'));}
    const p=currentPlanet();
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const result=await api(`/api/npc/contracts/${encodeURIComponent(contractKey)}/launch`,{method:'POST',idempotent:true,body:JSON.stringify({originPlanetId:p.id,ships})});
    toast(t('npc.launched','NPC contract launched · back in {duration} · {fuel} plasma fuel',{duration:fmtDuration(result.durationSeconds),fuel:fmt(result.fuelCost)}));
    log(t('npc.log','NPC contract started: {contract}',{contract:contractKey}));
    clearTouched(card);
    await refresh();
  }catch(error){toast(error.message,true)}
}
