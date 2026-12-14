// ORVANTA client · Combat fleets, battle reports and the NPC inbox.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
function targetTag(target){if(target.inPeace){return t('combat.tag.peace','PEACE MODE');}if(!target.canAttack){return target.reason?t('combat.reason.'+target.reason,target.reason.replaceAll('_',' ')):t('combat.tag.protected','PROTECTED');}return target.softPeriod?t('combat.tag.soft','SOFT PERIOD'):t('combat.tag.eligible','ELIGIBLE')}
function outcomeText(outcome){return statusText(outcome||'resolved')}
async function renderCombat(){
  try{
    const [targets, fleets, reports, claims, notifications, templates, peace] = await Promise.all([
      api('/api/combat/targets?limit=60'),api('/api/combat/fleets?limit=30'),api('/api/combat/reports?limit=30'),api('/api/combat/cargo-claims'),api('/api/combat/notifications?limit=30'),api('/api/combat/fleet-templates'),api('/api/combat/peace')
    ]);
    renderFleetTemplates(templates);renderPeace(peace.peace);
    const list=targets.targets||[];state.combatTargets=list;
    const eligible=list.filter(target=>target.canAttack);
    setOptions($('combatTarget'),`<option value="">${esc(t('combat.chooseTarget','Choose an eligible target…'))}</option>`+eligible.map(target=>`<option value="${esc(target.planetId)}">${esc(target.displayName)} · ${esc(target.empireName)} — ${esc(target.planetName)} (${target.x}:${target.y}:${target.slot}) · ${esc(t('combat.distance','distance {distance}',{distance:fmt(target.distance)}))}</option>`).join(''));
    $('combatTargetInfo').textContent=list.length?`${t('combat.targetInfo','{eligible} eligible of {total} nearby player planets. Protected, allied or out-of-range targets cannot be selected.',{eligible:eligible.length,total:list.length})}${list.some(target=>target.endsYourProtection)?' '+t('combat.endsProtectionNote','Attacking now ends your own newcomer protection.'):''}`:t('combat.noTargetsYet','No nearby player targets are available yet.');
    $('combatTargetList').innerHTML=list.map(target=>`<div class="row"><span><b>${esc(target.displayName)}</b> · ${esc(target.empireName)}<br><span class="muted">${esc(target.planetName)} · ${target.x}:${target.y}:${target.slot} · ${esc(t('combat.score','score {score}',{score:fmt(target.powerScore)}))}</span></span><span class="tag">${esc(targetTag(target))}</span></div>`).join('')||emptyState(t('combat.noPlayers','No nearby player empires yet.'));
    $('combatFleets').innerHTML=(fleets.fleets||[]).map(f=>{
      const name=`${f.target_empire||t('combat.unknownTarget','Unknown target')} · ${f.target_planet||t('combat.planet','Planet')}`;
      return `<div class="card"><div class="row"><b>${esc(name)}</b><span class="tag">${esc(statusText(f.status))}</span></div><p class="muted">${esc(t('combat.ships','Ships'))}: ${esc(fmtAmounts(f.ship_manifest))}<br>${esc(t('combat.nextEvent','Next event'))}: ${whenHtml(f.next_event_at)}</p>${f.status==='outbound'?`<button data-recall-fleet="${esc(f.id)}" aria-label="${esc(t('combat.recallNamed','Recall the fleet sent to {name}',{name}))}">${esc(t('combat.recall','Recall fleet'))}</button>`:''}${f.battle_report_id?`<button data-open-battle="${esc(f.battle_report_id)}" aria-label="${esc(t('combat.viewReportNamed','View the battle report for {name}',{name}))}">${esc(t('combat.viewReport','View report · {outcome}',{outcome:outcomeText(f.outcome)}))}</button>`:''}</div>`;
    }).join('')||emptyState(t('combat.noFleets','No combat fleets yet.'));
    $('battleReports').innerHTML=(reports.reports||[]).map(r=>`<div class="row"><span><b>${esc(outcomeText(r.outcome))}</b><br><span class="muted">${esc(r.attacker_empire)} → ${esc(r.defender_empire)} · ${whenHtml(r.created_at)}</span></span><button data-open-battle="${esc(r.id)}" aria-label="${esc(t('combat.openReportNamed','Open the report: {attacker} against {defender}',{attacker:r.attacker_empire,defender:r.defender_empire}))}">${esc(t('combat.open','Open'))}</button></div>`).join('')||emptyState(t('combat.noBattles','No battles yet.'));
    $('combatNotifications').innerHTML=(notifications.notifications||[]).map(n=>`<div class="row"><span><b>${esc(srv(null,n.title))}</b><br><span class="muted">${esc(srv(null,n.body))}</span></span>${n.read_at?'':`<button data-read-combat-note="${esc(n.id)}" aria-label="${esc(t('combat.markReadNamed','Mark as read: {title}',{title:n.title}))}">${esc(t('combat.read','Read'))}</button>`}</div>`).join('')||emptyState(t('combat.noNotifications','No notifications.'));
    $('combatCargoClaims').innerHTML=(claims.claims||[]).map(c=>{const what=fmtAmounts({metal:c.metal,nanite:c.nanite,plasma:c.plasma,data:c.data});return `<div class="row"><span><b>${esc(t('combat.cargo','Mission cargo'))}</b><br><span class="muted">${esc(what)}</span></span><button data-claim-fleet-cargo="${esc(c.id)}" aria-label="${esc(t('claim.namedTo','Claim {what} to {planet}',{what,planet:currentPlanet()?.name||''}))}">${esc(claimLabel())}</button></div>`}).join('')||emptyState(t('combat.noCargo','No cargo claims.'));
    document.querySelectorAll('[data-recall-fleet]').forEach(b=>{b.onclick=()=>recallCombatFleet(b.dataset.recallFleet);});
    document.querySelectorAll('[data-open-battle]').forEach(b=>{b.onclick=()=>showBattleReport(b.dataset.openBattle);});
    document.querySelectorAll('[data-read-combat-note]').forEach(b=>{b.onclick=()=>readCombatNotification(b.dataset.readCombatNote);});
    document.querySelectorAll('[data-claim-fleet-cargo]').forEach(b=>{b.onclick=()=>claimCombatCargo(b.dataset.claimFleetCargo);});
  }catch(e){
    loadFailed('combatTargetList',e,renderCombat);
    if($('peaceStatus').textContent===t('common.loading','Loading…')||$('peaceStatus').textContent==='Loading…'){$('peaceStatus').textContent=t('combat.peaceUnknown','Peace mode status could not be loaded.');}
  }
}
const ATTACK_SHIP_INPUTS={spark:'attackSpark',falcon:'attackFalcon',lance:'attackLance',bastion:'attackBastion',wayfarer:'attackWayfarer'};
function attackFormShips(){return Object.fromEntries(Object.entries(ATTACK_SHIP_INPUTS).map(([key,id])=>[key,Number($(id).value||0)]))}
function renderFleetTemplates(data){
  state.fleetTemplates=data.templates||[];
  const r=data.rank||{};
  const next=r.next?` · ${t('combat.rankNext','{title} at {points} combat points',{title:srv(null,r.next.title),points:fmt(r.next.points)})}`:'';
  $('commanderRankInfo').textContent=`${t('combat.rank','Commander rank: {title} · {points} combat points',{title:r.title?srv(null,r.title):srv('srv.rank.0','Ensign'),points:fmt(r.points||0)})}${next} · ${t('combat.templates','{count}/{slots} fleet templates. Rank is a title only and adds no combat strength.',{count:state.fleetTemplates.length,slots:r.templateSlots||1})}`;
  setOptions($('fleetTemplateSelect'),`<option value="">${esc(t('combat.noTemplate','No template'))}</option>`+state.fleetTemplates.map(template=>`<option value="${esc(template.id)}">${esc(template.name)}</option>`).join(''));
}
function applyFleetTemplate(){
  const template=(state.fleetTemplates||[]).find(x=>x.id===$('fleetTemplateSelect').value);
  if(!template){return;}
  for(const [key,id] of Object.entries(ATTACK_SHIP_INPUTS)){$(id).value=Number(template.ships?.[key]||0);$(id).dataset.touched='1';}
  $('fleetTemplateName').value=template.name;
}
async function saveFleetTemplate(){try{const name=$('fleetTemplateName').value.trim();if(!name){throw new Error(t('combat.nameTemplate','Name the template first.'));}const ships=Object.fromEntries(Object.entries(attackFormShips()).filter(([,n])=>n>0));if(!Object.keys(ships).length){throw new Error(t('ships.chooseOne','Choose at least one ship.'));}renderFleetTemplates(await api('/api/combat/fleet-templates',{method:'POST',body:JSON.stringify({name,ships})}));toast(t('combat.templateSaved','Template "{name}" saved.',{name}))}catch(e){toast(e.message,true)}}
async function deleteFleetTemplate(){
  try{
    const id=$('fleetTemplateSelect').value;
    if(!id){throw new Error(t('combat.chooseTemplate','Choose a template to delete.'));}
    renderFleetTemplates(await api(`/api/combat/fleet-templates/${id}`,{method:'DELETE'}));
    $('fleetTemplateName').value='';toast(t('combat.templateDeleted','Template deleted.'));
  }catch(e){toast(e.message,true)}
}
const PEACE_BLOCKS={STILL_PROTECTED:'Peace mode opens once newcomer protection has ended.',PEACE_COOLDOWN:'You can enter peace mode again 24 hours after leaving it.'};
// In peace mode the attack form is closed: the server refuses attacks, so the form says why instead of failing.
function setAttackFormOpen(open){
  for(const id of [...Object.values(ATTACK_SHIP_INPUTS),'combatTarget','useCombatBoost','fleetTemplateSelect']){$(id).disabled=!open;}
  lockButton($('launchAttackBtn'),!open);
  $('combatPeaceNote').classList.toggle('hidden',open);
}
function renderPeace(p){
  state.peace=p||{};
  const b=$('peaceToggleBtn');
  setAttackFormOpen(!state.peace.inPeace);
  if(state.peace.inPeace){
    $('peaceStatus').innerHTML=`${esc(t('combat.inPeaceSince','Your empire is in peace mode since'))} ${whenHtml(state.peace.peaceSince)}.`;
    b.textContent=t('combat.leavePeace','Leave peace mode');lockButton(b,false);
    return;
  }
  const why=state.peace.blockedReason&&PEACE_BLOCKS[state.peace.blockedReason]?t('combat.peaceBlock.'+state.peace.blockedReason,PEACE_BLOCKS[state.peace.blockedReason]):'';
  $('peaceStatus').innerHTML=state.peace.canEnter?esc(t('combat.inPvp','Your empire takes part in PvP.')):`${esc(why||t('combat.peaceUnavailable','Peace mode is not available now.'))}${state.peace.availableAt?` ${esc(t('combat.availableFrom','Available'))} ${whenHtml(state.peace.availableAt)}.`:''}`;
  b.textContent=t('combat.enterPeace','Enter peace mode');lockButton(b,!state.peace.canEnter);
}
async function togglePeaceMode(){try{const leaving=Boolean(state.peace?.inPeace);if(!leaving&&!confirm(t('combat.confirmPeace','Enter peace mode? You cannot attack or be attacked, and sector operations and the season ranking close for you. After leaving, you must wait 24 hours to enter again.'))){return;}const r=await api(`/api/combat/peace/${leaving?'leave':'enter'}`,{method:'POST',body:'{}'});renderPeace(r.peace);toast(leaving?t('combat.leftPeace','You left peace mode.'):t('combat.peaceOn','Peace mode is on.'));await renderCombat()}catch(e){toast(e.message,true)}}
async function launchPvpAttack(){
  try{
    if(state.peace?.inPeace){throw new Error(t('combat.peaceNoAttack','Your empire is in peace mode. Leave peace mode to attack.'));}
    const p=currentPlanet();const targetPlanetId=$('combatTarget').value;
    if(!targetPlanetId){throw new Error(t('combat.choosePlanet','Choose an eligible player planet.'));}
    const ships=attackFormShips();
    if(!Object.values(ships).some(n=>n>0)){throw new Error(t('ships.chooseOne','Choose at least one ship.'));}
    const endsProtection=Boolean(state.combatTargets?.find(target=>target.planetId===targetPlanetId)?.endsYourProtection);
    if(endsProtection&&!confirm(t('combat.confirmEndProtection','This attack ends your newcomer protection. Other players can then attack you, at half the usual rate and plunder for 7 days. Attack anyway?'))){return;}
    if(!confirmLargeLaunch(ships,shipsAt(p))){return;}
    const body={originPlanetId:p.id,targetPlanetId,ships,useCombatBoost:$('useCombatBoost').checked};if(endsProtection){body.endProtection=true;}
    const result=await api('/api/combat/attacks',{method:'POST',idempotent:true,body:JSON.stringify(body)});
    toast(t('combat.dispatched','Fleet dispatched · arrives in {duration} · fuel {fuel}',{duration:fmtDuration(result.flightSeconds),fuel:fmt(result.fuelCost)}));
    log(t('combat.log','PvP fleet dispatched from {planet}',{planet:p.name}));
    $('useCombatBoost').checked=false;
    await refresh();if(state.tab!=='combat'){await renderCombat();}
  }catch(e){toast(e.message,true)}
}
async function recallCombatFleet(id){try{const r=await api(`/api/combat/fleets/${id}/recall`,{method:'POST',body:'{}'});toast(t('combat.recalled','Fleet recalled · back in {duration}.',{duration:fmtDuration(r.returnSeconds)}));await renderCombat()}catch(e){toast(e.message,true)}}
function battleSide(title,losses,survivors){return `<div><b>${esc(title)}</b><p class="small">${esc(t('combat.losses','Losses'))}: ${esc(fmtAmounts(losses))}<br>${esc(t('combat.survivors','Survivors'))}: ${esc(fmtAmounts(survivors))}</p></div>`}
async function showBattleReport(id){
  try{
    const r=await api(`/api/combat/reports/${id}`);const b=r.report;
    $('battleReportDetail').innerHTML=`<h3>${esc(statusTag(b.outcome))}</h3><p>${esc(t('combat.reportLine','{attacker} attacked {planet} defended by {defender} · {rounds} rounds',{attacker:b.attacker_empire,planet:b.target_planet,defender:b.defender_empire,rounds:fmt(b.rounds)}))}</p><div class="grid2">${battleSide(t('combat.attacker','Attacker'),b.attacker_losses,b.attacker_survivors)}${battleSide(t('combat.defender','Defender'),b.defender_losses,b.defender_survivors)}</div><p>${esc(t('combat.plunder','Plunder'))}: ${esc(fmtAmounts(b.plunder))} · ${esc(t('combat.salvage','Salvage'))}: ${esc(fmtAmounts(b.salvaged))}</p>${aftermathHtml(b.summary)}`;
    $('battleReportDetail').scrollIntoView?.({behavior:'smooth',block:'nearest'});
  }catch(e){toast(e.message,true)}
}
function aftermathHtml(summary){
  const kept=summary?.defenderShare;
  const keptTotal=kept?(kept.metal||0)+(kept.nanite||0)+(kept.plasma||0):0;
  const d=summary?.defeat;
  let html=keptTotal>0?`<p data-defender-share>${esc(t('combat.defenderSalvaged','Defender salvaged from the wreckage: {amounts}',{amounts:fmtAmounts(kept)}))}</p>`:'';
  if(d){
    const who=d.side==='attacker'?t('combat.attacker','Attacker'):t('combat.defender','Defender');
    const extra=d.side==='defender'?` · ${t('combat.plunderLost','Plunder lost {amount}',{amount:fmt(d.plunderLost)})} · ${t('combat.wreckageKept','Wreckage kept {amount}',{amount:fmt(d.wreckageKept)})}`:'';
    html+=`<div class="card" data-defeat-summary><b>${esc(t('combat.defeatSummary','{side} defeat summary',{side:who}))}</b><p class="small">${esc(t('combat.defeatLine','Units lost {units} (value {value}) · Enemy strength {ratio}x',{units:fmt(d.lostUnits),value:fmt(d.lostValue),ratio:d.strengthRatio}))}${esc(extra)}</p><p class="small">${esc(d.advice)}</p></div>`;
  }
  return html;
}
async function readCombatNotification(id){try{await api(`/api/combat/notifications/${id}/read`,{method:'POST',body:'{}'});await renderCombat()}catch(e){toast(e.message,true)}}
async function claimCombatCargo(id){try{const p=currentPlanet();const r=await api(`/api/combat/cargo-claims/${id}/claim`,{method:'POST',body:JSON.stringify({planetId:p.id})});toast(r.completed?t('combat.cargoClaimed','Cargo claimed to {planet}.',{planet:p.name}):t('combat.cargoPart','Available cargo claimed; the rest stays claimable.'));await refresh();if(state.tab!=='combat'){await renderCombat();}}catch(e){toast(e.message,true)}}
async function renderNpcInbox(){
  try{
    const result=await api('/api/npcs/inbox');
    const messages=result.messages||[];
    const unread=messages.filter(message=>!message.read_at).length;
    $('npcInboxCount').textContent=t('npcInbox.unread','{count} unread',{count:fmt(unread)});
    $('npcInbox').innerHTML=messages.slice(0,3).map(message=>`<article class="card"><div class="row"><h3>${esc(message.subject)}</h3><span class="npc-badge">${esc(t('galaxy.npcScripted','NPC · SCRIPTED'))}</span></div><div class="small muted">${esc(message.npc_name)} · ${esc(t('npc.archetype.'+message.archetype,String(message.archetype||'')))} · ${whenHtml(message.delivered_at)}</div><p class="small">${esc(message.body)}</p>${message.read_at?`<span class="tag">${esc(t('npcInbox.readTag','READ'))}</span>`:`<button data-read-npc="${esc(message.id)}" aria-label="${esc(t('npcInbox.markReadNamed','Mark as read: {subject}',{subject:message.subject}))}">${esc(t('npcInbox.markRead','Mark as read'))}</button>`}</article>`).join('')||emptyState(t('npcInbox.empty','No incoming transmissions yet. Your three nearby scripted NPC neighbors can share basic tips, trade offers and exploration clues.'));
    document.querySelectorAll('[data-read-npc]').forEach(button=>{button.onclick=()=>markNpcMessageRead(button.dataset.readNpc);});
  }catch(error){$('npcInboxCount').textContent=t('npcInbox.unavailable','Unavailable');loadFailed('npcInbox',error,renderNpcInbox);}
}
async function markNpcMessageRead(messageId){
  try{await api(`/api/npcs/inbox/${messageId}/read`,{method:'POST',body:'{}'});await renderNpcInbox();}
  catch(error){toast(error.message,true)}
}
