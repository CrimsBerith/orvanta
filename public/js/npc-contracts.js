// ORVANTA client · NPC contracts: the board, missions and reward claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const pveShipNames={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer'};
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
      const enemy=Object.entries(c.enemyShips||{}).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]||k}`).join(' · ')||'No planned combat';
      const locked=!c.canLaunch||!enough;
      return `<article class="card" data-pve-card="${esc(c.key)}"><div class="row"><span class="npc-badge">NPC · SCRIPTED</span><span class="tag">${esc(c.category.toUpperCase())}${c.minTier>1?' · TIER '+c.minTier:''}</span></div><h3 style="margin-top:9px">${esc(c.title)}</h3><div class="muted small">${esc(c.npcName)} · ${esc(c.npcTagline||'Starter neighbor')}</div><p class="small">${esc(c.description)}</p><div class="small muted">Minimum fleet: ${Object.entries(c.minimumShips).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]}`).join(' + ')}<br>Opponent: ${esc(enemy)}<br>Distance: ${fmt(c.distance)} · Estimated round trip with minimum fleet: ${esc(fmtDuration(c.estimatedDurationSeconds))}<br>Reward on full success: ${esc(rewards)}<br>Daily contracts remaining: ${c.remainingToday}/${c.dailyLimit}</div><div class="divider"></div><div class="grid2">${inputs}</div><button data-launch-npc-contract="${esc(c.key)}" aria-label="${esc(`${contractButtonLabel(c,enough)}: ${c.title}`)}" style="margin-top:10px" ${locked?'disabled':''}>${esc(contractButtonLabel(c,enough))}</button></article>`;
    }).join('')||emptyState(t('npc.noContracts','No NPC contracts are available.')));
    $('npcContractMissions').innerHTML=(result.missions||[]).map(m=>{
      const outcome=m.outcome||{};
      const shipLosses=fmtAmounts(outcome.shipLosses);
      const rewards=fmtAmounts(outcome.rewards,t('npc.noReward','No reward'));
      return `<article class="card"><div class="row"><b>${esc(m.contract_title)}</b><span class="tag">${esc(m.status.toUpperCase())}</span></div><div class="muted small">${esc(m.npc_handle.replaceAll('_',' '))} · ${esc(m.mission_type)} · ${whenHtml(m.started_at)}</div>${m.status==='active'?`<p class="small">${esc(t('fleet.returnsBy','Fleet returns'))} ${whenHtml(m.completes_at)}.</p>`:`<p class="small"><b>${esc(outcome.title||m.status)}</b><br>${esc(outcome.narrative||'Operation resolved.')}</p><div class="muted small">Ship losses: ${esc(shipLosses)}<br>Rewards: ${esc(rewards)}</div>`}</article>`;
    }).join('')||emptyState(t('npc.noOperations','No operations yet. Choose one of the three NPC neighbors’ contracts above.'));
    $('npcContractRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{
      const summary=fmtAmounts({metal:Number(c.metal),nanite:Number(c.nanite),plasma:Number(c.plasma),data:Number(c.data)},'');
      return `<article class="card"><div class="row"><b>Mission reward overflow</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(summary)}</p><button data-claim-npc-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what:summary,planet:p?.name||''}))}">${esc(claimLabel())}</button></article>`;
    }).join('')||emptyState(t('npc.noClaims','No unclaimed rewards. Overflow from completed contracts is preserved here.'));
    document.querySelectorAll('[data-launch-npc-contract]').forEach(button=>{button.onclick=()=>launchNpcContractFromCard(button.dataset.launchNpcContract);});
    document.querySelectorAll('[data-claim-npc-reward]').forEach(button=>{button.onclick=()=>claimNpcReward(button.dataset.claimNpcReward);});
  }catch(error){loadFailed('npcContractBoard',error,renderNpcContracts)}
}
function contractButtonLabel(c,enough){
  if(!c.enabled)return 'NPC unavailable';
  if(c.tierLocked)return `Opens at ${c.requiredTierName}`;
  if(!c.canLaunch)return 'Contract limit reached';
  if(!enough)return 'Build required ships';
  return 'Launch contract';
}
// Plan item D2: standing with each starter NPC, its tier and what the tier gives.
function reputationCard(r){
  const perks=[];
  if(r.marketDiscount>0)perks.push(`Market ${Math.round(r.marketDiscount*100)}% off`);
  if(r.extraDailyRuns>0)perks.push(`+${r.extraDailyRuns} daily run per contract`);
  const next=r.nextTier?`${esc(r.nextTier.name)} at ${fmt(r.nextTier.minScore)}`:'Top tier reached';
  const plan=r.modulePlan?(r.modulePlan.unlocked?`<p class="small gold">Plan unlocked: ${esc(r.modulePlan.name)}</p>`:`<p class="small muted">Tier ${r.modulePlan.unlockTier}: ${esc(r.modulePlan.name)} plan</p>`):'';
  return `<article class="card" data-reputation-card="${esc(r.handle)}"><div class="row"><h3>${esc(r.name)}</h3><span class="tag">TIER ${r.tier} / ${r.maxTier}</span></div><div class="small"><b>${esc(r.tierName)}</b> · score ${fmt(r.score)} · next: ${next}</div><div class="bar" style="margin:7px 0"><i style="width:${Math.round(r.progress*100)}%"></i></div><p class="small muted">${perks.length?esc(perks.join(' · ')):'No perks yet. Contracts, chains and contact raise your standing.'}</p>${plan}</article>`;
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
