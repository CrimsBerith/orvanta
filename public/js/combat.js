// ORVANTA client · Combat fleets, battle reports and the NPC inbox.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
function targetTag(t){if(t.inPeace){return 'PEACE MODE';}if(!t.canAttack){return t.reason||'PROTECTED';}return t.softPeriod?'SOFT PERIOD':'ELIGIBLE'}
async function renderCombat(){
  try{
    const [targets, fleets, reports, claims, notifications, templates, peace] = await Promise.all([
      api('/api/combat/targets?limit=60'),api('/api/combat/fleets?limit=30'),api('/api/combat/reports?limit=30'),api('/api/combat/cargo-claims'),api('/api/combat/notifications?limit=30'),api('/api/combat/fleet-templates'),api('/api/combat/peace')
    ]);
    renderFleetTemplates(templates);renderPeace(peace.peace);
    const list=targets.targets||[];state.combatTargets=list;
    $('combatTarget').innerHTML='<option value="">Choose an eligible target…</option>'+list.filter(t=>t.canAttack).map(t=>`<option value="${esc(t.planetId)}">${esc(t.displayName)} · ${esc(t.empireName)} — ${esc(t.planetName)} (${t.x}:${t.y}:${t.slot}) · distance ${t.distance}</option>`).join('');
    $('combatTargetInfo').textContent=list.length?`${list.filter(t=>t.canAttack).length} eligible of ${list.length} nearby player planets. Protected, allied or out-of-range targets cannot be selected.${list.some(t=>t.endsYourProtection)?' Attacking now ends your own newcomer protection.':''}`:'No nearby player targets are available yet.';
    $('combatTargetList').innerHTML=list.map(t=>`<div class="row"><span><b>${esc(t.displayName)}</b> · ${esc(t.empireName)}<br><span class="muted">${esc(t.planetName)} · ${t.x}:${t.y}:${t.slot} · score ${fmt(t.powerScore)}</span></span><span class="tag">${esc(targetTag(t))}</span></div>`).join('')||'<p class="muted">No nearby player empires yet.</p>';
    $('combatFleets').innerHTML=(fleets.fleets||[]).map(f=>`<div class="card"><div class="row"><b>${esc(f.target_empire||'Unknown target')} · ${esc(f.target_planet||'Planet')}</b><span class="tag">${esc(f.status)}</span></div><p class="muted">Ships: ${esc(JSON.stringify(f.ship_manifest))}<br>Next event: ${new Date(f.next_event_at).toLocaleString()}</p>${f.status==='outbound'?`<button data-recall-fleet="${esc(f.id)}">Recall fleet</button>`:''}${f.battle_report_id?`<button data-open-battle="${esc(f.battle_report_id)}">View report · ${esc(f.outcome||'resolved')}</button>`:''}</div>`).join('')||'<p class="muted">No combat fleets yet.</p>';
    $('battleReports').innerHTML=(reports.reports||[]).map(r=>`<div class="row"><span><b>${esc(r.outcome.replaceAll('_',' '))}</b><br><span class="muted">${esc(r.attacker_empire)} → ${esc(r.defender_empire)} · ${new Date(r.created_at).toLocaleString()}</span></span><button data-open-battle="${esc(r.id)}">Open</button></div>`).join('')||'<p class="muted">No battles yet.</p>';
    $('combatNotifications').innerHTML=(notifications.notifications||[]).map(n=>`<div class="row"><span><b>${esc(n.title)}</b><br><span class="muted">${esc(n.body)}</span></span>${n.read_at?'':'<button data-read-combat-note="'+esc(n.id)+'">Read</button>'}</div>`).join('')||'<p class="muted">No notifications.</p>';
    $('combatCargoClaims').innerHTML=(claims.claims||[]).map(c=>`<div class="row"><span><b>Mission cargo</b><br><span class="muted">M ${fmt(c.metal)} · N ${fmt(c.nanite)} · P ${fmt(c.plasma)} · D ${fmt(c.data)}</span></span><button data-claim-fleet-cargo="${esc(c.id)}">Claim to homeworld</button></div>`).join('')||'<p class="muted">No cargo claims.</p>';
    document.querySelectorAll('[data-recall-fleet]').forEach(b=>b.onclick=()=>recallCombatFleet(b.dataset.recallFleet));
    document.querySelectorAll('[data-open-battle]').forEach(b=>b.onclick=()=>showBattleReport(b.dataset.openBattle));
    document.querySelectorAll('[data-read-combat-note]').forEach(b=>b.onclick=()=>readCombatNotification(b.dataset.readCombatNote));
    document.querySelectorAll('[data-claim-fleet-cargo]').forEach(b=>b.onclick=()=>claimCombatCargo(b.dataset.claimFleetCargo));
  }catch(e){toast(e.message,true)}
}
const ATTACK_SHIP_INPUTS={spark:'attackSpark',falcon:'attackFalcon',lance:'attackLance',bastion:'attackBastion',wayfarer:'attackWayfarer'};
function attackFormShips(){return Object.fromEntries(Object.entries(ATTACK_SHIP_INPUTS).map(([key,id])=>[key,Number($(id).value||0)]))}
function renderFleetTemplates(data){state.fleetTemplates=data.templates||[];const r=data.rank||{};const next=r.next?` · ${r.next.title} at ${fmt(r.next.points)} combat points`:'';$('commanderRankInfo').textContent=`Commander rank: ${r.title||'Ensign'} · ${fmt(r.points||0)} combat points${next} · ${state.fleetTemplates.length}/${r.templateSlots||1} fleet templates. Rank is a title only and adds no combat strength.`;$('fleetTemplateSelect').innerHTML='<option value="">No template</option>'+state.fleetTemplates.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
function applyFleetTemplate(){const t=(state.fleetTemplates||[]).find(x=>x.id===$('fleetTemplateSelect').value);if(!t){return;}for(const [key,id] of Object.entries(ATTACK_SHIP_INPUTS)){$(id).value=Number(t.ships?.[key]||0);}$('fleetTemplateName').value=t.name}
async function saveFleetTemplate(){try{const name=$('fleetTemplateName').value.trim();if(!name){throw new Error('Name the template first.');}const ships=Object.fromEntries(Object.entries(attackFormShips()).filter(([,n])=>n>0));if(!Object.keys(ships).length){throw new Error('Select at least one ship.');}renderFleetTemplates(await api('/api/combat/fleet-templates',{method:'POST',body:JSON.stringify({name,ships})}));toast(`Template "${name}" saved.`)}catch(e){toast(e.message,true)}}
async function deleteFleetTemplate(){try{const id=$('fleetTemplateSelect').value;if(!id){throw new Error('Choose a template to delete.');}renderFleetTemplates(await api(`/api/combat/fleet-templates/${id}`,{method:'DELETE'}));$('fleetTemplateName').value='';toast('Template deleted.')}catch(e){toast(e.message,true)}}
const PEACE_BLOCKS={STILL_PROTECTED:'Peace mode opens once newcomer protection has ended.',PEACE_COOLDOWN:'You can enter peace mode again 24 hours after leaving it.'};
function renderPeace(p){state.peace=p||{};const b=$('peaceToggleBtn');if(state.peace.inPeace){$('peaceStatus').textContent=`Your empire is in peace mode since ${new Date(state.peace.peaceSince).toLocaleString()}.`;b.textContent='Leave peace mode';b.disabled=false;return}const why=PEACE_BLOCKS[state.peace.blockedReason];$('peaceStatus').textContent=state.peace.canEnter?'Your empire takes part in PvP.':`${why||'Peace mode is not available now.'}${state.peace.availableAt?' Available from '+new Date(state.peace.availableAt).toLocaleString()+'.':''}`;b.textContent='Enter peace mode';b.disabled=!state.peace.canEnter}
async function togglePeaceMode(){try{const leaving=Boolean(state.peace?.inPeace);if(!leaving&&!confirm('Enter peace mode? You cannot attack or be attacked, and sector operations and the season ranking close for you. After leaving, you must wait 24 hours to enter again.')){return;}const r=await api(`/api/combat/peace/${leaving?'leave':'enter'}`,{method:'POST',body:'{}'});renderPeace(r.peace);toast(leaving?'You left peace mode.':'Peace mode is on.');await renderCombat()}catch(e){toast(e.message,true)}}
async function launchPvpAttack(){
  try{
    const p=home();const targetPlanetId=$('combatTarget').value;if(!targetPlanetId){throw new Error('Choose an eligible player planet.');}
    const ships=attackFormShips();
    if(!Object.values(ships).some(n=>n>0)){throw new Error('Select at least one ship.');}
    const endsProtection=Boolean(state.combatTargets?.find(t=>t.planetId===targetPlanetId)?.endsYourProtection);
    if(endsProtection&&!confirm('This attack ends your newcomer protection. Other players can then attack you, at half the usual rate and plunder for 7 days. Attack anyway?')){return;}
    const body={originPlanetId:p.id,targetPlanetId,ships,useCombatBoost:$('useCombatBoost').checked};if(endsProtection){body.endProtection=true;}
    const result=await api('/api/combat/attacks',{method:'POST',headers:{'Idempotency-Key':idempotency()},body:JSON.stringify(body)});
    toast(`Fleet dispatched · ${result.flightSeconds}s · fuel ${fmt(result.fuelCost)}`);log(`PvP fleet dispatched toward ${targetPlanetId}`);$('useCombatBoost').checked=false;await refresh();await renderCombat();
  }catch(e){toast(e.message,true)}
}
async function recallCombatFleet(id){try{const r=await api(`/api/combat/fleets/${id}/recall`,{method:'POST',body:'{}'});toast(`Fleet recalled · ${r.returnSeconds}s to return.`);await renderCombat()}catch(e){toast(e.message,true)}}
async function showBattleReport(id){try{const r=await api(`/api/combat/reports/${id}`);const b=r.report;$('battleReportDetail').innerHTML=`<h3>${esc(b.outcome.replaceAll('_',' ').toUpperCase())}</h3><p>${esc(b.attacker_empire)} attacked ${esc(b.target_planet)} defended by ${esc(b.defender_empire)} · ${b.rounds} rounds</p><div class="grid2"><div><b>Attacker losses</b><pre>${esc(JSON.stringify(b.attacker_losses,null,2))}</pre><b>Attacker survivors</b><pre>${esc(JSON.stringify(b.attacker_survivors,null,2))}</pre></div><div><b>Defender losses</b><pre>${esc(JSON.stringify(b.defender_losses,null,2))}</pre><b>Defender survivors</b><pre>${esc(JSON.stringify(b.defender_survivors,null,2))}</pre></div></div><p>Plunder: ${esc(JSON.stringify(b.plunder))} · Salvage: ${esc(JSON.stringify(b.salvaged))}</p>${aftermathHtml(b.summary)}`}catch(e){toast(e.message,true)}}
function aftermathHtml(summary){const kept=summary?.defenderShare;const keptTotal=kept?(kept.metal||0)+(kept.nanite||0)+(kept.plasma||0):0;const d=summary?.defeat;let html=keptTotal>0?`<p data-defender-share>Defender salvaged from the wreckage: ${esc(JSON.stringify(kept))}</p>`:'';if(d){const who=d.side==='attacker'?'Attacker':'Defender';const extra=d.side==='defender'?` · Plunder lost ${d.plunderLost} · Wreckage kept ${d.wreckageKept}`:'';html+=`<div class="card" data-defeat-summary><b>${who} defeat summary</b><p class="small">Units lost ${d.lostUnits} (value ${d.lostValue}) · Enemy strength ${d.strengthRatio}x${extra}</p><p class="small">${esc(d.advice)}</p></div>`}return html}
async function readCombatNotification(id){try{await api(`/api/combat/notifications/${id}/read`,{method:'POST',body:'{}'});await renderCombat()}catch(e){toast(e.message,true)}}
async function claimCombatCargo(id){try{const p=home();const r=await api(`/api/combat/cargo-claims/${id}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(r.completed?'Cargo claimed.':'Available cargo claimed; remainder remains in storage claim.');await refresh();await renderCombat()}catch(e){toast(e.message,true)}}
async function renderNpcInbox(){
  try{
    const result=await api('/api/npcs/inbox');
    const messages=result.messages||[];
    const unread=messages.filter(message=>!message.read_at).length;
    $('npcInboxCount').textContent=`${unread} unread`;
    $('npcInbox').innerHTML=messages.slice(0,3).map(message=>`<article class="card"><div class="row"><h3>${esc(message.subject)}</h3><span class="npc-badge">NPC · SCRIPTED</span></div><div class="small muted">${esc(message.npc_name)} · ${esc(message.archetype)} · ${new Date(message.delivered_at).toLocaleString()}</div><p class="small">${esc(message.body)}</p>${message.read_at?'<span class="tag">READ</span>':`<button data-read-npc="${message.id}">Mark as read</button>`}</article>`).join('')||'<p class="muted small">No incoming transmissions yet. Your three nearby scripted NPC neighbors can share basic tips, trade offers and exploration clues.</p>';
    document.querySelectorAll('[data-read-npc]').forEach(button=>button.onclick=()=>markNpcMessageRead(button.dataset.readNpc));
  }catch(error){$('npcInboxCount').textContent='Unavailable';$('npcInbox').innerHTML=`<p class="muted small">${esc(error.message)}</p>`;}
}
async function markNpcMessageRead(messageId){
  try{await api(`/api/npcs/inbox/${messageId}/read`,{method:'POST',body:'{}'});await renderNpcInbox();}
  catch(error){toast(error.message,true)}
}
