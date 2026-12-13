// ORVANTA client · Expeditions and their reward claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
async function renderExpeditionRewardClaims(){
  try{const result=await api('/api/expeditions/reward-claims');
    $('expeditionRewardClaims').innerHTML=(result.claims||[]).map(c=>{
      const amounts={metal:Number(c.metal),nanite:Number(c.nanite),plasma:Number(c.plasma),data:Number(c.data)};
      const summary=Object.entries(amounts).filter(([,v])=>v>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ');
      return `<article class="card"><div class="row"><b>Expedition reward overflow</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(summary)}</p><button data-claim-expedition-reward="${esc(c.id)}">Claim to homeworld</button></article>`;
    }).join('')||'<p class="muted small">No unclaimed rewards. Expedition rewards that do not fit in storage are kept here.</p>';
    document.querySelectorAll('[data-claim-expedition-reward]').forEach(button=>button.onclick=()=>claimExpeditionReward(button.dataset.claimExpeditionReward));
  }catch(error){toast(error.message,true)}
}
async function claimExpeditionReward(claimId){
  try{const p=home();const result=await api(`/api/expeditions/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?'Expedition rewards claimed.':'Some rewards claimed; the rest stays available.');await refresh();await renderExpeditionRewardClaims()}catch(error){toast(error.message,true)}
}
async function sendExpedition(){try{const p=home();const result=await api('/api/expeditions',{method:'POST',body:JSON.stringify({planetId:p.id,missionType:$('missionType').value,destinationCode:$('destinationCode').value,shipKey:$('expeditionShip').value,shipCount:Number($('shipCount').value)})});toast(`Expedition launched · ${result.durationSeconds}s`);log(`Expedition sent to ${$('destinationCode').value}`);await refresh()}catch(e){toast(e.message,true)}}
