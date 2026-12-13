// ORVANTA client · NPC contracts: the board, missions and reward claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const pveShipNames={spark:'Spark',falcon:'Falcon',lance:'Lance',bastion:'Bastion',wayfarer:'Wayfarer'};
async function renderNpcContracts(){
  try{
    const [result,claimResult]=await Promise.all([api('/api/npc/contracts'),api('/api/npc/contracts/reward-claims')]);
    const p=home();
    const available=Object.fromEntries((p?.ships||[]).map(s=>[s.ship_key,Number(s.quantity)]));
    $('npcReputation').innerHTML=(result.reputation||[]).map(reputationCard).join('')||'<p class="muted small">No standing yet.</p>';
    $('npcContractBoard').innerHTML=(result.contracts||[]).map(c=>{
      const enough=Object.entries(c.minimumShips||{}).every(([k,n])=>(available[k]||0)>=n);
      const inputs=Object.entries(pveShipNames).map(([key,label])=>{
        const min=Number(c.minimumShips?.[key]||0),max=Math.min(100,available[key]||0),value=Math.min(max,Math.max(0,min));
        return `<div><label for="pve-${esc(c.key)}-${key}">${label} · available ${fmt(max)}</label><input id="pve-${esc(c.key)}-${key}" type="number" min="0" max="${max}" value="${value}" data-pve-ship="${key}" ${max===0?'disabled':''}></div>`;
      }).join('');
      const rewards=Object.entries(c.rewards||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ');
      const enemy=Object.entries(c.enemyShips||{}).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]||k}`).join(' · ')||'No planned combat';
      const locked=!c.canLaunch||!enough;
      return `<article class="card" data-pve-card="${esc(c.key)}"><div class="row"><span class="npc-badge">NPC · SCRIPTED</span><span class="tag">${esc(c.category.toUpperCase())}${c.minTier>1?' · TIER '+c.minTier:''}</span></div><h3 style="margin-top:9px">${esc(c.title)}</h3><div class="muted small">${esc(c.npcName)} · ${esc(c.npcTagline||'Starter neighbor')}</div><p class="small">${esc(c.description)}</p><div class="small muted">Minimum fleet: ${Object.entries(c.minimumShips).map(([k,v])=>`${v} ${pveShipNames[k]}`).join(' + ')}<br>Opponent: ${esc(enemy)}<br>Distance: ${c.distance} · Estimated round trip with minimum fleet: ${Math.ceil(c.estimatedDurationSeconds/60)} min<br>Reward on full success: ${esc(rewards)}<br>Daily contracts remaining: ${c.remainingToday}/${c.dailyLimit}</div><div class="divider"></div><div class="grid2">${inputs}</div><button data-launch-npc-contract="${esc(c.key)}" style="margin-top:10px" ${locked?'disabled':''}>${contractButtonLabel(c,enough)}</button></article>`;
    }).join('')||'<p class="muted">No NPC contracts are available.</p>';
    $('npcContractMissions').innerHTML=(result.missions||[]).map(m=>{
      const outcome=m.outcome||{};
      const shipLosses=Object.entries(outcome.shipLosses||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${v} ${pveShipNames[k]||k}`).join(', ')||'None';
      const rewards=Object.entries(outcome.rewards||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ')||'No reward';
      return `<article class="card"><div class="row"><b>${esc(m.contract_title)}</b><span class="tag">${esc(m.status.toUpperCase())}</span></div><div class="muted small">${esc(m.npc_handle.replaceAll('_',' '))} · ${esc(m.mission_type)} · ${new Date(m.started_at).toLocaleString()}</div>${m.status==='active'?`<p class="small">Fleet returns by ${new Date(m.completes_at).toLocaleString()}.</p>`:`<p class="small"><b>${esc(outcome.title||m.status)}</b><br>${esc(outcome.narrative||'Operation resolved.')}</p><div class="muted small">Ship losses: ${esc(shipLosses)}<br>Rewards: ${esc(rewards)}</div>`}</article>`;
    }).join('')||'<p class="muted small">No operations yet. Choose one of the three NPC neighbors’ contracts above.</p>';
    $('npcContractRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{
      const amounts={metal:Number(c.metal),nanite:Number(c.nanite),plasma:Number(c.plasma),data:Number(c.data)};
      const summary=Object.entries(amounts).filter(([,v])=>v>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ');
      return `<article class="card"><div class="row"><b>Mission reward overflow</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(summary)}</p><button data-claim-npc-reward="${esc(c.id)}">Claim to selected planet</button></article>`;
    }).join('')||'<p class="muted small">No unclaimed rewards. Overflow from completed contracts is preserved here.</p>';
    document.querySelectorAll('[data-launch-npc-contract]').forEach(button=>button.onclick=()=>launchNpcContractFromCard(button.dataset.launchNpcContract));
    document.querySelectorAll('[data-claim-npc-reward]').forEach(button=>button.onclick=()=>claimNpcReward(button.dataset.claimNpcReward));
  }catch(error){toast(error.message,true)}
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
  const next=r.nextTier?`${esc(r.nextTier.name)} at ${r.nextTier.minScore}`:'Top tier reached';
  const plan=r.modulePlan?(r.modulePlan.unlocked?`<p class="small gold">Plan unlocked: ${esc(r.modulePlan.name)}</p>`:`<p class="small muted">Tier ${r.modulePlan.unlockTier}: ${esc(r.modulePlan.name)} plan</p>`):'';
  return `<article class="card" data-reputation-card="${esc(r.handle)}"><div class="row"><h3>${esc(r.name)}</h3><span class="tag">TIER ${r.tier} / ${r.maxTier}</span></div><div class="small"><b>${esc(r.tierName)}</b> · score ${r.score} · next: ${next}</div><div class="bar" style="margin:7px 0"><i style="width:${Math.round(r.progress*100)}%"></i></div><p class="small muted">${perks.length?esc(perks.join(' · ')):'No perks yet. Contracts, chains and contact raise your standing.'}</p>${plan}</article>`;
}
async function claimNpcReward(claimId){
  try{const p=home();const result=await api(`/api/npc/contracts/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?'NPC mission rewards claimed.':'Some rewards claimed; the remaining amount stays available.');await refresh();await renderNpcContracts()}catch(error){toast(error.message,true)}
}
async function launchNpcContractFromCard(contractKey){
  try{
    const card=document.querySelector(`[data-pve-card="${CSS.escape(contractKey)}"]`);
    if(!card)throw new Error('Contract card not found.');
    const ships={};
    card.querySelectorAll('[data-pve-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0)ships[input.dataset.pveShip]=n});
    const totalShips=Object.values(ships).reduce((sum,value)=>sum+value,0);
    if(totalShips>100)throw new Error('NPC contracts allow a maximum of 100 ships per mission.');
    const p=home();
    const result=await api(`/api/npc/contracts/${encodeURIComponent(contractKey)}/launch`,{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({originPlanetId:p.id,ships})});
    toast(`NPC contract launched · ${result.durationSeconds}s · ${fmt(result.fuelCost)} plasma fuel`);
    log(`NPC contract started: ${contractKey}`);
    await refresh();
    await renderNpcContracts();
  }catch(error){toast(error.message,true)}
}
