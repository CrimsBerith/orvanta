// ORVANTA client · diplomacy (plan item Y2): envoys to the starter NPCs, treaty offers, running treaties and alliance duties.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const diploState={board:null};
const diploTypeNames={quiet_lanes:'Quiet Lanes Accord',tariff_concord:'Tariff Concord',shared_survey:'Shared Survey Compact'};
function diploNpcName(handle){return diploState.board?.npcs.find(n=>n.handle===handle)?.name||handle}
function diploNpcCard(n,board){
  const treatyName=n.activeTreaty?diploTypeNames[n.activeTreaty.treaty_type]||n.activeTreaty.treaty_type:'';
  const treaty=n.activeTreaty?`<div class="small">Running: <b>${esc(treatyName)}</b> ${esc(t('diplomacy.until','until'))} ${whenHtml(n.activeTreaty.ends_at)} <button data-diplo-break="${esc(n.activeTreaty.id)}" aria-label="${esc(t('diplomacy.breakNamed','Break the {treaty} with {npc}',{treaty:treatyName,npc:n.name}))}">${esc(t('diplomacy.break','Break treaty'))}</button></div>`:'';
  const cooldown=n.cooldownUntil?`<div class="small muted">${esc(t('diplomacy.noTreatyUntil','No new treaty until'))} ${whenHtml(n.cooldownUntil)}</div>`:'';
  const options=n.treaties.map(treatyOption=>`<option value="${esc(treatyOption.key)}" ${treatyOption.open?'':'disabled'}>${esc(diploTypeNames[treatyOption.key]||treatyOption.key)}${treatyOption.open?` · 3 days ${fmt(treatyOption.tribute[3].low)}–${fmt(treatyOption.tribute[3].high)} KE`:` · needs tier ${fmt(treatyOption.minTier)}`}</option>`).join('');
  return `<article class="card"><div class="row"><h3>${esc(n.name)}</h3><span class="tag">${esc(n.tierName.toUpperCase())} · ${fmt(n.score)}</span></div><div class="small muted">${esc(t('diplomacy.roundTrip','Envoy round trip {duration}',{duration:fmtDuration(n.envoySeconds)}))}</div>${treaty}${cooldown}<div class="divider"></div>
    <button data-diplo-goodwill="${esc(n.handle)}" aria-label="${esc(t('diplomacy.goodwillNamed','Send a goodwill envoy to {npc}',{npc:n.name}))}">Send goodwill envoy (${esc(tradeAmounts(board.goodwillGift))}, standing +${fmt(board.goodwillReputation)})</button>
    <label for="diplo-type-${esc(n.handle)}">Treaty</label><select id="diplo-type-${esc(n.handle)}">${options}</select>
    <label for="diplo-days-${esc(n.handle)}">Length</label><select id="diplo-days-${esc(n.handle)}">${board.treatyDays.map(d=>`<option value="${d}">${d} days</option>`).join('')}</select>
    <button data-diplo-propose="${esc(n.handle)}" aria-label="${esc(t('diplomacy.proposeNamed','Send an envoy to propose a treaty to {npc}',{npc:n.name}))}">${esc(t('diplomacy.propose','Send envoy to propose'))}</button></article>`;
}
function diploEnvoyCard(v){
  const who=esc(diploNpcName(v.npc_handle));
  const what=v.kind==='goodwill'?'Goodwill':diploTypeNames[v.treaty_type]||v.treaty_type;
  let body=`<p class="small">${v.status==='active'?`${esc(t('diplomacy.back','Back'))} ${whenHtml(v.completes_at)}`:esc(v.status)}</p>`;
  if(v.status==='offer'){
    const named=(text)=>esc(`${text}: ${what} · ${diploNpcName(v.npc_handle)}`);
    const chance=v.nextBargainChance==null?'':`<button data-diplo-bargain="${esc(v.id)}" aria-label="${named(t('diplomacy.bargain','Bargain'))}">Bargain (${fmtPercent(v.nextBargainChance)} chance of −15%, else +5% and standing −1)</button>`;
    body=`<p class="small">Asks <b>${fmt(v.tribute)} KE</b> for ${fmt(v.treaty_days)} days · ${esc(t('diplomacy.offerOpen','offer open until'))} ${whenHtml(v.offer_expires_at)}</p><div class="row"><button data-diplo-accept="${esc(v.id)}" aria-label="${named(t('diplomacy.sign','Sign and pay'))}">${esc(t('diplomacy.sign','Sign and pay'))}</button>${chance}<button data-diplo-decline="${esc(v.id)}" aria-label="${named(t('diplomacy.decline','Decline'))}">${esc(t('diplomacy.decline','Decline'))}</button></div>`;
  }
  return `<article class="card"><div class="row"><b>${esc(what)} · ${who}</b><span class="tag">${esc(v.status.toUpperCase())}</span></div>${body}</article>`;
}
function diploAllianceCard(a){
  if(!a)return '<p class="muted small">Join an alliance to take a duty. Treaties with NPCs need no alliance.</p>';
  const c=a.charter;
  const duties=a.duties.map(d=>`<button data-diplo-duty="${esc(d.key)}" ${a.duty===d.key?'disabled':''}>${esc(d.name)} · ${d.members}</button>`).join(' ');
  return `<article class="card"><div class="row"><b>Your duty: ${esc(a.duty||'none')}</b><span class="tag">CHARTER STAGE ${c.stage}/4</span></div><p class="small muted">Points you earn on your duty's path also count toward the alliance charter. Your share so far: ${fmt(a.contribution)}.</p><progress max="${c.next?c.next.points:c.points}" value="${c.points}" style="width:100%" aria-label="Charter progress"></progress><div class="small">${c.bannerName?`Banner: ${esc(c.bannerName)} · `:''}${c.next?`${fmt(c.points)} / ${fmt(c.next.points)} for ${esc(c.next.name)}`:'Every banner raised.'}</div><div class="divider"></div>${duties}</article>`;
}
async function renderDiplomacy(){
  try{
    const board=await api('/api/diplomacy');diploState.board=board;
    $('diploEnvoyCount').textContent=`${board.activeEnvoys}/${board.maxActiveEnvoys} envoys out`;
    const title=board.title;
    $('diploTitle').textContent=`${title.name} · ${fmt(title.signed)} treaties signed · ${board.activeTreaties}/${board.treatySlots} treaty slots${title.next?` · ${title.next.name} at ${fmt(title.next.minSigned)}`:''} · breaking a treaty costs standing −${fmt(board.penalty.reputationLoss)} and the tribute, and blocks that NPC for ${fmt(board.penalty.cooldownHours)} h`;
    setHtmlKeepingInputs($('diploNpcs'),(board.npcs||[]).map(n=>diploNpcCard(n,board)).join('')||emptyState(t('diplomacy.noNpcs','No neighbor courts are in reach yet. They appear once your empire has neighbors.')));
    $('diploEnvoys').innerHTML=board.envoys.map(diploEnvoyCard).join('')||emptyState(t('diplomacy.noEnvoys','No envoys yet.'));
    $('diploAlliance').innerHTML=diploAllianceCard(board.alliance);
    document.querySelectorAll('[data-diplo-goodwill]').forEach(b=>{b.onclick=()=>sendEnvoy({npcHandle:b.dataset.diploGoodwill,kind:'goodwill'});});
    document.querySelectorAll('[data-diplo-propose]').forEach(b=>{b.onclick=()=>{const h=b.dataset.diploPropose;return sendEnvoy({npcHandle:h,kind:'treaty',treatyType:$(`diplo-type-${h}`).value,days:Number($(`diplo-days-${h}`).value)});};});
    document.querySelectorAll('[data-diplo-accept]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploAccept,'accept'));
    document.querySelectorAll('[data-diplo-bargain]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploBargain,'bargain'));
    document.querySelectorAll('[data-diplo-decline]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploDecline,'decline'));
    document.querySelectorAll('[data-diplo-break]').forEach(b=>b.onclick=()=>breakTreatyClick(b.dataset.diploBreak));
    document.querySelectorAll('[data-diplo-duty]').forEach(b=>b.onclick=()=>chooseDuty(b.dataset.diploDuty));
  }catch(error){loadFailed('diploNpcs',error,renderDiplomacy)}
}
async function sendEnvoy(input){
  try{
    const result=await api('/api/diplomacy/envoys',{method:'POST',idempotent:true,body:JSON.stringify({...input,originPlanetId:currentPlanet()?.id})});
    toast(t('diplomacy.sent','Envoy sent · back in {duration}',{duration:fmtDuration(result.durationSeconds)}));log(t('diplomacy.log','Envoy sent to {npc}',{npc:diploNpcName(input.npcHandle)}));await refresh();
  }catch(error){toast(error.message,true)}
}
async function diploOffer(envoyId,action){
  try{
    if(action==='accept'){
      const offer=diploState.board?.envoys.find(v=>v.id===envoyId);
      if(offer&&!confirm(t('diplomacy.confirmSign','Sign this treaty and pay {tribute} KE from {planet}?',{tribute:fmt(offer.tribute),planet:currentPlanet()?.name||''}))){return;}
    }
    const result=await api(`/api/diplomacy/offers/${encodeURIComponent(envoyId)}/${action}`,{method:'POST',body:JSON.stringify(action==='accept'?{planetId:currentPlanet()?.id}:{})});
    if(action==='accept'){toast(t('diplomacy.signed','Treaty signed · {payment}',{payment:tradeAmounts(result.payment)}));}
    else if(action==='bargain'){toast(result.success?t('diplomacy.gaveWay','They gave way: {tribute} KE',{tribute:fmt(result.tribute)}):t('diplomacy.hardened','They hardened: {tribute} KE, standing −1',{tribute:fmt(result.tribute)}));}
    else{toast(t('diplomacy.declined','Offer declined'));}
    await refresh();
  }catch(error){toast(error.message,true)}
}
async function breakTreatyClick(treatyId){
  const p=diploState.board?.penalty;
  if(!confirm(t('diplomacy.confirmBreak','Break this treaty? You lose {loss} standing and the tribute, and this NPC will not sign again for {hours} hours.',{loss:fmt(p?.reputationLoss),hours:fmt(p?.cooldownHours)}))){return;}
  try{await api(`/api/diplomacy/treaties/${encodeURIComponent(treatyId)}/break`,{method:'POST',body:'{}'});toast(t('diplomacy.broken','Treaty broken'));await renderDiplomacy()}catch(error){toast(error.message,true)}
}
async function chooseDuty(duty){
  try{await api('/api/alliances/duty',{method:'POST',body:JSON.stringify({duty})});toast(t('diplomacy.dutySet','Duty set'));await renderDiplomacy()}catch(error){toast(error.message,true)}
}
