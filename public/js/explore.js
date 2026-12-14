// ORVANTA client · Expeditions and their reward claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
async function renderExpeditionRewardClaims(){
  try{const result=await api('/api/expeditions/reward-claims');
    $('expeditionRewardClaims').innerHTML=(result.claims||[]).map(c=>{
      const summary=fmtAmounts({metal:Number(c.metal),nanite:Number(c.nanite),plasma:Number(c.plasma),data:Number(c.data)});
      return `<article class="card"><div class="row"><b>${esc(t('expedition.overflow','Expedition reward overflow'))}</b><span class="tag">${esc(t('common.claimable','CLAIMABLE'))}</span></div><p class="small muted">${esc(summary)}</p><button data-claim-expedition-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what:summary,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></article>`;
    }).join('')||emptyState(t('expedition.noClaims','No unclaimed rewards. Expedition rewards that do not fit in storage are kept here.'));
    document.querySelectorAll('[data-claim-expedition-reward]').forEach(button=>{button.onclick=()=>claimExpeditionReward(button.dataset.claimExpeditionReward);});
  }catch(error){loadFailed('expeditionRewardClaims',error,renderExpeditionRewardClaims)}
}
async function claimExpeditionReward(claimId){
  try{const p=currentPlanet();const result=await api(`/api/expeditions/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?t('expedition.claimed','Expedition rewards claimed to {planet}.',{planet:p.name}):t('expedition.claimedPart','Some rewards claimed; the rest stays available.'));await refresh()}catch(error){toast(error.message,true)}
}
async function sendExpedition(){try{const p=currentPlanet();const result=await api('/api/expeditions',{method:'POST',body:JSON.stringify({planetId:p.id,missionType:$('missionType').value,destinationCode:$('destinationCode').value,shipKey:$('expeditionShip').value,shipCount:Number($('shipCount').value)})});toast(t('expedition.launched','Expedition launched · back in {duration}',{duration:fmtDuration(result.durationSeconds)}));log(t('expedition.log','Expedition sent from {planet} to {destination}',{planet:p.name,destination:$('destinationCode').value}));await refresh()}catch(e){toast(e.message,true)}}
