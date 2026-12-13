// ORVANTA client · pirate nests (plan item E1): the five nests, raids and loot claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const pirateState={factor:0.8};
const pirateRiskTags={low:'LOW RISK',medium:'MEDIUM RISK',high:'HIGH RISK',extreme:'EXTREME RISK'};
function pirateAmounts(values){return Object.entries(values||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]||k}`).join(' · ')}
function pirateNestStatus(n){
  if(n.locked)return `Opens at Empire level ${n.minEmpireLevel}`;
  if(n.status==='engaged')return 'Raid under way';
  if(n.status==='cleared')return `Empty until ${new Date(n.respawnsAt).toLocaleTimeString()}`;
  return 'Launch raid';
}
function pirateNestCard(n,available,charges){
  const open=!n.locked&&n.status==='active';
  const inputs=open?Object.entries(pveShipNames).filter(([key])=>key!=='wayfarer').map(([key,label])=>{
    const max=available[key]||0;
    return `<div><label for="raid-${n.tier}-${key}">${label} · available ${fmt(max)}</label><input id="raid-${n.tier}-${key}" type="number" min="0" max="${max}" value="${max}" data-raid-ship="${key}" ${max===0?'disabled':''}></div>`;
  }).join(''):'';
  const weak=open&&charges>0?`<label class="small"><input type="checkbox" data-raid-weakness> Use a nest weakness (pirates fight at ${Math.round((pirateState.factor||0.8)*100)}%, ${charges} left)</label>`:'';
  const risk=n.risk?`<span class="tag" data-pirate-risk="${esc(n.risk)}">${pirateRiskTags[n.risk]}</span>`:`<span class="tag">${esc(n.status.toUpperCase())}</span>`;
  return `<article class="card" data-pirate-nest="${n.tier}"><div class="row"><span class="tag">TIER ${n.tier}</span>${risk}</div><h3 style="margin-top:9px">${esc(n.name)}</h3><div class="small muted">Pirates: ${esc(pirateAmounts(n.enemyShips)||'None')}<br>Loot on a win: ${esc(pirateAmounts(n.rewards))}<br>Distance ${n.distance} · about ${Math.ceil(n.estimatedDurationSeconds/60)} min round trip · cleared ${n.clearedCount} times</div>${inputs?`<div class="divider"></div><div class="grid2">${inputs}</div>`:''}${weak}<button data-launch-pirate-raid="${n.tier}" style="margin-top:10px" ${open?'':'disabled'}>${esc(pirateNestStatus(n))}</button></article>`;
}
function pirateRaidCard(r){
  const outcome=r.outcome||{};
  const body=r.status==='active'?`<p class="small">Fleet returns by ${new Date(r.completes_at).toLocaleString()}.</p>`:`<p class="small"><b>${esc(outcome.title||r.status)}</b><br>${esc(outcome.narrative||'Raid resolved.')}</p><div class="muted small">Ship losses: ${esc(pirateAmounts(outcome.shipLosses)||'None')}<br>Loot: ${esc(pirateAmounts(outcome.rewards)||'None')}</div>`;
  return `<article class="card"><div class="row"><b>Tier ${r.tier} raid</b><span class="tag">${esc(r.status.toUpperCase())}</span></div>${body}</article>`;
}
async function renderPirates(){
  try{
    const [board,claimResult]=await Promise.all([api('/api/pirates'),api('/api/pirates/reward-claims')]);
    const available=Object.fromEntries((home()?.ships||[]).map(s=>[s.ship_key,Number(s.quantity)]));
    $('pirateRaidCount').textContent=`${board.activeRaids}/${board.maxActiveRaids} raids under way`;
    pirateState.factor=board.nestWeaknessFactor||0.8;
    $('pirateNests').innerHTML=(board.nests||[]).map(n=>pirateNestCard(n,available,board.weaknessCharges||0)).join('');
    $('pirateRaids').innerHTML=(board.raids||[]).map(pirateRaidCard).join('')||'<p class="muted small">No raids yet.</p>';
    $('pirateRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>`<article class="card"><div class="row"><b>Loot that did not fit</b><span class="tag">CLAIMABLE</span></div><p class="small muted">${esc(pirateAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data}))}</p><button data-claim-pirate-reward="${esc(c.id)}">Claim to selected planet</button></article>`).join('')||'<p class="muted small">No unclaimed loot.</p>';
    document.querySelectorAll('[data-launch-pirate-raid]').forEach(button=>button.onclick=()=>launchPirateRaid(button.dataset.launchPirateRaid));
    document.querySelectorAll('[data-claim-pirate-reward]').forEach(button=>button.onclick=()=>claimPirateReward(button.dataset.claimPirateReward));
  }catch(error){toast(error.message,true)}
}
async function launchPirateRaid(tier){
  try{
    const card=document.querySelector(`[data-pirate-nest="${CSS.escape(tier)}"]`);
    const ships={};
    card.querySelectorAll('[data-raid-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0)ships[input.dataset.raidShip]=n});
    const result=await api(`/api/pirates/${encodeURIComponent(tier)}/raid`,{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({originPlanetId:home().id,ships,useWeakness:Boolean(card.querySelector('[data-raid-weakness]')?.checked)})});
    toast(`Raid launched · ${Math.ceil(result.durationSeconds/60)} min · ${fmt(result.fuelCost)} plasma fuel`);
    log(`Pirate raid started: tier ${tier}`);
    await refresh();
    await renderPirates();
  }catch(error){toast(error.message,true)}
}
async function claimPirateReward(claimId){
  try{const result=await api(`/api/pirates/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:home().id})});toast(result.completed?'Pirate loot claimed.':'Some loot claimed; the rest stays available.');await refresh();await renderPirates()}catch(error){toast(error.message,true)}
}
