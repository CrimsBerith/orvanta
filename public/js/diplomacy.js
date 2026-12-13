// ORVANTA client · diplomacy (plan item Y2): envoys to the starter NPCs, treaty offers, running treaties and alliance duties.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const diploState={board:null};
const diploTypeNames={quiet_lanes:'Quiet Lanes Accord',tariff_concord:'Tariff Concord',shared_survey:'Shared Survey Compact'};
function diploNpcName(handle){return diploState.board?.npcs.find(n=>n.handle===handle)?.name||handle}
function diploNpcCard(n,board){
  const treaty=n.activeTreaty?`<div class="small">Running: <b>${esc(diploTypeNames[n.activeTreaty.treaty_type]||n.activeTreaty.treaty_type)}</b> until ${new Date(n.activeTreaty.ends_at).toLocaleString()} <button data-diplo-break="${esc(n.activeTreaty.id)}">Break treaty</button></div>`:'';
  const cooldown=n.cooldownUntil?`<div class="small muted">No new treaty until ${new Date(n.cooldownUntil).toLocaleString()}</div>`:'';
  const options=n.treaties.map(t=>`<option value="${esc(t.key)}" ${t.open?'':'disabled'}>${esc(diploTypeNames[t.key]||t.key)}${t.open?` · 3 days ${fmt(t.tribute[3].low)}–${fmt(t.tribute[3].high)} KE`:` · needs tier ${t.minTier}`}</option>`).join('');
  return `<article class="card"><div class="row"><h3>${esc(n.name)}</h3><span class="tag">${esc(n.tierName.toUpperCase())} · ${n.score}</span></div><div class="small muted">Envoy round trip ${Math.ceil(n.envoySeconds/60)} min</div>${treaty}${cooldown}<div class="divider"></div>
    <button data-diplo-goodwill="${esc(n.handle)}">Send goodwill envoy (${esc(tradeAmounts(board.goodwillGift))}, standing +${board.goodwillReputation})</button>
    <label for="diplo-type-${esc(n.handle)}">Treaty</label><select id="diplo-type-${esc(n.handle)}">${options}</select>
    <label for="diplo-days-${esc(n.handle)}">Length</label><select id="diplo-days-${esc(n.handle)}">${board.treatyDays.map(d=>`<option value="${d}">${d} days</option>`).join('')}</select>
    <button data-diplo-propose="${esc(n.handle)}">Send envoy to propose</button></article>`;
}
function diploEnvoyCard(v){
  const who=esc(diploNpcName(v.npc_handle));
  const what=v.kind==='goodwill'?'Goodwill':esc(diploTypeNames[v.treaty_type]||v.treaty_type);
  let body=`<p class="small">${v.status==='active'?`Back by ${new Date(v.completes_at).toLocaleString()}`:esc(v.status)}</p>`;
  if(v.status==='offer'){
    const chance=v.nextBargainChance==null?'':`<button data-diplo-bargain="${esc(v.id)}">Bargain (${Math.round(v.nextBargainChance*100)}% chance of −15%, else +5% and standing −1)</button>`;
    body=`<p class="small">Asks <b>${fmt(v.tribute)} KE</b> for ${v.treaty_days} days · offer open until ${new Date(v.offer_expires_at).toLocaleString()}</p><div class="row"><button data-diplo-accept="${esc(v.id)}">Sign and pay</button>${chance}<button data-diplo-decline="${esc(v.id)}">Decline</button></div>`;
  }
  return `<article class="card"><div class="row"><b>${what} · ${who}</b><span class="tag">${esc(v.status.toUpperCase())}</span></div>${body}</article>`;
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
    const t=board.title;
    $('diploTitle').textContent=`${t.name} · ${t.signed} treaties signed · ${board.activeTreaties}/${board.treatySlots} treaty slots${t.next?` · ${t.next.name} at ${t.next.minSigned}`:''} · breaking a treaty costs standing −${board.penalty.reputationLoss} and the tribute, and blocks that NPC for ${board.penalty.cooldownHours} h`;
    $('diploNpcs').innerHTML=board.npcs.map(n=>diploNpcCard(n,board)).join('');
    $('diploEnvoys').innerHTML=board.envoys.map(diploEnvoyCard).join('')||'<p class="muted small">No envoys yet.</p>';
    $('diploAlliance').innerHTML=diploAllianceCard(board.alliance);
    document.querySelectorAll('[data-diplo-goodwill]').forEach(b=>b.onclick=()=>sendEnvoy({npcHandle:b.dataset.diploGoodwill,kind:'goodwill'}));
    document.querySelectorAll('[data-diplo-propose]').forEach(b=>b.onclick=()=>{const h=b.dataset.diploPropose;void sendEnvoy({npcHandle:h,kind:'treaty',treatyType:$(`diplo-type-${h}`).value,days:Number($(`diplo-days-${h}`).value)})});
    document.querySelectorAll('[data-diplo-accept]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploAccept,'accept'));
    document.querySelectorAll('[data-diplo-bargain]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploBargain,'bargain'));
    document.querySelectorAll('[data-diplo-decline]').forEach(b=>b.onclick=()=>diploOffer(b.dataset.diploDecline,'decline'));
    document.querySelectorAll('[data-diplo-break]').forEach(b=>b.onclick=()=>breakTreatyClick(b.dataset.diploBreak));
    document.querySelectorAll('[data-diplo-duty]').forEach(b=>b.onclick=()=>chooseDuty(b.dataset.diploDuty));
  }catch(error){toast(error.message,true)}
}
async function sendEnvoy(input){
  try{
    const result=await api('/api/diplomacy/envoys',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify({...input,originPlanetId:home()?.id})});
    toast(`Envoy sent · back in ${Math.ceil(result.durationSeconds/60)} min`);log('Envoy sent');await refresh();await renderDiplomacy();
  }catch(error){toast(error.message,true)}
}
async function diploOffer(envoyId,action){
  try{
    const result=await api(`/api/diplomacy/offers/${encodeURIComponent(envoyId)}/${action}`,{method:'POST',body:JSON.stringify(action==='accept'?{planetId:home()?.id}:{})});
    if(action==='accept')toast(`Treaty signed · ${tradeAmounts(result.payment)}`);
    else if(action==='bargain')toast(result.success?`They gave way: ${fmt(result.tribute)} KE`:`They hardened: ${fmt(result.tribute)} KE, standing −1`);
    else toast('Offer declined');
    await refresh();await renderDiplomacy();
  }catch(error){toast(error.message,true)}
}
async function breakTreatyClick(treatyId){
  const p=diploState.board?.penalty;
  if(!confirm(`Break this treaty? You lose ${p?.reputationLoss} standing and the tribute, and this NPC will not sign again for ${p?.cooldownHours} hours.`))return;
  try{await api(`/api/diplomacy/treaties/${encodeURIComponent(treatyId)}/break`,{method:'POST',body:'{}'});toast('Treaty broken');await renderDiplomacy()}catch(error){toast(error.message,true)}
}
async function chooseDuty(duty){
  try{await api('/api/alliances/duty',{method:'POST',body:JSON.stringify({duty})});toast('Duty set');await renderDiplomacy()}catch(error){toast(error.message,true)}
}
