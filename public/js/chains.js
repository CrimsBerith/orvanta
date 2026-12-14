// ORVANTA client · Discovery chains (plan item D1), shown on the Explore screen.
// Classic script: shares globals with the other client scripts, loaded in index.html order (plan item C5).
const CHAIN_NPC_NAMES={asterion_compact:'Asterion Compact',helion_exchange:'Helion Exchange',veyra_survey_union:'Veyra Survey Union'};
function chainMinutes(seconds){return seconds>=60?`${Math.round(seconds/60)} min`:`${seconds} s`}
function chainRewardText(reward){return Object.entries(reward||{}).filter(([,v])=>Number(v)>0).map(([k,v])=>`${fmt(v)} ${k}`).join(' · ')}
function chainCard(c){
  const tag=c.status==='done'?'DONE':'STEP '+Math.min(c.step+1,c.totalSteps)+' / '+c.totalSteps;
  const head=`<div class="row"><h3>${esc(c.title)}</h3><span class="tag">${tag}</span></div><div class="small muted">${esc(CHAIN_NPC_NAMES[c.npc]||c.npc)} · tier ${c.tier}</div>`;
  const last=c.history&&c.history.length?c.history[c.history.length-1]:null;
  const lastLine=last?`<p class="small">${esc(last.text)} <span class="green">+${esc(chainRewardText(last.reward))}</span></p>`:'';
  let body='';
  if(c.status==='available'){
    body=`<p class="small muted">${esc(c.intro)}</p>`+(c.unlocked?`<button data-chain-start="${esc(c.key)}">Start chain</button>`:(c.requiresResearch?`<p class="small muted">Opens at ${esc(researchInfo[c.requiresResearch.technology]||c.requiresResearch.technology)} research level ${c.requiresResearch.level}.</p>`:`<p class="small muted">Opens at Empire level ${c.unlockLevel}.</p>`));
  }else if(c.status==='done'){
    body=`${lastLine}<p class="small gold">Artifact found: ${esc(c.artifact.name)} · ${esc(c.artifact.effect)}</p>`;
  }else{
    const cur=c.current;
    body=`${lastLine}<p class="small"><b>${esc(cur.title)}</b> · ${esc(cur.briefing)}</p>`;
    if(c.phase==='ready')body+=`<button data-chain-dispatch="${esc(c.key)}">Send a Spark · ${chainMinutes(cur.seconds)} · ${fmt(c.fuel)} plasma</button>`;
    if(c.phase==='traveling')body+=`<p class="small muted">The scout returns in ${chainMinutes(cur.secondsLeft)}.</p>`;
    if(c.phase==='deciding')body+=`<p class="small">${esc(cur.eventText)}</p><div class="actions"><button data-chain-choose="${esc(c.key)}" data-choice="careful">${esc(cur.choices.careful.label)}</button><button data-chain-choose="${esc(c.key)}" data-choice="bold">${esc(cur.choices.bold.label)} · ${Math.round(cur.choices.bold.chance*100)}%</button></div>`;
  }
  return `<article class="card" data-chain-card="${esc(c.key)}">${head}${body}</article>`;
}
async function renderChains(){
  try{
    const result=await api('/api/chains');
    $('chainCount').textContent=`${result.active} / ${result.activeLimit} active`;
    $('chainList').innerHTML=(result.chains||[]).map(chainCard).join('')||'<p class="muted small">No discovery chains yet.</p>';
    document.querySelectorAll('[data-chain-start]').forEach(b=>b.onclick=()=>chainAction(b.dataset.chainStart,'start',{}));
    document.querySelectorAll('[data-chain-dispatch]').forEach(b=>b.onclick=()=>chainAction(b.dataset.chainDispatch,'dispatch',{planetId:home().id,shipKey:'spark'}));
    document.querySelectorAll('[data-chain-choose]').forEach(b=>b.onclick=()=>chainAction(b.dataset.chainChoose,'choose',{planetId:home().id,choice:b.dataset.choice}));
  }catch(error){toast(error.message,true)}
  await renderArtifacts();
}
async function chainAction(key,action,body){
  try{
    const result=await api(`/api/chains/${encodeURIComponent(key)}/${action}`,{method:'POST',body:JSON.stringify(body)});
    if(action==='start')toast('Chain started. Send a scout to begin.');
    if(action==='dispatch')toast(`Scout sent · back in ${chainMinutes(result.seconds)}`);
    if(action==='choose')toast(result.result.finale?`Chain complete · ${result.result.artifact.name} found`:result.result.text);
    await refresh();await renderChains();
  }catch(error){toast(error.message,true)}
}

// Artifacts (plan item D3): a finished chain's artifact can be equipped, three at most.
function artifactCard(a,full){
  const tag=a.equipped?'EQUIPPED':(a.found?'FOUND':'NOT FOUND');
  let action=`<p class="small muted">Finish ${esc(a.chainTitle)} to find it.</p>`;
  if(a.equipped)action=`<button data-artifact-unequip="${esc(a.key)}">Take off</button>`;
  else if(a.found)action=full?'<p class="small muted">All slots are in use. Take one off first.</p>':`<button data-artifact-equip="${esc(a.key)}">Equip</button>`;
  return `<article class="card" data-artifact-card="${esc(a.key)}"><div class="row"><h3>${esc(a.name)}</h3><span class="tag">${tag}</span></div><p class="small gold">${esc(a.effect)}</p>${action}</article>`;
}
async function renderArtifacts(){
  try{
    const result=await api('/api/artifacts');
    const full=result.equippedCount>=result.maxEquipped;
    $('artifactCount').textContent=`${result.equippedCount} / ${result.maxEquipped} equipped`;
    $('artifactList').innerHTML=(result.artifacts||[]).map(a=>artifactCard(a,full)).join('');
    document.querySelectorAll('[data-artifact-equip]').forEach(b=>b.onclick=()=>artifactAction(b.dataset.artifactEquip,'equip'));
    document.querySelectorAll('[data-artifact-unequip]').forEach(b=>b.onclick=()=>artifactAction(b.dataset.artifactUnequip,'unequip'));
  }catch(error){toast(error.message,true)}
}
async function artifactAction(key,action){
  try{
    await api(`/api/artifacts/${encodeURIComponent(key)}/${action}`,{method:'POST',body:'{}'});
    toast(action==='equip'?'Artifact equipped.':'Artifact taken off.');
    await renderArtifacts();
  }catch(error){toast(error.message,true)}
}
