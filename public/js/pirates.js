// ORVANTA client · pirate nests (plan item E1): the five nests, raids and loot claims.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const pirateState={factor:0.8};
const pirateRiskTags={low:'LOW RISK',medium:'MEDIUM RISK',high:'HIGH RISK',extreme:'EXTREME RISK'};
function pirateRiskTag(risk){return t('pirates.risk.'+risk,pirateRiskTags[risk]||String(risk||'').toUpperCase())}
// Outcome lines are fixed server texts, matched to their translation by the English wording.
function pirateOutcomeText(text){return srv(null,text)}
function pirateAmounts(values){return Object.entries(values||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${pveShipNames[k]||unitName(k)}`).join(' · ')}
function pirateNestStatus(n){
  if(n.locked){return t('pirates.opensAt','Opens at Empire level {level}',{level:n.minEmpireLevel});}
  if(n.status==='engaged'){return t('pirates.underWay','Raid under way');}
  if(n.status==='cleared'){return t('pirates.emptyUntil','Empty until {time}',{time:fmtWhenText(n.respawnsAt)});}
  return t('pirates.launchFrom','Launch raid from {planet}',{planet:currentPlanet()?.name||''});
}
function pirateNestCard(n,available,charges){
  const open=!n.locked&&n.status==='active';
  // Each ship count starts at 0: the player chooses what to risk instead of sending the whole fleet by default.
  const inputs=open?Object.entries(pveShipNames).filter(([key])=>key!=='wayfarer').map(([key,label])=>{
    const max=available[key]||0;
    return `<div><label for="raid-${n.tier}-${key}">${esc(t('ships.availableLabel','{ship} · available {count}',{ship:label,count:fmt(max)}))}</label><input id="raid-${n.tier}-${key}" type="number" min="0" max="${max}" value="0" data-raid-ship="${key}" ${max===0?'disabled':''}></div>`;
  }).join(''):'';
  const weak=open&&charges>0?`<label class="small"><input type="checkbox" id="raid-${n.tier}-weakness" data-raid-weakness> ${esc(t('pirates.useWeakness','Use a nest weakness (pirates fight at {percent}%, {count} left)',{percent:Math.round((pirateState.factor||0.8)*100),count:charges}))}</label>`:'';
  const risk=n.risk?`<span class="tag" data-pirate-risk="${esc(n.risk)}">${esc(pirateRiskTag(n.risk))}</span>`:`<span class="tag">${esc(statusTag(n.status))}</span>`;
  const respawn=n.status==='cleared'&&n.respawnsAt?`<br>${esc(t('pirates.returns','Pirates return'))} ${whenHtml(n.respawnsAt)}`:'';
  return `<article class="card" data-pirate-nest="${n.tier}"><div class="row"><span class="tag">${esc(t('pirates.tierTag','TIER {tier}',{tier:n.tier}))}</span>${risk}</div><h3 style="margin-top:9px">${esc(n.name)}</h3><div class="small muted">${esc(t('pirates.enemies','Pirates:'))} ${esc(pirateAmounts(n.enemyShips)||t('common.none','None'))}<br>${esc(t('pirates.lootOnWin','Loot on a win:'))} ${esc(pirateAmounts(n.rewards))}<br>${esc(t('pirates.distance','Distance {distance} · about {duration} round trip · cleared {count} times',{distance:fmt(n.distance),duration:fmtDuration(n.estimatedDurationSeconds),count:fmt(n.clearedCount)}))}${respawn}</div>${inputs?`<div class="divider"></div><div class="grid2">${inputs}</div>`:''}${weak}<button data-launch-pirate-raid="${n.tier}" aria-label="${esc(`${pirateNestStatus(n)}: ${n.name}`)}" style="margin-top:10px" ${open?'':'disabled'}>${esc(pirateNestStatus(n))}</button></article>`;
}
function pirateRaidCard(r){
  const outcome=r.outcome||{};
  const body=r.status==='active'?`<p class="small">${esc(t('fleet.returnsBy','Fleet returns'))} ${whenHtml(r.completes_at)}.</p>`:`<p class="small"><b>${esc(outcome.title?pirateOutcomeText(outcome.title):statusText(r.status))}</b><br>${esc(outcome.narrative?pirateOutcomeText(outcome.narrative):t('pirates.resolved','Raid resolved.'))}</p><div class="muted small">${esc(t('pirates.shipLosses','Ship losses:'))} ${esc(pirateAmounts(outcome.shipLosses)||t('common.none','None'))}<br>${esc(t('pirates.loot','Loot:'))} ${esc(pirateAmounts(outcome.rewards)||t('common.none','None'))}</div>`;
  return `<article class="card"><div class="row"><b>${esc(t('pirates.raidTitle','Tier {tier} raid',{tier:r.tier}))}</b><span class="tag">${esc(statusTag(r.status))}</span></div>${body}</article>`;
}
async function renderPirates(){
  try{
    const [board,claimResult]=await Promise.all([api('/api/pirates?originPlanetId='+encodeURIComponent(currentPlanet()?.id||'')),api('/api/pirates/reward-claims')]);
    const available=shipsAt(currentPlanet());
    $('pirateRaidCount').textContent=t('pirates.count','{active}/{max} raids under way',{active:board.activeRaids,max:board.maxActiveRaids});
    pirateState.factor=board.nestWeaknessFactor||0.8;
    setHtmlKeepingInputs($('pirateNests'),(board.nests||[]).map(n=>pirateNestCard(n,available,board.weaknessCharges||0)).join('')||emptyState(t('pirates.noNests','No pirate nests found near your home system yet. Check back soon.')));
    $('pirateRaids').innerHTML=(board.raids||[]).map(pirateRaidCard).join('')||emptyState(t('pirates.noRaids','No raids yet.'));
    $('pirateRewardClaims').innerHTML=(claimResult.claims||[]).map(c=>{const what=pirateAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data});return `<article class="card"><div class="row"><b>${esc(t('pirates.overflow','Loot that did not fit'))}</b><span class="tag">${esc(t('common.claimable','CLAIMABLE'))}</span></div><p class="small muted">${esc(what)}</p><button data-claim-pirate-reward="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></article>`}).join('')||emptyState(t('pirates.noLoot','No unclaimed loot.'));
    document.querySelectorAll('[data-launch-pirate-raid]').forEach(button=>{button.onclick=()=>launchPirateRaid(button.dataset.launchPirateRaid);});
    document.querySelectorAll('[data-claim-pirate-reward]').forEach(button=>{button.onclick=()=>claimPirateReward(button.dataset.claimPirateReward);});
  }catch(error){loadFailed('pirateNests',error,renderPirates)}
}
async function launchPirateRaid(tier){
  try{
    const card=document.querySelector(`[data-pirate-nest="${CSS.escape(tier)}"]`);
    const ships={};
    card.querySelectorAll('[data-raid-ship]').forEach(input=>{const n=Number(input.value||0);if(n>0){ships[input.dataset.raidShip]=n;}});
    if(!Object.keys(ships).length){throw new Error(t('ships.chooseOne','Choose at least one ship.'));}
    const p=currentPlanet();
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const result=await api(`/api/pirates/${encodeURIComponent(tier)}/raid`,{method:'POST',idempotent:true,body:JSON.stringify({originPlanetId:p.id,ships,useWeakness:Boolean(card.querySelector('[data-raid-weakness]')?.checked)})});
    toast(t('pirates.launched','Raid launched · back in {duration} · {fuel} plasma fuel',{duration:fmtDuration(result.durationSeconds),fuel:fmt(result.fuelCost)}));
    log(t('pirates.log','Pirate raid started: tier {tier}',{tier}));
    clearTouched(card);
    await refresh();
  }catch(error){toast(error.message,true)}
}
async function claimPirateReward(claimId){
  try{const p=currentPlanet();const result=await api(`/api/pirates/reward-claims/${encodeURIComponent(claimId)}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(result.completed?t('pirates.claimed','Pirate loot claimed to {planet}.',{planet:p.name}):t('pirates.claimedPart','Some loot claimed; the rest stays available.'));await refresh()}catch(error){toast(error.message,true)}
}
